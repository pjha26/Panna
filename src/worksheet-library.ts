import { loadLocalWorksheet, type Worksheet } from './worksheet'

export interface LibraryEntry {
  id: string
  worksheet: Worksheet
  updatedAt: number
  folder?: string
  trashedAt?: number
}

const legacyKey = 'page-by-page:worksheet'

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('panna-worksheets', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('worksheets', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveLibraryEntry(entry: LibraryEntry) {
  const database = await openLibrary()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('worksheets', 'readwrite')
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
      transaction.objectStore('worksheets').put(entry)
    })
  } finally {
    database.close()
  }
}

export async function loadLibrary(): Promise<LibraryEntry[]> {
  const database = await openLibrary()
  let entries: LibraryEntry[]
  try {
    entries = await new Promise<LibraryEntry[]>((resolve, reject) => {
      const request = database.transaction('worksheets').objectStore('worksheets').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    database.close()
  }

  const legacy = loadLocalWorksheet()
  if (legacy && !entries.some(entry => entry.id === legacy.id)) {
    const entry = { id: legacy.id, worksheet: legacy, updatedAt: 0 }
    await saveLibraryEntry(entry)
    entries.push(entry)
  }
  if (legacy) {
    try { localStorage.removeItem(legacyKey) } catch { /* The saved library copy remains available. */ }
  }
  return entries.sort((left, right) => right.updatedAt - left.updatedAt)
}
