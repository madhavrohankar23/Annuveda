import { readFile, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { config, hasAI } from '../src/config.js'
import { connect, disconnect } from '../src/db.js'
import { getGuidance } from '../src/guidance.js'
import { Passage } from '../src/models.js'

const live = process.argv.includes('--live')
const fixtures = JSON.parse(await readFile(new URL('../../data/evaluation.json', import.meta.url), 'utf8'))
const rows = []
const sameBooks = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
const ratio = (pass, total) => total ? Number((pass / total).toFixed(3)) : null
try {
  if (live && !hasAI) throw new Error('Enable local AI or configure GEMINI_API_KEY before running a live evaluation.')
  if (!live) config.RETRIEVAL_MODE = 'keyword'
  await connect()
  const sourceText = new Map((await Passage.find().select('passageId translatedText').lean()).map(p => [p.passageId, p.translatedText]))
  for (const fixture of fixtures) {
    for (const id of fixture.relevant || []) if (!sourceText.has(id)) throw new Error('Evaluation reference missing from corpus: ' + id)
    const start = performance.now()
    const answer = await getGuidance({ query: fixture.query, bookIds: [] }, live ? {} : { provider: { enabled: false } })
    const durationMs = Math.round(performance.now() - start)
    const ids = answer.sources.map(source => source.passageId)
    const citations = [...new Set(answer.citedPassageIds)]
    const k = Math.min(5, ids.length)
    rows.push({
      query: fixture.query, intent: answer.intent, intentCorrect: answer.intent === fixture.intent,
      books: answer.selectedBooks, routingCorrect: fixture.bookSets.length
        ? fixture.bookSets.some(set => sameBooks(set, answer.selectedBooks)) : answer.selectedBooks.length === 0,
      mode: answer.retrievalMode, status: answer.retrievalStatus, reason: answer.reason, ids, citations,
      precision: fixture.relevant ? k ? ids.slice(0, k).filter(id => fixture.relevant.includes(id)).length / k : 0 : null,
      exactQuotes: answer.sources.filter(source => sourceText.get(source.passageId) === source.quote).length,
      validCitations: citations.filter(id => ids.includes(id) && sourceText.has(id)).length,
      unsupportedCorrect: fixture.reason ? !answer.sources.length && (live && fixture.generalAnswer
        ? answer.libraryReason === fixture.reason && answer.retrievalStatus === 'general_answer' && Boolean(answer.explanation)
        : answer.reason === fixture.reason && !answer.explanation) : null,
      durationMs,
    })
  }
  const scores = rows.filter(row => row.precision !== null)
  const unsupported = rows.filter(row => row.unsupportedCorrect !== null)
  const durations = rows.map(row => row.durationMs).sort((a, b) => a - b)
  const sum = (items, key) => items.reduce((acc, item) => acc + item[key], 0)
  const report = {
    mode: live ? 'live model with ' + config.RETRIEVAL_MODE + ' retrieval configured' : 'local keyword and exact retrieval',
    cases: rows.length,
    intentAccuracy: ratio(rows.filter(row => row.intentCorrect).length, rows.length),
    routingAccuracy: ratio(rows.filter(row => row.routingCorrect).length, rows.length),
    meanPrecisionAtUpTo5: ratio(sum(scores, 'precision'), scores.length),
    citationTextMatch: ratio(sum(rows, 'exactQuotes'), rows.flatMap(row => row.ids).length),
    generatedCitationValidity: ratio(sum(rows, 'validCitations'), rows.flatMap(row => row.citations).length),
    correctUnsupportedHandling: ratio(unsupported.filter(row => row.unsupportedCorrect).length, unsupported.length),
    latencyMs: { p50: durations[Math.ceil(durations.length * .5) - 1], p95: durations[Math.ceil(durations.length * .95) - 1] },
    rows,
  }
  if (process.argv.includes('--report')) await writeFile(new URL('../../docs/evaluation-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n')
  const { rows: details, ...summary } = report
  console.log(JSON.stringify(summary, null, 2))
  if (process.argv.includes('--verbose')) console.table(details.map(({ query, intentCorrect, routingCorrect, precision, reason, ids }) => ({ query, intentCorrect, routingCorrect, precision, reason, ids: ids.join(' ') })))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally { await disconnect() }
