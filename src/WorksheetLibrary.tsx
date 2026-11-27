import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { LibraryEntry } from './worksheet-library'

export function WorksheetLibrary({ entries, selected, busy, onSelect }: {
  entries: LibraryEntry[]
  selected: string
  busy: boolean
  onSelect: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const visible = entries.filter(entry => entry.worksheet.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  return <section className="worksheet-library pane" aria-labelledby="library-title">
    <div className="editor-heading">
      <h2 id="library-title">My worksheets</h2>
      <button className="secondary small" type="button" disabled={busy} onClick={() => onSelect(crypto.randomUUID())}>
        <Plus size={16} aria-hidden="true" /> New worksheet
      </button>
    </div>
    {entries.length ? <>
      <label className="field-label" htmlFor="library-search">Find a worksheet</label>
      <input id="library-search" type="search" value={query} onChange={event => setQuery(event.target.value)} />
      {visible.length ? <ul className="library-items">
        {visible.map(entry => <li key={entry.id}>
          <button className="secondary small" type="button" disabled={busy}
            aria-pressed={entry.id === selected} onClick={() => onSelect(entry.id)}>{entry.worksheet.title}</button>
        </li>)}
      </ul> : <p className="field-help" role="status">No worksheets match your search.</p>}
    </> : <p className="field-help">Worksheets you save on this device will appear here.</p>}
  </section>
}
