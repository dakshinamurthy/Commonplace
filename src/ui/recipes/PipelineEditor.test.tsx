import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Pipeline, Step } from '../../recipes/pipeline'
import type { Recipe } from '../../recipes/recipe'
import { PipeButton, PipeForm, type PipeFormProps, PipelineEditor, UndoBar } from './PipelineEditor'
import { PipelineView } from './PipelineView'

const noop = () => undefined
const listJobs: Step = { verb: 'list saved jobs', does: 'Open my saved jobs on Naukri and list them.', kind: 'automatic', repeats: false, passes: 'saved jobs' }
const apply: Step = { verb: 'apply', does: 'Submit an application to each saved job.', kind: 'asks', repeats: true, passes: '', raisedBy: 'submit' }
const allowed = { earlier: true, later: true, remove: true }
const form = (props: Partial<PipeFormProps>) =>
  renderToStaticMarkup(<PipeForm draft={listJobs} saving={false} allowed={allowed} onChange={noop} onSubmit={noop} onCancel={noop} onMove={noop} onRemove={noop} {...props} />)
const recipeOf = (steps: Step[]): Recipe => ({ id: 'r', inputs: {}, createdAt: '', pipeline: { title: 'T', summary: '', schedule: '', inputs: [], steps } as Pipeline })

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

// TC-007, markup half (R-007; prototype F26, F27): where insert, move, remove and Undo sit. The keys,
// saving and focus are E2E-004's.
describe('insert, move, remove and Undo', () => {
  it('has a + after every pipe, named for the pipe it follows, and none at 12 pipes', () => {
    const three = renderToStaticMarkup(<PipelineEditor recipe={recipeOf([listJobs, apply, { ...listJobs, verb: 'summarise' }])} />)
    expect([...three.matchAll(/class="pipe-insert" aria-label="([^"]+)">\+<\/button>/g)].map((m) => m[1])).toEqual([
      'Insert a pipe after list saved jobs',
      'Insert a pipe after apply',
      'Insert a pipe after summarise',
    ])
    const twelve = renderToStaticMarkup(<PipelineEditor recipe={recipeOf(Array.from({ length: 12 }, () => listJobs))} />)
    expect(twelve).not.toContain('pipe-insert')
  })

  it('offers ← Earlier, Later → and Remove in the editor, each disabled where it is not allowed', () => {
    expect(form({})).toContain('<button type="button">← Earlier</button><button type="button">Later →</button><button type="button">Remove</button>')
    expect(form({ allowed: { earlier: false, later: true, remove: false } })).toContain(
      '<button type="button" disabled="">← Earlier</button><button type="button">Later →</button><button type="button" disabled="">Remove</button>',
    )
  })

  it('shows Undo with the removed pipe named', () => {
    expect(renderToStaticMarkup(<UndoBar verb="list saved jobs" onUndo={noop} />)).toBe(
      '<p class="recipe-undo" role="status">Removed “list saved jobs”. <button type="button">Undo</button></p>',
    )
  })
})

// TC-026 (R-005, D-6): a prompt pipe reads "Asks Claude" with its own icon, and the editor offers it.
describe('the prompt kind', () => {
  const ask: Step = { verb: 'summarise', does: 'Summarise this article.', kind: 'prompt', repeats: false, passes: '' }

  it('PipelineView labels it Asks Claude with the message-square icon', () => {
    const html = renderToStaticMarkup(<PipelineView pipeline={{ title: 'T', summary: '', schedule: '', inputs: [], steps: [ask] }} />)
    expect(html).toContain('<span class="pipe-kind">Asks Claude</span>')
    expect(html).toContain('d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"') // Lucide message-square
  })

  it('PipeButton names it, and PipeForm offers a Prompt chip', () => {
    expect(renderToStaticMarkup(<PipeButton step={ask} index={0} count={1} onOpen={noop} onKeyDown={noop} />)).toContain('aria-label="Step 1 of 1: summarise. Asks Claude."')
    expect(form({ draft: ask })).toContain('<button type="button" aria-pressed="true">Prompt</button>')
  })
})

// D-13, D-30 (E2E-004): a saved card's prompt pipes read "nothing passed on" between them, as the
// running view does, whatever their `passes` says.
describe('PipelineEditor joints', () => {
  it('reads "nothing passed on" after each prompt pipe but the last', () => {
    const prompt = (n: number): Step => ({ verb: `Prompt ${n}`, does: `Prompt text ${n}`, kind: 'prompt', repeats: false, passes: '' })
    const html = renderToStaticMarkup(<PipelineEditor recipe={recipeOf([prompt(1), prompt(2)])} />)
    expect(html.match(/<span class="joint">nothing passed on<\/span>/g)).toHaveLength(1)
  })
})
