import { readFile, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'

const example = new URL('../.env.example', import.meta.url)
const destination = new URL('../.env', import.meta.url)
const text = (await readFile(example, 'utf8')).replace(/^JWT_SECRET=.*$/m, 'JWT_SECRET=' + randomBytes(48).toString('hex'))
try {
  await writeFile(destination, text, { flag: 'wx', mode: 0o600 })
  console.log('Created the local Anuvada configuration. Start MongoDB and run npm run dev.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('The local Anuvada configuration already exists.')
}
