import { useLayoutEffect, useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'

let readSession: { utterance: SpeechSynthesisUtterance; finish: () => void } | null = null

export function stopReading() {
  const session = readSession
  if (!session) return
  readSession = null
  session.finish()
  window.speechSynthesis.cancel()
}

export function ReadAloud({ prompt, label = 'Read question aloud' }: { prompt: string; label?: string }) {
  const active = useRef<SpeechSynthesisUtterance | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [message, setMessage] = useState('')

  useLayoutEffect(() => () => {
    if (!active.current) return
    if (readSession?.utterance === active.current) {
      readSession = null
      window.speechSynthesis.cancel()
    }
    active.current = null
  }, [])

  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return null

  function toggle() {
    const speech = window.speechSynthesis
    if (active.current) {
      stopReading()
      return
    }

    stopReading()
    const utterance = new SpeechSynthesisUtterance(prompt)
    const language = /\p{Script=Devanagari}/u.test(prompt) ? 'hi' : 'en'
    utterance.lang = language === 'hi' ? 'hi-IN' : 'en-IN'
    const voices = speech.getVoices().filter(voice => voice.localService)
    utterance.voice = voices.find(voice => voice.lang === utterance.lang)
      ?? voices.find(voice => voice.lang.split('-')[0] === language)
      ?? null
    utterance.rate = 0.85
    utterance.onend = () => finish()
    utterance.onerror = () => finish('This question could not be read aloud on this device.')

    function finish(reason = '') {
      if (active.current !== utterance) return
      if (readSession?.utterance === utterance) readSession = null
      active.current = null
      setSpeaking(false)
      setMessage(reason)
    }

    setMessage('')
    active.current = utterance
    readSession = { utterance, finish }
    setSpeaking(true)
    try { speech.speak(utterance) } catch {
      finish('This question could not be read aloud on this device.')
    }
  }

  return <div>
    <button type="button" className="link-button" onClick={toggle}>
      {speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
      {speaking ? 'Stop reading' : label}
    </button>
    {message && <p className="field-help" role="status">{message}</p>}
  </div>
}
