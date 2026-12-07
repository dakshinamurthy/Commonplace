import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { killRunningDoclings } from '../pdf/docling.ts'
import { failInterruptedPdfs } from '../pdf/pdfStore.ts'
import { failInterrupted as failInterruptedLearning } from '../learn/learnStore.ts'
import { removeLiveTempFolders, sweepTempFolders } from '../pdf/tempFolders.ts'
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
await failInterruptedPdfs(store)
// A course or deck being made when the last store stopped will never finish.
await failInterruptedLearning(store)
// This store converts nothing yet, so its PDF temp folders are left over from a crash or kill
// (security F-7); another store's are left alone (review finding 1).
await sweepTempFolders()
const server = storeServer(store).listen(port, '127.0.0.1', () => process.stdout.write(`Commonplace store: ${path} on http://127.0.0.1:${port}\n`))

// A Docling child would otherwise run on for up to an hour with a plaintext PDF on disk (F-7).
// Its note stays `converting` and is failed by the next start.
async function stop(): Promise<void> {
  classifyQueue.stop()
  killRunningDoclings()
  await removeLiveTempFolders()
  server.close()
  store.close()
  process.exit(0)
}
process.on('SIGINT', () => void stop())
process.on('SIGTERM', () => void stop())
