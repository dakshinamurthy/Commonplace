import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The stand-in LaunchAgents folder of the recipe server on `port`. Fixed per port, so the config
// (which starts the server) and a test (which looks inside) agree without sharing state; the
// stand-in launchctl logs its calls here too (fake-launchctl.mjs).
export function launchAgentsFolder(port: string | number): string {
  return join(tmpdir(), `commonplace-e2e-agents-${port}`)
}
