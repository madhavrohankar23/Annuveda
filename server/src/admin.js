import { Router } from 'express'
import { z } from 'zod'
import { Book, IngestionJob, Passage } from './models.js'
import { catalog } from './library.js'
import { book, id, passage, slug } from './schemas.js'
import { administrator, authenticated, checked, HttpError, missing } from './http.js'
import { hasAI } from './config.js'
import { publicSource } from './retrieval.js'
import { toRecord } from './corpus.js'

export const adminRoutes = Router()
adminRoutes.use(authenticated, administrator)
adminRoutes.get('/books', async (req, res) => res.json({ books: await catalog({ includeInactive: true }), embeddingsConfigured: hasAI }))
adminRoutes.post('/books', async (req, res) => {
  const input = checked(book, req.body)
  const created = await Book.create({ ...input, isActive: false })
  res.status(201).json({ book: created })
})
adminRoutes.patch('/books/:id', async (req, res) => {
  const bookId = checked(slug, req.params.id)
  const input = checked(book.omit({ slug: true }).partial(), req.body)
  if (input.isActive && !await Passage.exists({ bookId })) throw new HttpError(409, 'empty_book', 'Index at least one reviewed passage before activating a book.')
  const updated = await Book.findOneAndUpdate({ slug: bookId }, input, { returnDocument: 'after' }).lean()
  if (!updated) throw missing('Book')
  res.json({ book: updated })
})
adminRoutes.get('/books/:id/passages', async (req, res) => {
  const entry = await Book.findOne({ slug: checked(slug, req.params.id) }).lean()
  if (!entry) throw missing('Book')
  const { page } = checked(z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }), req.query)
  const filter = { bookId: entry.slug }
  const [results, total] = await Promise.all([
    Passage.find(filter).sort({ chapter: 1, verseOrder: 1 }).skip((page - 1) * 20).limit(20).lean(), Passage.countDocuments(filter),
  ])
  res.json({ passages: results.map(p => publicSource(p, entry)), page, total, pageSize: 20 })
})
adminRoutes.post('/ingest', async (req, res) => {
  const input = checked(z.strictObject({
    bookId: slug, kind: z.enum(['upload', 'embed']), passages: z.array(passage).min(1).max(250).optional(),
    reviewed: z.literal(true).optional(), generateEmbeddings: z.boolean().default(false),
  }), req.body)
  if (!await Book.exists({ slug: input.bookId })) throw missing('Book')
  const generateEmbeddings = input.kind === 'embed' || input.generateEmbeddings
  if (generateEmbeddings && !hasAI) throw new HttpError(503, 'embedding_unavailable', 'Enable a local or Gemini AI provider before generating embeddings.')
  if (input.kind === 'upload' && (!input.passages || !input.reviewed)) {
    throw new HttpError(400, 'review_required', 'Review the passages and confirm that you have rights to publish them.')
  }
  if (input.kind === 'embed' && input.passages) throw new HttpError(400, 'invalid_input', 'Embedding jobs use existing passages.')
  const ids = input.passages?.map(item => toRecord(input.bookId, item).passageId) || []
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'duplicate_passages', 'The upload includes duplicate passage references.')
  const totalPassages = input.passages?.length ?? await Passage.countDocuments({ bookId: input.bookId })
  if (!totalPassages) throw new HttpError(400, 'empty_book', 'Upload source passages first.')
  const job = await IngestionJob.create({
    bookId: input.bookId, kind: input.kind, status: 'queued', totalPassages,
    generateEmbeddings, payload: input.passages,
  })
  res.status(202).json({ job: { ...job.toObject(), payload: undefined } })
})
adminRoutes.get('/ingestion-jobs', async (req, res) => {
  res.json({ jobs: await IngestionJob.find().select('-leaseToken -leaseUntil').sort({ createdAt: -1 }).limit(25).lean() })
})
adminRoutes.get('/ingestion-jobs/:id', async (req, res) => {
  const job = await IngestionJob.findById(checked(id, req.params.id)).select('-leaseToken -leaseUntil').lean()
  if (!job) throw missing('Ingestion job')
  res.json({ job })
})
