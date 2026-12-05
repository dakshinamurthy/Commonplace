import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { LastRun as LastRunType } from '../../recipes/recipe'
import type { RunView } from '../../recipes/run'
import { recipesTabLabel } from './useWaiting'
import { Ask, LastRun, RunStatus } from './RunStatus'

const noop = () => undefined
const waiting: RunView = {
  id: 'run',
  recipeId: 'r',
  status: 'waiting',
  step: 1,
  found: ['3 posts'],
  trigger: 'app',
  waitingSince: '2026-12-07T09:00:00Z',
  asking: { verb: 'post it', does: 'Post the draft on your LinkedIn.', raisedBy: 'post' },
}

// TC-SEC-09, markup half (D-25, security F-4): Allow once says exactly what will happen. Clicking
// it, and the run going on, are E2E-002's.
describe('Ask', () => {
  it('shows the full sentence, why it asks, and names the pipe on Allow once; Stop replaces Deny', () => {
    const html = renderToStaticMarkup(<Ask run={waiting} onAnswer={noop} />)
    expect(html).toContain('role="group" aria-label="Waiting for you"')
    expect(html).toContain('Post the draft on your LinkedIn.')
    expect(html).toContain('Marked as asking because it says “post”.')
    expect(html).toContain('<button type="button" class="primary">Allow once: post it</button>')
    expect(html).toContain('<button type="button">Stop</button>')
    expect(html).not.toContain('Deny')
    expect(html).not.toContain('Scheduled run')
  })

  it('says when the run is a scheduled one, and leaves out a reason Claude Code chose', () => {
    const html = renderToStaticMarkup(<Ask run={{ ...waiting, trigger: 'schedule', asking: { verb: 'apply', does: 'Apply to each job.' } }} onAnswer={noop} />)
    expect(html).toContain('Scheduled run')
    expect(html).not.toContain('Marked as asking')
  })
})

describe('RunStatus', () => {
  it('counts the steps while a run goes', () => {
    expect(renderToStaticMarkup(<RunStatus run={{ ...waiting, status: 'running', step: 0 }} steps={3} onAnswer={noop} />)).toContain('Running step 1 of 3…')
  })
})

// TC-SEC-07 (LLM02): what a pipe found is text, never markup; why a run ended is shown.
describe('LastRun', () => {
  const lastRun: LastRunType = { at: '2026-12-07T09:00:00Z', outcome: 'stopped', result: '<script>alert(1)</script>', found: [], reason: 'No answer in 24 hours' }

  it('shows the outcome and its reason', () => {
    const html = renderToStaticMarkup(<LastRun lastRun={lastRun} />)
    expect(html).toContain('<strong>Stopped</strong>')
    expect(html).toContain('No answer in 24 hours')
  })

  it('shows a page\'s script as text', () => {
    const html = renderToStaticMarkup(<LastRun lastRun={lastRun} />)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>')
  })
})

// R-010, D-13: the tab says how many runs wait.
describe('recipesTabLabel', () => {
  it('adds the count only when something waits', () => {
    expect(recipesTabLabel(0)).toBe('Recipes')
    expect(recipesTabLabel(1)).toBe('Recipes · 1 waiting')
    expect(recipesTabLabel(3)).toBe('Recipes · 3 waiting')
  })
})
