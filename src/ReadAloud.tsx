import { useEffect, useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'

export function ReadAloud({ prompt }: { prompt: string }) {
  const active = useRef<SpeechSynthesisUtterance | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => () => {
    if (!active.current) return
    active.current = null
    window.speechSynthesis.cancel()
  }, [])

  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return null

  function toggle() {
    const speech = window.speechSynthesis
    if (active.current) {
      active.current = null
      speech.cancel()
      setSpeaking(false)
      return
    }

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
      active.current = null
      setSpeaking(false)
      setMessage(reason)
    }

    setMessage('')
    active.current = utterance
    setSpeaking(true)
    try { speech.speak(utterance) } catch {
      finish('This question could not be read aloud on this device.')
    }
  }

  return <div>
    <button type="button" className="link-button" onClick={toggle}>
      {speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
      {speaking ? 'Stop reading' : 'Read question aloud'}
    </button>
    {message && <p className="field-help" role="status">{message}</p>}
  </div>
}
