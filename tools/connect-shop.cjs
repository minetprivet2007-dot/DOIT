// Выполняется только владельцем отдельного тестового бота-витрины.
// Node 22+ · node --env-file=.env.shop tools/connect-shop.cjs <alias>
const { createInterface } = require('node:readline/promises')
async function main() {
  const alias = process.argv[2]
  const list = JSON.parse(process.env.DOIT_SHOPS || '[]')
  const entry = list.find((x) => x.alias === alias)
  const base = process.env.DOIT_CORE_URL?.replace(/\/$/, '')
  if (
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/doit-core$/.test(base || '') ||
    !entry ||
    !/^[a-z0-9_]{2,20}$/.test(alias) ||
    !/^[a-zA-Z0-9_-]{32,128}$/.test(entry.secret || '') ||
    !/^\d+:[a-zA-Z0-9_-]+$/.test(entry.token || '') ||
    entry.token === process.env.DOIT_BOT_TOKEN
  ) {
    console.log('Проверь alias, адрес, отдельный токен витрины и секрет в локальной конфигурации.')
    process.exitCode = 1
    return
  }
  async function telegram(method, body = {}) {
    const res = await fetch('https://api.telegram.org/bot' + entry.token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) throw Error()
    const data = await res.json()
    if (!data.ok) throw Error()
    return data.result
  }
  const me = await telegram('getMe')
  const target = base + '/shop/' + alias
  const before = await telegram('getWebhookInfo')
  if (before.url && before.url !== target) {
    console.log('У @' + me.username + ' уже есть другой обработчик. Подключение остановлено без изменений.')
    process.exitCode = 1
    return
  }
  const cli = createInterface({ input: process.stdin, output: process.stdout })
  let name
  try {
    name = await cli.question(
      'Витрина @' +
        me.username +
        ' → ' +
        target +
        '\nТолько для отдельного бота без polling. Для подключения введи его @username или нажми Enter для отмены. ',
    )
  } finally {
    cli.close()
  }
  if (name.trim() !== '@' + me.username) {
    console.log('Действие отменено.')
    return
  }
  if (
    !(await telegram('setWebhook', {
      url: target,
      secret_token: entry.secret,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false,
    }))
  )
    throw Error()
  if ((await telegram('getWebhookInfo')).url !== target) throw Error()
  console.log('Адрес витрины установлен. Проверь /start и пробную заявку в Telegram.')
}
main().catch(() => {
  console.error('Не удалось подтвердить подключение. Проверь сеть, данные и состояние вебхука бота.')
  process.exitCode = 1
})
