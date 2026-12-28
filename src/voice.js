// Распознавание запускается только по нажатию. Разговор и диктовка разделены.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
let recorder = null,
  voiceTurn = 0,
  voiceMode = 'idle',
  sayAnswers = true,
  spoken = null
const voiceOpen = () => $('doitVoiceScreen').classList.contains('is-open')
function voiceState(mode, msg) {
  voiceMode = mode
  $('doitVoiceScreen').dataset.state = mode
  $('voiceStatusText').textContent = msg
  $('voiceMicButton').setAttribute(
    'aria-label',
    {
      idle: 'Начать разговор',
      listen: 'Закончить фразу',
      think: 'Остановить запрос',
      talk: 'Остановить ответ',
    }[mode],
  )
}
function stopListening() {
  const r = recorder
  recorder = null
  if (r)
    try {
      r.abort()
    } catch {}
  $('micButton').classList.remove('listening')
  $('micButton').setAttribute('aria-pressed', 'false')
}
function interruptVoice() {
  voiceTurn++
  stopListening()
  if (voiceMode === 'think') pending?.abort('user')
  if (spoken) {
    spoken = null
    window.speechSynthesis?.cancel()
  }
  voiceState('idle', 'Нажми, чтобы говорить')
}
function openDoitVoice() {
  if (requestInProgress) return note('Дождись ответа или нажми «Стоп».')
  stopListening()
  closeQuickMenu()
  $('messageInput').blur()
  const panel = $('doitVoiceScreen')
  panel.classList.add('is-open')
  panel.setAttribute('aria-hidden', 'false')
  $('voiceMicButton').disabled = !Recognition
  voiceState('idle', Recognition ? 'Нажми на микрофон' : 'Распознавание недоступно')
  $('voiceTranscript').textContent = Recognition
    ? 'Речь распознаёт сервис браузера. Готовая фраза отправится ИИ.'
    : 'Вернись в чат и используй текст или диктовку на клавиатуре.'
  const chat = $('chatMessages').closest('.chat-window')
  if (chat && !chat.contains(panel)) chat.inert = true
  ;(Recognition ? $('voiceMicButton') : panel.querySelector('.voice-close')).focus()
}
function closeDoitVoice() {
  if (!voiceOpen()) return
  interruptVoice()
  const panel = $('doitVoiceScreen')
  panel.classList.remove('is-open')
  const chat = $('chatMessages').closest('.chat-window')
  if (chat) chat.inert = false
  document.querySelector('.voice-launch').focus({ preventScroll: true })
  panel.setAttribute('aria-hidden', 'true')
}
function toggleSound() {
  sayAnswers = !sayAnswers
  $('soundToggle').setAttribute('aria-pressed', String(sayAnswers))
  if (!sayAnswers && voiceMode === 'talk') interruptVoice()
  note(sayAnswers ? 'Озвучивание включено' : 'Ответы только текстом')
}
async function voiceAnswer(text) {
  const turn = ++voiceTurn
  voiceState('think', 'Думаю…')
  $('voiceTranscript').textContent = text
  const answer = await sendMessage(text, true)
  if (turn !== voiceTurn || !voiceOpen()) return
  if (!answer) {
    if (voiceMode === 'think') voiceState('idle', 'Попробуй ещё раз')
    return
  }
  $('voiceTranscript').textContent = answer
  $('voiceTranscript').scrollTop = 0
  const done = (msg) => {
    if (turn === voiceTurn && voiceOpen()) {
      spoken = null
      voiceState('idle', msg)
    }
  }
  if (!sayAnswers) return done('Ответ готов')
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return done('Прочитай ответ на экране')
  try {
    const utter = new SpeechSynthesisUtterance(answer)
    utter.lang = 'ru-RU'
    spoken = utter
    utter.onend = () => done('Задай следующий вопрос')
    utter.onerror = () => done('Озвучивание недоступно. Ответ на экране')
    voiceState('talk', 'Отвечаю…')
    speechSynthesis.speak(utter)
  } catch {
    done('Ответ на экране')
  }
}
function listen(full) {
  const status = (msg) => (full ? voiceState('idle', msg) : hint(msg))
  if (!Recognition) return status('Нет доступа к распознаванию. Попробуй диктовку на клавиатуре.')
  if (requestInProgress) return
  if (recorder) {
    try {
      recorder.stop()
    } catch {
      stopListening()
      status('Микрофон выключен')
    }
    return
  }
  try {
    const r = new Recognition()
    recorder = r
    r.lang = 'ru-RU'
    r.interimResults = true
    r.continuous = false
    let transcript = ''
    if (full) {
      voiceState('listen', 'Слушаю…')
      $('voiceTranscript').textContent = ''
    } else {
      $('micButton').classList.add('listening')
      $('micButton').setAttribute('aria-pressed', 'true')
      hint('Слушаю. Сервис браузера преобразует речь в текст.')
    }
    r.onresult = (e) => {
      if (recorder !== r) return
      const parts = Array.from(e.results)
      transcript = parts
        .filter((a) => a.isFinal)
        .map((a) => a[0].transcript)
        .join(' ')
        .trim()
      if (full) $('voiceTranscript').textContent = parts.map((a) => a[0].transcript).join(' ')
    }
    r.onerror = (e) => {
      if (recorder !== r) return
      stopListening()
      status(
        {
          'not-allowed': 'Нет разрешения на микрофон. Проверь настройки.',
          'no-speech': 'Ничего не услышал. Попробуй снова.',
          'audio-capture': 'Микрофон недоступен.',
          network: 'Ошибка сервиса распознавания.',
        }[e.error] || 'Диктовка недоступна. Используй текстовый чат.',
      )
    }
    r.onend = () => {
      if (recorder !== r) return
      recorder = null
      stopListening()
      if (!transcript) return status('Ничего не услышал. Попробуй снова.')
      if (full) {
        if (voiceOpen()) voiceAnswer(transcript)
        return
      }
      const input = $('messageInput'),
        next = (input.value + ' ' + transcript).trim()
      if (next.length > input.maxLength) return hint('Фраза не помещается. Сократи сообщение.')
      input.value = next
      resizeInput(input)
      hint('Проверь текст перед отправкой.')
    }
    r.start()
  } catch {
    stopListening()
    status('Не удалось запустить микрофон. Используй текстовый чат.')
  }
}
function voiceTap() {
  if (voiceMode === 'talk' || voiceMode === 'think') interruptVoice()
  else listen(true)
}
function toggleVoiceInput() {
  listen(false)
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (voiceOpen()) interruptVoice()
    else if (recorder) {
      stopListening()
      hint('Микрофон выключен.')
    }
  }
})
