import { Router } from 'express'
import { z } from 'zod'
import { Book, Passage } from './models.js'
import { checked, escapeRegex, missing } from './http.js'
import { slug, passageId } from './schemas.js'
import { publicSource } from './retrieval.js'
import { topics } from './topics.js'

export const libraryRoutes = Router()
const searchText = z.string().trim().max(180).default('')
const page = z.coerce.number().int().min(1).max(10000).default(1)
function bookResult(book, stats) {
  const publicBook = { ...book, id: book.slug, passageCount: stats?.passageCount || 0, chapters: stats?.chapters.sort((a,b) => a - b) || [], themes: stats?.themes || [] }
  delete publicBook._id
  delete publicBook.__v
  return publicBook
}
export async function catalog({ includeInactive = false } = {}) {
  const books = await Book.find(includeInactive ? {} : { isActive: true }).sort({ createdAt: 1, slug: 1 }).lean()
  const stats = await Passage.aggregate([
    { $match: { bookId: { $in: books.map(book => book.slug) } } },
    { $group: { _id: '$bookId', passageCount: { $sum: 1 }, chapters: { $addToSet: '$chapter' }, themeLists: { $addToSet: '$themes' } } },
  ])
  const byBook = new Map(stats.map(item => [item._id, { ...item, themes: [...new Set(item.themeLists.flat())].sort() }]))
  return books.filter(book => includeInactive || byBook.has(book.slug)).map(book => bookResult(book, byBook.get(book.slug)))
}
export async function getBook(id) {
  const book = (await catalog()).find(book => book.slug === id)
  if (!book) throw missing('Book')
  return book
}
function passageSearch(q) {
  const pattern = new RegExp(escapeRegex(q), 'iu')
  return { $or: [{ translatedText: pattern }, { originalText: pattern }, { section: pattern }, { verse: pattern }, { themes: pattern }] }
}
libraryRoutes.get('/books', async (req, res) => {
  const { q, theme } = checked(z.object({ q: searchText, theme: slug.optional() }), req.query)
  const trimmed = q.toLowerCase()
  const all = await catalog()
  const books = all.filter(book => (!trimmed || [book.title, book.author, book.tradition, book.description, book.translator].some(text => text.toLowerCase().includes(trimmed)))
    && (!theme || book.themes.includes(theme)))
  const themes = [...new Set(all.flatMap(book => book.themes))].sort().map(id => ({ id, label: topics[id]?.label || id.replaceAll('_', ' ') }))
  res.json({ books, themes })
})
libraryRoutes.get('/books/:id', async (req, res) => res.json({ book: await getBook(checked(slug, req.params.id)) }))
libraryRoutes.get('/books/:id/passages', async (req, res) => {
  const book = await getBook(checked(slug, req.params.id))
  const args = checked(z.object({
    q: searchText, chapter: z.coerce.number().int().min(1).max(9999).optional(),
    page, theme: slug.optional(),
  }), req.query)
  const filter = {
    bookId: book.slug, ...(args.chapter ? { chapter: args.chapter } : {}),
    ...(args.theme ? { themes: args.theme } : {}), ...(args.q ? passageSearch(args.q) : {}),
  }
  const [records, total] = await Promise.all([
    Passage.find(filter).sort({ chapter: 1, verseOrder: 1 }).skip((args.page - 1) * 20).limit(20).lean(),
    Passage.countDocuments(filter),
  ])
  res.json({ passages: records.map(p => publicSource(p, book)), total, page: args.page, pageSize: 20 })
})
libraryRoutes.get('/passages/:id', async (req, res) => {
  const id = checked(passageId, req.params.id)
  const record = await Passage.findOne({ passageId: id }).lean()
  if (!record) throw missing('Passage')
  const book = await getBook(record.bookId)
  res.json({ passage: publicSource(record, book) })
})
libraryRoutes.get('/search', async (req, res) => {
  const args = checked(z.object({ q: searchText, book: slug.optional(), theme: slug.optional(), page }), req.query)
  const books = (await catalog()).filter(book => !args.book || args.book === book.slug)
  const bookMap = new Map(books.map(book => [book.slug, book]))
  const filter = { bookId: { $in: [...bookMap.keys()] }, ...(args.q ? passageSearch(args.q) : {}), ...(args.theme ? { themes: args.theme } : {}) }
  const [records, total] = await Promise.all([
    Passage.find(filter).sort({ bookId: 1, chapter: 1, verseOrder: 1 }).skip((args.page - 1) * 20).limit(20).lean(),
    Passage.countDocuments(filter),
  ])
  res.json({ passages: records.map(p => publicSource(p, bookMap.get(p.bookId))), total, page: args.page, pageSize: 20 })
})
