import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const args = process.argv.slice(2)
const children = [
  spawn(process.execPath, ['--env-file-if-exists=.env', '--import', 'tsx', 'server/index.mjs'], {
    cwd: root,
    stdio: 'inherit',
  }),
  spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', ...(args.length ? args : ['--host', '127.0.0.1'])],
    { cwd: root, stdio: 'inherit' },
  ),
]
let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const c of children) c.kill()
  process.exitCode = code
}
for (const c of children) {
  c.on('exit', (code) => stop(code ?? 0))
  c.on('error', () => stop(1))
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
