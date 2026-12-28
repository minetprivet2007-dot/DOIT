function robotSvg() {
  return `
    <svg class="doit-robot" viewBox="0 0 120 120" fill="none" aria-label="DOIT AI Robot">
      <g class="robot-antenna">
        <path d="M60 17V8" stroke="#42f58a" stroke-width="4" stroke-linecap="round"/>
        <circle class="robot-antenna-light" cx="60" cy="7" r="5" fill="#42f58a"/>
      </g>

      <path d="M24 45C24 31 35 21 49 21H71C85 21 96 31 96 45V78C96 91 86 101 73 101H47C34 101 24 91 24 78V45Z"
        fill="#18251D" stroke="#42F58A" stroke-width="2.5"/>

      <path d="M31 46C31 36 39 29 49 29H71C81 29 89 36 89 46V75C89 85 81 93 71 93H49C39 93 31 85 31 75V46Z"
        fill="#26392D"/>

      <path d="M35 44C35 37 41 33 49 33H71C79 33 85 37 85 44"
        stroke="#76FFA5" stroke-width="1.5" opacity=".55"/>

      <rect x="12" y="51" width="12" height="24" rx="6"
        fill="#1B2C21" stroke="#42F58A" stroke-width="2"/>

      <rect x="96" y="51" width="12" height="24" rx="6"
        fill="#1B2C21" stroke="#42F58A" stroke-width="2"/>

      <g class="robot-face-glow">
        <rect x="37" y="49" width="16" height="18" rx="7" fill="#0B1710"/>
        <rect x="67" y="49" width="16" height="18" rx="7" fill="#0B1710"/>

        <ellipse class="robot-eye" cx="45" cy="58" rx="4" ry="5" fill="#63FFA0"/>
        <ellipse class="robot-eye" cx="75" cy="58" rx="4" ry="5" fill="#63FFA0"/>

        <circle cx="46" cy="56" r="1.5" fill="#E0FFE9"/>
        <circle cx="76" cy="56" r="1.5" fill="#E0FFE9"/>
      </g>

      <path d="M49 78C53 82 67 82 71 78"
        stroke="#42F58A" stroke-width="3" stroke-linecap="round"/>

      <path d="M44 101V106H76V101"
        stroke="#42F58A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>

      <path d="M50 106V110M60 106V112M70 106V110"
        stroke="#42F58A" stroke-width="2" stroke-linecap="round"/>

      <circle cx="29" cy="37" r="2" fill="#42F58A" opacity=".7"/>
      <circle cx="91" cy="37" r="2" fill="#42F58A" opacity=".7"/>

      <path d="M39 25L44 22M81 25L76 22"
        stroke="#A3FFC0" stroke-width="2" stroke-linecap="round" opacity=".7"/>
    </svg>
  `
}

/* Подстановка единой модели во все статические места */
function initializeRobot() {
  document.querySelectorAll('[data-doit-robot]').forEach((el) => {
    el.outerHTML = robotSvg()
  })
}
function makeId() {
  return 'chat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)
}

function getCurrentChat() {
  return chats.find((c) => c.id === currentChatId) || null
}
function toggleQuickMenu(e) {
  if (e) e.stopPropagation()
  document.getElementById('quickMenu')?.classList.toggle('open')
}
function closeQuickMenu() {
  document.getElementById('quickMenu')?.classList.remove('open')
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.top-menu-wrap')) closeQuickMenu()
})
function openHistory() {
  historyLimit = 40
  renderHistory()
  document.getElementById('drawerBackdrop').classList.add('open')
}

function closeHistory(e) {
  if (e && e.target !== document.getElementById('drawerBackdrop')) return
  document.getElementById('drawerBackdrop').classList.remove('open')
}

function formatDate(t) {
  const d = new Date(t),
    today = new Date()

  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
}

function renderHistory() {
  const list = document.getElementById('historyList')
  const q = (document.getElementById('historySearch')?.value || '').trim().toLowerCase()

  list.replaceChildren()

  const filtered = chats.filter(
    (c) =>
      (c.title || '').toLowerCase().includes(q) ||
      (c.messages || []).some((m) => (m.content || '').toLowerCase().includes(q)),
  )

  if (!filtered.length) {
    const e = document.createElement('div')
    e.className = 'history-empty'
    e.textContent = q ? 'Ничего не найдено.' : 'Здесь будут храниться твои переписки с DOIT.'
    list.append(e)
    return
  }

  filtered.slice(0, historyLimit).forEach((c) => {
    const row = document.createElement('div')
    row.className = 'history-row'

    const b = document.createElement('button')
    b.className = 'history-item' + (c.id === currentChatId ? ' active' : '')
    b.onclick = () => selectChat(c.id)

    const i = document.createElement('span')
    i.textContent = '✦'

    const t = document.createElement('span')
    t.className = 'history-title'
    t.textContent = c.title || 'Новый чат'

    const d = document.createElement('span')
    d.className = 'history-date'
    d.textContent = formatDate(c.updatedAt)

    b.append(i, t, d)

    const del = document.createElement('button')
    del.className = 'history-delete'
    del.textContent = '×'
    del.title = 'Удалить чат'
    del.setAttribute('aria-label', 'Удалить переписку ' + c.title)
    del.onclick = () => deleteChat(c.id)

    row.append(b, del)
    list.append(row)
  })
}

function exportChats() {
  const blob = new Blob([JSON.stringify(chats, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')

  a.href = url
  a.download = 'doit-personal-history.json'
  a.click()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function renderMessages(scroll = true) {
  const box = document.getElementById('chatMessages')
  box.replaceChildren()

  const chat = getCurrentChat()
  if (!chat) return

  if (!chat.messages.length) {
    const empty = document.createElement('div')
    empty.className = 'chat-empty'

    const orb = document.createElement('div')
    orb.className = 'empty-orb'
    orb.innerHTML = robotSvg()

    const h = document.createElement('h3')
    h.textContent = 'Чем могу помочь?'

    const p = document.createElement('p')
    p.textContent = 'Начни с вопроса или выбери подсказку.'

    const sug = document.createElement('div')
    sug.className = 'suggestions'

    ;['Составь план на сегодня', 'Помоги написать письмо', 'Объясни сложное простыми словами'].forEach((v) => {
      const b = document.createElement('button')
      b.className = 'suggestion'
      b.textContent = v
      b.onclick = () => {
        document.getElementById('messageInput').value = v
        sendMessage()
      }
      sug.append(b)
    })

    empty.append(orb, h, p, sug)
    box.append(empty)
    return
  }

  const start = Math.max(0, chat.messages.length - chatLimit)
  if (start)
    box.append(
      action('Загрузить предыдущие', () => {
        const before = box.scrollHeight
        chatLimit += 45
        renderMessages(false)
        box.scrollTop = box.scrollHeight - before
      }),
    )
  chat.messages.slice(start).forEach((m) => {
    const w = document.createElement('div')
    w.className = 'message ' + (m.role === 'user' ? 'user' : 'ai')

    const n = document.createElement('div')
    n.className = 'message-name'
    n.textContent = m.role === 'user' ? 'ТЫ' : personalSettings.assistantName.toUpperCase()

    const b = document.createElement('div')
    b.className = 'message-bubble'
    b.textContent = m.content

    const t = document.createElement('div')
    t.className = 'message-time'
    t.textContent = formatDate(m.timestamp)

    w.append(n, b, t)
    if (m.error) {
      w.classList.add('failed')
      if (m.retry && m === chat.messages.at(-1)) w.append(action('Повторить', () => repeatFailed(chat, m)))
    } else if (m.role === 'assistant') w.append(action('Копировать', () => copyText(m.content)))
    box.append(w)
  })
  if (requestInProgress) {
    const w = document.createElement('div')
    w.className = 'message ai'

    const n = document.createElement('div')
    n.className = 'message-name'
    n.textContent = personalSettings.assistantName.toUpperCase()

    const d = document.createElement('div')
    d.className = 'typing'
    d.innerHTML = '<span></span><span></span><span></span>'

    w.append(n, d)
    box.append(w)
  }

  if (scroll) scrollToBottom()
}

function scrollToBottom() {
  const c = document.getElementById('chatMessages')
  requestAnimationFrame(() => (c.scrollTop = c.scrollHeight))
}

function resizeInput(el) {
  el.style.height = 'auto'
  el.style.height = Math.min(el.scrollHeight, 120) + 'px'
}
function openSettings() {
  fillPerms()
  document.getElementById('settingName').value = personalSettings.assistantName
  document.getElementById('settingTone').value = personalSettings.tone
  document.getElementById('settingAbout').value = personalSettings.about
  document.getElementById('settingMemory').value = personalSettings.memory

  document.getElementById('personalSettings').classList.add('open')
}

function closeSettings() {
  document.getElementById('personalSettings').classList.remove('open')
}

function updateAssistantName() {
  const el = document.getElementById('assistantDisplayName')
  if (el) el.textContent = personalSettings.assistantName
}

const subscriptionPlans = {
  START: {
    price: 290,
    description: 'Базовый уровень обслуживания для небольшого Telegram-проекта.',
    features: [
      'Базовая поддержка по работе проекта',
      'Консультации по стандартным вопросам',
      'Информация о состоянии обслуживания',
    ],
  },

  SMART: {
    price: 590,
    description: 'Расширенный уровень обслуживания для развивающегося бизнеса.',
    features: [
      'Всё из START',
      'Приоритетная обработка обращений',
      'Консультации по настройке проекта',
      'Помощь с развитием функций',
    ],
  },

  BUSINESS: {
    price: 990,
    description: 'Максимальный уровень сопровождения DOIT.',
    features: [
      'Всё из SMART',
      'Максимальный приоритет поддержки',
      'Персональные консультации',
      'Помощь с развитием проекта',
      'Расширенное сопровождение',
    ],
  },
}

let selectedSubscription = 'START'

function renderSubscriptionCard(name) {
  const p = subscriptionPlans[name]

  return `<div class="business-plan ${name === 'SMART' ? 'featured' : ''}">
    ${name === 'SMART' ? '<div class="plan-popular">ПОПУЛЯРНЫЙ ВЫБОР</div>' : ''}
    <div class="subscription-plan-label">DOIT ${name}</div>
    <div class="plan-name">${name}</div>
    <div class="subscription-price">${p.price} ₽</div>
    <div class="subscription-period">в месяц</div>
    <div class="plan-description">${p.description}</div>
    <div class="subscription-features">${p.features.map((x) => `<div><span>✓</span>${x}</div>`).join('')}</div>
    <button class="plan-button" onclick="openSubscriptionCheckout('${name}')">ПОСМОТРЕТЬ УСЛОВИЯ</button>
  </div>`
}

function renderCheckout() {
  const p = subscriptionPlans[selectedSubscription]

  return `<div class="page-heading">
    <div class="eyebrow">SUBSCRIPTION CHECKOUT</div>
    <h2>Оформление.</h2>
    <p>Проверь выбранный тариф и ознакомься с условиями.</p>
  </div>

  <div class="business-panel-card">
    <div class="business-demo-label">SELECTED PLAN</div>
    <h3>DOIT ${selectedSubscription}</h3>
    <p>${p.description}</p>

    <div class="checkout-total">
      <div>
        <div style="font-size:11px;color:var(--muted)">Стоимость за месяц</div>
        <strong>${p.price} ₽</strong>
      </div>
      <div style="color:var(--green);font-size:12px;font-weight:900">/ МЕСЯЦ</div>
    </div>

    <div class="business-status">ОПЛАТА НЕ ПОДКЛЮЧЕНА</div>
  </div>

  <div class="business-panel-card">
    <h3>Перед оформлением</h3>
    <p>Это обзор условий. Оплата отключена.</p>

    <label class="terms-check">
      <input type="checkbox" id="subscriptionAgreement">
      <span>Я ознакомился с проектом пользовательского соглашения.</span>
    </label>

    <button class="business-primary disabled-payment" disabled>ОПЛАТА ПОКА НЕДОСТУПНА</button>
    <p class="business-note">Платёжная система ещё не подключена. Не вводи здесь данные банковской карты.</p>
  </div>

  <button class="business-secondary" onclick="openBusinessPanel('terms')">ПРОЧИТАТЬ СОГЛАШЕНИЕ</button>
  <button class="business-secondary" onclick="openBusinessPanel('subscription')">← ВЕРНУТЬСЯ К ТАРИФАМ</button>`
}

function openSubscriptionCheckout(plan) {
  if (!Object.hasOwn(subscriptionPlans, plan)) return

  selectedSubscription = plan
  openBusinessPanel('checkout')
}

function standardPanel(panel) {
  const panels = {
    create: `<div class="page-heading">
      <div class="eyebrow">BUILD YOUR BOT</div>
      <h2>Создать бота.</h2>
      <p>Выбери уровень разработки.</p>
    </div>

    ${['START', 'SMART', 'BUSINESS']
      .map(
        (n, i) => `
      <div class="business-panel-card">
        <h3>${n} — ${['15 000', '25 000', '45 000'][i]} ₽</h3>
        <p>${
          [
            'Базовый бот: приветствие, меню и сбор заявок.',
            'Каталог товаров, расширенные сценарии и автоматизация.',
            'Индивидуальная разработка и сложные интеграции.',
          ][i]
        }</p>
        <button class="plan-button" onclick="openBusinessForm('${n}')">ВЫБРАТЬ ${n}</button>
      </div>
    `,
      )
      .join('')}

    <p class="business-note">Финальная цена зависит от технического задания.</p>`,

    subscription: `<div class="page-heading">
      <div class="eyebrow">DOIT SUBSCRIPTION</div>
      <h2>Твоя подписка.</h2>
      <p>Выбери подходящий уровень обслуживания.</p>
    </div>

    <div class="business-info">
      <h3>Разработка отдельно. Подписка отдельно.</h3>
      <p>Разработка бота оплачивается один раз. Подписка — отдельный ежемесячный тариф.</p>
    </div>

    <div class="business-plans">
      ${renderSubscriptionCard('START')}
      ${renderSubscriptionCard('SMART')}
      ${renderSubscriptionCard('BUSINESS')}
    </div>

    <div class="business-panel-card">
      <div class="business-status">ТАРИФЫ</div>
      <h3>Оплата пока не подключена</h3>
      <p>Реальное списание денег и активация подписки недоступны.</p>
    </div>

    <button class="business-secondary" onclick="openBusinessPanel('terms')">ПОЛЬЗОВАТЕЛЬСКОЕ СОГЛАШЕНИЕ</button>`,

    checkout: renderCheckout(),

    terms: `<div class="page-heading">
      <div class="eyebrow">DOIT LEGAL</div>
      <h2>Пользовательское соглашение.</h2>
      <p>Предварительный проект условий использования платформы DOIT.</p>
    </div>

    <div class="terms-warning">
      Это предварительный шаблон. Перед публикацией и приёмом реальных платежей необходимо заполнить реквизиты оператора и проверить документ с юристом.
    </div>

    <div class="business-panel-card terms-content">
      <h3>1. Общие положения</h3>
      <p>Настоящее соглашение определяет условия использования платформы DOIT, её интерфейсов, инструментов и услуг по разработке Telegram-ботов.</p>

      <h3>2. Разработка Telegram-ботов</h3>
      <p>Разработка является отдельной услугой и не входит автоматически в стоимость подписки.</p>

      <ul>
        <li>START — 15 000 ₽;</li>
        <li>SMART — 25 000 ₽;</li>
        <li>BUSINESS — 45 000 ₽.</li>
      </ul>

      <p>Окончательная стоимость, сроки и состав функций согласовываются сторонами до начала работ.</p>

      <h3>3. Порядок начала работ и предоплата</h3>
      <p>Работа над индивидуальным проектом начинается после согласования технического задания, стоимости, сроков и получения согласованной предоплаты.</p>
      <p>Предоплата засчитывается в общую стоимость заказа и не является отдельным штрафом за отказ от договора.</p>
      <p>При отказе заказчика исполнитель вправе требовать оплату фактически выполненной части работ и документально подтверждённых фактических расходов в случаях и порядке, предусмотренных законодательством РФ.</p>
      <p>Оставшаяся сумма возвращается заказчику в соответствии с применимым законодательством. Условие о безусловном невозврате всей предоплаты не применяется.</p>

      <h3>4. Ежемесячная подписка</h3>
      <ul>
        <li>START — 290 ₽ в месяц;</li>
        <li>SMART — 590 ₽ в месяц;</li>
        <li>BUSINESS — 990 ₽ в месяц.</li>
      </ul>
      <p>Подписка является отдельной услугой обслуживания. Продление осуществляется после отдельного подтверждения и оплаты следующего периода.</p>

      <h3>5. Отмена подписки</h3>
      <p>Пользователь вправе отказаться от дальнейшего продления подписки. Возврат средств определяется законодательством РФ с учётом фактически оказанных услуг.</p>

      <h3>6. Оплата</h3>
      <p>На момент публикации демонстрационного интерфейса приём платежей не подключён. Оплата через DOIT недоступна.</p>

      <h3>7. Персональные данные</h3>
      <p>Для обработки заявок могут запрашиваться имя, контактные данные и описание проекта. Обработка должна осуществляться на законных основаниях и в соответствии с отдельной политикой обработки персональных данных.</p>

      <h3>8. Ответственность</h3>
      <p>Стороны несут ответственность в соответствии с законодательством РФ. Ничто в соглашении не ограничивает права потребителя, предоставленные ему законом.</p>

      <h3>9. Реквизиты оператора</h3>
      <p><b>Наименование:</b> [Указать ФИО или наименование организации / ИП]</p>
      <p><b>ИНН:</b> [Указать ИНН]</p>
      <p><b>Адрес:</b> [Указать адрес]</p>
      <p><b>Email:</b> [Указать контактный email]</p>
      <p><b>Контакт:</b> [Указать Telegram или телефон]</p>
    </div>

    <div class="terms-warning">
      Это проект документа, а не окончательная юридическая оферта. Перед запуском необходимо заполнить реквизиты, подготовить политику персональных данных и провести юридическую проверку.
    </div>

    <button class="business-primary" onclick="openBusinessPanel('subscription')">ВЕРНУТЬСЯ К ТАРИФАМ →</button>`,
  }
  return panels[panel]
}
function closeBusinessPanel() {
  document.getElementById('businessPanel').style.display = 'none'
  document.getElementById('businessMain').style.display = 'block'

  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function openBusinessForm(tariff = '') {
  document.getElementById('businessMain').style.display = 'none'
  document.getElementById('businessPanel').style.display = 'none'
  document.getElementById('businessOrder').style.display = 'block'
  document.getElementById('businessSuccess').style.display = 'none'
  document.getElementById('businessLeadForm').style.display = 'grid'

  document.getElementById('businessTariff').value =
    {
      START: 'START — 15 000 ₽',
      SMART: 'SMART — 25 000 ₽',
      BUSINESS: 'BUSINESS — 45 000 ₽',
    }[tariff] || ''

  window.scrollTo({ top: 0, behavior: 'smooth' })
  syncAppViewport()
}

function closeBusinessForm() {
  document.getElementById('businessOrder').style.display = 'none'
  document.getElementById('businessPanel').style.display = 'none'
  document.getElementById('businessMain').style.display = 'block'

  window.scrollTo({ top: 0, behavior: 'smooth' })
}
