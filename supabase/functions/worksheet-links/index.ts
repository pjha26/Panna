import { verifyToken } from 'npm:@clerk/backend@3.33.0'
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { hashLink, hex, isRecord, linkPattern, parseWorksheet, readBody, RequestError, uuidPattern } from './input.ts'

const bucket = 'worksheet-pages'
const origins = (Deno.env.get('PANNA_ALLOWED_ORIGINS') ?? '').split(',').map(value => value.trim()).filter(Boolean)
const clerkKey = Deno.env.get('CLERK_JWT_KEY')?.replaceAll('\\n', '\n')
const url = Deno.env.get('SUPABASE_URL')
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

function database() {
  if (!url || !serviceKey) throw new RequestError(503, 'Assignment sharing is unavailable.')
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

type Database = ReturnType<typeof database>

async function teacherId(request: Request, origin: string) {
  if (!clerkKey) throw new RequestError(503, 'Teacher sign-in is unavailable.')
  const match = request.headers.get('authorization')?.match(/^Bearer ([a-zA-Z0-9._-]{1,8192})$/i)
  if (!match) throw new RequestError(401, 'Sign in as a teacher to manage assignments.')

  let claims
  try {
    claims = await verifyToken(match[1], { jwtKey: clerkKey, authorizedParties: [origin] })
  } catch {
    throw new RequestError(401, 'Your teacher session is invalid or expired.')
  }

  if (claims.azp !== origin || typeof claims.sid !== 'string' || !claims.sid.startsWith('sess_') ||
    typeof claims.sub !== 'string' || !/^user_[a-zA-Z0-9]+$/.test(claims.sub)) {
    throw new RequestError(401, 'Your teacher session is invalid or expired.')
  }
  if (!isRecord(claims.metadata) || claims.metadata.role !== 'teacher') {
    throw new RequestError(403, 'This account does not have teacher access.')
  }
  return claims.sub
}

async function publish(db: Database, ownerId: string, value: unknown) {
  const worksheet = parseWorksheet(value)
  const versionId = crypto.randomUUID()
  const pagePaths = worksheet.pages.map((_, index) => `${ownerId}/${versionId}-${index + 1}.jpg`)
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const tokenHash = await hashLink(token)
  const storage = db.storage.from(bucket)
  try {
    for (const [index, page] of worksheet.pages.entries()) {
      const { error } = await storage.upload(pagePaths[index], page, {
        contentType: 'image/jpeg', cacheControl: '60', upsert: false,
      })
      if (error) throw new Error('Image upload failed')
    }
  } catch (error) {
    await storage.remove(pagePaths).catch(() => undefined)
    throw error
  }

  const { data, error, status } = await db.rpc('publish_worksheet_with_pages', {
    p_owner_id: ownerId,
    p_version_id: versionId,
    p_title: worksheet.title,
    p_page_path: pagePaths[0],
    p_extra_page_paths: pagePaths.slice(1),
    p_questions: worksheet.questions,
    p_token_hash: tokenHash,
  }).single<{ link_id: string; expires_at: string }>()

  if (error) {
    // A known SQL rejection rolls back the transaction. Retain the object
    // if the database outcome is uncertain so a committed link can still open.
    if (status >= 400 && status < 500 && /^[0-9A-Z]{5}$/.test(error.code)) {
      await storage.remove(pagePaths)
    }
    throw new Error('Publication failed')
  }
  if (!data) throw new Error('Publication returned no link')
  return { id: data.link_id, title: worksheet.title, expiresAt: data.expires_at, token }
}

async function resolve(db: Database, token: unknown) {
  if (typeof token !== 'string' || !linkPattern.test(token)) {
    throw new RequestError(400, 'This worksheet link is incomplete or invalid.')
  }
  const { data, error } = await db.from('share_links')
    .select('expires_at, worksheet_versions!inner(id,title,page_path,extra_page_paths,questions)')
    .eq('token_hash', await hashLink(token))
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle<{
      expires_at: string
      worksheet_versions: { id: string; title: string; page_path: string; extra_page_paths: string[]; questions: unknown }
    }>()
  if (error) throw new Error('Assignment lookup failed')
  if (!data) throw new RequestError(404, 'This worksheet link has expired or was revoked.')
  const page = data.worksheet_versions
  const secondsLeft = Math.floor((Date.parse(data.expires_at) - Date.now()) / 1000)
  if (secondsLeft < 1) throw new RequestError(404, 'This worksheet link has expired.')
  const paths = [page.page_path, ...(page.extra_page_paths ?? [])]
  const signed = await Promise.all(paths.map(path => db.storage.from(bucket).createSignedUrl(path, Math.min(secondsLeft, 120))))
  const urls = signed.map(result => {
    if (result.error || !result.data) throw new Error('Worksheet image URL could not be created')
    return result.data.signedUrl
  })
  return { id: page.id, title: page.title, questions: page.questions, image: urls[0], extraPages: urls.length > 1 ? urls.slice(1) : undefined }
}

async function list(db: Database, ownerId: string) {
  const { data, error } = await db.from('share_links')
    .select('id, expires_at, worksheet_versions!inner(title)')
    .eq('owner_id', ownerId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .returns<Array<{ id: string; expires_at: string; worksheet_versions: { title: string } }>>()
  if (error) throw new Error('Assignment list failed')
  return data.map(link => ({ id: link.id, title: link.worksheet_versions.title, expiresAt: link.expires_at }))
}

async function revoke(db: Database, ownerId: string, id: unknown) {
  if (typeof id !== 'string' || !uuidPattern.test(id)) throw new RequestError(400, 'This assignment ID is invalid.')
  const { data, error } = await db.from('share_links').update({ revoked_at: new Date().toISOString() })
    .eq('id', id).eq('owner_id', ownerId).is('revoked_at', null).select('id').maybeSingle()
  if (error) throw new Error('Assignment revocation failed')
  if (!data) throw new RequestError(404, 'This assignment is unavailable or has already been revoked.')
  return { revoked: true }
}

Deno.serve(async request => {
  const origin = request.headers.get('origin') ?? ''
  const allowed = origins.includes(origin)
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Vary': 'Origin' })
  if (allowed) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type')
  }
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers })
  if (!allowed) return json({ error: 'This origin cannot access assignment sharing.' }, 403)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  try {
    const ownerId = request.headers.has('authorization') ? await teacherId(request, origin) : null
    const body = await readBody(request, ownerId !== null)
    if (body.action === 'resolve') return json(await resolve(database(), body.token))
    const publishing = body.action === 'publish' || body.action === 'publish-pages' || body.action === 'publish-activity'
    if (!publishing && body.action !== 'list' && body.action !== 'revoke') {
      return json({ error: 'This assignment action is unavailable.' }, 400)
    }
    if (!ownerId) throw new RequestError(401, 'Sign in as a teacher to manage assignments.')
    const db = database()
    if (publishing) return json(await publish(db, ownerId, body.worksheet), 201)
    if (body.action === 'list') return json(await list(db, ownerId))
    return json(await revoke(db, ownerId, body.id))
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status)
    console.error('Panna assignment request failed')
    return json({ error: 'Assignment sharing is temporarily unavailable.' }, 500)
  }
})
