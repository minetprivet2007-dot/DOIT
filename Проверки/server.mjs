// Локальный интеграционный тест. Запросы PostgREST преобразуются в SQL для PGlite.
// Нет доступа к сети и производственным ключам.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { handle } from '../supabase/functions/doit-core/core.mjs'
const require = createRequire(import.meta.url)
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const { PGlite } = fs.existsSync('internal/pglite/package.json')
  ? require('../internal/pglite')
  : require('@electric-sql/pglite')
const db = new PGlite(),
  results = []
const pass = (name) => {
  results.push(name)
  console.log('OK', name)
}
const origin = 'https://doit.test',
  url = 'https://db.test/functions/v1/doit-core'
const bot = {
  alias: 'store',
  project: 'shop_123456',
  owner: '123',
  secret: 'test-only-not-a-real-secret-123456',
  token: 'example',
}
const vars = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_ROLE_KEY: 'fake-service',
  DOIT_BOT_TOKEN: 'test-token',
  DOIT_ORIGINS: origin,
  DOIT_AI_URL: 'https://ai.test',
  DOIT_SHOPS: JSON.stringify([bot]),
}
const calls = [],
  failures = []
function data(id = 123, date = Math.floor(Date.now() / 1000)) {
  const u = new URLSearchParams({
    auth_date: String(date),
    query_id: 'test',
    user: JSON.stringify({ id, first_name: 'Тест' }),
  })
  const secret = createHmac('sha256', 'WebAppData').update(vars.DOIT_BOT_TOKEN).digest()
  const hash = createHmac('sha256', secret)
    .update([...u].map(([k, v]) => k + '=' + v).join('\n'))
    .digest('hex')
  u.set('hash', hash)
  return u.toString()
}
const pg = async (q, args) => (await db.query(q, args)).rows
async function fake(address, options) {
  const u = new URL(address),
    p = u.pathname,
    body = options.body ? JSON.parse(options.body) : null
  const result = (v) => Response.json(v)
  try {
    if (u.host === 'api.telegram.org') {
      calls.push({ p, body })
      return result({ ok: true })
    }
    if (u.host === 'ai.test') {
      assert.equal(body.tool, 'write')
      assert.equal(body.text, 'Тест')
      return result({ answer: 'Принято' })
    }
    assert.equal(u.host, 'db.test')
    assert.equal(options.headers.Authorization, 'Bearer fake-service')
    const param = (n) => u.searchParams.get(n)?.slice(3)
    if (p.endsWith('rpc/doit_allow'))
      return result((await pg('select public.doit_allow($1,$2) as ok', [body.p_bucket, body.p_limit]))[0].ok)
    if (p.endsWith('/doit_workspaces')) {
      if (!body)
        return result(
          await pg('select projects,revision from public.doit_workspaces where owner=$1', [param('owner')]),
        )
      if (options.method === 'PATCH')
        return result(
          await pg(
            'update public.doit_workspaces set projects=$1,revision=$2 where owner=$3 and revision=$4 returning revision',
            [JSON.stringify(body.projects), body.revision, param('owner'), param('revision')],
          ),
        )
      return result(
        await pg(
          'insert into public.doit_workspaces(owner,projects,revision) values ($1,$2,$3) returning revision',
          [body.owner, JSON.stringify(body.projects), body.revision],
        ),
      )
    }
    if (p.endsWith('/doit_leads')) {
      if (!body)
        return result(
          await pg('select data from public.doit_leads where owner=$1 and id=$2', [
            param('owner'),
            param('id'),
          ]),
        )
      return result(
        await pg(
          'insert into public.doit_leads(owner,id,data) values ($1,$2,$3) on conflict do nothing returning id',
          [body.owner, body.id, JSON.stringify(body.data)],
        ),
      )
    }
    throw Error('Unexpected request')
  } catch (e) {
    if (e.code === '23505') return Response.json({}, { status: 409 })
    failures.push(e.message)
    throw e
  }
}
async function request(action, payload = {}, opts = {}) {
  const hook = opts.hook
  const r = await handle(
    new Request(url + (hook ? '/shop/store' : ''), {
      method: opts.method || 'POST',
      headers: {
        Origin: opts.origin ?? origin,
        'content-type': 'application/json',
        ...(hook ? { 'x-telegram-bot-api-secret-token': opts.secret || bot.secret } : {}),
      },
      body: opts.method
        ? undefined
        : JSON.stringify(hook ? payload : { initData: opts.auth ?? data(opts.id), action, payload }),
    }),
    (k) => vars[k],
    fake,
  )
  assert.equal(r.status, opts.expect || 200, action + ' ' + r.status + ' ' + failures.join(','))
  if (r.status !== 204) return r.json()
}
const project = {
  id: bot.project,
  name: 'Кафе',
  welcome: 'Здравствуйте!',
  tone: 'Краткий',
  items: [
    {
      id: 'item_123456',
      name: 'Кофе',
      photo: '',
      description: 'Эспрессо',
      category: 'Напитки',
      cents: 20000,
      available: true,
    },
  ],
  orders: [],
}
try {
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;')
  const sql = fs.readFileSync('supabase/migrations/202612280001_doit.sql', 'utf8')
  await db.exec(sql)
  await db.exec(sql)
  await db.exec('set role anon')
  await assert.rejects(pg('select * from public.doit_workspaces'), (e) => e.code === '42501')
  await db.exec('set role authenticated')
  await assert.rejects(pg('select * from public.doit_leads'), (e) => e.code === '42501')
  await assert.rejects(pg("select public.doit_allow('x',1)"), (e) => e.code === '42501')
  await db.exec('set role service_role')
  pass('Миграция PostgreSQL дважды, запрет прямого доступа для anon и authenticated')
  await request('load', {}, { method: 'OPTIONS', expect: 204 })
  await request('load', {}, { origin: 'https://other.test', expect: 403 })
  await request('load', {}, { auth: '', expect: 401 })
  await request('load', {}, { auth: data(123, 10), expect: 401 })
  await request('load', {}, { auth: data().replace('test', 'other'), expect: 401 })
  await request('load', {}, { auth: data() + '&user=100', expect: 401 })
  await request('admin', {}, { expect: 400 })
  pass('Origin, тестовая подпись Telegram, срок, повторяющиеся поля и список действий')
  assert.equal((await request('whoami')).owner, '123')
  assert.equal((await request('save', { revision: 0, projects: [project], owner: 44 })).revision, 1)
  assert.equal((await request('load')).owner, '123')
  assert.deepEqual((await request('load')).connected, [project.id])
  assert.deepEqual((await request('load', { owner: '123' }, { id: 44 })).projects, [])
  await request('save', { revision: 1, projects: [project] }, { id: 44, expect: 409 })
  await request('save', { revision: 0, projects: [] }, { expect: 409 })
  await request('save', { revision: 1, projects: [project, project] }, { expect: 400 })
  await request('save', { revision: 1, projects: [{ ...project, admin: true }] }, { expect: 400 })
  await request(
    'save',
    { revision: 1, projects: [{ ...project, items: [{ ...project.items[0], cents: -92 }] }] },
    { expect: 400 },
  )
  pass('Владелец из подписи, разделение данных, проверка цен и конфликт версий')
  const lead = {
    name: 'Маша',
    contact: '@shop',
    id: 'lead_123456',
    task: 'Создать бота',
    consent: true,
    tariff: 'Пока не знаю',
  }
  await request('lead', { ...lead, consent: false }, { expect: 400 })
  await request('lead', lead)
  await request('lead', lead)
  await request('lead', { ...lead, name: 'Ирина' }, { expect: 409 })
  assert.equal((await pg('select * from public.doit_leads')).length, 1)
  pass('Согласие и повторная отправка заявки без дублей')
  for (let n = 0; n < 12; n++) assert.equal((await request('chat', { text: 'Тест' })).answer, 'Принято')
  await request('chat', { text: 'Тест' }, { expect: 429 })
  await request('chat', { text: 'x'.repeat(20001) }, { id: 8, expect: 400 })
  pass('Контракт ИИ, предел длины и ограничение запросов в PostgreSQL')
  const msg = {
    message_id: 981,
    chat: { type: 'private', id: 900 },
    from: { id: 900, username: 'testname' },
    text: '/start',
  }
  const cb = (data) => ({ callback_query: { id: 'query', from: msg.from, message: msg, data } })
  await request('hook', { message: msg }, { hook: true, secret: 'wrong', expect: 403 })
  assert.equal(calls.length, 0)
  await request('hook', { message: msg }, { hook: true })
  const item = calls.at(-1).body.reply_markup.inline_keyboard[0][0]
  assert.match(item.text, /Кофе/)
  await request('hook', cb(item.callback_data), { hook: true })
  const order = calls.at(-1).body.reply_markup.inline_keyboard[0][0]
  assert.equal(order.callback_data, 'order:1:0')
  await request('hook', cb(order.callback_data), { hook: true })
  await request('hook', cb(order.callback_data), { hook: true })
  assert.match(calls.at(-1).body.text, /уже принята/)
  const snapshot = await request('load')
  assert.equal(snapshot.projects[0].orders.length, 1)
  assert.equal(snapshot.revision, 2)
  assert.equal(snapshot.projects[0].orders[0].cents, 20000)
  await request('save', { revision: 1, projects: [project] }, { expect: 409 })
  await request('hook', cb(item.callback_data), { hook: true })
  assert.match(calls.at(-1).body.text, /изменился/)
  pass('Бот-витрина с заменой Telegram API, отказ при неверном секрете, заказ, повтор и устаревшая цена')
  assert.deepEqual(failures, [])
  fs.writeFileSync(
    'Проверки/server.json',
    JSON.stringify({ engine: 'PGlite', network: 'mock', results }, null, 2),
  )
} finally {
  await db.close()
}
