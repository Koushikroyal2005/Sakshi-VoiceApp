import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}
const assets = {}
function walk(dir) {
  for (const x of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, x.name)
    if (x.isDirectory()) {
      if (x.name !== 'server' && x.name !== '.openai') walk(p)
    } else
      assets['/' + path.relative('dist', p).replaceAll('\\', '/')] = {
        type: types[path.extname(p)] || 'application/octet-stream',
        data: readFileSync(p).toString('base64'),
      }
  }
}
walk('dist')
writeFileSync(
  'hosted/generated-assets.ts',
  'export const ASSETS:Record<string,{type:string;data:string}> = ' + JSON.stringify(assets),
)
try {
  mkdirSync('dist/server', { recursive: true })
  await build({
    entryPoints: ['hosted/worker.ts'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    outfile: 'dist/server/index.js',
    minify: true,
  })
} finally {
  rmSync('hosted/generated-assets.ts', { force: true })
}
console.log('Hosted Worker bundle prepared with ' + Object.keys(assets).length + ' static assets.')
