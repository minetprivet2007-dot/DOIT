const fs = require('node:fs'),
  path = require('node:path')
process.chdir(path.join(__dirname, '..'))
const { chromium } = require('playwright')
const launch = () =>
  chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH || fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
      ? { executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }
      : {}),
  })
async function open(browser, opts = {}) {
  const size = opts.size || [390, 844]
  const ctx = await browser.newContext({
    viewport: { width: size[0], height: size[1] },
    hasTouch: !opts.desktop,
    isMobile: !opts.desktop,
    reducedMotion: 'reduce',
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(2800)
  const state = { ctx, page, requests: [], errors: [], other: [], id: 32, fail: false }
  page.on('pageerror', (e) => {
    state.errors.push(e.message)
    console.error(e.stack)
  })
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) state.errors.push(m.text())
  })
  const html = fs
    .readFileSync('site/index.html', 'utf8')
    .replace('coreUrl: ""', 'coreUrl: "' + (opts.core || '') + '"')
    .replace('timeoutMs: 45000', 'timeoutMs: 500')
  await ctx.route('**/*', async (r) => {
    const req = r.request(),
      url = req.url()
    const headers = {
      'Access-Control-Allow-Origin': 'https://doit.test',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    }
    if (url === 'https://doit.test/') return r.fulfill({ contentType: 'text/html; charset=UTF-8', body: html })
    if (url.endsWith('/manifest.webmanifest'))
      return r.fulfill({
        contentType: 'application/manifest+json',
        body: fs.readFileSync('site/manifest.webmanifest'),
      })
    if (url === 'https://telegram.org/js/telegram-web-app.js') {
      return r.fulfill({
        contentType: 'text/javascript',
        body: opts.noTg
          ? ''
          : "window.Telegram={WebApp:{ready(){window.sdkReady=true},expand(){},initData:'test',initDataUnsafe:{user:{id:" +
            state.id +
            '}},BackButton:{onClick(cb){window.simBack=cb},show(){},hide(){}}}};',
      })
    }
    if (url.endsWith('/functions/v1/doit-ai') || url === opts.core) {
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers })
      const data = req.postDataJSON()
      state.requests.push(data)
      if (state.delay) await new Promise((ok) => setTimeout(ok, state.delay))
      const json =
        data.action === 'whoami'
          ? { owner: String(state.id) }
          : state.respond
            ? state.respond(data)
            : {
                answer: data.text?.startsWith('Ты помощник каталога')
                  ? '{"op":"add","name":"Латте","price":150}'
                  : 'Получил. <strong>Текст</strong>',
              }
      return r.fulfill({ headers, status: state.fail ? 503 : 200, json }).catch(() => {})
    }
    state.other.push(url.split('?')[0])
    return r.abort()
  })
  if (opts.speech)
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          window.listener = this
        }
        stop() {
          this.onend()
        }
        abort() {}
      }
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          speak(t) {
            window.say = t
          },
          cancel() {
            window.say = null
          },
        },
      })
    })
  await page.goto('https://doit.test/')
  return state
}
module.exports = { open, launch }
if (require.main === module)
  (async () => {
    const b = await launch()
    try {
      const s = await open(b)
      const p = s.page
      const shot = async (n) => {
        await p.waitForTimeout(100)
        await p.screenshot({ path: 'Проверки/' + n + '.png' })
        console.log(
          n,
          await p.evaluate(() => [
            document.body.scrollWidth,
            document.body.scrollHeight,
            document.querySelector('.screen.active')?.id,
          ]),
        )
      }
      await shot('home')
      await p.click('.personal')
      await shot('personal')
      await p.click('.voice-launch')
      await shot('voice')
      await p.click('.voice-close')
      await p.click('.homeBtn')
      await p.click('.business')
      await shot('business')
      await p.click('.business-menu-card')
      await shot('projects')
      console.log(
        'errors',
        s.errors,
        s.other,
        await p.evaluate(() => [
          ...new Set(
            [...document.querySelectorAll('[onclick]')]
              .map((e) => e.getAttribute('onclick').split('(')[0])
              .filter((n) => typeof window[n] !== 'function'),
          ),
        ]),
      )
    } finally {
      await b.close()
    }
  })().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
