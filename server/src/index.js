import { config } from './config.js'
import { createApp } from './app.js'
import { connect, disconnect } from './db.js'
import { embedBook, seedStarter, startIngestionWorker } from './corpus.js'
import { Book } from './models.js'
import { checkLocalRuntime } from './local-provider.js'
import { startLocalRuntime } from './local-runtime.js'

try {
  await connect()
  if (config.SEED_ON_START) console.log('Verified starter corpus available (' + await seedStarter() + ' passages).')
  const stopIngestion = startIngestionWorker()
  const lifecycle = new AbortController()
  const server = createApp().listen(config.PORT, () => console.log('Anuvada API listening on port ' + config.PORT))
  const runtime = startLocalRuntime(lifecycle.signal)
  if (config.RETRIEVAL_MODE === 'local') {
    runtime.then(async () => {
      if (lifecycle.signal.aborted || !await checkLocalRuntime(config.LOCAL_EMBED_PORT)) return
      let indexed = 0
      for (const book of await Book.find({ isActive: true }).select('slug').lean()) {
        indexed += await embedBook(book.slug, undefined, { signal: lifecycle.signal })
      }
      console.log('Local semantic search ready (' + indexed + ' embedded passages).')
    }).catch(error => {
      if (!lifecycle.signal.aborted) console.warn('Local passage indexing unavailable:', error.name)
    })
  } else runtime.catch(error => console.warn('Local AI startup unavailable:', error.name))
  function close() {
    stopIngestion()
    lifecycle.abort()
    server.close(async () => { await disconnect(); process.exit(0) })
  }
  process.once('SIGTERM', close)
  process.once('SIGINT', close)
} catch (error) {
  console.error('Anuvada startup failed:', error.name, error.code || '', error instanceof TypeError ? error.message : '')
  console.error('Check the server configuration, MongoDB availability, credentials and starter corpus.')
  await disconnect()
  process.exitCode = 1
}
