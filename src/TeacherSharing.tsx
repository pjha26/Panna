import { ClerkProvider, SignInButton, UserButton, useAuth } from '@clerk/react'
import { useEffect, useState } from 'react'
import { Link, Copy } from 'lucide-react'
import { assignmentUrl, listAssignments, publishWorksheet, revokeAssignment, type Assignment } from './cloud'
import type { Worksheet } from './worksheet'

function SharingControls({ worksheet, getToken }: {
  worksheet: Worksheet | null
  getToken: () => Promise<string | null>
}) {
  const canPublish = !!worksheet && !worksheet.extraPages?.length
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [latest, setLatest] = useState<{ id: string; url: string }>()
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revokeId, setRevokeId] = useState<string>()

  useEffect(() => {
    let current = true
    void getToken().then(token => token ? listAssignments(token) : []).then(
      items => { if (current) setAssignments(items) },
      cause => { if (current) setError(cause instanceof Error ? cause.message : 'Links could not be loaded.') },
    ).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [getToken])

  async function run(action: (token: string) => Promise<void>) {
    setPending(true)
    setError('')
    setNotice('')
    try {
      const token = await getToken()
      if (!token) throw new Error('Your session ended. Sign in again.')
      await action(token)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This action could not be completed.')
    } finally {
      setPending(false)
    }
  }

  return <>
    <p className="field-help">
      {!worksheet ? 'Save the current worksheet to publish it.' : canPublish
        ? `Publish a copy of the saved worksheet “${worksheet.title}”. Links expire after 7 days.`
        : 'Assignment links currently accept one-page worksheets. You can open and export every page on this device.'}
    </p>
    <button className="secondary full" disabled={!canPublish || loading || pending} onClick={() => {
      if (!canPublish) return
      void run(async token => {
        const published = await publishWorksheet(worksheet, token)
        setLatest({ id: published.id, url: assignmentUrl(published.token) })
        const { id, title, expiresAt } = published
        setAssignments(items => [{ id, title, expiresAt }, ...items])
        setNotice('Your assignment link is ready.')
      })
    }}><Link size={16} aria-hidden="true" /> Publish saved worksheet</button>
    {loading && <p className="field-help" role="status">Loading assignment links…</p>}
    {latest && <div className="assignment-copy">
      <label className="field-label" htmlFor="assignment-url">Copy and share this link</label>
      <input id="assignment-url" readOnly value={latest.url} onFocus={event => event.currentTarget.select()} />
      <button className="secondary small" onClick={async () => {
        try {
          await navigator.clipboard.writeText(latest.url)
          setNotice('Assignment link copied.')
        } catch {
          setNotice('Select and copy the link from the field.')
        }
      }}><Copy size={14} aria-hidden="true" /> Copy link</button>
    </div>}
    {assignments.length > 0 && <ul className="assignment-list">
      {assignments.map(item => <li key={item.id}>
        <div><strong>{item.title}</strong><p className="field-help">Expires {new Date(item.expiresAt).toLocaleDateString()}</p></div>
        {revokeId === item.id ? <div className="assignment-actions">
          <button className="secondary small" disabled={pending} onClick={() => setRevokeId(undefined)}>Cancel</button>
          <button className="secondary small danger" disabled={pending} onClick={() => void run(async token => {
            await revokeAssignment(item.id, token)
            setAssignments(items => items.filter(link => link.id !== item.id))
            setLatest(value => value?.id === item.id ? undefined : value)
            setRevokeId(undefined)
            setNotice('Assignment link revoked.')
          })}>Confirm revoke</button>
        </div> : <button className="link-button danger" disabled={pending} onClick={() => setRevokeId(item.id)}>Revoke</button>}
      </li>)}
    </ul>}
    {error && <p className="error-message" role="alert">{error}</p>}
    {notice && <p className="draft-status" role="status">{notice}</p>}
  </>
}

function TeacherAccount({ worksheet }: { worksheet: Worksheet | null }) {
  const { isLoaded, isSignedIn, getToken, userId } = useAuth()
  return <section className="sharing-panel" aria-labelledby="assignment-heading">
    <div className="editor-heading">
      <h2 id="assignment-heading">Assignment links</h2>
      {isSignedIn && <UserButton />}
    </div>
    {!isLoaded ? <p className="field-help" role="status">Checking teacher access…</p> :
      isSignedIn ? <SharingControls key={userId} worksheet={worksheet} getToken={getToken} /> :
        <SignInButton mode="modal"><button className="secondary full">Teacher sign-in</button></SignInButton>}
  </section>
}

export default function TeacherSharing({ publishableKey, worksheet }: { publishableKey: string; worksheet: Worksheet | null }) {
  return <ClerkProvider publishableKey={publishableKey}>
    <TeacherAccount worksheet={worksheet} />
  </ClerkProvider>
}
