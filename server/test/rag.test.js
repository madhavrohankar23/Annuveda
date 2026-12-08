import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fallbackIntent, parseReference, routeSources } from '../src/topics.js'
import { cosineSimilarity, keywordRank, reciprocalRank } from '../src/retrieval.js'
import { verifyCitations } from '../src/guidance.js'
import { embeddingInput } from '../src/provider.js'

const books = [
  { slug: 'bhagavad_gita', title: 'Bhagavad Gita' },
  { slug: 'dhammapada', title: 'Dhammapada' },
  { slug: 'tao_te_ching', title: 'Tao Te Ching' },
]
test('classifies guidance, concept, source, comparison, and unrelated questions', () => {
  for (const [question, intent] of [
    ['How can I handle fear of failure?', 'problem_oriented'],
    ['What is Karma Yoga?', 'concept_oriented'],
    ['Explain Bhagavad Gita Chapter 2 Verse 47.', 'source_specific'],
    ['Compare desire in the Gita and Dhammapada.', 'comparative'],
    ['What is the weather in Mumbai?', 'out_of_domain'],
  ]) assert.equal(fallbackIntent(question, books).intent, intent)
})
test('source routing honors selections and rejects conflicts and incomplete comparisons', () => {
  const intent = fallbackIntent('Explain non-attachment', books, { bookIds: ['tao_te_ching'] })
  const result = routeSources('Explain non-attachment', intent, books, { bookIds: ['tao_te_ching'] })
  assert.deepEqual(result.bookIds, ['tao_te_ching'])
  assert.equal(routeSources('Explain the Gita', intent, books, { bookIds: ['tao_te_ching'] }).reason, 'source_conflict')
  assert.equal(routeSources('Explain the Gita', intent, books, { passageId: 'dhammapada:6:81' }).reason, 'source_conflict')
  const comparative = fallbackIntent('Compare the Gita and Dhammapada', books)
  assert.deepEqual(routeSources('Compare the Gita and Dhammapada', comparative, books).bookIds, ['bhagavad_gita', 'dhammapada'])
  assert.equal(routeSources('Compare the Gita and Dhammapada', comparative, books, { bookIds: ['bhagavad_gita'] }).reason, 'choose_comparison')
  assert.equal(routeSources('Compare the Gita and Dhammapada', comparative, books, { passageId: 'dhammapada:6:81' }).reason, 'comparison_passage_filter')
})
test('parseReference understands literal, compact, and globally numbered verse references', () => {
  assert.deepEqual(parseReference('Bhagavad Gita Chapter 2, Verse 47'), { chapter: 2, verse: '47' })
  assert.deepEqual(parseReference('Bhagavad Gita 2:47'), { chapter: 2, verse: '47' })
  assert.deepEqual(parseReference('Dhammapada verse 81'), { chapter: null, verse: '81' })
  assert.deepEqual(parseReference('Tao Te Ching chapter 8'), { chapter: 8, verse: null })
})
test('keyword/theme ranking and reciprocal-rank fusion prefer hits shared by both searches', () => {
  const first = { passageId: 'bhagavad_gita:2:47', chapter: 2, verseOrder: 47, translatedText: 'focus on action', themes: ['detachment'] }
  const second = { passageId: 'bhagavad_gita:2:48', chapter: 2, verseOrder: 48, translatedText: 'focus of mind', themes: [] }
  const third = { passageId: 'bhagavad_gita:2:49', chapter: 2, verseOrder: 49, translatedText: 'wisdom', themes: [] }
  const lexical = keywordRank([first, second, third], 'focus', { primaryTheme: 'detachment' })
  assert.equal(lexical[0].passage, first)
  assert.equal(reciprocalRank(lexical, [{ passage: third }, { passage: first }])[0].passage, first)
})
test('embedding input uses the correct task formatting for each model generation', () => {
  assert.deepEqual(embeddingInput('attention', false, '', 'gemini-embedding-2'), { content: { parts: [{ text: 'task: search result | query: attention' }] } })
  assert.equal(embeddingInput('attention', true, 'Dhammapada', 'gemini-embedding-001').taskType, 'RETRIEVAL_DOCUMENT')
})
test('local vector similarity handles normalization, mismatches, and zero vectors', () => {
  assert.equal(cosineSimilarity([2, 0], [7, 0]), 1)
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0)
  assert.equal(cosineSimilarity([1, 0], [-5, 0]), -1)
  assert.equal(cosineSimilarity([1], [1, 1]), 0)
  assert.equal(cosineSimilarity([0, 0], [1, 1]), 0)
})
test('rejects fabricated citations, inline quotations, and citations borrowed from another book', () => {
  const sources = [{ passageId: 'bhagavad_gita:2:47', bookId: 'bhagavad_gita' }, { passageId: 'dhammapada:6:81', bookId: 'dhammapada' }]
  const input = { supported: true, interpretations: [{ bookId: 'bhagavad_gita', text: 'The passage focuses attention on action.', citations: ['bhagavad_gita:2:47'] }], reflection: null, followUps: [] }
  assert.deepEqual(verifyCitations(input, sources, ['bhagavad_gita']).citedPassageIds, ['bhagavad_gita:2:47'])
  for (const citation of ['bhagavad_gita:2:999', 'dhammapada:6:81']) {
    const invalid = structuredClone(input)
    invalid.interpretations[0].citations[0] = citation
    assert.equal(verifyCitations(invalid, sources, ['bhagavad_gita']).reason, 'citation_rejected')
  }
  input.interpretations[0].text = '“This quote is invented.”'
  assert.equal(verifyCitations(input, sources, ['bhagavad_gita']).reason, 'citation_rejected')
})
