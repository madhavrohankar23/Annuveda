import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { chatModel, embeddingModel, executableDirectory } from '../../scripts/local-ai-assets.mjs'
import { config } from './config.js'
import { checkLocalRuntime } from './local-provider.js'

export async function findLocalExecutable() {
  if (!existsSync(executableDirectory)) return null
  const files = await readdir(executableDirectory, { withFileTypes: true, recursive: true })
  const executable = files.find(item => item.isFile() && item.name === 'llama-server.exe')
  return executable ? join(executable.parentPath, executable.name) : null
}

export async function startLocalRuntime(signal) {
  const children = []
  const stop = () => {
    for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill()
  }
  if (signal?.aborted || config.AI_PROVIDER !== 'local' || !config.LOCAL_AI_MANAGED) return
  signal?.addEventListener('abort', stop, { once: true })
  const executable = await findLocalExecutable()
  if (!executable) {
    console.warn('The local llama.cpp runtime is missing. Run npm run setup:ai to install it.')
    return
  }

  async function launch(port, model, flags) {
    if (await checkLocalRuntime(port) || signal?.aborted) return
    if (!existsSync(model)) {
      console.warn('A local AI model is missing for port ' + port + '. Run npm run setup:ai.')
      return
    }
    const child = spawn(executable, [
      '--host', '127.0.0.1', '--port', String(port), '--model', model,
      '--threads', String(config.LOCAL_AI_THREADS), '--n-gpu-layers', '0', '--parallel', '1', '--no-webui',
      ...flags,
    ], { stdio: 'ignore', windowsHide: true })
    children.push(child)
    child.on('error', error => console.warn('Could not start the local AI process:', error.code || error.name))
    child.on('exit', code => { if (code !== null && code !== 0) console.warn('Local AI process exited on port ' + port + ' with code ' + code) })
    const until = Date.now() + 35000
    while (!signal?.aborted && Date.now() < until && child.exitCode === null && child.signalCode === null) {
      if (await checkLocalRuntime(port)) return
      await wait(550)
    }
    if (!signal?.aborted) console.warn('Local AI did not become ready on port ' + port + '.')
  }
  await Promise.all([
    launch(config.LOCAL_CHAT_PORT, chatModel.file, ['--ctx-size', '4096', '--chat-template', 'chatml']),
    launch(config.LOCAL_EMBED_PORT, embeddingModel.file, ['--embedding', '--pooling', 'mean', '--ctx-size', '3072', '--batch-size', '3072', '--ubatch-size', '3072']),
  ])
}
