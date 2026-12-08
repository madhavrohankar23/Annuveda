import { Router } from 'express'
import { z } from 'zod'
import { Book, Bookmark, Message, Passage, User } from './models.js'
import { authenticated, checked, HttpError, missing } from './http.js'
import { ownedMessage } from './chat.js'
import { id, passageId } from './schemas.js'
import { publicSource } from './retrieval.js'

export const bookmarkRoutes = Router()
bookmarkRoutes.use(authenticated)
const target = z.union([z.strictObject({ passageId }), z.strictObject({ messageId: id })])
bookmarkRoutes.post('/', async (req, res) => {
  const args = checked(target, req.body)
  const userId = req.user._id
  if (args.passageId) {
    const passage = await Passage.findOne(args).lean()
    if (!passage || !await Book.exists({ slug: passage.bookId, isActive: true })) throw missing('Passage')
  } else {
    const message = await ownedMessage(userId, args.messageId)
    if (message.assistant.responseMetadata.retrievalStatus !== 'grounded') {
      throw new HttpError(400, 'explanation_unavailable', 'Only generated and cited interpretations can be saved.')
    }
  }
  const key = args.passageId ? 'passage:' + args.passageId : 'message:' + args.messageId
  const item = await Bookmark.findOneAndUpdate({ userId, target: key }, { $setOnInsert: args }, { upsert: true, returnDocument: 'after' })
  if (!await User.exists({ _id: userId }) || (args.messageId && !await Message.exists({ _id: args.messageId, userId }))) {
    await Bookmark.deleteOne({ _id: item._id, userId })
    throw missing('Saved item')
  }
  res.status(201).json({ id: String(item._id), ...args })
})
bookmarkRoutes.get('/', async (req, res) => {
  const userId = req.user._id
  const all = await Bookmark.find({ userId }).sort({ createdAt: -1 }).limit(1000).lean()
  const [passages, messages] = await Promise.all([
    Passage.find({ passageId: { $in: all.map(item => item.passageId).filter(Boolean) } }).lean(),
    Message.find({ userId, _id: { $in: all.map(item => item.messageId).filter(Boolean) } }).lean(),
  ])
  const books = await Book.find({ slug: { $in: passages.map(record => record.bookId) } }).lean()
  const bookMap = new Map(books.map(book => [book.slug, book]))
  const passageMap = new Map(passages.filter(record => bookMap.has(record.bookId)).map(record => [record.passageId, publicSource(record, bookMap.get(record.bookId))]))
  const messageMap = new Map(messages.map(message => [String(message._id), {
    query: message.user.content, conversationId: String(message.conversationId),
    explanation: message.assistant.responseMetadata.explanation, sources: message.assistant.responseMetadata.sources,
  }]))
  res.json({ bookmarks: all.map(item => ({
    id: String(item._id), createdAt: item.createdAt, passageId: item.passageId, messageId: item.messageId ? String(item.messageId) : undefined,
    passage: passageMap.get(item.passageId), explanation: messageMap.get(String(item.messageId)),
  })) })
})
bookmarkRoutes.delete('/:id', async (req, res) => {
  const result = await Bookmark.deleteOne({ _id: checked(id, req.params.id), userId: req.user._id })
  if (!result.deletedCount) throw missing('Saved item')
  res.status(204).end()
})
