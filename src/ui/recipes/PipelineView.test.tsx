import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Pipeline, Step } from '../../recipes/pipeline'
import { PipelineView } from './PipelineView'

const step = (verb: string, kind: Step['kind'], passes = ''): Step => ({ verb, does: `${verb}.`, kind, repeats: false, passes })
const pipeline = (...steps: Step[]): Pipeline => ({ title: 'T', summary: 'S', schedule: '', inputs: [], steps })

// TC-027, view half (D-13): the joint after a prompt pipe says nothing flows on; its own answer shows.
describe('PipelineView joints', () => {
  it('reads "nothing passed on" after a prompt pipe, even if it names something', () => {
    const html = renderToStaticMarkup(
      <PipelineView pipeline={pipeline(step('ask', 'prompt', 'the bullets'), step('read', 'automatic', 'ads'), step('end', 'automatic'))} found={['Three bullets.']} />,
    )
    expect(html).toContain('<span class="joint">nothing passed on</span>')
    expect(html).not.toContain('the bullets')
    expect(html).toContain('<span class="joint">ads</span>')
    expect(html).toContain('Three bullets.')
  })

  it('has no joint after a last prompt pipe', () => {
    const html = renderToStaticMarkup(<PipelineView pipeline={pipeline(step('ask', 'prompt'))} />)
    expect(html).not.toContain('joint')
  })
})
