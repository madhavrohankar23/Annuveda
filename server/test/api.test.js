import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { after, before, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.RETRIEVAL_MODE = 'atlas'
process.env.ALLOW_GUEST = 'true'
process.env.AI_PROVIDER = 'none'
const [{ createApp }, { connect, disconnect }, { seedStarter, startIngestionWorker }, { User, Passage, Message }] = await Promise.all([
  import('../src/app.js'), import('../src/db.js'), import('../src/corpus.js'), import('../src/models.js'),
])
const mongoose = (await import('mongoose')).default
const testName = 'anuvada_test_' + randomUUID().replaceAll('-', '')
const origin = 'http://localhost:5173'
const testHost = process.env.ANUVADA_TEST_MONGO_ORIGIN || 'mongodb://127.0.0.1:27017'
assert.match(testHost, /^mongodb:\/\/(?:127\.0\.0\.1|localhost):\d+$/)
let server, base, stopWorker, cookie, outsider, admin
let generation = 'disabled'
const quote = 'Thy business is with the action only, never with its fruits; so let not the fruit of action be thy motive, nor be thou to inaction attached.'
const provider = {
  get enabled() { return generation !== 'disabled' },
  async embed() { return [0.06, 0.4, 0.3] },
  async classify() { throw new Error('classifier unavailable') },
  async answerGeneral() {
    if (generation === 'failed') throw new Error('provider offline')
    return { answer: 'Paris is the capital of France.' }
  },
  async explain({ evidence }) {
    if (generation === 'failed') throw new Error('provider offline')
    const seen = new Set()
    const interpretations = []
    for (const item of evidence) if (!seen.has(item.bookId)) {
      seen.add(item.bookId)
      interpretations.push({
        bookId: item.bookId, text: 'The passage asks the reader to consider what they can control.',
        citations: [generation === 'invalid' ? item.bookId + ':999:99' : item.passageId],
      })
    }
    return { supported: true, interpretations, reflection: null, followUps: ['What can I do today?'] }
  },
}
const vectorCalls = []
async function vectorSearch(slug, vector) {
  vectorCalls.push([slug, vector])
  const target = { bhagavad_gita: 'bhagavad_gita:2:47', dhammapada: 'dhammapada:6:81', tao_te_ching: 'tao_te_ching:8' }[slug]
  const document = await Passage.findOne({ passageId: target }).lean()
  const other = await Passage.findOne({ bookId: { $ne: slug } }).lean()
  return [{ passage: document, score: .97 }, { passage: other, score: .999 }]
}
async function call(path, { method = 'GET', body, session, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method, headers: { 'X-Anuvada-Request': '1', Origin: origin, ...headers, ...(session ? { Cookie: session } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return {
    status: response.status, headers: response.headers, cookie: response.headers.get('set-cookie')?.split(';')[0],
    data: response.status === 204 ? null : await response.json(),
  }
}
function ask(query, extras = {}, session) { return call('/chat/query', { method: 'POST', session, body: { query, ...extras } }) }
before(async () => {
  await connect(testHost + '/' + testName)
  await seedStarter()
  stopWorker = startIngestionWorker()
  server = createApp({ provider, vectorSearch }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port + '/api'
})
after(async () => {
  stopWorker?.()
  if (server) await new Promise(resolve => server.close(resolve))
  if (mongoose.connection.name === testName) await mongoose.connection.dropDatabase()
  await disconnect()
})
const password = 'long secure password'
test('guest, CSRF, and protected endpoints restrict access', async () => {
  assert.equal((await call('/health')).status, 200)
  assert.equal((await call('/auth/me')).data.user, null)
  assert.equal((await call('/chat/conversations')).status, 401)
  assert.equal((await call('/bookmarks')).status, 401)
  assert.equal((await call('/admin/books')).status, 401)
  assert.equal((await call('/auth/logout', { method: 'POST', headers: { Origin: 'https://elsewhere.invalid' } })).status, 403)
  assert.equal((await call('/auth/logout', { method: 'POST', headers: { Origin: 'http://127.0.0.1:5174' } })).status, 403)
  assert.equal((await call('/auth/logout', { method: 'POST', headers: { 'X-Anuvada-Request': '0' } })).status, 403)
  const localOrigin = 'http://127.0.0.1:5173'
  const loopback = await call('/auth/logout', { method: 'POST', headers: { Origin: localOrigin } })
  assert.equal(loopback.status, 204)
  assert.equal(loopback.headers.get('access-control-allow-origin'), localOrigin)
})
test('register, hash passwords, revoke sessions on logout, validate login, and protect roles', async () => {
  const result = await call('/auth/register', { method: 'POST', body: { name: 'Sample Reader', email: ' Reader@Example.Test ', password } })
  assert.equal(result.status, 201, JSON.stringify(result.data))
  assert.match(result.headers.get('set-cookie'), /HttpOnly.*SameSite=Lax/)
  cookie = result.cookie
  assert.equal(result.data.user.email, 'reader@example.test')
  assert.equal(result.data.user.role, 'reader')
  assert.equal(result.data.user.passwordHash, undefined)
  const user = await User.findOne({ email: 'reader@example.test' }).select('+passwordHash').lean()
  assert.match(user.passwordHash, /^\$2[aby]\$/)
  assert.equal((await call('/admin/books', { session: cookie })).status, 403)
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: user.email, password: 'wrong password' } })).status, 401)
  assert.equal((await call('/auth/logout', { method: 'POST', session: cookie })).status, 204)
  assert.equal((await call('/auth/me', { session: cookie })).data.user, null)
  const duplicate = await call('/auth/register', { method: 'POST', body: { name: 'Sample Reader', email: user.email, password } })
  assert.equal(duplicate.status, 409)
  assert.match(duplicate.data.error.message, /Sign in to continue/)
  const login = await call('/auth/login', { method: 'POST', body: { email: ' ' + user.email.toUpperCase() + ' ', password } })
  assert.equal(login.status, 200)
  cookie = login.cookie
  outsider = (await call('/auth/register', { method: 'POST', body: { name: 'Other Reader', email: 'other@example.test', password } })).cookie
  admin = (await call('/auth/register', { method: 'POST', body: { name: 'Administrator', email: 'admin@example.test', password } })).cookie
  await User.updateOne({ email: 'admin@example.test' }, { role: 'admin' })
  assert.ok(admin && outsider && cookie)
})
let turn
test('exact verse preserves the translation, persists a private exchange, and deduplicates retries', async () => {
  const requestId = randomUUID()
  turn = (await ask('Explain Bhagavad Gita Chapter 2 Verse 47', { requestId }, cookie)).data
  assert.equal(turn.retrievalStatus, 'retrieval_only')
  assert.equal(turn.retrievalMode, 'exact')
  assert.deepEqual(turn.sources.map(item => item.quote), [quote])
  assert.equal((await ask(turn.query, { requestId }, cookie)).data.messageId, turn.messageId)
  assert.equal(await Message.countDocuments({ requestId }), 1)
  const path = '/chat/conversations/' + turn.conversationId
  assert.equal((await call(path, { session: outsider })).status, 404)
  const get = await call(path, { session: cookie })
  assert.deepEqual(get.data.messages.map(item => item.role), ['user', 'assistant'])
  assert.equal((await call(path, { session: cookie, method: 'PATCH', body: { title: 'Actions and results' } })).data.conversation.title, 'Actions and results')
})
test('unsupported queries, missing references, and mismatched or incomplete book selections are transparent', async () => {
  assert.equal((await ask('weather in Mumbai')).data.reason, 'out_of_domain')
  assert.equal((await ask('Explain Gita 99:99')).data.reason, 'no_passages')
  assert.equal((await ask('Explain Gita 2:47', { bookIds: ['dhammapada'] })).data.reason, 'source_conflict')
  assert.equal((await ask('Compare Gita and Dhammapada on desire', { bookIds: ['dhammapada'] })).data.reason, 'choose_comparison')
  assert.equal((await ask('What is discipline?', { bookIds: [{ $ne: '' }] })).status, 400)
})
test('hybrid path queries each requested source separately and filters cross-book candidates', async () => {
  generation = 'enabled'
  vectorCalls.length = 0
  const compared = (await ask('Compare desire in the Gita and Dhammapada')).data
  assert.equal(compared.retrievalMode, 'hybrid')
  assert.equal(compared.retrievalStatus, 'grounded')
  assert.deepEqual(compared.selectedBooks, ['bhagavad_gita', 'dhammapada'])
  assert.equal(vectorCalls.length, 2)
  assert.ok(compared.sources.every(item => compared.selectedBooks.includes(item.bookId)))
  assert.ok(compared.interpretations.every(item => item.citations.every(id => id.startsWith(item.bookId + ':'))))
  const scoped = (await ask('What does non-attachment mean?', { bookIds: ['tao_te_ching'] })).data
  assert.ok(scoped.sources.length)
  assert.ok(scoped.sources.every(item => item.bookId === 'tao_te_ching'))
  assert.ok(scoped.sources.some(item => item.passageId === 'tao_te_ching:8'))
  generation = 'disabled'
})
test('retrieval-only generation failure, invalid citations, and successful retry on the same turn', async () => {
  generation = 'failed'
  const failed = (await ask('Explain Gita 2:47', {}, cookie)).data
  assert.equal(failed.reason, 'provider_unavailable')
  assert.equal(failed.sources[0].quote, quote)
  generation = 'invalid'
  assert.equal((await ask('Explain Gita 2:47')).data.reason, 'citation_rejected')
  generation = 'enabled'
  const retried = (await ask(failed.query, { conversationId: failed.conversationId, retryMessageId: failed.messageId }, cookie)).data
  assert.equal(retried.messageId, failed.messageId)
  assert.equal(retried.retrievalStatus, 'grounded')
  assert.equal(retried.sources[0].quote, quote)
  const saved = await call('/bookmarks', { method: 'POST', session: cookie, body: { messageId: retried.messageId } })
  assert.equal(saved.status, 201)
  assert.equal((await call('/bookmarks', { method: 'POST', session: outsider, body: { messageId: retried.messageId } })).status, 404)
  const followUp = (await ask('How can I apply this today?', { conversationId: retried.conversationId }, cookie)).data
  assert.equal(followUp.retrievalStatus, 'grounded')
  assert.equal(followUp.sources[0].passageId, 'bhagavad_gita:2:47')
  await call('/chat/conversations/' + retried.conversationId, { session: cookie, method: 'DELETE' })
  assert.equal((await call('/bookmarks', { session: cookie })).data.bookmarks.length, 0)
  generation = 'disabled'
})
test('retries an unavailable general answer and restores the original question and answer together', async () => {
  const question = 'What is the capital of France?'
  generation = 'failed'
  const failed = (await ask(question, {}, cookie)).data
  assert.equal(failed.reason, 'provider_unavailable')
  generation = 'enabled'
  const options = { conversationId: failed.conversationId, retryMessageId: failed.messageId }
  const reply = (await ask(question, options, cookie)).data
  assert.equal(reply.messageId, failed.messageId)
  assert.equal(reply.retrievalStatus, 'general_answer')
  assert.equal(reply.retrievalMode, 'none')
  assert.deepEqual(reply.sources, [])
  assert.deepEqual(reply.citedPassageIds, [])
  generation = 'failed'
  assert.deepEqual((await ask(question, options, cookie)).data, reply)
  const history = await call('/chat/conversations/' + failed.conversationId, { session: cookie })
  assert.deepEqual(history.data.messages.map(item => item.content), [question, 'Paris is the capital of France.'])
  generation = 'disabled'
})
test('unrelated search hits cannot become sources for a general answer', async () => {
  const { getGuidance } = await import('../src/guidance.js')
  const reply = await getGuidance({ query: 'Explain wisdom in the Gita.', bookIds: [] }, {
    provider: {
      enabled: true, embed: provider.embed,
      explain: async () => ({ supported: false, interpretations: [], reflection: null, followUps: [] }),
      answerGeneral: async ({ selectedBooks }) => ({ answer: 'A general overview of ' + selectedBooks.join(', ') }),
    }, vectorSearch,
  })
  assert.equal(reply.retrievalStatus, 'general_answer')
  assert.equal(reply.explanation, 'A general overview of Bhagavad Gita')
  assert.deepEqual(reply.sources, [])
  assert.deepEqual(reply.citedPassageIds, [])
})
test('bookmark a verified passage, prevent duplicate and foreign deletions, and remove it', async () => {
  const body = { passageId: 'bhagavad_gita:2:47' }
  const first = await call('/bookmarks', { method: 'POST', session: cookie, body })
  assert.equal(first.status, 201)
  assert.equal((await call('/bookmarks', { method: 'POST', session: cookie, body })).data.id, first.data.id)
  const saved = (await call('/bookmarks', { session: cookie })).data.bookmarks
  assert.equal(saved[0].passage.quote, quote)
  assert.equal((await call('/bookmarks/' + first.data.id, { method: 'DELETE', session: outsider })).status, 404)
  assert.equal((await call('/bookmarks/' + first.data.id, { method: 'DELETE', session: cookie })).status, 204)
})
test('administrator can queue a reviewed source, inspect it, and activate its book', async () => {
  const book = (await call('/admin/books', { session: admin })).data.books[0]
  const newBook = Object.fromEntries(['title', 'author', 'translator', 'edition', 'tradition', 'language', 'license', 'sourceUrl', 'description'].map(k => [k, book[k]]))
  const bookId = 'gita_test_edition'
  const registered = await call('/admin/books', { method: 'POST', session: admin, body: { ...newBook, slug: bookId, title: book.title + ' integration fixture' } })
  assert.equal(registered.status, 201, JSON.stringify(registered.data))
  assert.equal((await call('/books/' + bookId)).status, 404)
  const body = { bookId, kind: 'upload', passages: [{ chapter: 2, verse: '47', translatedText: quote }] }
  assert.equal((await call('/admin/ingest', { method: 'POST', session: admin, body })).status, 400)
  const job = (await call('/admin/ingest', { method: 'POST', session: admin, body: { ...body, reviewed: true } })).data.job
  let status
  for (let check = 0; check < 30; check++) {
    status = (await call('/admin/ingestion-jobs/' + job._id, { session: admin })).data.job.status
    if (status === 'completed' || status === 'failed') break
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  assert.equal(status, 'completed')
  assert.equal((await call('/admin/books/' + bookId + '/passages', { session: admin })).data.total, 1)
  assert.equal((await call('/admin/books/' + bookId, { method: 'PATCH', session: admin, body: { isActive: true } })).status, 200)
  assert.equal((await call('/books/' + bookId)).data.book.passageCount, 1)
})
test('deleting an account removes its sessions and historical turns', async () => {
  assert.equal((await call('/auth/account', { method: 'DELETE', session: cookie, body: { password } })).status, 204)
  assert.equal((await call('/auth/me', { session: cookie })).data.user, null)
  assert.equal(await Message.countDocuments({ conversationId: turn.conversationId }), 0)
})
