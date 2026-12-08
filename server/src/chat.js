import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { config } from './config.js'
import { Bookmark, Conversation, Feedback, Message, User } from './models.js'
import { authenticated, checked, HttpError, missing } from './http.js'
import { getGuidance } from './guidance.js'
import { id, query } from './schemas.js'

export const chatRoutes = Router()
export const feedbackRoutes = Router()
const chatLimit = rateLimit({
  windowMs: 60000, limit: 18, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Please wait a moment before submitting another question.' } },
})
const titles = z.string().trim().min(1).max(120)
const completedStatuses = ['grounded', 'general_answer']
const owned = (userId, id) => ({ _id: id, userId, deletedAt: null })
const asConversation = ({ _id, title, selectedBookIds, updatedAt }) => ({ id: String(_id), title, selectedBookIds, updatedAt })
const asTurn = message => ({
  conversationId: String(message.conversationId), messageId: String(message._id),
  createdAt: message.createdAt, query: message.user.content, selectedPassageId: message.selectedPassageId,
  requestedBookIds: message.selectedBookIds, ...message.assistant.responseMetadata,
})
export async function ownedMessage(userId, messageId) {
  const message = await Message.findOne({ _id: messageId, userId }).lean()
  if (!message || !await Conversation.exists(owned(userId, message.conversationId))) throw missing('Explanation')
  return message
}
chatRoutes.post('/query', chatLimit, async (req, res) => {
  const { retryMessageId, ...input } = checked(query.extend({ retryMessageId: id.optional() }), req.body)
  const user = req.user
  if (!user && (!config.ALLOW_GUEST || input.conversationId || retryMessageId)) authenticated(req, res, () => {})
  const requestId = input.requestId || randomUUID()
  const userId = user?._id
  const existing = userId && await Message.findOne({ userId, requestId }).lean()
  if (existing && await Conversation.exists(owned(userId, existing.conversationId))) {
    if (existing.user.content !== input.query || (input.conversationId && String(existing.conversationId) !== input.conversationId)) {
      throw new HttpError(409, 'request_conflict', 'This request ID is already associated with a different question.')
    }
    return res.json(asTurn(existing))
  }
  const retry = retryMessageId ? await ownedMessage(userId, retryMessageId) : null
  if (retry && (retry.user.content !== input.query || (input.conversationId && String(retry.conversationId) !== input.conversationId))) {
    throw new HttpError(409, 'retry_conflict', 'Retry the original question in its conversation.')
  }
  if (retry && completedStatuses.includes(retry.assistant.responseMetadata.retrievalStatus)) return res.json(asTurn(retry))
  const conversationId = input.conversationId || retry?.conversationId
  const conversation = conversationId && await Conversation.findOne(owned(userId, conversationId)).lean()
  if (conversationId && !conversation) throw missing('Conversation')
  const activeInput = {
    ...input, bookIds: retry?.selectedBookIds || input.bookIds,
    passageId: retry?.selectedPassageId || input.passageId,
  }
  const previous = conversation && await Message.findOne({
    conversationId: conversation._id, userId, ...(retry ? { createdAt: { $lt: retry.createdAt } } : {}),
  }).sort({ createdAt: -1, _id: -1 }).lean()
  const controller = new AbortController()
  const abort = () => { if (!res.writableEnded) controller.abort() }
  res.on('close', abort)
  try {
    const responseMetadata = await getGuidance(activeInput, {
      provider: req.app.locals.aiProvider, preferences: user?.preferences, signal: controller.signal, previous,
      vectorSearch: req.app.locals.vectorSearch,
    })
    controller.signal.throwIfAborted()
    if (!userId) return res.json({
      ...responseMetadata, conversationId: null, messageId: null, query: input.query, requestedBookIds: activeInput.bookIds, selectedPassageId: activeInput.passageId,
    })
    if (!await User.exists({ _id: userId })) throw missing('Account')
    const record = conversation || await Conversation.create({
      userId, title: input.query.length > 74 ? input.query.slice(0, 73).trimEnd() + '…' : input.query,
      selectedBookIds: activeInput.bookIds,
    })
    if (!await Conversation.exists(owned(userId, record._id))) throw missing('Conversation')
    const assistant = {
      content: responseMetadata.explanation || responseMetadata.notice,
      intent: responseMetadata.intent, citedPassageIds: responseMetadata.citedPassageIds, responseMetadata,
    }
    let message
    try {
      message = retry ? await Message.findOneAndUpdate({
        _id: retry._id, userId, 'assistant.responseMetadata.retrievalStatus': { $nin: completedStatuses },
      }, { requestId, assistant }, { returnDocument: 'after' }).lean() || await ownedMessage(userId, retry._id)
        : await Message.create({
          userId, conversationId: record._id, requestId, assistant, selectedBookIds: activeInput.bookIds,
          selectedPassageId: activeInput.passageId, user: { content: input.query },
        })
    } catch (error) {
      if (!conversation) await Conversation.deleteOne({ _id: record._id, userId })
      if (error.code !== 11000) throw error
      const duplicate = await Message.findOne({ requestId, userId }).lean()
      if (duplicate && duplicate.user.content === input.query) return res.json(asTurn(duplicate))
      throw error
    }
    const stillOwned = await Conversation.updateOne(owned(userId, record._id), {
      selectedBookIds: activeInput.bookIds, updatedAt: new Date(),
    })
    if (!stillOwned.matchedCount || !await User.exists({ _id: userId })) {
      await Promise.all([Message.deleteOne({ _id: message._id, userId }), Conversation.deleteOne({ _id: record._id, userId })])
      throw missing('Conversation')
    }
    res.json(asTurn(message))
  } catch (error) {
    if (!controller.signal.aborted) throw error
  } finally { res.off('close', abort) }
})
chatRoutes.get('/conversations', authenticated, async (req, res) => {
  const all = await Conversation.find({ userId: req.user._id, deletedAt: null }).sort({ updatedAt: -1 }).limit(100).lean()
  res.json({ conversations: all.map(asConversation) })
})
chatRoutes.get('/conversations/:id', authenticated, async (req, res) => {
  const conversation = await Conversation.findOne(owned(req.user._id, checked(id, req.params.id))).lean()
  if (!conversation) throw missing('Conversation')
  const turns = await Message.find({ conversationId: conversation._id, userId: req.user._id }).sort({ createdAt: -1, _id: -1 }).limit(200).lean()
  const chronological = turns.reverse().map(asTurn)
  res.json({
    conversation: asConversation(conversation), turns: chronological,
    messages: chronological.flatMap(turn => [
      { role: 'user', content: turn.query, createdAt: turn.createdAt },
      { role: 'assistant', content: turn.explanation || turn.notice, ...turn },
    ]),
  })
})
chatRoutes.patch('/conversations/:id', authenticated, async (req, res) => {
  const { title } = checked(z.strictObject({ title: titles }), req.body)
  const conversation = await Conversation.findOneAndUpdate(owned(req.user._id, checked(id, req.params.id)), { title }, { returnDocument: 'after' }).lean()
  if (!conversation) throw missing('Conversation')
  res.json({ conversation: asConversation(conversation) })
})
export async function eraseConversation(userId, conversationId) {
  const conversation = await Conversation.findOneAndUpdate({ _id: conversationId, userId }, { deletedAt: new Date() })
  if (!conversation) throw missing('Conversation')
  const ids = await Message.distinct('_id', { conversationId, userId })
  await Promise.all([
    Bookmark.deleteMany({ userId, messageId: { $in: ids } }), Feedback.deleteMany({ userId, messageId: { $in: ids } }),
    Message.deleteMany({ conversationId, userId }),
  ])
  await Conversation.deleteOne({ _id: conversationId, userId })
}
chatRoutes.delete('/conversations/:id', authenticated, async (req, res) => {
  await eraseConversation(req.user._id, checked(id, req.params.id))
  res.status(204).end()
})
chatRoutes.delete('/conversations', authenticated, async (req, res) => {
  const ids = await Conversation.distinct('_id', { userId: req.user._id })
  for (const conversationId of ids) {
    try { await eraseConversation(req.user._id, conversationId) }
    catch (error) { if (error.status !== 404) throw error }
  }
  res.status(204).end()
})
feedbackRoutes.post('/', authenticated, async (req, res) => {
  const { messageId, rating, comment } = checked(z.strictObject({
    messageId: id, rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional(),
  }), req.body)
  await ownedMessage(req.user._id, messageId)
  await Feedback.updateOne({ messageId, userId: req.user._id }, { rating, comment }, { upsert: true })
  res.status(204).end()
})
