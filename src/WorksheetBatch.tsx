import { useRef, useState } from 'react'
import { downloadFile, exportWorksheetBatch } from './pdf'
import type { Worksheet } from './worksheet'

const emailDraft = `mailto:?subject=${encodeURIComponent('Completed worksheets')}&body=${encodeURIComponent('I’m sharing my completed worksheets.')}`

export function WorksheetBatch({ worksheets }: { worksheets: Worksheet[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const operation = useRef(0)
  const [selected, setSelected] = useState<string[]>([])
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function prepare() {
    const request = ++operation.current
    setBusy(true)
    setError('')
    setFile(undefined)
    try {
      const result = await exportWorksheetBatch(worksheets.filter(worksheet => selected.includes(worksheet.id)))
      if (operation.current === request) setFile(result)
    } catch (cause) {
      if (operation.current === request) setError(cause instanceof Error ? cause.message : 'The worksheet PDF could not be created.')
    } finally {
      if (operation.current === request) setBusy(false)
    }
  }

  async function share() {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: 'Completed worksheets' })
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Sharing is unavailable. Download the PDF and attach it in your email app.')
    }
  }

  return <>
    <button className="secondary small" type="button" onClick={() => dialog.current?.showModal()}>Send several worksheets</button>
    <dialog ref={dialog} className="batch-dialog" aria-labelledby="batch-title" onClose={() => {
      operation.current++
      setBusy(false)
      setSelected([])
      setFile(undefined)
      setError('')
    }}>
      <div className="dialog-heading">
        <h2 id="batch-title">Send several worksheets</h2>
        <button className="secondary small" type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <p className="field-help">Choose saved worksheets to combine into one PDF.</p>
      <fieldset disabled={busy} className="batch-options">
        <legend>Saved worksheets</legend>
        {worksheets.map(worksheet => <label key={worksheet.id}>
          <input type="checkbox" checked={selected.includes(worksheet.id)} onChange={event => {
            const checked = event.currentTarget.checked
            setSelected(current => checked ? [...current, worksheet.id] : current.filter(id => id !== worksheet.id))
            setFile(undefined)
            setError('')
          }} />
          {worksheet.title}
        </label>)}
      </fieldset>
      {error && <p role="alert" className="error-message">{error}</p>}
      <button type="button" className="primary small" disabled={!selected.length || busy} onClick={() => void prepare()}>
        {busy ? 'Preparing PDF…' : 'Prepare PDF'}
      </button>
      {file && <div className="batch-ready">
        <p role="status" className="field-help">Your combined PDF is ready. Download it before attaching it to an email.</p>
        <div className="assignment-actions">
          <button type="button" className="secondary small" onClick={() => downloadFile(file)}>Download combined PDF</button>
          {navigator.canShare?.({ files: [file] }) && <button type="button" className="secondary small" onClick={() => void share()}>Share combined PDF</button>}
          <a className="link-button" href={emailDraft}>Open email draft</a>
        </div>
      </div>}
    </dialog>
  </>
}
