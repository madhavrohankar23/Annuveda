import { Book, Passage } from './models.js'
import { config } from './config.js'
import { generalAnswer, generatedAnswer, intentResult } from './schemas.js'
import { aiProvider } from './provider.js'
import { classifyLanguage, fallbackIntent, mentions, parseReference, routeSources, topics } from './topics.js'
import { publicSource, retrieve } from './retrieval.js'

const messages = {
  out_of_domain: 'This question needs a general answer.',
  source_unavailable: 'The requested text is unavailable in the library.',
  choose_comparison: 'Choose at least two available books, or name them in your question, to make a comparison.',
  comparison_passage_filter: 'Clear the single-passage filter before comparing books.',
  choose_source: 'Name one book or select it before asking about a chapter or verse.',
  source_conflict: 'Your selected text differs from the one named in the question. Choose the text you want to consult.',
  comparison_coverage: 'The library could not find a relevant passage for every text in this comparison.',
  no_passages: 'The library could not find that passage. Paste the excerpt or check the book and reference.',
  generation_disabled: 'AI interpretation is unavailable in this installation.',
  provider_unavailable: 'The AI could not answer this time. Please try again.',
  not_supported: 'The passages are available, but they did not provide enough evidence for a grounded interpretation.',
  citation_rejected: 'The interpretation could not be verified against the retrieved references.',
}
const quoteMarks = /["“”«»「」『』]|(^|\n)\s*>|\[[^\]]+\]\(|\b(?:chapter|verse|discourse|section)\s*\d+|\b\d{1,4}:\d{1,4}\b/iu
export function verifyCitations(raw, sources, selectedBooks) {
  const parsed = generatedAnswer.safeParse(raw)
  if (!parsed.success) return { reason: 'citation_rejected' }
  const answer = parsed.data
  if (!answer.supported) return { reason: 'not_supported' }
  const byId = new Map(sources.map(source => [source.passageId, source]))
  function valid(entry, bookId) {
    return !quoteMarks.test(entry.text) && entry.citations.every(id => byId.has(id) && (!bookId || byId.get(id).bookId === bookId))
  }
  if (answer.interpretations.length !== selectedBooks.length
    || new Set(answer.interpretations.map(item => item.bookId)).size !== selectedBooks.length
    || !answer.interpretations.every(entry => selectedBooks.includes(entry.bookId) && valid(entry, entry.bookId))) {
    return { reason: 'citation_rejected' }
  }
  const interpretations = selectedBooks.map(bookId => answer.interpretations.find(entry => entry.bookId === bookId))
  const reflection = answer.reflection && valid(answer.reflection) ? answer.reflection : null
  const citedPassageIds = [...new Set([...interpretations, ...(reflection ? [reflection] : [])].flatMap(item => item.citations))]
  return { interpretations, reflection, citedPassageIds, followUpQuestions: answer.followUps.filter(value => !quoteMarks.test(value)) }
}
export async function getGuidance(input, { provider = aiProvider, signal, preferences, previous, vectorSearch } = {}) {
  const indexed = await Passage.distinct('bookId')
  const books = await Book.find({ isActive: true, slug: { $in: indexed } }).sort({ createdAt: 1, slug: 1 }).lean()
  const language = classifyLanguage(input.query, input.language || preferences?.language)
  const followUp = previous && !previous.assistant?.responseMetadata?.classification?.comparisonRequested
    && !previous.assistant?.responseMetadata?.reason && !input.passageId && !parseReference(input.query) && !mentions(input.query, books).length
    && /^(?:and\b|what about\b|how (?:do|can|would) (?:i|we) (?:apply|use) (?:it|this|that)\b|(?:can you )?(?:elaborate|say more|tell me more|go deeper|give (?:me )?an example)\b)/i.test(input.query)
  const question = followUp ? previous.user.content + ' ' + input.query : input.query
  const sourceInput = { ...input, passageId: input.passageId || (followUp ? previous.selectedPassageId : undefined) }
  let classification = fallbackIntent(question, books, sourceInput)
  let classificationMode = 'rules'
  const named = mentions(question, books)
  const bookTitles = (ids = []) => ids.map(id => books.find(book => book.slug === id)?.title || id.replaceAll('_', ' '))
  const needsScope = !sourceInput.passageId && (!named.length
    || (named.length === 1 && (classification.comparisonRequested || /\band\b/iu.test(question))))
  const clearlyGeneral = classification.intent === 'out_of_domain' && classification.confidence >= .88
  if (provider.enabled && provider.classify && needsScope && !clearlyGeneral) {
    try {
      const raw = intentResult.parse(await provider.classify({
        question, availableBooks: books.map(book => ({ id: book.slug, title: book.title, author: book.author })), themes: Object.keys(topics),
        selectedBooks: bookTitles(sourceInput.bookIds), ruleIntent: classification,
      }, signal))
      // Source choices and comparison must come from the user's actual selection or text.
      if (raw.intent === 'out_of_domain' || !['source_specific', 'comparative'].includes(classification.intent)) {
        classification = {
          ...classification, intent: ['comparative', 'source_specific'].includes(raw.intent) ? classification.intent : raw.intent,
          primaryTheme: Object.hasOwn(topics, raw.primaryTheme || '') ? raw.primaryTheme : classification.primaryTheme,
          secondaryThemes: [...new Set([...classification.secondaryThemes, ...raw.secondaryThemes.filter(theme => Object.hasOwn(topics, theme))])].slice(0, 4),
          confidence: raw.confidence,
        }
        classificationMode = 'model'
      }
    } catch { signal?.throwIfAborted() }
  }
  const route = routeSources(question, classification, books, { ...sourceInput, defaultBook: preferences?.defaultBook })
  const base = {
    intent: classification.intent, classification, classificationMode, language, selectedBooks: route.bookIds,
    sources: [], explanation: '', practicalReflection: '', interpretations: [], reflection: null,
    citedPassageIds: [], followUpQuestions: [], retrievalStatus: 'insufficient_context', retrievalMode: 'none',
  }
  const withReason = (result, reason) => ({ ...result, reason, notice: messages[reason] })
  async function answerWithoutPassages(reason, selectedBooks, fallback = base) {
    if (!provider.enabled) return { ...withReason(fallback, reason), notice: messages[reason] + ' General answers require an enabled AI provider.' }
    try {
      const { answer } = generalAnswer.parse(await provider.answerGeneral({
        question: input.query, language, selectedBooks: bookTitles(selectedBooks),
        ...(followUp ? { previousQuestion: previous.user.content, previousAnswer: previous.assistant.content.slice(0, 1600) } : {}),
      }, signal))
      return { ...base, selectedBooks, retrievalStatus: 'general_answer', explanation: answer, libraryReason: reason }
    } catch {
      signal?.throwIfAborted()
      return withReason(fallback, 'provider_unavailable')
    }
  }
  if (['out_of_domain', 'source_unavailable'].includes(route.reason)
    || (route.reason === 'choose_comparison' && !named.length && !sourceInput.bookIds?.length)) {
    return answerWithoutPassages(route.reason, sourceInput.bookIds?.length ? sourceInput.bookIds : named)
  }
  if (route.reason) return withReason(base, route.reason)
  const result = await retrieve({ question, books, route, intent: classification, passageId: sourceInput.passageId, provider, signal, vectorSearch })
  const bookMap = new Map(books.map(book => [book.slug, book]))
  const response = {
    ...base, selectedBooks: result.selectedBooks, retrievalMode: result.retrievalMode,
    vectorEngine: result.retrievalMode === 'hybrid' ? config.RETRIEVAL_MODE : null,
    sources: result.passages.map(passage => publicSource(passage, bookMap.get(passage.bookId))),
  }
  if (result.reason) {
    if (result.retrievalMode === 'exact') return withReason(response, result.reason)
    return answerWithoutPassages(result.reason, result.selectedBooks, response)
  }
  response.retrievalStatus = 'retrieval_only'
  if (!provider.enabled) return withReason(response, 'generation_disabled')
  let generated
  try {
    generated = await provider.explain({
      question: input.query, previousQuestion: followUp ? previous.user.content : undefined, language,
      exact: result.retrievalMode === 'exact',
      comparison: Boolean(route.comparison),
      evidence: response.sources.map(({ passageId, bookId, book, chapter, verse, quote }) => ({ passageId, bookId, book, chapter, verse, quote })),
    }, signal)
  } catch (error) {
    signal?.throwIfAborted()
    console.warn('Anuvada interpretation unavailable:', error.name, error.message?.match(/^Local model request failed \(\d+\)$/)?.[0] ?? '')
    return withReason(response, 'provider_unavailable')
  }
  const verified = verifyCitations(generated, response.sources, response.selectedBooks)
  if (verified.reason === 'not_supported' && result.retrievalMode !== 'exact') {
    return answerWithoutPassages(verified.reason, route.automatic ? [] : result.selectedBooks, response)
  }
  if (verified.reason) return withReason(response, verified.reason)
  return {
    ...response, ...verified, retrievalStatus: 'grounded',
    explanation: verified.interpretations.map(entry => entry.text).join('\n\n'),
    practicalReflection: verified.reflection?.text || '',
  }
}
