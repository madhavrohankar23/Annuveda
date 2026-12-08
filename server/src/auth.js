import { Router } from 'express'
import bcrypt from 'bcryptjs'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { User, Session, Conversation, Message, Bookmark, Feedback, Book } from './models.js'
import { authenticated, checked, clearSession, HttpError, shapeUser, signIn } from './http.js'
import { email, password, preferences } from './schemas.js'

const name = z.string().trim().min(2).max(80)
const credentials = z.strictObject({ email, password })
const loginPassword = z.string().min(1).max(120)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 25, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many sign-in attempts. Please try again later.' } },
})
const dummy = bcrypt.hashSync('anuvada-bcrypt-timing-placeholder', 12)
export const authRoutes = Router()
authRoutes.post('/register', limiter, async (req, res) => {
  const data = checked(credentials.extend({ name }), req.body)
  const passwordHash = await bcrypt.hash(data.password, 12)
  let user
  try {
    user = await User.create({ email: data.email, name: data.name, passwordHash })
  } catch (error) {
    if (error.code !== 11000) throw error
    throw new HttpError(409, 'already_exists', 'An account already uses this email address. Sign in to continue.')
  }
  await signIn(res, user)
  res.status(201).json({ user: shapeUser(user) })
})
authRoutes.post('/login', limiter, async (req, res) => {
  const data = checked(credentials.extend({ password: loginPassword }), req.body)
  const user = await User.findOne({ email: data.email }).select('+passwordHash').lean()
  const valid = Buffer.byteLength(data.password, 'utf8') <= 72 && await bcrypt.compare(data.password, user?.passwordHash || dummy)
  if (!valid || !user) throw new HttpError(401, 'invalid_credentials', 'Check your email and password and try again.')
  if (req.sessionId) await Session.deleteOne({ _id: req.sessionId })
  await signIn(res, user)
  res.json({ user: shapeUser(user) })
})
authRoutes.post('/logout', async (req, res) => {
  if (req.sessionId) await Session.deleteOne({ _id: req.sessionId })
  clearSession(res)
  res.status(204).end()
})
authRoutes.get('/me', (req, res) => res.json({ user: req.user ? shapeUser(req.user) : null }))
authRoutes.patch('/profile', authenticated, async (req, res) => {
  const data = checked(z.strictObject({ name: name.optional(), preferences: preferences.partial().optional() }), req.body)
  if (data.preferences?.defaultBook && !await Book.exists({ slug: data.preferences.defaultBook, isActive: true })) {
    throw new HttpError(400, 'invalid_book', 'Choose an active book for your default source.')
  }
  const fields = {}
  if (data.name) fields.name = data.name
  for (const [key, value] of Object.entries(data.preferences || {})) fields['preferences.' + key] = value
  const user = Object.keys(fields).length
    ? await User.findByIdAndUpdate(req.user._id, { $set: fields }, { returnDocument: 'after' }).lean() : req.user
  if (!user) throw new HttpError(401, 'authentication_required', 'Sign in to use this feature.')
  res.json({ user: shapeUser(user) })
})
authRoutes.delete('/account', authenticated, limiter, async (req, res) => {
  const data = checked(z.strictObject({ password: loginPassword }), req.body)
  const userId = req.user._id
  const user = await User.findById(userId).select('+passwordHash').lean()
  if (!user || Buffer.byteLength(data.password, 'utf8') > 72 || !await bcrypt.compare(data.password, user.passwordHash)) {
    throw new HttpError(403, 'invalid_credentials', 'The password did not match.')
  }
  await Conversation.updateMany({ userId }, { deletedAt: new Date() })
  await Promise.all([
    Conversation.deleteMany({ userId }), Message.deleteMany({ userId }),
    Bookmark.deleteMany({ userId }), Feedback.deleteMany({ userId }),
  ])
  await User.deleteOne({ _id: userId })
  await Promise.all([Session.deleteMany({ userId }), Conversation.deleteMany({ userId }), Message.deleteMany({ userId }), Bookmark.deleteMany({ userId }), Feedback.deleteMany({ userId })])
  clearSession(res)
  res.status(204).end()
})
