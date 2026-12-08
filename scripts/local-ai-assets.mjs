import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const localDirectory = fileURLToPath(new URL('../.anuvada-local/', import.meta.url))
const release = 'b13065'
export const runtimeArchive = {
  file: resolve(localDirectory, 'llama-' + release + '-bin-win-cpu-x64.zip'),
  url: 'https://github.com/ggml-org/llama.cpp/releases/download/' + release + '/llama-' + release + '-bin-win-cpu-x64.zip',
  sha256: '27ae162bcf99e46403d6a4b9317014943ca6e378532b6123edafe2b2efdec948',
}
export const executableDirectory = resolve(localDirectory, 'llama-' + release)
export const chatModel = {
  file: resolve(localDirectory, 'models', 'qwen2.5-1.5b-instruct-q4_k_m.gguf'),
  url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf?download=true',
  sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
}
export const embeddingModel = {
  file: resolve(localDirectory, 'models', 'nomic-embed-text-v1.5.Q4_K_M.gguf'),
  url: 'https://huggingface.co/nomic-ai/nomic-embed-text-v1.5-GGUF/resolve/0188c9bf409793f810680a5a431e7b899c46104c/nomic-embed-text-v1.5.Q4_K_M.gguf?download=true',
  sha256: 'd4e388894e09cf3816e8b0896d81d265b55e7a9fff9ab03fe8bf4ef5e11295ac',
}
