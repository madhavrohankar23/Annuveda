export const topics = {
  detachment: {
    label: 'Non-attachment', terms: /non.?(?:attachment|attached)|detach|letting go|let go|outcome|fruits? of|results?|लगा[वओ]|फल/iu,
    books: ['bhagavad_gita', 'dhammapada', 'tao_te_ching'],
  },
  duty: {
    label: 'Duty & action', terms: /\bduty\b|duties|responsibilit|dharma|karma yoga|right action|कर्तव्य|कर्म/iu,
    books: ['bhagavad_gita', 'dhammapada', 'tao_te_ching'],
  },
  fear_of_failure: {
    label: 'Fear & uncertainty', terms: /\bfear\b|afraid|failure|fail(?:ing)?\b|worr|anxie|uncertaint|असफल|डर/iu,
    books: ['bhagavad_gita', 'dhammapada', 'tao_te_ching'],
  },
  desire: {
    label: 'Desire', terms: /desires?|cravings?|thirst|covet|temptation|greed|इच्छा/iu,
    books: ['dhammapada', 'bhagavad_gita', 'tao_te_ching'],
  },
  self_discipline: {
    label: 'Self-discipline', terms: /disciplin|self.control|restrain|habit|procrastinat|willpower|diligenc|earnest|अनुशासन/iu,
    books: ['dhammapada', 'bhagavad_gita', 'tao_te_ching'],
  },
  mindfulness: {
    label: 'Attention', terms: /mindful|meditat|focus|attention|distract|stillness|restless|\bmind\b|thoughts?|ध्यान|मन/iu,
    books: ['dhammapada', 'bhagavad_gita', 'tao_te_ching'],
  },
  compassion: {
    label: 'Compassion', terms: /compassion|forgiv|hostilit|kindness|hatred|\banger\b|resentment|relationships?|हिंसा|दया/iu,
    books: ['dhammapada', 'bhagavad_gita', 'tao_te_ching'],
  },
  equanimity: {
    label: 'Equanimity', terms: /equanimit|balance|calm|steadiness|steady|praise|blame|expectations?|criticism|शांति/iu,
    books: ['bhagavad_gita', 'dhammapada', 'tao_te_ching'],
  },
  effortlessness: {
    label: 'Effortless action', terms: /wu.?wei|effortless|forcing|non.action|\btao\b|\bdao\b|simplicity|naturalness/iu,
    books: ['tao_te_ching', 'bhagavad_gita'],
  },
  wisdom: {
    label: 'Wisdom', terms: /\bwisdom\b|\bwise\b|knowledge|ignorance|humility|virtue|बुद्धि|ज्ञान/iu,
    books: ['dhammapada', 'tao_te_ching', 'bhagavad_gita'],
  },
  impermanence: {
    label: 'Impermanence', terms: /impermanen|chang(?:e|ing)|transien|grief|\bloss\b|suffering|mortality|दुःख/iu,
    books: ['dhammapada', 'bhagavad_gita', 'tao_te_ching'],
  },
}
const knownAliases = {
  bhagavad_gita: /\b(?:bhagavad[ -]?g[iīî]t[aāâ]|g[iīî]t[aāâ]|lord.s song)\b|भगवद्?गीता|गीता/giu,
  dhammapada: /\bdhammapada\b|धम्मपद/giu,
  tao_te_ching: /\b(?:tao[ -]te[ -](?:ching|king)|dao[ -]de[ -]jing|lao[ -]?zi)\b|ताओ/giu,
}
const quoteLocator = /\b(?:ch(?:apter)?\.?|discourse)\s*(\d{1,4})(?:\s*[,.:]?\s*(?:v(?:erse)?\.?|section)\s*(\d{1,4}))?/iu
export function parseReference(query) {
  const explicit = query.match(quoteLocator)
  const numeric = query.match(/\b(\d{1,4})\s*[:.]\s*(\d{1,4})\b/u)
  const verse = query.match(/\b(?:verse|section|v\.)\s*(\d{1,4})\b/iu)
  if (explicit) return { chapter: Number(explicit[1]), verse: explicit[2] || numeric?.[2] || verse?.[1] || null }
  if (numeric) return { chapter: Number(numeric[1]), verse: numeric[2] }
  if (verse) return { chapter: null, verse: verse[1] }
  return null
}
function bookPattern(book) {
  return knownAliases[book.slug] || new RegExp('(?<![\\p{L}\\p{N}])' + book.title.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'giu')
}
export function mentions(query, books) {
  return books.map(book => ({ slug: book.slug, position: [...query.matchAll(bookPattern(book))][0]?.index }))
    .filter(book => book.position !== undefined).sort((a, b) => a.position - b.position).map(book => book.slug)
}
export function withoutBookNames(query, books) {
  return books.reduce((text, book) => text.replace(bookPattern(book), ' '), query)
}
const comparisonPattern = /\b(?:compar(?:e|ison|ing)|contrast|versus|vs\.?|difference(?:s)? between|similarities between)\b|तुलना/iu
const outside = /\b(?:weather|forecast|stock price|bitcoin|debug|javascript|python code|programming|sports score|football|pancake|recipe|cryptocurrency|capital of|election results|medical diagnosis|tax return)\b/iu
const unsupportedBooks = /\b(?:upanishads?|meditations by marcus aurelius|marcus aurelius|yoga sutras?|pat[aā]njali|bible|qur.?an|torah|epictetus)\b/iu
export function fallbackIntent(question, books, { bookIds = [], passageId } = {}) {
  const named = mentions(question, books)
  const subject = withoutBookNames(question, books)
  const themes = Object.keys(topics).filter(key => topics[key].terms.test(subject))
  const comparisonRequested = comparisonPattern.test(question)
    || (named.length > 1 && /\b(?:both|and|differ|each|across)\b/i.test(question))
  const reference = parseReference(question)
  const out = outside.test(subject) || unsupportedBooks.test(subject)
  let intent = 'problem_oriented'
  if (out) intent = 'out_of_domain'
  else if (comparisonRequested) intent = 'comparative'
  else if (named.length || bookIds.length || passageId || reference) intent = 'source_specific'
  else if (/^(?:what (?:is|are|does|do)|define|explain|describe|meaning of|tell me about)\b|क्या है/iu.test(subject)) intent = 'concept_oriented'
  else if (!themes.length && !/\b(?:how|why|should|can|help|feel|struggl|deal|handle)\b/i.test(question)) intent = 'out_of_domain'
  return {
    intent, primaryTheme: themes[0] || null, secondaryThemes: themes.slice(1, 5),
    requestedBook: named[0] || bookIds[0] || passageId?.split(':')[0] || null,
    comparisonRequested, confidence: out ? .88 : named.length || passageId || reference || comparisonRequested ? .92 : themes.length ? .74 : .45,
  }
}
export function classifyLanguage(query, preference = 'en') {
  if (/\p{Script=Devanagari}/u.test(query)) return 'hi'
  if (/[¿¡]|\b(?:cómo|qué significa|por qué)\b/iu.test(query)) return 'es'
  if (/\b(?:pourquoi|qu.est.ce|comment puis.je)\b/iu.test(query)) return 'fr'
  return preference
}

export function routeSources(question, intent, books, { bookIds = [], passageId, defaultBook } = {}) {
  const valid = new Set(books.map(book => book.slug))
  const named = mentions(question, books)
  const anchor = passageId?.split(':')[0]
  const requested = bookIds.length ? [...new Set(bookIds)] : anchor ? [anchor] : named
  if (requested.some(book => !valid.has(book))) return { bookIds: [], reason: 'source_unavailable' }
  if (intent.intent === 'out_of_domain') return { bookIds: requested, reason: 'out_of_domain' }
  if (intent.comparisonRequested) {
    if (anchor) return { bookIds: requested, reason: 'comparison_passage_filter' }
    if (requested.length < 2 || named.some(book => !requested.includes(book))) {
      return { bookIds: requested, reason: 'choose_comparison' }
    }
    return { bookIds: requested, comparison: true }
  }
  if (named.length > 1 || (bookIds.length > 1 && !anchor) || (anchor && bookIds.length && !bookIds.includes(anchor))) {
    return { bookIds: requested, reason: 'choose_source' }
  }
  if ((bookIds.length || anchor) && named.length && !requested.includes(named[0])) return { bookIds: requested, reason: 'source_conflict' }
  if (requested.length) return { bookIds: requested.slice(0, 1), comparison: false }
  if (parseReference(question)) return { bookIds: [], reason: 'choose_source' }
  const preferred = topics[intent.primaryTheme]?.books || []
  return { bookIds: [...new Set([defaultBook, ...preferred, ...valid])].filter(book => valid.has(book)), comparison: false, automatic: true, defaultBook }
}
