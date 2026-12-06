import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Readable-code limits (BoB templates/readable-code.md §1). Going over one needs a `// limit: <why>`
// comment at the exception, written as an eslint-disable for that rule.
const READABLE_CODE_LIMITS = {
  'max-lines-per-function': ['error', 40],
  'max-lines': ['error', 300],
  'max-depth': ['error', 3],
  complexity: ['error', 10],
  'max-params': ['error', 4],
}

export default defineConfig([
  // public/ocr/ holds vendored OCR files copied from npm packages (checked by SHA256SUMS), not our code.
  globalIgnores(['.venv/', 'dist/', 'dist-demo/', 'test-results/', 'playwright-report/', 'public/ocr/', '.sdlc/**/prototype/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      ...READABLE_CODE_LIMITS,
      // M-14: errors may be logged (name plus a static message); anything else must not print.
      'no-console': ['error', { allow: ['error'] }],
    },
  },
  {
    // Tests are exempt from the limits; they still obey every other rule.
    files: ['**/*.test.ts', 'e2e/**/*.ts'],
    rules: Object.fromEntries(Object.keys(READABLE_CODE_LIMITS).map((rule) => [rule, 'off'])),
  },
])
