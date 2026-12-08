import { writeFile } from 'node:fs/promises'

const input = process.argv[2]
let backend
try { backend = new URL(input) } catch { /* Require a real backend origin from the deployer. */ }
if (!backend || backend.protocol !== 'https:' || backend.username || backend.password
  || backend.pathname !== '/' || backend.search || backend.hash) {
  throw new Error('Pass the deployed Express HTTPS origin. Example: npm run configure:vercel -- https://your-api.onrender.com')
}
const config = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  framework: 'vite',
  installCommand: 'npm ci',
  buildCommand: 'npm run build',
  outputDirectory: 'client/dist',
  rewrites: [
    { source: '/api/:path*', destination: backend.origin + '/api/:path*' },
    { source: '/((?!api(?:/|$)|assets/|mark\\.svg$|shitao\\.jpg$).*)', destination: '/index.html' },
  ],
  headers: [{
    source: '/(.*)',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ],
  }],
}
const path = new URL('../vercel.json', import.meta.url)
await writeFile(path, JSON.stringify(config, null, 2) + '\n')
console.log('Wrote vercel.json for API origin ' + backend.origin)
