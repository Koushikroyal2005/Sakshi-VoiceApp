import { readFileSync } from 'node:fs'
import { parse, employers } from '../src/ledger'
const scenarios: Array<{ id: string; text: string; expected: Record<string, unknown> | null }> =
  JSON.parse(readFileSync(new URL('./scenarios.json', import.meta.url), 'utf8'))
let passed = 0
for (const s of scenarios) {
  const begin = performance.now(),
    actual = parse(s.text, employers, 'Sharma ji')
  const ok =
    s.expected === null
      ? actual === null
      : actual !== null &&
        Object.entries(s.expected).every(([k, v]) => actual[k as keyof typeof actual] === v)
  console.log(
    JSON.stringify({
      scenario: s.id,
      outcome: ok ? 'pass' : 'fail',
      durationMs: Number((performance.now() - begin).toFixed(2)),
    }),
  )
  if (ok) passed++
}
console.log(
  `Deterministic transcript fixtures: ${passed}/${scenarios.length}. Not an acoustic benchmark.`,
)
if (passed !== scenarios.length) process.exitCode = 1
