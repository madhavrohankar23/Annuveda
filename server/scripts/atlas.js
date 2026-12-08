import { connect, disconnect } from '../src/db.js'
import { Passage } from '../src/models.js'
import { atlasDefinition } from '../src/corpus.js'

try {
  await connect()
  const index = atlasDefinition()
  const existing = await Passage.collection.listSearchIndexes(index.name).toArray()
  if (existing.length) console.log('Search index exists:', existing[0].name, existing[0].status)
  else console.log('Search index submitted:', await Passage.collection.createSearchIndex(index))
  console.log('Wait for READY in Atlas before evaluating hybrid retrieval.')
} catch (error) {
  console.error('Could not create an Atlas index:', error.codeName || error.name)
  process.exitCode = 1
} finally { await disconnect() }
