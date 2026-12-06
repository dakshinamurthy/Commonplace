import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Writes one eval run as <time>-<label>.json and .md under `folder` (technical-design.md D-7: shared
// by the recipes and classification evals). Returns the report's path without its extension.
export async function writeRun(folder: string, run: { at: string; label: string; results: unknown; markdown: string }): Promise<string> {
  const name = `${run.at.replace(/[:.]/g, '-')}-${run.label.replace(/[^a-z0-9-]/gi, '')}`
  await mkdir(folder, { recursive: true })
  const path = join(folder, name)
  await writeFile(`${path}.json`, `${JSON.stringify({ at: run.at, label: run.label, results: run.results }, null, 2)}\n`)
  await writeFile(`${path}.md`, `${run.markdown}\n`)
  return path
}
