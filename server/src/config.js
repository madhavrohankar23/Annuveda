import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true })
const bool = z.enum(['true', 'false']).transform(value => value === 'true')
const integer = (min, max) => z.coerce.number().int().min(min).max(max)
const origin = z.url({ protocol: /^https?$/ }).transform(value => new URL(value).origin)
const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: integer(1, 65535).default(5000),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//).default('mongodb://127.0.0.1:27017/anuvada'),
  JWT_SECRET: z.string().default(''),
  CLIENT_URL: origin.default('http://localhost:5173'),
  PUBLIC_ORIGIN: origin.optional(),
  TRUST_PROXY: integer(0, 4).default(0),
  ALLOW_GUEST: bool.default(true),
  AI_PROVIDER: z.enum(['gemini', 'local', 'none']).default('gemini'),
  GEMINI_API_KEY: z.string().default(''),
  LLM_MODEL: z.string().regex(/^[\w.-]+$/).default('gemini-3.1-flash-lite'),
  EMBEDDING_MODEL: z.string().regex(/^[\w.-]+$/).default('gemini-embedding-2'),
  EMBEDDING_DIMENSIONS: integer(128, 3072).default(768),
  VECTOR_INDEX_NAME: z.string().min(1).max(100).default('passage_vector_index'),
  RETRIEVAL_MODE: z.enum(['keyword', 'local', 'atlas']).default('keyword'),
  LOCAL_AI_MANAGED: bool.default(false),
  LOCAL_CHAT_PORT: integer(1, 65535).default(8091),
  LOCAL_EMBED_PORT: integer(1, 65535).default(8092),
  LOCAL_AI_THREADS: integer(1, 32).default(4),
  LOCAL_MIN_COSINE: z.coerce.number().min(0).max(1).default(.45),
  RAG_TOP_K: integer(2, 8).default(5),
  RAG_MIN_RELEVANCE: z.coerce.number().min(.5).max(1).default(.60),
  AI_TEMPERATURE: z.coerce.number().min(0).max(1).default(.2),
  AI_TIMEOUT_MS: integer(1000, 120000).default(18000),
  SEED_ON_START: bool.default(true),
  SERVE_CLIENT: bool.default(true),
})
function readConfig() {
  const parsed = configSchema.safeParse(process.env)
  if (!parsed.success) throw new Error('Invalid settings: ' + parsed.error.issues.map(issue => issue.path.join('.')).join(', '))
  const config = parsed.data
  if (config.AI_PROVIDER === 'local' && config.LOCAL_CHAT_PORT === config.LOCAL_EMBED_PORT) {
    throw new Error('LOCAL_CHAT_PORT and LOCAL_EMBED_PORT must differ.')
  }
  if (config.RETRIEVAL_MODE === 'local' && config.AI_PROVIDER !== 'local') {
    throw new Error('Local semantic retrieval requires AI_PROVIDER=local.')
  }
  if (config.NODE_ENV === 'production') {
    if (config.JWT_SECRET.length < 32) throw new Error('Production requires JWT_SECRET of at least 32 characters.')
    if (!process.env.MONGODB_URI || !config.CLIENT_URL.startsWith('https://')) {
      throw new Error('Production requires MONGODB_URI and an HTTPS CLIENT_URL.')
    }
  }
  if (config.JWT_SECRET && config.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.')
  config.JWT_SECRET ||= randomBytes(48).toString('hex')
  config.PUBLIC_ORIGIN ||= config.NODE_ENV === 'production' ? config.CLIENT_URL : 'http://localhost:' + config.PORT
  return config
}
export const config = readConfig()
const browserOrigins = new Set([config.CLIENT_URL, config.PUBLIC_ORIGIN])
const loopbackHosts = ['localhost', '127.0.0.1', '[::1]']
if (config.NODE_ENV !== 'production') {
  for (const origin of [...browserOrigins]) {
    const url = new URL(origin)
    if (!loopbackHosts.includes(url.hostname)) continue
    for (const host of loopbackHosts) {
      url.hostname = host
      browserOrigins.add(url.origin)
    }
  }
}
export const isAllowedBrowserOrigin = origin => browserOrigins.has(origin)
export const localEmbeddingModel = 'nomic-embed-text-v1.5.Q4_K_M'
export const localEmbeddingDimensions = 768
export const hasGemini = config.AI_PROVIDER === 'gemini' && Boolean(config.GEMINI_API_KEY)
export const hasAI = hasGemini || config.AI_PROVIDER === 'local'
export const activeEmbeddingDimensions = config.AI_PROVIDER === 'local' ? localEmbeddingDimensions : config.EMBEDDING_DIMENSIONS
export const embeddingVersion = (config.AI_PROVIDER === 'local' ? localEmbeddingModel : config.EMBEDDING_MODEL) + ':' + activeEmbeddingDimensions + ':v1'
