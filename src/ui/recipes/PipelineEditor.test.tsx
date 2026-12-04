import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Step } from '../../recipes/pipeline'
import { PipeButton, PipeForm, type PipeFormProps } from './PipelineEditor'

const noop = () => undefined
const listJobs: Step = { verb: 'list saved jobs', does: 'Open my saved jobs on Naukri and list them.', kind: 'automatic', repeats: false, passes: 'saved jobs' }
const apply: Step = { verb: 'apply', does: 'Submit an application to each saved job.', kind: 'asks', repeats: true, passes: '', raisedBy: 'submit' }
const form = (props: Partial<PipeFormProps>) => renderToStaticMarkup(<PipeForm draft={listJobs} saving={false} onChange={noop} onSubmit={noop} onCancel={noop} {...props} />)

// The editor's markup (R-006; prototype F26, F29). Arrows, Enter, Escape and focus are E2E-003's.
describe('PipeButton', () => {
  it('is a button labelled with its place, verb and kind', () => {
    const html = renderToStaticMarkup(<PipeButton step={apply} index={1} count={3} onOpen={noop} onKeyDown={noop} />)
    expect(html).toMatch(/^<button type="button" class="pipe-body pipe-button" aria-label="Step 2 of 3: apply. Asks you first. Repeats."/)
    expect(html).toContain('Submit an application to each saved job.')
  })

  it('names an automatic pipe without a kind', () => {
    const html = renderToStaticMarkup(<PipeButton step={listJobs} index={0} count={3} onOpen={noop} onKeyDown={noop} />)
    expect(html).toContain('aria-label="Step 1 of 3: list saved jobs."')
  })
})

describe('PipeForm', () => {
  it('has every field labelled, the kind chips pressed by kind, and Done', () => {
    const html = form({})
    for (const label of ['Pipe label', 'What it does', 'Passes on']) expect(html).toMatch(new RegExp(`<label[^>]*>${label}<input[^>]*type="text"`))
    expect(html).toMatch(/<input type="checkbox"[^>]*\/>Repeats/)
    expect(html).toContain('<button type="button" aria-pressed="true">Automatic</button>')
    expect(html).toContain('<button type="button" aria-pressed="false">Asks you first</button>')
    expect(html).toContain('<button type="button" aria-pressed="false">You do this</button>')
    expect(html).toContain('<button type="submit" class="primary">Done</button>')
    expect(html).not.toContain('aria-invalid')
  })

  it('says why a raised pipe asks', () => {
    expect(form({ draft: apply })).toContain('Asks you first because it says “submit”.')
    expect(form({ draft: { ...apply, kind: 'automatic' } })).toContain('Asks you first because it says “submit”.') // lowered here, raised again on save
    expect(form({ draft: { ...apply, raisedBy: undefined } })).not.toContain('because it says')
  })

  it('marks the refused field and puts the message beside it', () => {
    const html = form({ error: { field: 'does', message: "This can't be empty" } })
    expect(html).toMatch(/What it does<input[^>]*aria-invalid="true"[^>]*aria-describedby="([^"]+)"/)
    const id = html.match(/aria-describedby="([^"]+)"/)?.[1]
    expect(html).toContain(`<p id="${id}" role="alert" class="field-error">This can&#x27;t be empty</p>`)
    expect(html.match(/aria-invalid/g)).toHaveLength(1)
  })

  it('shows a message for the whole recipe when no field is named', () => {
    expect(form({ error: { message: 'This recipe was deleted.' } })).toContain('<p role="alert">This recipe was deleted.</p>')
  })

  it('locks Done while saving', () => {
    expect(form({ saving: true })).toContain('<button type="submit" class="primary" disabled="">Done</button>')
  })
})
