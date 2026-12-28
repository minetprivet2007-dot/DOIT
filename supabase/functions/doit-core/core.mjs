core/core.mjs ==========
import { validLead, validProjects, validId } from './schema.mjs'
import { shop } from './shop.mjs'
const utf = new TextEncoder()
function reject(status = 400) {
  throw Object.assign(new Error('rejected'), { status })
}
const bytes = (s) => utf.encode(s)
async function hmacKey(raw, usage) {
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, [usage])
}
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
export async function identity(raw, token, now = Math.floor(Date.now() / 1000)) {
  if (!token) reject(503)
  if (typeof raw !== 'string' || raw.length > 16384) reject(401)
  const data = new URLSearchParams(raw),
    hash = data.get('hash')
  if (!/^[a-f0-9]{64}$/i.test(hash || '') || new Set(data.keys()).size !== data.size) reject(401)
  data.delete('hash')
  data.sort()
  const check = Array.from(data, ([k, v]) => k + '=' + v).join('\n')
  const key = await crypto.subtle.sign('HMAC', await hmacKey(bytes('WebAppData'), 'sign'), bytes(token))
  if (
    !(await crypto.subtle.verify(
      'HMAC',
      await hmacKey(key, 'verify'),
      Uint8Array.from(hash.match(/../g), (v) => parseInt(v, 16)),
      bytes(check),
    ))
  )
    reject(401)
  const time = Number(data.get('auth_date'))
  if (!Number.isInteger(time) || now - time > 3600 || time > now + 60) reject(401)
  let id
  try {
    id = JSON.parse(data.get('user')).id
  } catch {
    reject(401)
  }
  if (!Number.isSafeInteger(id) || id < 1) reject(401)
  return String(id)
}
async function boundedJSON(req, max) {
  if (Number(req.headers.get('content-length')) > max) reject(413)
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) reject(415)
  const reader = req.body?.getReader()
  if (!reader) reject()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let raw = '',
    size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > max) {
        await reader.cancel()
        reject(413)
      }
      raw += decoder.decode(value, { stream: true })
    }
    return JSON.parse(raw + decoder.decode())
  } catch (e) {
    reject(e.status || 400)
  }
}
export function store(env, fetcher) {
  const url = env('SUPABASE_URL'),
    key = env('SUPABASE_SERVICE_ROLE_KEY') || env('DOIT_SERVICE_KEY')
  async function db(path, method = 'GET', value, prefer = 'return=representation') {
    if (!url?.startsWith('https://') || !key) reject(503)
    const headers = { 'Content-Type': 'application/json', apikey: key, Prefer: prefer }
    if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key
    const r = await fetcher(url + '/rest/v1/' + path, {
      method,
      headers,
      body: JSON.stringify(value),
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    if (!r.ok) reject(r.status === 409 ? 409 : 502)
    return r.json()
  }
  return {
    async allow(bucket, limit) {
      if ((await db('rpc/doit_allow', 'POST', { p_bucket: bucket, p_limit: limit })) !== true) reject(429)
    },
    async load(owner) {
      const rows = await db('doit_workspaces?select=projects,revision&owner=eq.' + owner)
      return rows[0] || { projects: [], revision: 0 }
    },
    async save(owner, revision, projects) {
      if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647 || !validProjects(projects))
        reject()
      const row = { owner, projects, revision: revision + 1, modified: new Date().toISOString() }
      const rows =
        revision === 0
          ? await db('doit_workspaces?select=revision', 'POST', row)
          : await db(
              'doit_workspaces?select=revision&owner=eq.' + owner + '&revision=eq.' + revision,
              'PATCH',
              row,
            )
      if (rows.length !== 1) reject(409)
      return rows[0]
    },
    async lead(owner, data) {
      if (!validLead(data)) reject()
      const result = await db(
        'doit_leads?on_conflict=owner,id&select=id',
        'POST',
        { owner, id: data.id, data },
        'resolution=ignore-duplicates,return=representation',
      )
      if (!result.length) {
        const old = await db('doit_leads?select=data&owner=eq.' + owner + '&id=eq.' + data.id)
        if (!old[0] || !Object.keys(data).every((k) => old[0].data[k] === data[k])) reject(409)
      }
      return { id: data.id }
    },
  }
}
function shopsFor(env) {
  const list = JSON.parse(env('DOIT_SHOPS') || '[]')
  if (
    !Array.isArray(list) ||
    list.some(
      (x) =>
        !x ||
        !validId(x.project) ||
        !/^[1-9]\d{0,17}$/.test(x.owner) ||
        typeof x.owner !== 'string' ||
        !/^[a-z0-9_]{2,20}$/.test(x.alias) ||
        typeof x.token !== 'string' ||
        !x.token ||
        x.token === env('DOIT_BOT_TOKEN') ||
        !/^[a-zA-Z0-9_-]{32,128}$/.test(x.secret),
    ) ||
    ['secret', 'token', 'alias'].some((k) => new Set(list.map((x) => x[k])).size !== list.length)
  )
    reject(503)
  return list
}
export async function handle(req, env, fetcher = fetch) {
  const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', Vary: 'Origin' }
  const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers })
  try {
    const path = new URL(req.url).pathname.replace(/\/$/, '')
    const hook = path.match(/\/shop\/([a-z0-9_]{2,20})$/)
    const db = store(env, fetcher)
    if (hook) {
      const item = shopsFor(env).find((x) => x.alias === hook[1])
      if (!item || req.method !== 'POST' || req.headers.get('x-telegram-bot-api-secret-token') !== item.secret)
        reject(403)
      await shop(await boundedJSON(req, 65536), item, db, fetcher)
      return reply({ ok: true })
    }
    const origin = req.headers.get('origin')
    if (
      !origin ||
      !origin.startsWith('https://') ||
      !(env('DOIT_ORIGINS') || '')
        .split(',')
        .map((s) => s.trim())
        .includes(origin)
    )
      reject(403)
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Methods'] = 'POST,OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'content-type'
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (req.method !== 'POST') reject(405)
    const body = await boundedJSON(req, 1550000)
    const owner = await identity(body?.initData, env('DOIT_BOT_TOKEN'))
    const { action, payload } = body
    if (action === 'whoami') return reply({ owner })
    const limits = { chat: 12, lead: 4, save: 30, load: 40 }
    if (typeof action !== 'string' || !Object.hasOwn(limits, action) || !payload || typeof payload !== 'object')
      reject()
    await db.allow(owner + '.' + action, limits[action])
    if (action === 'load') {
      const data = await db.load(owner)
      return reply({
        ...data,
        owner,
        connected: shopsFor(env)
          .filter((x) => x.owner === owner)
          .map((x) => x.project),
      })
    }
    if (action === 'save') return reply(await db.save(owner, payload.revision, payload.projects))
    if (action === 'lead') return reply(await db.lead(owner, payload))
    const url = env('DOIT_AI_URL'),
      key = env('DOIT_AI_KEY'),
      text = payload.text
    if (!url?.startsWith('https://')) reject(503)
    if (typeof text !== 'string' || !text.trim() || text.length > 20000) reject()
    const upstream = { 'Content-Type': 'application/json' }
    if (key) upstream.Authorization = 'Bearer ' + key
    const result = await fetcher(url, {
      method: 'POST',
      headers: upstream,
      body: JSON.stringify({ tool: 'write', text }),
      redirect: 'error',
      signal: AbortSignal.timeout(32000),
    })
    if (!result.ok) reject(result.status === 429 ? 429 : 502)
    const { answer } = await result.json()
    if (typeof answer !== 'string' || !answer.trim() || answer.length > 100000) reject(502)
    return reply({ answer })
  } catch (e) {
    const status = [400, 401, 403, 405, 409, 413, 415, 429, 502, 503].includes(e?.status) ? e.status : 502
    return reply({ error: 'DOIT_' + status }, status)
  }
}
