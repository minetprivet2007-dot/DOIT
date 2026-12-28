let projects = [],
  activeId = '',
  revision = 0,
  connected = [],
  working = false,
  loaded = false
const workspace = () => $('businessPanelContent')
const currentProject = () => projects.find((p) => p.id === activeId)
const uid = () => globalThis.crypto?.randomUUID?.() || makeId()
const money = (n) => (n / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽'
const statusWork = () =>
  ($('workStatus').textContent = cfg.coreUrl
    ? loaded
      ? 'Данные с сервера · ' + projects.length + ' проектов'
      : 'Сервер ещё не подключён к сеансу'
    : 'Проекты и заказы сохраняются только в этом браузере.')
function getLocalProjects() {
  const data = load('projects', [])
  if (!validProjects(data)) {
    blockedStores.add(key('projects'))
    throw Error('Неизвестный формат. Данные не перезаписаны.')
  }
  return data
}
async function loadWork() {
  if (working) return
  working = true
  try {
    if (cfg.coreUrl) {
      const r = await cloud('load')
      if (!validProjects(r.projects) || !Number.isSafeInteger(r.revision) || !Array.isArray(r.connected))
        throw Error('Проверь ответ сервера.')
      projects = r.projects
      revision = r.revision
      connected = r.connected
      profileServer = r.owner
    } else projects = getLocalProjects()
    if (!currentProject()) activeId = projects[0]?.id || ''
    loaded = true
  } catch (e) {
    loaded = false
    note(e.message)
  } finally {
    working = false
    statusWork()
  }
}
async function commit(next) {
  if (working || !loaded) return false
  if (!validProjects(next)) {
    note('Проверь данные и объём каталога. До 1,5 МБ на все проекты.')
    return false
  }
  working = true
  try {
    if (cfg.coreUrl) {
      const r = await cloud('save', { revision, projects: next })
      if (r.revision !== revision + 1) throw Error('Сохранение не подтверждено. Обнови проекты.')
      revision = r.revision
    } else {
      if (JSON.stringify(getLocalProjects()) !== JSON.stringify(projects))
        throw Error('Проекты изменились в другом окне. Обнови список.')
      if (!save('projects', next)) return false
    }
    projects = next
    statusWork()
    return true
  } catch (e) {
    note(e.message)
    return false
  } finally {
    working = false
  }
}
function field(parent, title, id, initial = '', opts = {}) {
  const label = el('label', title, 'field')
  const input = el(opts.values ? 'select' : opts.multi ? 'textarea' : 'input')
  input.id = id
  if (opts.values) for (const v of opts.values) input.add(new Option(v.label ?? v, v.id ?? v))
  else if (opts.file) {
    input.type = 'file'
    input.accept = 'image/jpeg,image/png,image/webp'
  } else {
    input.maxLength = opts.max || 100
    if (opts.placeholder) input.placeholder = opts.placeholder
  }
  if (opts.mode) input.inputMode = opts.mode
  if (!opts.file) input.value = initial
  input.required = !!opts.required
  label.append(input)
  parent.append(label)
  return input
}
function formBox(root, btn, saveHandler) {
  const f = el('form', '', 'business-form board')
  root.append(f)
  const submit = el('button', btn, 'business-primary')
  submit.type = 'submit'
  f.onsubmit = async (e) => {
    e.preventDefault()
    if (submit.disabled || working) return
    submit.disabled = true
    try {
      await saveHandler()
    } catch (e) {
      note(e.message)
    } finally {
      submit.disabled = false
    }
  }
  return { f, submit }
}
function panelCard(root, title, details = '') {
  const section = el('div', '', 'business-panel-card board')
  section.append(el('h3', title))
  if (details) section.append(el('p', details))
  root.append(section)
  return section
}
function heading(root, title) {
  const h = el('div', '', 'page-heading')
  h.append(el('div', 'DOIT BUSINESS', 'eyebrow'), el('h2', title))
  root.append(h)
}
function projectForm(root, target = null) {
  const { f, submit } = formBox(root, target ? 'Сохранить настройки' : 'Создать проект', async () => {
    if (!name.value.trim()) return note('Введи название.')
    if (target && connected.includes(target.id) && !confirm('Обновить настройки подключённого бота?')) return
    const p = {
      ...(target || { id: uid(), items: [], orders: [] }),
      name: name.value.trim(),
      welcome: welcome.value.trim(),
      tone: tone.value,
    }
    if (await commit(target ? projects.map((v) => (v === target ? p : v)) : [...projects, p])) {
      activeId = p.id
      openBusinessPanel('bots')
    }
  })
  const name = field(f, 'Название', 'projName', target?.name || '', {
    required: true,
    max: 70,
    placeholder: 'Например, Кофейня',
  })
  const welcome = field(f, 'Приветствие бота', 'projWelcome', target?.welcome ?? 'Добро пожаловать!', {
    multi: true,
    max: 400,
  })
  const tone = field(f, 'Стиль общения', 'projTone', target?.tone || tonesBiz[0], { values: tonesBiz })
  f.append(submit)
  if (target) f.append(action('Отмена', () => openBusinessPanel('bots')))
}
function projectList(root, p) {
  if (p) {
    const card = panelCard(
      root,
      p.name,
      connected.includes(p.id)
        ? 'Бот настроен на сервере. Изменения каталога видны при новом запросе.'
        : 'Бот Telegram пока не подключён.',
    )
    card.append(
      el('p', p.welcome + ' · ' + p.tone),
      el('p', p.items.length + ' позиций · ' + p.orders.length + ' заказов'),
    )
    card.append(
      action('Открыть каталог', () => openBusinessPanel('catalog'), 'business-primary'),
      action('Изменить настройки', () => {
        root.replaceChildren()
        heading(root, 'Настройки')
        projectForm(root, p)
      }),
      action('Скопировать ID проекта', () => copyText(p.id)),
    )
    if (profileServer) card.append(action('Скопировать ID владельца', () => copyText(profileServer)))
  }
  if (projects.length < 20) {
    const box = el('details', '', 'addProject')
    box.open = !p
    box.append(el('summary', p ? '+ Ещё один проект' : 'Первый проект'))
    root.append(box)
    projectForm(box)
  }
  root.append(
    action('Обновить проекты', async () => {
      await loadWork()
      openBusinessPanel('bots')
    }),
    action('Экспорт в JSON', () => downloadJSON(projects, 'doit-projects.json')),
  )
  if (cfg.coreUrl && projects.length === 0)
    root.append(
      action('Перенести проекты из браузера', async () => {
        try {
          const data = getLocalProjects()
          if (!data.length) return note('Местных проектов нет.')
          if (confirm('Скопировать все местные проекты и заказы на сервер?') && (await commit(data))) {
            activeId = data[0].id
            openBusinessPanel('bots')
          }
        } catch (e) {
          note(e.message)
        }
      }),
    )
}
async function compress(file) {
  if (!file || !['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > 5242880)
    throw Error('Выбери фото JPG, PNG или WebP до 5 МБ.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const c = el('canvas'),
      s = Math.min(1, 420 / Math.max(image.naturalWidth, image.naturalHeight))
    c.width = Math.max(1, Math.round(image.naturalWidth * s))
    c.height = Math.max(1, Math.round(image.naturalHeight * s))
    const ctx = c.getContext('2d')
    ctx.drawImage(image, 0, 0, c.width, c.height)
    for (const q of [0.8, 0.6, 0.4]) {
      const data = c.toDataURL('image/jpeg', q)
      if (data.length <= 90000) return data
    }
  } catch {
  } finally {
    URL.revokeObjectURL(url)
  }
  throw Error('Не удалось подготовить фото. Выбери изображение поменьше.')
}
function price(s) {
  s = String(s).trim().replace(',', '.')
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s) || !priceOK(Math.round(+s * 100)))
    throw Error('Введи цену от 0 до 100 000 000 ₽ с точностью до копейки.')
  return Math.round(+s * 100)
}
function editItem(p, item = null, proposal = null) {
  const root = workspace()
  root.replaceChildren()
  heading(root, proposal ? 'Проверь предложение' : item ? 'Карточка товара' : 'Новый товар')
  const start = proposal || item || {}
  const { f, submit } = formBox(root, 'Проверить и сохранить', async () => {
    if (!name.value.trim()) return note('Введи название.')
    const next = {
      id: item?.id || uid(),
      name: name.value.trim(),
      category: category.value.trim(),
      description: description.value.trim(),
      cents: price(cost.value),
      available: stock.value === 'В наличии',
      photo: photo.files[0] ? await compress(photo.files[0]) : remove?.checked ? '' : item?.photo || '',
    }
    if (!root.contains(f) || currentProject() !== p) return
    if (
      !confirm(
        'Сохранить «' +
          next.name +
          '» в проекте «' +
          p.name +
          '» за ' +
          money(next.cents) +
          '? ' +
          stock.value +
          '.' +
          (connected.includes(p.id) ? ' Изменение увидят клиенты.' : ''),
      )
    )
      return
    const items = item ? p.items.map((v) => (v === item ? next : v)) : [...p.items, next]
    if (await patchProject(p, { items })) openBusinessPanel('catalog')
  })
  const name = field(f, 'Название', 'itemName', start.name || '', { required: true })
  const cost = field(f, 'Цена в рублях', 'itemCost', start.cents == null ? '' : String(start.cents / 100), {
    mode: 'decimal',
    required: true,
  })
  const category = field(f, 'Категория', 'itemCat', start.category || '', { max: 60 })
  const description = field(f, 'Описание', 'itemDesc', start.description || '', { max: 700, multi: true })
  const stock = field(f, 'Наличие', 'itemStock', start.available === false ? 'Нет в наличии' : 'В наличии', {
    values: ['В наличии', 'Нет в наличии'],
  })
  const photo = field(f, 'Фото до 5 МБ', 'itemPhoto', '', { file: true })
  const preview = el('img', '', 'thumb')
  preview.hidden = !item?.photo
  if (item?.photo) preview.src = item.photo
  preview.alt = 'Фото товара'
  f.append(preview)
  let remove
  if (item?.photo) {
    const row = el('label', 'Убрать фото', 'rowCheck')
    remove = el('input')
    remove.type = 'checkbox'
    row.prepend(remove)
    f.append(row)
  }
  photo.onchange = async () => {
    if (!photo.files[0]) {
      preview.hidden = !item?.photo
      if (item?.photo) preview.src = item.photo
      return
    }
    try {
      if (photo.files[0]) {
        preview.src = await compress(photo.files[0])
        preview.hidden = false
        if (remove) remove.checked = false
      }
    } catch (e) {
      photo.value = ''
      preview.hidden = !item?.photo
      if (item?.photo) preview.src = item.photo
      note(e.message)
    }
  }
  f.append(
    submit,
    action('Отмена', () => openBusinessPanel('catalog')),
  )
  window.scrollTo(0, 0)
}
async function patchProject(p, changes) {
  if (p !== currentProject()) {
    note('Обнови проект перед сохранением.')
    return false
  }
  return commit(projects.map((v) => (v === p ? { ...p, ...changes } : v)))
}
function catalog(root, p) {
  if (p.items.length < 200)
    root.append(action('+ Добавить товар или услугу', () => editItem(p), 'business-primary'))
  if (!p.items.length) root.append(el('p', 'Каталог пуст. Добавь первую позицию.', 'subtle'))
  for (const i of p.items) {
    const card = panelCard(root, i.name, money(i.cents) + ' · ' + (i.available ? 'В наличии' : 'Нет в наличии'))
    if (i.photo) {
      const img = el('img', '', 'thumb')
      img.src = i.photo
      img.alt = i.name
      img.loading = 'lazy'
      card.prepend(img)
    }
    if (i.category || i.description)
      card.append(el('p', [i.category, i.description].filter(Boolean).join(' · ')))
    card.append(
      action('Изменить', () => editItem(p, i)),
      action(
        'Удалить',
        async () => {
          if (
            confirm('Удалить «' + i.name + '» из каталога? Оформленные заказы сохранятся.') &&
            (await patchProject(p, { items: p.items.filter((v) => v !== i) }))
          )
            openBusinessPanel('catalog')
        },
        'doclink danger',
      ),
    )
  }
}
function orders(root, p) {
  const available = p.items.filter((i) => i.available)
  if (available.length && p.orders.length < 400) {
    const { f, submit } = formBox(root, 'Записать заказ', async () => {
      const i = available.find((i) => i.id === choice.value)
      if (!i || !who.value.trim() || !/^[1-9]\d{0,2}$/.test(qty.value))
        return note('Укажи клиента и количество от 1 до 999.')
      if (!confirm('Записать заказ на ' + money(i.cents * +qty.value) + '?')) return
      const o = {
        id: uid(),
        item: i.id,
        title: i.name,
        cents: i.cents,
        quantity: +qty.value,
        customer: who.value.trim(),
        time: Date.now(),
        status: statuses[0],
      }
      if (await patchProject(p, { orders: [o, ...p.orders] })) openBusinessPanel('orders')
    })
    const choice = field(f, 'Товар или услуга', 'orderItem', available[0].id, {
      values: available.map((i) => ({ id: i.id, label: i.name + ' · ' + money(i.cents) })),
    })
    const qty = field(f, 'Количество', 'orderQty', '1', { mode: 'numeric', required: true, max: 3 })
    const who = field(f, 'Клиент или номер заказа', 'orderCustomer', '', { required: true })
    f.append(submit)
  } else
    root.append(
      el('p', available.length ? 'Достигнут предел заказов.' : 'Сначала добавь товар в наличии.', 'subtle'),
    )
  for (const o of p.orders) {
    const card = panelCard(
      root,
      o.title + ' × ' + o.quantity,
      money(o.cents * o.quantity) + ' · ' + o.customer + ' · ' + new Date(o.time).toLocaleDateString('ru-RU'),
    )
    const select = field(card, 'Состояние заказа', 'order-' + o.id, o.status, { values: statuses })
    select.onchange = async () => {
      const status = select.value
      select.disabled = true
      if (
        confirm('Сменить статус на «' + status + '»?') &&
        (await patchProject(p, { orders: p.orders.map((v) => (v === o ? { ...v, status } : v)) }))
      )
        openBusinessPanel('orders')
      else {
        select.value = o.status
        select.disabled = false
      }
    }
  }
}
function stats(root, p) {
  const total = p.orders
    .filter((o) => o.status === statuses[2])
    .reduce((sum, o) => sum + BigInt(o.cents) * BigInt(o.quantity), 0n)
  const amount = (total / 100n).toLocaleString('ru-RU') + ',' + String(total % 100n).padStart(2, '0') + ' ₽'
  panelCard(root, amount, 'Сумма выполненных заказов. Оплаты не отслеживаются.')
  panelCard(root, p.items.filter((i) => i.available).length + ' из ' + p.items.length, 'В наличии')
  for (const s of statuses) panelCard(root, String(p.orders.filter((o) => o.status === s).length), s)
}
function businessAI(root, p) {
  const { f, submit } = formBox(root, 'Подготовить изменения', async () => {
    if (!fieldText.value.trim()) return note('Введи задачу для ИИ.')
    const title = submit.textContent
    submit.textContent = 'Готовлю предложение…'
    const context = p.items.map((i, n) => [n, i.name, i.cents, i.available])
    const prompt =
      'Ты помощник каталога. Верни только один JSON без Markdown. Для создания {"op":"add","name":"товар","price":150}. Для смены цены {"op":"price","index":0,"price":50}. Для наличия {"op":"stock","index":0,"available":false}. Цена в ответе в рублях. Если запрос не подходит или неоднозначен, верни {}. Данные [index,название,цена в копейках,наличие] — ' +
      JSON.stringify(context) +
      '\nКоманда ' +
      fieldText.value
    try {
      if (prompt.length > 20000)
        throw Error('Каталог слишком большой для запроса. Используй ручное редактирование.')
      const raw = await ask(prompt)
      if (!root.contains(f) || currentProject() !== p || page !== 'business') return
      let a
      try {
        a = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/gi, ''))
      } catch {}
      if (a?.op === 'add' && exact(a, 'op name price') && str(a.name, 100, 1) && p.items.length < 200)
        return editItem(p, null, { name: a.name, cents: price(a.price) })
      const i = Number.isInteger(a?.index) ? p.items[a.index] : null
      if (i && a.op === 'price' && exact(a, 'op index price'))
        return editItem(p, i, { ...i, cents: price(a.price) })
      if (i && a.op === 'stock' && exact(a, 'op index available') && typeof a.available === 'boolean')
        return editItem(p, i, { ...i, available: a.available })
      note('Нет подходящего предложения. Уточни команду или измени каталог вручную.')
    } finally {
      submit.textContent = title
    }
  })
  const fieldText = field(f, 'Что изменить в каталоге?', 'bizPrompt', '', {
    multi: true,
    max: 600,
    required: true,
    placeholder: 'Добавь латте за 250 рублей',
  })
  f.append(
    el(
      'p',
      'ИИ получит команду, названия, цены и наличие. Проверь предложенную карточку. Изменения сохранятся только после подтверждения.',
      'subtle',
    ),
    submit,
  )
}
let profileServer = ''
async function openBusinessPanel(name) {
  const root = workspace()
  if (working) return note('Дождись завершения операции.')
  $('businessMain').style.display = 'none'
  $('businessOrder').style.display = 'none'
  $('businessPanel').style.display = 'block'
  root.replaceChildren()
  window.scrollTo(0, 0)
  syncAppViewport()
  if (['create', 'subscription', 'checkout', 'terms'].includes(name)) {
    root.innerHTML = standardPanel(name)
    return
  }
  const titles = {
    bots: 'Мои проекты',
    catalog: 'Каталог',
    orders: 'Заказы',
    stats: 'Статистика',
    ai: 'AI-управление',
  }
  if (!Object.hasOwn(titles, name)) return closeBusinessPanel()
  heading(root, titles[name])
  if (!loaded) {
    const msg = el('p', 'Загружаю проекты…', 'subtle')
    root.append(msg)
    await loadWork()
    if (!root.contains(msg)) return
    msg.remove()
    if (!loaded) {
      root.append(action('Повторить подключение', () => openBusinessPanel(name)))
      return
    }
  }
  if (cfg.coreUrl && ['orders', 'stats', 'catalog'].includes(name)) {
    root.append(
      action('Обновить с сервера', async () => {
        if (!working) {
          loaded = false
          openBusinessPanel(name)
        }
      }),
    )
  }
  const p = currentProject()
  if (!p && name !== 'bots') {
    root.append(action('Сначала создай проект', () => openBusinessPanel('bots'), 'business-primary'))
    return
  }
  if (p) {
    const select = field(root, 'Проект', 'projectChooser', p.id, {
      values: projects.map((v) => ({ id: v.id, label: v.name })),
    })
    select.onchange = () => {
      if (working) {
        select.value = activeId
        return
      }
      activeId = select.value
      openBusinessPanel(name)
    }
  }
  ;({ bots: projectList, catalog, orders, stats, ai: businessAI })[name](root, p)
}
let draftLead = null
function submitBusinessForm(e) {
  e.preventDefault()
  const lead = {
    id: uid(),
    name: $('businessName').value.trim(),
    contact: $('businessContact').value.trim(),
    task: $('businessTask').value.trim(),
    consent: $('leadConsent').checked,
    tariff: $('businessTariff').value,
  }
  if (!validLead(lead)) return note('Проверь имя, контакт, тариф, описание и согласие.')
  draftLead = lead
  businessLeadText = ['Заявка DOIT', lead.name, lead.contact, lead.tariff, lead.task].join('\n')
  $('leadPreview').textContent = businessLeadText
  if (/^[a-zA-Z0-9_]{5,32}$/.test(cfg.support) && !$('leadContact')) {
    const link = el('a', 'Открыть чат @' + cfg.support, 'doclink')
    link.id = 'leadContact'
    link.href = 'https://t.me/' + cfg.support
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    $('leadPreview').after(link)
  }
  $('businessLeadForm').style.display = 'none'
  $('businessSuccess').style.display = 'block'
  $('leadSend').hidden = !cfg.coreUrl
  $('leadStatus').textContent = cfg.coreUrl ? 'Ещё не отправлено.' : 'Отправка на сервер не подключена.'
  window.scrollTo(0, 0)
}
function editLead() {
  $('businessSuccess').style.display = 'none'
  $('businessLeadForm').style.display = 'grid'
}
function copyBusinessLead() {
  return copyText(businessLeadText)
}
async function sendLead() {
  const lead = draftLead
  if (!lead || !confirm('Передать заявку и контакт оператору DOIT?')) return
  const b = $('leadSend')
  b.disabled = true
  $('leadStatus').textContent = 'Отправляю…'
  try {
    const r = await cloud('lead', lead)
    if (lead !== draftLead) return
    if (r.id !== lead.id) throw Error('Нет подтверждения от сервера.')
    $('leadStatus').textContent = 'Заявка зарегистрирована. Номер ' + r.id
    b.hidden = true
  } catch (e) {
    if (lead === draftLead) $('leadStatus').textContent = e.message
  } finally {
    b.disabled = false
  }
}
