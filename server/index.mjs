import { SqliteEmploymentStore } from './employment/store.mjs'
import { createApp } from './app.mjs'
import { createProviders } from './providers/registry.ts'
let providers = null
try {
  providers = createProviders(process.env)
} catch {
  console.warn(
    'Voice configuration is incomplete. Starting in Zero-Key Demo Mode; check .env.example.',
  )
}
const store = new SqliteEmploymentStore(process.env.SAKSHI_DB_PATH || 'data/sakshi.sqlite')
const app = createApp(providers, undefined, store)
const port = Number(process.env.SAKSHI_API_PORT || 8787)
app.listen(port, '127.0.0.1', () =>
  console.log(
    'Sakshi API: ' + (providers ? 'Live Voice' : 'Zero-Key Demo Mode') + ' on port ' + port,
  ),
)
