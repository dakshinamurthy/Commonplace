import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// TC-SEC-AI-10 (LLM03, LLM05, LLM10 assessed N/A): the helper trains nothing, installs nothing a
// recipe asks for, and its prompts are repo files with no secret in them. A grep over the helper's
// own code keeps it that way (review R-14).
const folder = new URL('./', import.meta.url)
const sources = readdirSync(folder)
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  .map((name) => ({ name, text: readFileSync(new URL(name, folder), 'utf8') }))

describe('TC-SEC-AI-10 the recipe helper', () => {
  it('starts only claude, launchctl and pgrep, never a package manager', () => {
    const starts = sources.filter(({ text }) => /\b(spawn|execFile|exec)\(/.test(text) || /promisify\(execFile\)/.test(text)).map(({ name }) => name)
    expect(starts.sort()).toEqual(['claude.ts', 'launchd.ts', 'scheduled.ts'])
    for (const { text } of sources) expect(text).not.toMatch(/['"`](npm|npx|pnpm|yarn|pip3?|brew)['"`\s]/)
  })

  it('calls no model API directly and names no key', () => {
    for (const { name, text } of sources) {
      expect([name, /api\.anthropic\.com|\bfetch\(/.test(text)]).toEqual([name, false])
      expect([name, /sk-ant-|ANTHROPIC_API_KEY|api[_-]?key\s*[:=]/i.test(text)]).toEqual([name, false])
    }
  })
})

// TC-SEC-AI-10 for image-sorting: the screenshot classifier in the store server holds to the same
// rules. `.exec(` on a regex is not a process start, so this looks for the child_process import.
const storeFolder = new URL('../store/', import.meta.url)
const storeSources = readdirSync(storeFolder)
  .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
  .map((name) => ({ name, text: readFileSync(new URL(name, storeFolder), 'utf8') }))

describe('TC-SEC-AI-10 the store server', () => {
  it('starts processes only from claude.ts, never a package manager', () => {
    const starts = storeSources.filter(({ text }) => /node:child_process/.test(text)).map(({ name }) => name)
    expect(starts).toEqual(['claude.ts'])
    for (const { text } of storeSources) expect(text).not.toMatch(/['"`](npm|npx|pnpm|yarn|pip3?|brew)['"`\s]/)
  })

  it('calls no model API directly and names no key', () => {
    for (const { name, text } of storeSources) {
      expect([name, /api\.anthropic\.com|\bfetch\(/.test(text)]).toEqual([name, false])
      expect([name, /sk-ant-|ANTHROPIC_API_KEY|api[_-]?key\s*[:=]/i.test(text)]).toEqual([name, false])
    }
  })
})
