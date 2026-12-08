import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import mongoose from 'mongoose'
import { config, embeddingVersion, hasAI } from './config.js'
import { checkLocalRuntime } from './local-provider.js'
import { Book, Passage } from './models.js'
import { handleError, HttpError, identify, ensureOrigin } from './http.js'
import { authRoutes } from './auth.js'
import { chatRoutes, feedbackRoutes } from './chat.js'
import { libraryRoutes } from './library.js'
import { bookmarkRoutes } from './bookmarks.js'
import { adminRoutes } from './admin.js'

export function createApp({ provider, vectorSearch } = {}) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY)
  app.locals.aiProvider = provider
  app.locals.vectorSearch = vectorSearch
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'https:'],
      upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null,
    } },
    strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false,
  }))
  app.use('/api', cors({
    origin: (origin, done) => done(null, Boolean(origin && [config.CLIENT_URL, config.PUBLIC_ORIGIN].includes(origin))),
    credentials: true,
  }))
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  app.get('/api/health', async (req, res) => {
    const ready = mongoose.connection.readyState === 1
    const local = config.AI_PROVIDER === 'local'
    const [generationReady, embeddingReady] = local
      ? await Promise.all([checkLocalRuntime(config.LOCAL_CHAT_PORT), checkLocalRuntime(config.LOCAL_EMBED_PORT)])
      : [hasAI ? null : false, hasAI ? null : false]
    let activeEmbeddings = null
    if (ready && local) {
      const bookIds = await Book.distinct('slug', { isActive: true })
      const filter = { bookId: { $in: bookIds } }
      const [indexed, total] = await Promise.all([
        Passage.countDocuments({ ...filter, embeddingModel: embeddingVersion }), Passage.countDocuments(filter),
      ])
      activeEmbeddings = { indexed, total }
    }
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable', database: ready ? 'connected' : 'disconnected',
      retrievalMode: config.RETRIEVAL_MODE, generationConfigured: hasAI, guestEnabled: config.ALLOW_GUEST,
      aiProvider: config.AI_PROVIDER, generationReady, embeddingReady, activeEmbeddings,
    })
  })
  app.use('/api', rateLimit({
    windowMs: 60000, limit: 220, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many requests. Please wait and try again.' } },
  }))
  app.use('/api', ensureOrigin)
  app.use('/api/admin/ingest', express.json({ limit: '2mb' }))
  app.use('/api', express.json({ limit: '24kb' }), cookieParser())
  for (const [path, router] of [
    ['/api/auth', authRoutes], ['/api/chat', chatRoutes], ['/api/bookmarks', bookmarkRoutes],
    ['/api/admin', adminRoutes], ['/api/feedback', feedbackRoutes],
  ]) app.use(path, identify, router)
  app.use('/api', libraryRoutes)
  app.use('/api', () => { throw new HttpError(404, 'not_found', 'This API route was not found.') })
  const dist = fileURLToPath(new URL('../../client/dist', import.meta.url))
  if (config.SERVE_CLIENT && existsSync(dist)) {
    app.use(express.static(dist, { index: false }))
    app.get('/{*path}', (req, res) => res.sendFile('index.html', { root: dist }))
  }
  app.use(handleError)
  return app
}
