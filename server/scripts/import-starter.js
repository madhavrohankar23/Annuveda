import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { load } from 'cheerio'

const folder = process.argv[2]
if (!folder) throw new Error('Supply a directory containing the pinned source transcriptions described in docs/CORPUS.md.')
const rights = 'Public-domain translation in the United States'
const gitaBase = 'https://en.wikisource.org/wiki/Bhagavad-Gita_(Besant_4th)'
const main = [
  {
    slug: 'bhagavad_gita', title: 'Bhagavad Gita', author: 'Traditionally attributed to Vyasa',
    description: 'A dialogue between Arjuna and Krishna on duty, action, and finding steadiness in the midst of uncertainty.',
    edition: 'The Lord’s Song, 4th edition (1907)', translator: 'Annie Besant', language: 'English', tradition: 'Hindu philosophy',
    license: rights, sourceUrl: gitaBase, isActive: true,
  },
  {
    slug: 'dhammapada', title: 'Dhammapada', author: 'Attributed to Gautama Buddha',
    description: 'Verses of the Pāli canon on attention, desire, conduct, and the cultivation of a steady mind.',
    edition: 'Sacred Books of the East, vol. X, part I (1881)', translator: 'F. Max Müller', language: 'English', tradition: 'Buddhist philosophy',
    license: rights, sourceUrl: 'https://www.gutenberg.org/ebooks/2017', isActive: true,
  },
  {
    slug: 'tao_te_ching', title: 'Tao Te Ching', author: 'Traditionally attributed to Laozi',
    description: 'A short Chinese classic on the Way, simplicity, and acting without forcing things.',
    edition: 'The Sacred Books of the East, vol. XXXIX (1891)', translator: 'James Legge', language: 'English', tradition: 'Taoist philosophy',
    license: rights, sourceUrl: 'https://www.gutenberg.org/ebooks/216', isActive: true,
  },
]
const tags = {
  a: 'detachment', d: 'duty', f: 'fear_of_failure', c: 'desire', s: 'self_discipline',
  m: 'mindfulness', k: 'compassion', e: 'equanimity', n: 'effortlessness', w: 'wisdom', i: 'impermanence',
}
const themes = keys => [...keys].map(key => tags[key])
const normalize = value => value.replace(/\u200b/gu, '').replace(/\s+/gu, ' ').trim()
const read = name => readFile(join(folder, name), 'utf8')
const gitaKeys = {
  2: { 11: 'wi', 14: 'ei', 16: 'i', 20: 'i', 38: 'ed', 47: 'daf', 48: 'eaf', 49: 'ad', 50: 'adw', 56: 'efc', 58: 'sm', 62: 'cma', 63: 'kc', 64: 'sce', 65: 'em', 70: 'ce', 71: 'cae' },
  3: { 5: 'd', 7: 'ds', 8: 'd', 9: 'da', 19: 'da', 21: 'd', 30: 'da', 34: 'c', 35: 'df', 37: 'ck', 41: 'cs' },
  4: { 18: 'dn', 19: 'cad', 20: 'ad', 22: 'ea', 38: 'w' },
  5: { 10: 'ad', 11: 'da', 12: 'ae', 18: 'w', 20: 'e', 22: 'ci', 23: 'cs' },
  6: { 5: 'sw', 6: 's', 16: 's', 17: 'es', 19: 'm', 26: 'ms', 32: 'k', 34: 'm', 35: 'msa' },
  12: { 13: 'ke', 15: 'kfe', 16: 'ea', 17: 'ea' },
  16: { 1: 'fk', 2: 'ks', 21: 'ck' },
  18: { 46: 'd', 47: 'df', 48: 'df', 63: 'wd' },
}
const gita = []
for (const [chapter, selected] of Object.entries(gitaKeys)) {
  const $ = load(await read('gita-' + chapter + '.html'))
  let originalText = ''
  for (const element of $('div.wst-lang[lang="sa"], p')) {
    const entry = $(element)
    const withoutMarkup = entry.clone()
    withoutMarkup.find('sup.reference, .wst-floatright, link, style, .pagenum, .ws-pagenum').remove()
    if (entry.is('div')) { originalText = normalize(withoutMarkup.text()); continue }
    if (entry.closest('.wst-lang').length) continue
    const verse = entry.find('.wst-floatright').text().match(/^\s*\((\d+)\)\s*$/)?.[1]
    if (!verse) continue
    if (selected[verse]) {
      const sourceAnchor = entry.attr('id')
      // English verses and Sanskrit come from the same scan-backed transcription.
      gita.push({
        chapter: Number(chapter), verse, translatedText: normalize(withoutMarkup.text()),
        ...(originalText ? { originalText } : {}), themes: themes(selected[verse]),
        sourceUrl: gitaBase + '/Discourse_' + chapter + (sourceAnchor ? '#' + sourceAnchor : ''),
      })
    }
    originalText = ''
  }
  const missing = Object.keys(selected).filter(verse => !gita.some(p => p.chapter === Number(chapter) && p.verse === verse))
  if (missing.length) throw new Error('Missing Gita verses in chapter ' + chapter + ': ' + missing.join(', '))
}
const dhammaKeys = {
  1: 'wm', 2: 'wm', 3: 'k', 4: 'k', 5: 'k', 6: 'ki', 7: 'c', 8: 's', 11: 'w', 12: 'w', 21: 's', 23: 'ms', 24: 's', 25: 's', 28: 'w', 33: 'ms', 34: 'm', 35: 'ms', 36: 'm', 37: 'm', 38: 'mw', 42: 'm', 43: 'ms',
  50: 'sd', 54: 'w', 63: 'w', 76: 'w', 80: 's', 81: 'ef', 82: 'e', 83: 'ae', 90: 'ac', 94: 's', 103: 's', 104: 'sw', 116: 'sd',
  129: 'k', 130: 'k', 133: 'k', 160: 's', 165: 'd', 170: 'i', 183: 'ds', 184: 'k', 197: 'ke', 200: 'a', 201: 'ke', 204: 'ac', 210: 'aci', 211: 'a', 212: 'acf', 213: 'acf', 216: 'ac', 221: 'kac', 222: 'ks', 223: 'k', 224: 'k', 227: 'e', 228: 'e', 231: 's',
  277: 'iw', 278: 'i', 279: 'wa', 281: 's', 282: 'wm', 287: 'ci', 320: 'e', 326: 'ms', 334: 'ca', 335: 'ci', 336: 'ac', 337: 'cs', 341: 'c', 348: 'ai', 354: 'c',
}
const dhamma = []
let chapter = 0
let section = ''
const content = (await read('dhammapada.txt')).replace(/\r/g, '').split(/^Chapter I\. /m)[1].split(/^\*\*\* END/m)[0]
for (const item of ('Chapter I. ' + content).matchAll(/^Chapter [IVXLCDM]+\. ([^\r\n]+)|^(\d+)(?:, (\d+))?\. ([^]*?)(?=^\n|(?![\s\S]))/gm)) {
  if (item[1]) { chapter++; section = item[1].replace(/\.$/, ''); continue }
  const [, , start, end, translated] = item
  if (!dhammaKeys[start]) continue
  dhamma.push({ chapter, verse: end ? start + '–' + end : start, section, translatedText: normalize(translated), themes: themes(dhammaKeys[start]) })
}
if (dhamma.length !== Object.keys(dhammaKeys).length) throw new Error('Unexpected Dhammapada numbering')
const taoRanges = {
  1: [57, 78, 'nwc'], 2: [78, 104, 'n'], 8: [169, 184, 'nke'], 9: [184, 194, 'ac'], 13: [238, 260, 'fe'],
  15: [279, 300, 'em'], 16: [300, 320, 'mi'], 22: [410, 426, 'ne'], 33: [615, 624, 'ws'], 37: [664, 682, 'nc'],
  43: [810, 819, 'n'], 46: [865, 875, 'ca'], 48: [885, 898, 'nw'], 63: [1176, 1195, 'ndks'], 64: [1195, 1221, 'ndfs'],
  76: [1389, 1404, 'in'], 78: [1421, 1440, 'ne'], 81: [1479, 1497, 'wk'],
}
const taoLines = (await read('tao.txt')).split(/\r?\n/)
const tao = Object.entries(taoRanges).map(([number, [start, end, keys]]) => {
  const raw = taoLines.slice(start - 1, end - 1).join('\n').trim()
  const head = raw.match(/^(?:Ch\. )?(\d+)\.\s+/)
  if (!head || head[1] !== number) throw new Error('Tao heading mismatch: ' + number)
  return { chapter: Number(number), verse: null, translatedText: raw.slice(head[0].length).replace(/\n{3,}/g, '\n\n'), themes: themes(keys) }
})
const output = main.map((book, i) => ({ book, passages: [gita, dhamma, tao][i] }))
for (const { book, passages } of output) {
  for (const { chapter, verse, originalText, translatedText } of passages) {
    if (!translatedText || [originalText, translatedText].some(text => /<[^>]+>|Proofreadpage_pagenum|\*\*\* END/.test(text || ''))) {
      throw new Error('Unclean source text in ' + [book.slug, chapter, verse].join(':'))
    }
  }
}
await writeFile(new URL('../../data/starter.json', import.meta.url), JSON.stringify(output, null, 2) + '\n')
console.log(output.map(({ book, passages }) => book.title + ': ' + passages.length).join('\n'))
