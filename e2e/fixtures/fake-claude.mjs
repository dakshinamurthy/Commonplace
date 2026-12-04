#!/usr/bin/env node
// Stand-in for `claude -p` in tests (COMMONPLACE_CLAUDE): never spends a real run. It answers like
// `--output-format json --json-schema` does: the title is the text's first line, with one tag.
// A text containing FAKE_CLAUDE_FAIL makes it exit non-zero, so tests can see a failed suggestion.
let input = ''
process.stdin.on('data', (chunk) => (input += chunk))
process.stdin.on('end', () => {
  if (input.includes('FAKE_CLAUDE_FAIL')) process.exit(1)
  const title = input.split('\n').find((line) => line.trim())?.trim() ?? 'Untitled'
  process.stdout.write(JSON.stringify({ type: 'result', structured_output: { title: `About ${title}`, tags: ['screenshot', 'Suggested'] } }))
})
