import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { activeEmbeddingDimensions, config, embeddingVersion } from './config.js'
import { Book, IngestionJob, Passage } from './models.js'
import { book as bookSchema, passage as passageSchema } from './schemas.js'
import { aiProvider } from './provider.js'
import { HttpError, missing } from './http.js'

export function toRecord(bookId, entry) {
  const data = passageSchema.parse(entry)
  const passageId = [bookId, data.chapter, data.verse].filter(value => value !== null).join(':')
  return {
    ...data, passageId, bookId, verseOrder: Number.parseInt(data.verse, 10) || 0,
    contentHash: createHash('sha256').update(JSON.stringify([data.translatedText, data.originalText || ''])).digest('hex'),
  }
}
export async function savePassages(bookId, entries, { preserveMetadata = false } = {}) {
  const records = entries.map(entry => toRecord(bookId, entry))
  if (new Set(records.map(p => p.passageId)).size !== records.length) {
    throw new HttpError(409, 'duplicate_passages', 'The upload contains duplicate passage references.')
  }
  if (!records.length) return 0
  const current = await Passage.find({ passageId: { $in: records.map(p => p.passageId) } }).select('passageId contentHash').lean()
  const hashes = new Map(current.map(p => [p.passageId, p.contentHash]))
  if (records.some(record => hashes.has(record.passageId) && hashes.get(record.passageId) !== record.contentHash)) {
    throw new HttpError(409, 'passage_conflict', 'An existing reference has different wording. Use a separate book entry for a different edition.')
  }
  await Passage.bulkWrite(records.map(record => {
    const { passageId, contentHash, bookId, chapter, verse, verseOrder, originalText, translatedText, ...metadata } = record
    return { updateOne: {
      filter: { passageId, contentHash },
      update: {
        $setOnInsert: { bookId, chapter, verse, verseOrder, ...(originalText ? { originalText } : {}), translatedText, ...(preserveMetadata ? metadata : {}) },
        ...(!preserveMetadata ? { $set: metadata } : {}),
      }, upsert: true,
    } }
  }))
  return records.length
}
export async function seedStarter() {
  const catalog = JSON.parse(await readFile(new URL('../../data/starter.json', import.meta.url), 'utf8'))
  for (const { book, passages } of catalog) {
    const data = bookSchema.parse(book)
    await Book.updateOne({ slug: data.slug }, { $setOnInsert: data }, { upsert: true })
    await savePassages(data.slug, passages, { preserveMetadata: true })
  }
  return catalog.reduce((sum, entry) => sum + entry.passages.length, 0)
}
export const atlasDefinition = () => ({
  name: config.VECTOR_INDEX_NAME, type: 'vectorSearch', definition: { fields: [
    { type: 'vector', path: 'embedding', numDimensions: activeEmbeddingDimensions, similarity: 'cosine' },
    { type: 'filter', path: 'bookId' }, { type: 'filter', path: 'embeddingModel' },
  ] },
})
export async function embedBook(bookId, report = async () => {}, { provider = aiProvider, signal } = {}) {
  if (!provider.enabled) throw new HttpError(503, 'embedding_unavailable', 'Enable a local or Gemini AI provider to generate embeddings.')
  const book = await Book.findOne({ slug: bookId }).lean()
  if (!book) throw missing('Book')
  const all = await Passage.countDocuments({ bookId })
  const matching = { bookId, embeddingModel: { $ne: embeddingVersion } }
  let done = await Passage.countDocuments({ bookId, embeddingModel: embeddingVersion })
  await report(done, all)
  for await (const passage of Passage.find(matching).select('translatedText passageId contentHash').lean().cursor()) {
    signal?.throwIfAborted()
    const embedding = await provider.embed(passage.translatedText, { document: true, title: book.title, signal })
    await Passage.updateOne({ _id: passage._id, contentHash: passage.contentHash }, { embedding, embeddingModel: embeddingVersion })
    await report(++done, all)
  }
  return done
}
const leaseDuration = 90000
export function startIngestionWorker() {
  let working = false
  let stopped = false
  const controller = new AbortController()
  async function poll() {
    if (working || stopped) return
    working = true
    try {
      await IngestionJob.updateMany({ status: 'running', leaseUntil: { $lt: new Date() }, attempts: { $gte: 3 } }, {
        status: 'failed', errorDetails: 'Stopped after three interrupted processing attempts.', completedAt: new Date(),
        $unset: { leaseToken: 1, leaseUntil: 1, payload: 1 },
      })
      const leaseToken = randomUUID()
      const job = await IngestionJob.findOneAndUpdate({ $or: [
        { status: 'queued' }, { status: 'running', leaseUntil: { $lt: new Date() }, attempts: { $lt: 3 } },
      ] }, {
        $set: { status: 'running', leaseToken, leaseUntil: new Date(Date.now() + leaseDuration) }, $inc: { attempts: 1 },
      }, { sort: { createdAt: 1 }, returnDocument: 'after' }).select('+payload').lean()
      if (!job) return
      const lease = { _id: job._id, leaseToken }
      const report = async (done, total) => {
        const result = await IngestionJob.updateOne(lease, {
          processedPassages: done, totalPassages: total, leaseUntil: new Date(Date.now() + leaseDuration),
        })
        if (!result.matchedCount) throw new Error('Ingestion job lease expired')
      }
      const finish = async fields => IngestionJob.updateOne(lease, {
        $set: { ...fields, completedAt: new Date() }, $unset: { payload: 1, leaseToken: 1, leaseUntil: 1 },
      })
      try {
        if (job.kind === 'upload') {
          const count = await savePassages(job.bookId, job.payload)
          await report(count, count)
        }
        if (job.generateEmbeddings) await embedBook(job.bookId, report, { signal: controller.signal })
        await finish({ status: 'completed' })
      } catch (error) {
        if (stopped) return
        await finish({
          status: 'failed',
          errorDetails: error instanceof HttpError ? error.message : 'Processing failed. Check the source file or provider configuration and submit a new job.',
        })
      }
    } catch (error) { console.error('Anuvada ingestion worker error', error.name, error.code || '') }
    finally { working = false }
  }
  const timer = setInterval(poll, 1200)
  timer.unref()
  void poll()
  return () => {
    stopped = true
    clearInterval(timer)
    controller.abort()
  }
}
