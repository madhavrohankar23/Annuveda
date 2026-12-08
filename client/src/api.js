const base = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export async function api(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(base + path, {
    method, signal, credentials: 'include',
    headers: { 'X-Anuvada-Request': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  if (response.status === 204) return null
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload) {
    const error = new Error(payload?.error?.message || (response.status === 429 ? 'Please wait a moment and try again.' : 'The service is unavailable. Please try again.'))
    error.status = response.status
    error.code = payload?.error?.code
    throw error
  }
  return payload
}
export function params(values) {
  const search = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value != null))
  return search.size ? '?' + search : ''
}
export function askLink({ book, passage } = {}) {
  return '/explore' + params({ book, passage })
}
