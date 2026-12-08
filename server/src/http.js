import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { config } from './config.js'
import { Session, User } from './models.js'

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
export const missing = what => new HttpError(404, 'not_found', what + ' was not found.')
export const checked = (schema, value) => schema.parse(value)
export const escapeRegex = value => value.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&')
const cookie = 'anuvada_session'
const maxAge = 7 * 24 * 60 * 60 * 1000
const secure = config.NODE_ENV === 'production'
const cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/api' }
const jwtOptions = { issuer: 'anuvada', audience: 'anuvada-web', algorithms: ['HS256'] }
export const shapeUser = user => ({
  id: String(user._id), name: user.name, email: user.email, role: user.role, preferences: user.preferences,
})
export async function signIn(res, user) {
  const session = await Session.create({ userId: user._id, expiresAt: new Date(Date.now() + maxAge) })
  const token = jwt.sign({}, config.JWT_SECRET, {
    issuer: jwtOptions.issuer, audience: jwtOptions.audience, subject: String(user._id),
    jwtid: String(session._id), expiresIn: Math.floor(maxAge / 1000), algorithm: 'HS256',
  })
  res.cookie(cookie, token, { ...cookieOptions, maxAge })
}
export function clearSession(res) { res.clearCookie(cookie, cookieOptions) }
export async function identify(req, res, next) {
  const token = req.cookies[cookie]
  if (!token) return next()
  let decoded
  try { decoded = jwt.verify(token, config.JWT_SECRET, jwtOptions) }
  catch { clearSession(res); return next() }
  if (!/^[a-f0-9]{24}$/.test(decoded?.jti || '') || !/^[a-f0-9]{24}$/.test(decoded?.sub || '')) {
    clearSession(res)
    return next()
  }
  const session = await Session.exists({ _id: decoded.jti, userId: decoded.sub, expiresAt: { $gt: new Date() } })
  if (session) req.user = await User.findById(decoded.sub).lean()
  if (req.user) req.sessionId = decoded.jti
  else clearSession(res)
  next()
}
export function authenticated(req, res, next) {
  if (!req.user) throw new HttpError(401, 'authentication_required', 'Sign in to use this feature.')
  next()
}
export function administrator(req, res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'forbidden', 'This feature requires an administrator account.')
  next()
}
export function ensureOrigin(req, res, next) {
  if (['GET', 'OPTIONS', 'HEAD'].includes(req.method)) return next()
  const origin = req.get('origin')
  if ((origin && ![config.CLIENT_URL, config.PUBLIC_ORIGIN].includes(origin))
    || (!origin && req.get('sec-fetch-site') === 'cross-site')) {
    throw new HttpError(403, 'origin_rejected', 'This request did not originate from Anuvada.')
  }
  // A cross-origin form cannot add this header; browser preflight also checks CORS.
  if (req.get('x-anuvada-request') !== '1') throw new HttpError(403, 'csrf_rejected', 'Required request header is missing.')
  next()
}
export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error)
  if (error instanceof z.ZodError) {
    const first = error.issues[0]
    const path = first.path.join('.')
    return res.status(400).json({ error: { code: 'invalid_input', message: (path ? path + ' — ' : '') + first.message } })
  }
  if (error instanceof HttpError) return res.status(error.status).json({ error: { code: error.code, message: error.message } })
  if (error.code === 11000) return res.status(409).json({ error: { code: 'already_exists', message: 'This item already exists.' } })
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'invalid_json', message: 'The request must contain valid JSON.' } })
  if (error.type === 'entity.too.large') return res.status(413).json({ error: { code: 'request_too_large', message: 'The request exceeds the upload limit.' } })
  if (req.destroyed || res.destroyed) return
  console.error('Anuvada API error', error.name, error.code || '')
  res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong. Please try again.' } })
}
