import { execFileSync } from 'node:child_process'
import { test as setup } from '@playwright/test'

// Pre-condition of E2E-009: the demo file exists, freshly built from the current source.
setup('build the standalone demo', () => {
  execFileSync('npm', ['run', 'build:demo'], { stdio: 'inherit' })
})
