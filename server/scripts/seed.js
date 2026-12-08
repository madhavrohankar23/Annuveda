import { connect, disconnect } from '../src/db.js'
import { embedBook, seedStarter } from '../src/corpus.js'
import { Book } from '../src/models.js'

try {
  await connect()
  console.log('Seeded ' + await seedStarter() + ' library passages.')
  if (process.argv.includes('--embed')) {
    for (const book of await Book.find({ isActive: true }).select('slug').lean()) {
      const count = await embedBook(book.slug)
      console.log(book.slug + ': ' + count + ' current embeddings')
    }
  }
} catch (error) {
  console.error('Could not seed corpus:', error.code || error.message)
  process.exitCode = 1
} finally {
  await disconnect()
}
