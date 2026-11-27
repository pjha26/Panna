import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { LibraryEntry } from './worksheet-library'

function ManageWorksheet({ entry, busy, onChange }: {
  entry: LibraryEntry
  busy: boolean
  onChange: (entry: LibraryEntry) => void
}) {
  const [folder, setFolder] = useState(entry.folder ?? '')
  return <details className="library-management">
    <summary>Organize selected worksheet</summary>
    <form className="library-fields" onSubmit={event => {
      event.preventDefault()
      onChange({ ...entry, folder: folder.trim() || undefined })
    }}>
      <label className="field-label">Folder name<input value={folder} onChange={event => setFolder(event.target.value)} maxLength={60} /></label>
      <button className="secondary small" disabled={busy || folder.trim() === (entry.folder ?? '')}>Move to folder</button>
      <button className="link-button danger" type="button" disabled={busy}
        onClick={() => onChange({ ...entry, trashedAt: Date.now() })}><Trash2 size={15} aria-hidden="true" /> Move to trash</button>
    </form>
  </details>
}

export function WorksheetLibrary({ entries, selected, busy, onSelect, onChange }: {
  entries: LibraryEntry[]
  selected: string
  busy: boolean
  onSelect: (id: string) => void
  onChange: (entry: LibraryEntry) => void
}) {
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState('')
  const [sort, setSort] = useState('recent')
  const active = entries.filter(entry => !entry.trashedAt)
  const trashed = entries.filter(entry => entry.trashedAt)
  const folders = [...new Set(active.flatMap(entry => entry.folder ? [entry.folder] : []))].sort((left, right) => left.localeCompare(right))
  const activeFolder = folders.includes(folder) ? folder : ''
  const current = active.find(entry => entry.id === selected)
  const visible = active.filter(entry => (!activeFolder || entry.folder === activeFolder) &&
    entry.worksheet.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  visible.sort((left, right) => sort === 'name'
    ? left.worksheet.title.localeCompare(right.worksheet.title)
    : right.updatedAt - left.updatedAt)

  return <section className="worksheet-library pane" aria-labelledby="library-title">
    <div className="editor-heading">
      <h2 id="library-title">My worksheets</h2>
      <button className="secondary small" type="button" disabled={busy} onClick={() => onSelect(crypto.randomUUID())}>
        <Plus size={16} aria-hidden="true" /> New worksheet
      </button>
    </div>
    {active.length ? <>
      <div className="library-fields">
        <label className="field-label">Find a worksheet<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        {!!folders.length && <label className="field-label">Filter by folder<select value={activeFolder} onChange={event => setFolder(event.target.value)}>
          <option value="">All folders</option>
          {folders.map(name => <option key={name}>{name}</option>)}
        </select></label>}
        <label className="field-label">Sort worksheets<select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="recent">Most recent</option><option value="name">Title A–Z</option>
        </select></label>
      </div>
      {visible.length ? <ul className="library-items">
        {visible.map(entry => <li key={entry.id}>
          <button className="secondary small" type="button" disabled={busy}
            aria-pressed={entry.id === selected} onClick={() => onSelect(entry.id)}>{entry.worksheet.title}</button>
        </li>)}
      </ul> : <p className="field-help" role="status">No worksheets match your search.</p>}
    </> : <p className="field-help">Worksheets you save on this device will appear here.</p>}
    {current && <ManageWorksheet key={`${current.id}:${current.folder}`} entry={current} busy={busy} onChange={onChange} />}
    {!!trashed.length && <details className="library-management">
      <summary>Trash</summary>
      <ul className="library-items">
        {trashed.map(entry => <li key={entry.id}>
          <button className="secondary small" disabled={busy} onClick={() => onChange({ ...entry, trashedAt: undefined })}>Restore {entry.worksheet.title}</button>
        </li>)}
      </ul>
    </details>}
  </section>
}
