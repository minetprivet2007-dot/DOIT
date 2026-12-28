// Отдельный бот-витрина. Секрет вебхука проверен в core.mjs.
// Только личные чаты, без платежей. Цены и состав берутся из проекта владельца.
export async function shop(event, config, db, fetcher) {
  const cb = event?.callback_query,
    msg = cb?.message || event?.message,
    who = cb?.from || msg?.from
  if (msg?.chat?.type !== 'private' || !Number.isSafeInteger(who?.id) || who.id !== msg.chat.id || who.is_bot)
    return
  const { alias, token, owner, project } = config
  const chat_id = who.id
  const call = async (method, body) => {
    const response = await fetcher('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    })
    if (response.status === 403) return
    if (!response.ok || !(await response.json()).ok) throw Error('delivery')
  }
  const send = (text, rows = []) =>
    call('sendMessage', {
      chat_id,
      text,
      link_preview_options: { is_disabled: true },
      ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}),
    })
  if (cb) await call('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {})
  try {
    await db.allow('shop.' + alias + '.' + chat_id, 18)
  } catch (e) {
    if (e.status === 429) return
    throw e
  }
  const { projects, revision } = await db.load(owner)
  const p = projects.find((v) => v.id === project)
  if (!p) return send('Каталог пока недоступен.')
  const money = (i) => (i.cents / 100).toLocaleString('ru-RU') + ' ₽'
  const key = (text, callback_data) => ({ text, callback_data })
  const home = key('К каталогу', 'list:0')
  const query = cb?.data || ''
  const match = /^(item|order):(\d{1,10}):(\d{1,3})$/.exec(query)
  if (match) {
    const n = +match[3],
      item = p.items[n]
    const orderId = alias + '_' + chat_id + '_' + msg.message_id
    if (match[1] === 'order' && p.orders.some((o) => o.id === orderId))
      return send('Эта заявка уже принята.', [[home]])
    if (+match[2] !== revision || !item?.available)
      return send('Каталог изменился. Проверь актуальную цену.', [[home]])
    if (match[1] === 'item') {
      return send(
        [
          item.name,
          money(item),
          item.category,
          item.description,
          'Подтверждая заявку, ты передаёшь продавцу свой Telegram ID и имя пользователя для связи. Оплаты нет.',
        ]
          .filter(Boolean)
          .join('\n\n'),
        [[key('Заказать 1 шт. за ' + money(item), 'order:' + revision + ':' + n)], [home]],
      )
    }
    if (p.orders.length >= 400) return send('Приём заказов временно приостановлен.')
    p.orders.unshift({
      id: orderId,
      item: item.id,
      title: item.name,
      cents: item.cents,
      quantity: 1,
      customer: (who.username ? '@' + who.username + ' · ' : '') + chat_id,
      time: Date.now(),
      status: 'Новый',
    })
    try {
      await db.save(owner, revision, projects)
    } catch (e) {
      if (e.status === 409) return send('Каталог обновился. Открой его заново.', [[home]])
      if (e.status === 400) return send('Владелец временно не может принимать новые заявки.')
      throw e
    }
    return send('Заявка на «' + item.name + '» принята. Оплаты не было.', [[home]])
  }
  const available = p.items.map((item, n) => ({ item, n })).filter((v) => v.item.available)
  const start = Math.min(Math.max(0, available.length - 1), Number(/^list:(\d{1,3})$/.exec(query)?.[1] || 0))
  const rows = available
    .slice(start, start + 6)
    .map(({ item, n }) => [key(item.name.slice(0, 42) + ' · ' + money(item), 'item:' + revision + ':' + n)])
  const nav = []
  if (start) nav.push(key('← Назад', 'list:' + Math.max(0, start - 6)))
  if (start + 6 < available.length) nav.push(key('Дальше →', 'list:' + (start + 6)))
  if (nav.length) rows.push(nav)
  const style = { Дружелюбный: 'Что тебе показать?', Деловой: 'Выберите товар или услугу.', Краткий: 'Каталог' }
  return send(
    [p.name, p.welcome, available.length ? style[p.tone] : 'Сейчас нет товаров в наличии.']
      .filter(Boolean)
      .join('\n\n'),
    rows,
  )
}
