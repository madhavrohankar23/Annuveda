import { z } from 'zod'

export const slug = z.string().regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/).max(55)
export const id = z.string().regex(/^[0-9a-f]{24}$/)
export const locator = z.string().regex(/^\d{1,4}(?:[–-]\d{1,4})?$/)
export const passageId = z.string().regex(/^[a-z0-9_]+:\d{1,4}(?::\d{1,4}(?:[–-]\d{1,4})?)?$/).max(78)
export const email = z.string().trim().toLowerCase()
  .max(254, 'Enter an email address with 254 characters or fewer.')
  .pipe(z.email('Enter a valid email address.'))
export const password = z.string().min(10, 'Use at least 10 characters for your password.')
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Your password is too long. Use fewer characters.')
const safeUrl = z.url({ protocol: /^https$/ }).max(1000)
const words = max => z.string().trim().min(1).max(max)
export const language = z.enum(['en', 'hi', 'es', 'fr'])
export const preferences = z.strictObject({
  theme: z.enum(['system', 'light', 'dark']),
  defaultBook: slug.nullable(),
  language,
})
export const book = z.strictObject({
  slug, title: words(120), author: words(120), description: words(1600),
  edition: words(200), translator: words(120), language: words(40),
  tradition: words(80), license: words(500), sourceUrl: safeUrl,
  coverImage: safeUrl.optional(), isActive: z.boolean().optional(),
})
export const passage = z.strictObject({
  chapter: z.number().int().positive().max(9999), verse: locator.nullable().default(null),
  section: z.string().trim().max(120).optional(), originalText: z.string().trim().max(6000).optional(),
  translatedText: words(6000), themes: z.array(slug).max(12).default([]),
  sourceUrl: safeUrl.optional(),
})
export const query = z.strictObject({
  query: z.string().trim().min(1).max(1800).transform(value => value.normalize('NFC').replace(/\s+/gu, ' ')),
  conversationId: id.optional(), bookIds: z.array(slug).max(3).default([]), passageId: passageId.optional(),
  requestId: z.uuid().optional(), language: language.optional(),
})
export const intents = ['problem_oriented', 'concept_oriented', 'source_specific', 'comparative', 'out_of_domain']
export const intentResult = z.strictObject({
  intent: z.enum(intents), primaryTheme: slug.nullable(), secondaryThemes: z.array(slug).max(4),
  requestedBook: slug.nullable(), comparisonRequested: z.boolean(), confidence: z.number().min(0).max(1),
})
const answerText = z.string().trim().min(1).max(1800)
export const generalAnswer = z.strictObject({ answer: z.string().trim().min(1).max(6000) })
export const generatedAnswer = z.strictObject({
  supported: z.boolean(),
  interpretations: z.array(z.strictObject({
    bookId: slug, text: answerText, citations: z.array(passageId).min(1).max(8),
  })).max(3),
  reflection: z.strictObject({ text: answerText, citations: z.array(passageId).min(1).max(8) }).nullable(),
  followUps: z.array(z.string().trim().min(1).max(180)).max(3),
})
