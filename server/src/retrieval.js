import { config, embeddingVersion } from './config.js'
import { Passage } from './models.js'
import { parseReference, topics, withoutBookNames } from './topics.js'

const projection = '-embedding -embeddingModel'
const stop = new Set('a about am an and are as at be both but by can could did do does for from had has have how i in into is it its me my of on or ought our say says shall should so tell than that the their them then there these they this those to up us was were what when where which who why will with would we you your verse chapter explain compare concept meaning'.split(' '))
const fold = word => word.replace(/(?:ing|ed|ies|s)$/u, suffix => word.length > 4 ? suffix === 'ies' ? 'y' : '' : suffix)
export function tokens(text) {
  return (text.toLowerCase().match(/[\p{L}][\p{L}\p{M}]+/gu) || []).filter(word => !stop.has(word)).map(fold)
}
const matchesVerse = (p, verse) => {
  const [start, end = start] = (p.verse || '').split(/[-–]/u).map(Number)
  return Number(verse) >= start && Number(verse) <= end
}
export function keywordRank(entries, query, intent) {
  const terms = [...new Set(tokens(query))].slice(0, 32)
  const indexes = entries.map(passage => ({ passage, words: tokens(passage.translatedText + ' ' + (passage.section || '')) }))
  const averageLength = indexes.reduce((sum, item) => sum + item.words.length, 0) / (indexes.length || 1)
  const idf = new Map(terms.map(term => {
    const found = indexes.filter(item => item.words.includes(term)).length
    return [term, Math.log(1 + (indexes.length - found + .5) / (found + .5))]
  }))
  return indexes.map(({ passage, words }) => {
    const lexical = terms.reduce((score, term) => {
      const frequency = words.filter(word => word === term).length
      return score + idf.get(term) * frequency * 2.2 / (frequency + 1.2 * (.45 + .55 * words.length / (averageLength || 1)))
    }, 0)
    const theme = passage.themes.includes(intent.primaryTheme) ? 6 : 0
    const secondary = (intent.secondaryThemes || []).filter(item => passage.themes.includes(item)).length * 1.2
    return { passage, score: lexical + theme + secondary }
  }).filter(item => item.score >= 1.05).sort((a, b) => b.score - a.score || a.passage.chapter - b.passage.chapter || a.passage.verseOrder - b.passage.verseOrder)
}
export function reciprocalRank(lexical, semantic) {
  const ranked = new Map()
  for (const [items, weight] of [[lexical, 1], [semantic, 1.25]]) {
    items.forEach(({ passage }, index) => {
      const current = ranked.get(passage.passageId) || { passage, score: 0 }
      current.score += weight / (20 + index + 1)
      ranked.set(passage.passageId, current)
    })
  }
  return [...ranked.values()].sort((a, b) => b.score - a.score)
}
export async function atlasSearch(bookId, queryVector, { index = config.VECTOR_INDEX_NAME, limit = 18 } = {}) {
  const matches = await Passage.aggregate([
    { $vectorSearch: {
      index, path: 'embedding', queryVector,
      numCandidates: Math.min(limit * 20, 10000), limit, filter: { bookId, embeddingModel: embeddingVersion },
    } },
    { $addFields: { score: { $meta: 'vectorSearchScore' } } },
    { $unset: ['embedding', 'embeddingModel'] },
  ]).option({ maxTimeMS: 7000 })
  return matches.filter(p => p.bookId === bookId && p.score >= config.RAG_MIN_RELEVANCE).map(passage => ({ passage, score: passage.score }))
}
export function cosineSimilarity(left, right) {
  if (left.length !== right.length) return 0
  let dot = 0
  let leftLength = 0
  let rightLength = 0
  for (let i = 0; i < left.length; i++) {
    dot += left[i] * right[i]
    leftLength += left[i] ** 2
    rightLength += right[i] ** 2
  }
  return leftLength && rightLength ? dot / Math.sqrt(leftLength * rightLength) : 0
}
export async function localVectorSearch(bookId, vector, { limit = 18 } = {}) {
  const ranked = []
  const documents = Passage.find({ bookId, embeddingModel: embeddingVersion }).select('+embedding').lean().cursor()
  for await (const { embedding, ...passage } of documents) {
    if (!embedding) continue
    const score = cosineSimilarity(vector, embedding)
    if (score < config.LOCAL_MIN_COSINE) continue
    ranked.push({ passage, score })
    ranked.sort((first, second) => second.score - first.score)
    if (ranked.length > limit) ranked.pop()
  }
  return ranked
}
async function keywordCandidates(bookId, question) {
  const count = await Passage.countDocuments({ bookId })
  if (count <= 2000) return Passage.find({ bookId }).select(projection).lean()
  const terms = tokens(question).slice(0, 32)
  if (!terms.length) return Passage.find({ bookId }).select(projection).limit(2000).lean()
  return Passage.find({ bookId, $text: { $search: terms.join(' ') } }, { searchScore: { $meta: 'textScore' } })
    .sort({ searchScore: { $meta: 'textScore' } }).limit(300).lean()
}
export async function retrieve({ question, books, route, intent, passageId, provider, signal, vectorSearch }) {
  const reference = route.comparison ? null : parseReference(question)
  const exact = passageId || reference
  let degraded = false
  let vector = null
  const vectorsConfigured = config.RETRIEVAL_MODE !== 'keyword'
  const findSimilar = vectorSearch || (config.RETRIEVAL_MODE === 'local' ? localVectorSearch : atlasSearch)
  if (!exact && vectorsConfigured) {
    try {
      if (!provider.enabled) throw new Error('Embedding provider unavailable')
      vector = await provider.embed(question, { signal })
    } catch {
      signal?.throwIfAborted()
      degraded = true
    }
  }
  const clean = withoutBookNames(question, books)
  const groups = await Promise.all(route.bookIds.map(async (bookId, index) => {
    if (passageId) {
      const record = await Passage.findOne({ bookId, passageId }).select(projection).lean()
      return { bookId, ranked: record ? [{ passage: record, score: 1 }] : [], weight: 1 }
    }
    if (reference) {
      const filter = reference.chapter ? { bookId, chapter: reference.chapter } : { bookId }
      const results = reference.verse && !reference.chapter && bookId !== 'dhammapada'
        ? []
        : await Passage.find(filter).select(projection).sort({ chapter: 1, verseOrder: 1 }).lean()
      const found = reference.verse ? results.filter(record => matchesVerse(record, reference.verse)) : results
      return { bookId, ranked: found.map(passage => ({ passage, score: 1 })), weight: 1 }
    }
    const candidates = await keywordCandidates(bookId, clean)
    const lexical = keywordRank(candidates, clean, intent).slice(0, 18)
    let semantic = []
    if (vector) {
      try { semantic = (await findSimilar(bookId, vector)).filter(item => item.passage.bookId === bookId) }
      catch { degraded = true }
    }
    const ranked = reciprocalRank(lexical, semantic)
    const first = ranked[0]
    const lexicalScore = lexical.find(item => item.passage.passageId === first?.passage.passageId)?.score || 0
    const semanticScore = semantic.find(item => item.passage.passageId === first?.passage.passageId)?.score || 0
    const preference = route.automatic ? .14 / (index + 1) + (bookId === route.defaultBook ? .65 : 0) : 0
    const semanticIds = new Set(semantic.map(item => item.passage.passageId))
    return { bookId, ranked, semanticIds, weight: (first?.score || 0) * 60 + lexicalScore * .13 + semanticScore + preference }
  }))
  signal?.throwIfAborted()
  const ordered = groups.filter(group => group.ranked.length).sort((a, b) => b.weight - a.weight)
  if (route.comparison && ordered.length !== route.bookIds.length) {
    return { passages: [], selectedBooks: route.bookIds, retrievalMode: vectorsConfigured ? 'keyword_fallback' : 'keyword', reason: 'comparison_coverage' }
  }
  const selected = route.comparison ? groups : ordered.slice(0, 1)
  const picked = selected.flatMap((group, index) => {
    const groupLimit = Math.floor(config.RAG_TOP_K / selected.length) + Number(index < config.RAG_TOP_K % selected.length)
    return group.ranked.slice(0, Math.max(1, groupLimit)).map(item => item.passage)
  })
  let contextLength = 0
  const passages = picked.filter(passage => {
    contextLength += passage.translatedText.length
    return contextLength <= 18000
  })
  const semanticUsed = selected.length > 0 && selected.every(group => passages.some(p => p.bookId === group.bookId && group.semanticIds?.has(p.passageId)))
  const mode = exact ? 'exact' : vector && !degraded && semanticUsed ? 'hybrid' : vectorsConfigured ? 'keyword_fallback' : 'keyword'
  if (route.comparison && selected.some(group => !passages.some(p => p.bookId === group.bookId))) {
    return { passages: [], selectedBooks: route.bookIds, retrievalMode: mode, reason: 'comparison_coverage' }
  }
  return { passages, selectedBooks: passages.length ? selected.map(group => group.bookId) : route.automatic ? [] : route.bookIds, retrievalMode: mode, reason: passages.length ? null : 'no_passages' }
}
export function publicSource(passage, book) {
  return {
    passageId: passage.passageId, bookId: book.slug, book: book.title, author: book.author,
    chapter: passage.chapter, verse: passage.verse, section: passage.section,
    quote: passage.translatedText, originalText: passage.originalText, themes: passage.themes,
    translator: book.translator, edition: book.edition, language: book.language, license: book.license,
    sourceUrl: passage.sourceUrl || book.sourceUrl,
    sourceReference: book.title + ' ' + passage.chapter + (passage.verse ? ':' + passage.verse : ''),
  }
}
