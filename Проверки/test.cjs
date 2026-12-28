const { launch, open } = require('./lab.cjs'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const results = []
function pass(name) {
  results.push(name)
  console.log('OK', name)
}
async function clean(s) {
  assert.deepEqual(s.errors, [])
  assert.deepEqual(s.other, [])
  await s.ctx.close()
}
async function sizes(b) {
  for (const [w, h] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [412, 915],
    [768, 1024],
    [1366, 768],
  ]) {
    const s = await open(b, { size: [w, h], desktop: w > 900 }),
      p = s.page
    const fits = async (sel, key = false) => {
      const m = await p.evaluate(
        (sel) =>
          [...document.querySelectorAll(sel)].map((e) => {
            const r = e.getBoundingClientRect()
            return [e.id || e.className, r.left, r.right, r.top, r.bottom, innerWidth, innerHeight]
          }),
        sel,
      )
      assert.ok(m.length)
      for (const [id, left, right, top, bottom, width, height] of m)
        assert.ok(
          left >= -1 && right <= width + 1 && right > left && (!key || (top >= -1 && bottom <= height + 1)),
          JSON.stringify({ id, w, left, right, top, bottom, width, height }),
        )
    }
    await fits('.worlds .world-card,.directVoice')
    await p.click('.personal')
    await fits('#sendButton,.homeBtn,.menu-trigger,.top-menu-wrap,#messageInput', true)
    await p.click('.voice-launch')
    await fits('#voiceMicButton,.voice-close,#soundToggle', true)
    if (w === 320) await p.screenshot({ path: 'Проверки/small.png' })
    await p.click('.voice-close')
    await p.setViewportSize({ width: w, height: 377 })
    await p.focus('#messageInput')
    await p.waitForTimeout(100)
    await fits('#messageInput,#sendButton', true)
    await p.setViewportSize({ width: w, height: h })
    await p.click('.homeBtn')
    await p.click('.business')
    await fits('.business-menu-card,.business-hero')
    await p.click('.business-menu-card')
    await fits('#projName,#projWelcome,#projTone')
    await clean(s)
    pass('Границы экранов и клавиатура ' + w + '×' + h)
  }
}
async function personal(b) {
  const s = await open(b, { speech: true }),
    p = s.page
  const waitDone = () => p.waitForFunction(() => !requestInProgress)
  const send = async (v) => {
    await p.fill('#messageInput', v)
    await p.click('#sendButton')
    await waitDone()
  }
  p.on('dialog', (d) => d.accept())
  assert(await p.evaluate(() => window.sdkReady))
  await p.click('.info-btn')
  for (let i = 0; i < 5; i++) {
    await p.locator('.docOption').nth(i).click()
    assert.ok((await p.innerText('#docBody')).length > 175)
    await p.click('#docBody .doclink')
  }
  await p.click('#docs .icon-btn')
  pass('Пять документов и запуск SDK')
  await p.click('.personal')
  await send('Проект А')
  assert.equal(s.requests[0].tool, 'write')
  assert.match(s.requests[0].text, /Проект А/)
  assert.equal(await p.locator('.message strong').count(), 0)
  await send('Продолжай')
  assert.match(s.requests.at(-1).text, /Проект А/)
  await p.click('.emerald-dots')
  await p.locator('#quickMenu button').nth(2).click()
  await p.fill('#settingName', 'Мой помощник')
  await p.fill('#settingMemory', 'Люблю чай')
  await p.uncheck('#allowContext')
  await p.click('.settings-save')
  await send('Лучший завтрак')
  assert.doesNotMatch(s.requests.at(-1).text, /Проект А|Люблю чай/)
  await p.evaluate(() => openSettings())
  await p.check('#allowMemory')
  await p.click('.settings-save')
  await send('Рецепт')
  assert.match(s.requests.at(-1).text, /Люблю чай/)
  pass('Переписка, контекст, память по согласию и безопасный вывод текста')
  const attach = (name, v) =>
    p.setInputFiles('#attachmentInput', { name, mimeType: 'text/plain', buffer: Buffer.from(v) })
  await attach('report.pdf', 'ABC')
  assert.match(await p.innerText('#chatHint'), /Поддерживаются/)
  await attach('report.txt', 'a'.repeat(33000))
  assert.match(await p.innerText('#chatHint'), /32/)
  await attach('план.md', 'Завтра встреча')
  await p.click('#sendButton')
  await waitDone()
  assert.match(s.requests.at(-1).text, /Завтра встреча/)
  assert.equal(await p.evaluate(() => localStorage.getItem(key('chats')).includes('Завтра встреча')), false)
  pass('Файлы, лимит, отказ для PDF, передача содержимого без записи файла в историю')
  s.fail = true
  await send('Сбой')
  assert.equal(await p.locator('.message.failed').count(), 1)
  s.fail = false
  await p.click('.failed .doclink')
  await waitDone()
  assert.equal(await p.locator('.message.failed').count(), 0)
  s.delay = 900
  await p.fill('#messageInput', 'Остановить')
  await p.click('#sendButton')
  await p.waitForSelector('.busy')
  await p.click('#sendButton')
  await waitDone()
  assert.match(await p.innerText('#chatMessages'), /остановлен/)
  await send('Таймер')
  assert.match(await p.innerText('#chatMessages'), /истекло/)
  s.delay = 0
  pass('Ошибка сервера, повтор, остановка, тайм-аут')
  await p.click('.menu-trigger')
  await p.click('.new-chat-btn')
  await p.click('#micButton')
  await p.evaluate(() => {
    window.listener.onresult({ results: [{ 0: { transcript: 'Диктовка' }, isFinal: true }] })
    window.listener.onend()
  })
  assert.equal(await p.inputValue('#messageInput'), 'Диктовка')
  await p.fill('#messageInput', '')
  await p.click('.voice-launch')
  await p.click('#voiceMicButton')
  await p.evaluate(() => {
    window.listener.onresult({ results: [{ 0: { transcript: 'Привет голос' }, isFinal: true }] })
    window.listener.onend()
  })
  await p.waitForFunction(() => window.say?.text)
  assert.match(s.requests.at(-1).text, /Привет голос/)
  await p.click('#voiceMicButton')
  assert.equal(await p.evaluate(() => voiceMode), 'idle')
  await p.click('#voiceMicButton')
  await p.evaluate(() => listener.onerror({ error: 'not-allowed' }))
  assert.match(await p.innerText('#voiceStatusText'), /разрешения/)
  await p.click('.voice-close')
  pass('Голос с имитацией API, диктовка, ответ, остановка и отказ в доступе')
  await p.click('.menu-trigger')
  await p.fill('#historySearch', 'Проект А')
  assert.equal(await p.locator('.history-item').count(), 1)
  await p.click('.history-item')
  assert.match(await p.innerText('#chatMessages'), /Проект А/)
  const download = p.waitForEvent('download')
  await p.evaluate(() => exportChats())
  assert.equal((await download).suggestedFilename(), 'doit-personal-history.json')
  s.id = 33
  await p.reload()
  assert.equal(await p.evaluate(() => chats.length), 0)
  await p.evaluate(() => {
    localStorage.setItem(
      'doit_personal_chats_v1',
      JSON.stringify([{ id: 'old', title: 'Ранее', updatedAt: Date.now(), messages: [] }]),
    )
    importOld()
    importOld()
  })
  assert.equal(await p.evaluate(() => chats.filter((c) => c.id === 'old').length), 1)
  s.id = 32
  await p.reload()
  assert.ok(await p.evaluate(() => chats.length >= 2))
  pass('Поиск, смена диалога, экспорт, два профиля, перенос без дублей')
  await p.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('quota')
    }
    showScreen('personal')
    openSettings()
    saveSettings()
  })
  assert.match(await p.innerText('#toast'), /Не удалось/)
  await clean(s)
  pass('Ошибка хранилища без ложного подтверждения')
}
async function business(b) {
  const s = await open(b, { noTg: true }),
    p = s.page
  p.on('dialog', (d) => d.accept())
  const panel = async (n) => {
    if (await p.isVisible('#businessPanel')) await p.click('#businessPanel .back')
    await p.click('.business-menu-card[onclick*="' + n + '"]')
  }
  const apply = () => p.click('#businessPanelContent form .business-primary')
  await p.click('.business')
  await panel('bots')
  await p.fill('#projName', 'Кафе')
  await apply()
  await p.waitForSelector('#projectChooser')
  await p.click('summary')
  await p.fill('#projName', 'Лавка')
  await apply()
  await p.waitForFunction(() => projects.length === 2)
  await p.selectOption('#projectChooser', { label: 'Кафе' })
  await panel('catalog')
  await p.click('#businessPanelContent .business-primary')
  await p.fill('#itemName', 'Чай <i>тест</i>')
  await p.fill('#itemCost', '19,90')
  await p.setInputFiles('#itemPhoto', 'Проверки/home.png')
  await apply()
  await p.waitForSelector('#businessPanelContent .business-panel-card.board img')
  assert.equal(await p.locator('.board i').count(), 0)
  assert.match(await p.innerText('.board'), /19,9/)
  await p.click('.board .doclink:not(.danger)')
  await p.fill('#itemCost', '20')
  await apply()
  await p.waitForFunction(() => currentProject().items[0].cents === 2000)
  await panel('orders')
  await p.fill('#orderQty', '2')
  await p.fill('#orderCustomer', '№ 12')
  await apply()
  await p.selectOption('select[id^=order-]', 'Выполнен')
  await panel('stats')
  assert.match(await p.innerText('#businessPanelContent'), /40,00/)
  await p.selectOption('#projectChooser', { label: 'Лавка' })
  assert.match(await p.innerText('#businessPanelContent'), /0,00/)
  pass('Проекты, фото, карточка товара, цена, заказ, статус и раздельная статистика')
  await panel('ai')
  await p.fill('#bizPrompt', 'Добавь латте')
  await apply()
  await p.waitForSelector('#itemName')
  assert.equal(await p.evaluate(() => currentProject().items.length), 0)
  assert.equal(await p.inputValue('#itemCost'), '150')
  await apply()
  await p.waitForFunction(() => currentProject().items.length === 1)
  await panel('ai')
  s.respond = () => ({ answer: '{"op":"delete","index":0}' })
  await p.fill('#bizPrompt', 'Убери')
  await apply()
  await p.waitForFunction(() => $('toast').textContent.includes('Нет подходящего предложения'))
  assert.equal(await p.evaluate(() => currentProject().items.length), 1)
  await p.reload()
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem(key('projects'))).length), 2)
  pass('ИИ, предварительный просмотр, подтверждение, запрет неизвестных операций, перезагрузка')
  await p.click('.business')
  await panel('subscription')
  await p.locator('#businessPanelContent .plan-button').first().click()
  assert.ok(await p.isDisabled('.disabled-payment'))
  await p.locator('#businessPanelContent .business-secondary').first().click()
  await p.waitForSelector('.terms-content')
  await panel('create')
  await p.locator('#businessPanelContent .plan-button').first().click()
  await p.fill('#businessName', 'Вася')
  await p.fill('#businessContact', '@testdoit')
  await p.fill('#businessTask', 'Нужен бот')
  await p.check('#leadConsent')
  await p.click('#businessLeadForm button[type=submit]')
  assert.match(await p.innerText('#leadPreview'), /START/)
  assert.ok(!(await p.isVisible('#leadSend')))
  await p.click('#businessSuccess .business-secondary')
  assert.ok(await p.isVisible('#businessTask'))
  await clean(s)
  pass('Работа без Telegram, заявка, условия, отсутствие ложных оплат')
}
async function connected(b) {
  const s = await open(b, { core: 'https://core.test/' }),
    p = s.page
  p.on('dialog', (d) => d.accept())
  let snapshot = [],
    rev = 0
  s.respond = (d) => {
    assert.equal(d.initData, 'test')
    if (d.action === 'whoami') return { owner: '32' }
    if (d.action === 'load') return { projects: snapshot, revision: rev, connected: [], owner: '32' }
    if (d.action === 'save') {
      snapshot = d.payload.projects
      return { revision: ++rev }
    }
    if (d.action === 'lead') return { id: d.payload.id }
    if (d.action === 'chat') return { answer: 'Ответ из Core' }
  }
  await p.click('.personal')
  await p.fill('#messageInput', 'Вопрос')
  await p.click('#sendButton')
  await p.waitForFunction(() => $('chatMessages').innerText.includes('Ответ из Core'))
  await p.click('.homeBtn')
  await p.click('.business')
  await p.click('.business-menu-card')
  await p.fill('#projName', 'Проект сервера')
  await p.click('.board .business-primary')
  await p.waitForSelector('#projectChooser')
  assert.equal(rev, 1)
  await p.click('#businessPanel .back')
  await p.locator('#businessMain .business-primary').first().click()
  await p.fill('#businessName', 'Лиза')
  await p.fill('#businessContact', '@user')
  await p.selectOption('#businessTariff', { index: 1 })
  await p.fill('#businessTask', 'Тест')
  await p.check('#leadConsent')
  await p.click('#businessLeadForm button[type=submit]')
  await p.click('#leadSend')
  await p.waitForFunction(() => $('leadStatus').innerText.includes('зарегистрирована'))
  assert.deepEqual(
    s.requests.map((d) => d.action),
    ['whoami', 'chat', 'load', 'save', 'lead'],
  )
  await clean(s)
  pass('Клиент с подключённым тестовым Core, включая заявку')
}
;(async () => {
  const browser = await launch()
  try {
    await personal(browser)
    await business(browser)
    await connected(browser)
    await sizes(browser)
    fs.writeFileSync(
      'Проверки/ui.json',
      JSON.stringify({ browser: browser.version(), network: 'mock', results }, null, 2),
    )
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
