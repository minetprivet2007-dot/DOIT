function downloadJSON(obj, name) {
  const link = el('a')
  link.download = name
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 12000)
}
function syncAppViewport() {
  const v = window.visualViewport
  const h = Math.round(v?.height || window.innerHeight)
  const st = document.documentElement.style
  st.setProperty('--app-height', h + 'px')
  st.setProperty('--visual-viewport-top', Math.round(v?.offsetTop || 0) + 'px')
  st.setProperty(
    '--top-inset',
    Math.max(0, tg?.safeAreaInset?.top || 0) + (tg?.contentSafeAreaInset?.top || 0) + 'px',
  )
  document.body.classList.toggle('compact', h < 530)
}
function showScreen(name) {
  if (!['home', 'personal', 'business'].includes(name)) return
  if (voiceOpen()) closeDoitVoice()
  else stopListening()
  closeSettings()
  closeQuickMenu()
  closeHistory()
  page = name
  for (const n of ['home', 'personal', 'business']) $(n).classList.toggle('active', name === n)
  document.body.classList.toggle('personal-mode', page === 'personal')
  document.body.dataset.page = page
  if (page === 'personal') {
    if (!getCurrentChat()) createChat()
    renderMessages()
  }
  if (page === 'business') {
    $('businessMain').style.display = 'block'
    $('businessPanel').style.display = 'none'
    $('businessOrder').style.display = 'none'
    statusWork()
  }
  try {
    if (page === 'home') tg?.BackButton?.hide()
    else tg?.BackButton?.show()
  } catch {}
  window.scrollTo(0, 0)
  syncAppViewport()
}
function navigateBack() {
  if ($('docs').open) return closeDocs()
  if (voiceOpen()) return closeDoitVoice()
  if ($('personalSettings').classList.contains('open')) return closeSettings()
  if ($('drawerBackdrop').classList.contains('open')) return closeHistory()
  if ($('quickMenu').classList.contains('open')) return closeQuickMenu()
  if (page === 'business') {
    if ($('businessOrder').style.display === 'block') return closeBusinessForm()
    if ($('businessPanel').style.display === 'block') return closeBusinessPanel()
  }
  if (page !== 'home') showScreen('home')
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault()
    navigateBack()
  }
})
document.addEventListener('DOMContentLoaded', () => {
  tg = window.Telegram?.WebApp
  // Идентификатор для разделения локального кеша. Доступ к серверу требует проверки подписи.
  const id = String(tg?.initDataUnsafe?.user?.id || '')
  profile = /^[1-9]\d{0,18}$/.test(id)
    ? 'tg' + id
    : tg?.initData || location.hash.includes('tgWebAppData')
      ? 'session-' + uid()
      : 'browser'
  try {
    tg?.ready?.()
    tg?.expand?.()
    tg?.BackButton?.onClick?.(navigateBack)
    tg?.onEvent?.('viewportChanged', syncAppViewport)
    tg?.onEvent?.('safeAreaChanged', syncAppViewport)
    tg?.onEvent?.('contentSafeAreaChanged', syncAppViewport)
  } catch {}
  initializeRobot()
  showScreen('home')
  if (cfg.coreUrl) {
    profile = 'session-' + uid()
    if (tg?.initData) {
      $('home').inert = true
      const box = el('p', 'Проверяю вход через Telegram…', 'inlineHint')
      $('home').prepend(box)
      cloud('whoami', {})
        .then((r) => {
          if (!/^[1-9]\d{0,18}$/.test(r.owner)) throw Error('Проверь ответ сервера.')
          profile = 'tg' + r.owner
          loadPersonal()
          box.remove()
        })
        .catch((e) => {
          box.textContent = e.message + ' Переписки с устройства не открыты.'
        })
        .finally(() => {
          $('home').inert = false
        })
    } else $('home').prepend(el('p', 'Открой Mini App из Telegram для доступа к серверу.', 'inlineHint'))
  } else loadPersonal()
  const resize = () => {
    syncAppViewport()
    if (page === 'personal' && document.activeElement === $('messageInput'))
      requestAnimationFrame(scrollToBottom)
  }
  window.visualViewport?.addEventListener('resize', resize)
  window.visualViewport?.addEventListener('scroll', syncAppViewport)
  window.addEventListener('resize', resize)
  $('messageInput').addEventListener('focus', () => setTimeout(resize, 200))

  if (!Recognition) $('micButton').title = 'Используй диктовку клавиатуры'
  if (!window.speechSynthesis) {
    sayAnswers = false
    $('soundToggle').disabled = true
    $('soundToggle').setAttribute('aria-pressed', 'false')
  }
})
