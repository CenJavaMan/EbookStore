/**
 * Talking to Payload's REST API from the "Add a book" page, including the two ways a file can travel:
 *
 *  - small files go through the server like any admin upload;
 *  - large files go straight from the browser to the storage bucket with a short-lived signed URL, then the
 *    server is told about them (Payload's "client uploads"). The server still reads the file back and checks
 *    its real type before accepting it. Needed because serverless hosts cap request bodies (Vercel: 4.5 MB).
 */

/** Anything bigger than this cannot be sent through the server on Vercel. */
export const THROUGH_SERVER_LIMIT = 4 * 1024 * 1024

export class ApiError extends Error {}

type ErrorBody = { errors?: { message?: string; data?: { errors?: { message?: string; path?: string }[] } }[] }

const messageOf = (body: unknown, status: number): string => {
  const errors = (body as ErrorBody | null)?.errors ?? []
  const detailed = errors.flatMap((e) => e.data?.errors ?? []).map((e) => (e.path ? `${e.path}: ${e.message}` : e.message))
  const text = (detailed.length ? detailed : errors.map((e) => e.message)).filter(Boolean).join(' · ')
  return text || `The server answered ${status}.`
}

export async function send<T = { doc: { id: number } }>(path: string, method: 'POST' | 'PATCH', body: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'include',
    ...(body instanceof FormData ? { body } : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  })
  const json = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(messageOf(json, response.status))
  return json as T
}

/** PUT with progress (fetch cannot report upload progress). */
function put(url: string, file: File, headers: Record<string, string>, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', url)
    for (const [name, value] of Object.entries(headers)) {
      // The browser sets Content-Length itself and refuses to let a script do it.
      if (name.toLowerCase() !== 'content-length') request.setRequestHeader(name, value)
    }
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total)
    request.onload = () => (request.status < 300 ? resolve() : reject(new ApiError(`Storage refused the upload (${request.status}).`)))
    request.onerror = () => reject(new ApiError('Could not reach the file storage. Check the connection; if it keeps failing, the storage CORS rules need this website (see docs/storage.md).'))
    request.send(file)
  })
}

type Signed = { url: string; headers: Record<string, string>; filename: string; clientUploadContext: { prefix?: string; signedReceipt: string } }

/** Creates one document in an upload collection (covers, book-files) and returns its id. */
export async function uploadDocument(args: {
  collection: 'covers' | 'book-files'
  file: File
  mimeType: string
  data: Record<string, unknown>
  direct: boolean
  onProgress: (fraction: number) => void
}): Promise<number> {
  const { collection, file, mimeType, data, direct, onProgress } = args
  const form = new FormData()
  form.append('_payload', JSON.stringify(data))

  if (file.size > THROUGH_SERVER_LIMIT) {
    if (!direct) throw new ApiError(`"${file.name}" is larger than 4 MB and direct uploads are not switched on for this site (see docs/storage.md).`)
    const signed = await send<Signed>('/api/storage-s3-generate-signed-url', 'POST', { collectionSlug: collection, filename: file.name, filesize: file.size, mimeType })
    await put(signed.url, file, signed.headers, onProgress)
    // Instead of the bytes, hand the server the signed receipt for what was just stored.
    form.append('file', JSON.stringify({ filename: signed.filename, mimeType, size: file.size, clientUploadContext: signed.clientUploadContext }))
  } else {
    form.append('file', new File([file], file.name, { type: mimeType }))
  }
  onProgress(1)
  const created = await send(`/api/${collection}`, 'POST', form)
  return created.doc.id
}
