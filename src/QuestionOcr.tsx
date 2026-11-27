import { useEffect, useRef, useState } from 'react'
import { ScanText } from 'lucide-react'
import { ReadAloud } from './ReadAloud'
import type { Region } from './worksheet'

export function QuestionOcr({ image, area, onApply }: { image: string; area: Region; onApply?: (value: string) => void }) {
  const [preview, setPreview] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const active = useRef<AbortController | null>(null)

  useEffect(() => () => active.current?.abort(), [])

  async function scan() {
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setPreview('')
    setMessage(onApply ? 'Scanning the marked question area…' : 'Scanning the selected text…')
    try {
      const { recognizeQuestion } = await import('./ocr')
      controller.signal.throwIfAborted()
      const text = await recognizeQuestion(image, area, controller.signal, onApply ? 400 : 2200)
      if (!controller.signal.aborted) {
        setPreview(text)
        setMessage(text ? onApply ? 'Check the extracted text before using it.' : '' : 'No printed text found in this area.')
      }
    } catch {
      if (!controller.signal.aborted) setMessage(onApply
        ? 'Could not scan this area. You can try again or enter the text manually.'
        : 'Could not scan this area. Try selecting a smaller area with printed text.')
    } finally {
      if (active.current === controller) active.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return <div className="question-ocr">
    <button className="secondary small" type="button" disabled={pending} onClick={() => void scan()}>
      <ScanText size={16} aria-hidden="true" /> {onApply ? 'Scan question text' : 'Scan selected text'}
    </button>
    {pending && <button className="link-button" type="button" onClick={() => {
      active.current?.abort()
      setPending(false)
      setMessage('')
    }}>Cancel scan</button>}
    {message && <p className="field-help" role="status">{message}</p>}
    {preview && (onApply ? <>
      <label className="field-label" htmlFor="ocr-preview">Extracted text</label>
      <textarea id="ocr-preview" value={preview} rows={2} maxLength={400} onChange={event => setPreview(event.target.value)} />
      <button className="secondary small" type="button" disabled={!preview.trim()} onClick={() => {
        onApply(preview.trim())
        setPreview('')
        setMessage('')
      }}>Use extracted text</button>
    </> : <div className="scanned-text">
      <p>{preview}</p>
      <ReadAloud prompt={preview} label="Read scanned text aloud" />
    </div>)}
  </div>
}
