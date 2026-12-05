import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The stand-in LaunchAgents folder of the recipe server on `port`. Fixed per port, so the config
// (which starts the server) and a test (which looks inside) agree without sharing state; the
// stand-in launchctl logs its calls here too (fake-launchctl.mjs).
export function launchAgentsFolder(port: string | number): string {
  return join(tmpdir(), `commonplace-e2e-agents-${port}`)
}

// What launchd would start for a job: the plist's ProgramArguments and EnvironmentVariables, so a
// test can fire a schedule exactly as written (E2E-006, E2E-010).
export function jobCommand(plist: string): { args: string[]; env: Record<string, string> } {
  const text = (xml: string) => xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  const section = (key: string, tag: string) => plist.match(new RegExp(`<key>${key}</key>\\s*<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? ''
  const args = [...section('ProgramArguments', 'array').matchAll(/<string>([^<]*)<\/string>/g)].map((m) => text(m[1] ?? ''))
  const env = Object.fromEntries([...section('EnvironmentVariables', 'dict').matchAll(/<key>([^<]+)<\/key><string>([^<]*)<\/string>/g)].map((m) => [m[1] ?? '', text(m[2] ?? '')]))
  return { args, env }
}
