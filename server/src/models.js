import mongoose from 'mongoose'

const { Schema } = mongoose
const required = { type: String, required: true }
const model = (name, fields, indexes = [], options = {}) => {
  const schema = new Schema(fields, { timestamps: true, ...options })
  for (const [fields, opts] of indexes) schema.index(fields, opts)
  return mongoose.model(name, schema)
}
export const User = model('User', {
  name: required, email: required, passwordHash: { ...required, select: false },
  role: { type: String, enum: ['reader', 'admin'], default: 'reader' },
  preferences: {
    theme: { type: String, default: 'system' }, language: { type: String, default: 'en' },
    defaultBook: { type: String, default: null },
  },
}, [[{ email: 1 }, { unique: true }]])
export const Session = model('Session', {
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  expiresAt: { type: Date, required: true },
}, [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]])
export const Book = model('Book', {
  slug: required, title: required, author: required, description: required,
  edition: required, translator: required, tradition: required, language: required,
  license: required, sourceUrl: required, coverImage: String,
  isActive: { type: Boolean, default: false, index: true },
}, [[{ slug: 1 }, { unique: true }]])
export const Passage = model('Passage', {
  passageId: required, bookId: required, chapter: { type: Number, required: true },
  verse: { type: String, default: null }, verseOrder: { type: Number, default: 0 }, section: String, originalText: String,
  translatedText: required, themes: [String], sourceUrl: String,
  contentHash: required, embedding: { type: [Number], default: undefined, select: false },
  embeddingModel: { type: String, select: false },
}, [
  [{ passageId: 1 }, { unique: true }],
  [{ bookId: 1, chapter: 1, verseOrder: 1 }],
  [{ bookId: 1, themes: 1 }],
  [{ translatedText: 'text', themes: 'text', section: 'text' }, { weights: { themes: 5, section: 2, translatedText: 1 } }],
])
export const Conversation = model('Conversation', {
  userId: { type: Schema.Types.ObjectId, required: true }, title: required,
  selectedBookIds: [String], deletedAt: { type: Date, default: null },
}, [[{ userId: 1, deletedAt: 1, updatedAt: -1 }]])
// An exchange is one atomic write. The API expands it into user and assistant messages.
export const Message = model('Message', {
  conversationId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  requestId: required, selectedBookIds: [String], selectedPassageId: String,
  user: { content: required },
  assistant: { content: required, intent: required, citedPassageIds: [String], responseMetadata: Schema.Types.Mixed },
}, [[{ userId: 1, requestId: 1 }, { unique: true }], [{ conversationId: 1, createdAt: 1 }]])
export const Bookmark = model('Bookmark', {
  userId: { type: Schema.Types.ObjectId, required: true },
  target: required, passageId: String, messageId: Schema.Types.ObjectId,
}, [[{ userId: 1, target: 1 }, { unique: true }], [{ userId: 1, createdAt: -1 }]])
export const IngestionJob = model('IngestionJob', {
  bookId: required, kind: required, status: required, payload: { type: [Schema.Types.Mixed], select: false },
  generateEmbeddings: Boolean, totalPassages: Number, processedPassages: { type: Number, default: 0 },
  leaseUntil: Date, leaseToken: String, attempts: { type: Number, default: 0 },
  errorDetails: String, completedAt: Date,
}, [[{ status: 1, leaseUntil: 1, createdAt: 1 }]])
export const Feedback = model('Feedback', {
  userId: { type: Schema.Types.ObjectId, required: true },
  messageId: { type: Schema.Types.ObjectId, required: true }, rating: Number, comment: String,
}, [[{ userId: 1, messageId: 1 }, { unique: true }]])
export const models = [User, Session, Book, Passage, Conversation, Message, Bookmark, IngestionJob, Feedback]
