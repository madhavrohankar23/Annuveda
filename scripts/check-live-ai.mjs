import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'

const base = process.env.ANUVADA_BASE_URL || 'http://localhost:5173'
const password = 'Anuvada live verification passphrase'
let session
async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(base + '/api' + path, {
    method,
    headers: {
      'X-Anuvada-Request': '1', Origin: new URL(base).origin,
      ...(session ? { Cookie: session } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(125000),
  })
  const data = response.status === 204 ? null : await response.json()
  assert.ok(response.ok, data?.error?.message || 'HTTP ' + response.status)
  return { data, cookie: response.headers.get('Set-Cookie')?.split(';')[0] }
}
async function ask(query, options) {
  const start = performance.now()
  const { data } = await api('/chat/query', { method: 'POST', body: { query, ...options } })
  console.log(query, '—', data.retrievalStatus, data.retrievalMode, Math.round(performance.now() - start) + ' ms')
  return data
}
function checkGrounding(turn) {
  assert.equal(turn.retrievalStatus, 'grounded', turn.notice || turn.reason)
  assert.ok(turn.explanation.trim().length > 35, 'Interpretation should contain an explanation.')
  for (const entry of turn.interpretations) {
    assert.ok(entry.citations.length)
    assert.ok(entry.citations.every(id => turn.sources.some(source => source.bookId === entry.bookId && source.passageId === id)))
  }
}
const { data: health } = await api('/health')
assert.equal(health.status, 'ok')
assert.ok(health.generationConfigured, 'Enable an AI provider before running these checks.')
if (health.aiProvider === 'local') {
  assert.equal(health.generationReady, true, 'The local generation model is still warming up or is unavailable.')
  assert.equal(health.embeddingReady, true, 'The local embedding model is unavailable.')
  assert.ok(health.activeEmbeddings?.total > 0)
  assert.equal(health.activeEmbeddings.indexed, health.activeEmbeddings.total, 'Wait for all active passages to be embedded.')
}
try {
  const registration = await api('/auth/register', {
    method: 'POST', body: { name: 'Live AI Test Reader', email: 'live-ai-' + randomUUID() + '@example.test', password },
  })
  session = registration.cookie
  const exact = await ask('Explain Bhagavad Gita 2:47.')
  checkGrounding(exact)
  assert.equal(exact.sources[0].passageId, 'bhagavad_gita:2:47')
  assert.equal(exact.retrievalMode, 'exact')
  const { data: source } = await api('/passages/bhagavad_gita:2:47')
  assert.equal(exact.sources[0].quote, source.passage.quote)
  const { data: saved } = await api('/bookmarks', { method: 'POST', body: { messageId: exact.messageId } })
  assert.ok(saved.id)
  const { data: library } = await api('/bookmarks')
  assert.equal(library.bookmarks[0].explanation.explanation, exact.explanation)

  const followUp = await ask('How can I apply this today?', { conversationId: exact.conversationId })
  checkGrounding(followUp)
  assert.equal(followUp.sources[0].passageId, 'bhagavad_gita:2:47')
  const { data: conversation } = await api('/chat/conversations/' + exact.conversationId)
  assert.deepEqual(conversation.turns.map(turn => turn.messageId), [exact.messageId, followUp.messageId])

  const hybrid = await ask('What does non-attachment mean?', { bookIds: ['bhagavad_gita'] })
  checkGrounding(hybrid)
  assert.equal(hybrid.retrievalMode, 'hybrid')
  assert.ok(hybrid.sources.every(item => item.bookId === 'bhagavad_gita'))
  if (health.aiProvider === 'local') assert.equal(hybrid.vectorEngine, 'local')

  const comparison = await ask('Compare desire in the Bhagavad Gita and Dhammapada.')
  checkGrounding(comparison)
  assert.deepEqual(comparison.interpretations.map(entry => entry.bookId), ['bhagavad_gita', 'dhammapada'])
  const unsupported = await ask('What is tomorrow’s weather forecast?')
  assert.equal(unsupported.retrievalStatus, 'insufficient_context')
  assert.equal(unsupported.sources.length, 0)
  console.log('Live answer generation, retrieval, citations, follow-ups, saved answers, and persistence passed.')
} finally {
  if (session) await api('/auth/account', { method: 'DELETE', body: { password } })
}
