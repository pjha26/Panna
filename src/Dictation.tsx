import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable'
type Options = { langs: string[]; processLocally: true }
type Recognition = {
  lang: string
  processLocally: boolean
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type Recognizer = {
  new(): Recognition
  available: (options: Options) => Promise<Availability>
  install: (options: Options) => Promise<boolean>
}

function getRecognizer() {
  const browser = window as Window & { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer }
  const candidates = [browser.SpeechRecognition, browser.webkitSpeechRecognition]
  return candidates.find(Recognition => Recognition && typeof Recognition.available === 'function' &&
    typeof Recognition.install === 'function' && 'processLocally' in Recognition.prototype)
}

export function Dictation({ prompt, onText }: { prompt: string; onText: (transcript: string) => void }) {
  const [lang, setLang] = useState(/\p{Script=Devanagari}/u.test(prompt) ? 'hi-IN' : 'en-US')
  const [mode, setMode] = useState<'idle' | 'checking' | 'setup' | 'starting' | 'listening' | 'finishing'>('idle')
  const [message, setMessage] = useState('')
  const active = useRef<Recognition | undefined>(undefined)
  const attempt = useRef(0)
  const submit = useRef(onText)
  useEffect(() => { submit.current = onText }, [onText])
  useEffect(() => () => {
    attempt.current++
    const recognition = active.current
    active.current = undefined
    recognition?.abort()
  }, [])

  const Recognizer = getRecognizer()
  if (!Recognizer) return null
  const API = Recognizer
  const busy = mode !== 'idle' && mode !== 'setup'

  async function start(install: boolean) {
    if (busy) return
    const id = ++attempt.current
    const options: Options = { langs: [lang], processLocally: true }
    setMode('checking')
    setMessage(install ? 'Downloading the language pack…' : '')
    try {
      if (install) {
        const installed = await API.install(options)
        if (attempt.current !== id) return
        setMode(installed ? 'idle' : 'setup')
        setMessage(installed ? 'Language pack ready. Choose Start dictation.' : 'The language pack could not be installed. Try again.')
        return
      }
      const available = await API.available(options)
      if (attempt.current !== id) return
      if (available !== 'available') {
        setMode(available === 'unavailable' ? 'idle' : 'setup')
        setMessage(available === 'unavailable' ? 'This device does not have on-device dictation for this language.' :
          'Download the language pack to dictate on this device.')
        return
      }
      const recognition = new API()
      recognition.lang = lang
      recognition.processLocally = true
      recognition.onstart = () => {
        if (active.current !== recognition) return
        setMode('listening')
        setMessage('Listening…')
      }
      recognition.onresult = event => {
        if (active.current !== recognition) return
        const text = Array.from(event.results).slice(event.resultIndex)
          .filter(result => result.isFinal).map(result => result[0].transcript.trim()).join(' ').trim()
        if (text) submit.current(text)
      }
      recognition.onerror = event => {
        if (active.current !== recognition) return
        setMessage(event.error === 'not-allowed' ? 'Allow microphone access to dictate.' : 'Dictation could not hear your answer. You can try again.')
      }
      recognition.onend = () => {
        if (active.current !== recognition) return
        active.current = undefined
        setMode('idle')
        setMessage(current => current === 'Listening…' ? '' : current)
      }
      active.current = recognition
      setMode('starting')
      recognition.start()
    } catch {
      if (attempt.current !== id) return
      active.current = undefined
      setMode('idle')
      setMessage('On-device dictation could not start in this browser.')
    }
  }

  return <details className="dictation-tools" onToggle={event => {
    if (event.currentTarget.open) return
    attempt.current++
    const recognition = active.current
    active.current = undefined
    recognition?.abort()
    setMode('idle')
    setMessage('')
  }}>
    <summary><Mic size={16} aria-hidden="true" /> Dictate your answer</summary>
    <div className="dictation-controls">
      <label className="field-label">Dictation language
        <select value={lang} disabled={busy} onChange={event => {
          setLang(event.currentTarget.value)
          setMode('idle')
          setMessage('')
        }}><option value="en-US">English</option><option value="hi-IN">हिन्दी</option></select>
      </label>
      {mode === 'listening' ? <button className="secondary small" type="button" onClick={() => {
        setMode('finishing')
        active.current?.stop()
      }}><Square size={14} aria-hidden="true" /> Stop dictation</button> :
        <button className="secondary small" type="button" disabled={busy} onClick={() => void start(mode === 'setup')}>
          {mode === 'setup' ? 'Download language pack' : 'Start dictation'}
        </button>}
    </div>
    {message && <p className="field-help" role="status">{message}</p>}
  </details>
}
