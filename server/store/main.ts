import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { failInterruptedClassification } from './classify.ts'
import { Store } from './database.ts'
import { classifyQueue } from './routes.ts'
import { storeServer } from './server.ts'

// The local store: one DuckDB file, served to the app on 127.0.0.1. COMMONPLACE_DB picks the file
// (the end-to-end tests use their own), COMMONPLACE_STORE_PORT the port.
const path = process.env.COMMONPLACE_DB ?? 'data/commonplace.duckdb'
const port = Number(process.env.COMMONPLACE_STORE_PORT ?? 5180)

if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
const store = await Store.open(path)
// Runs the last server left open are gone, so their drafts are not classified before anyone reads them (D-10).
await failInterruptedClassification(store)
const server = storeServer(store).listen(port, '127.0.0.1', () => process.stdout.write(`Commonplace store: ${path} on http://127.0.0.1:${port}\n`))

function stop(): void {
  classifyQueue.stop()
  server.close()
  store.close()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
