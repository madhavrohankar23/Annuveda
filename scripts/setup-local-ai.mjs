import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { promisify } from 'node:util'
import { chatModel, embeddingModel, executableDirectory, runtimeArchive } from './local-ai-assets.mjs'

const command = promisify(execFile)
async function verify(file, expected) {
  if (!existsSync(file)) return false
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex') === expected
}
async function download(asset) {
  if (await verify(asset.file, asset.sha256)) return
  await mkdir(dirname(asset.file), { recursive: true })
  console.log('Downloading ' + basename(asset.file) + '…')
  const temporary = asset.file + '.download'
  await command('curl.exe', [
    '--fail', '--silent', '--show-error', '--location', '--retry', '3',
    '--connect-timeout', '25', '--max-time', '900', asset.url, '--output', temporary,
  ], { windowsHide: true })
  if (!await verify(temporary, asset.sha256)) throw new Error('Checksum mismatch for ' + basename(asset.file))
  await rename(temporary, asset.file)
}

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('The bundled installer targets Windows x64. Run compatible llama.cpp servers yourself on other platforms.')
}
await Promise.all([download(runtimeArchive), download(chatModel), download(embeddingModel)])
if (!existsSync(resolve(executableDirectory, 'llama-server.exe'))) {
  await mkdir(executableDirectory, { recursive: true })
  await command('tar.exe', ['-xf', runtimeArchive.file, '-C', executableDirectory], { windowsHide: true })
}
if (!existsSync(resolve(executableDirectory, 'llama-server.exe'))) throw new Error('llama-server.exe was not found in the verified runtime archive.')

const env = new URL('../.env', import.meta.url)
if (!existsSync(env)) await import('./setup-local.mjs')
const settings = { AI_PROVIDER: 'local', RETRIEVAL_MODE: 'local', LOCAL_AI_MANAGED: 'true', AI_TIMEOUT_MS: '85000' }
let contents = await readFile(env, 'utf8')
for (const [key, value] of Object.entries(settings)) {
  const line = new RegExp('^' + key + '=.*$', 'm')
  contents = line.test(contents) ? contents.replace(line, key + '=' + value) : contents.trimEnd() + '\n' + key + '=' + value + '\n'
}
if (contents !== await readFile(env, 'utf8')) await writeFile(env, contents, { mode: 0o600 })
console.log('Local AI configured. Start or restart Anuvada to launch the models and index the library.')
