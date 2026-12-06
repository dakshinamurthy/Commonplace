// What a classified draft offers (R-003, R-004, DoD-2; prototype v1 `offer` and `actions`). Make a
// recipe is shown but disabled until T-012/T-013 wire it.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Classification } from '../../notes'
import { DraftActions } from './DraftActions'

const noop = () => undefined
const render = (classification: Classification | undefined, prompts?: string[]) =>
  renderToStaticMarkup(<DraftActions classification={classification} prompts={prompts} onKeep={noop} onDiscard={noop} />)
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((match) => match[1])

describe('DraftActions', () => {
  it('a recipe draft offers Make a recipe, disabled for now, then Keep and Discard', () => {
    const html = render('recipe')
    expect(buttons(html)).toEqual(['Make a recipe', 'Keep', 'Discard'])
    expect(html).toMatch(/<button type="button" class="primary" disabled="">Make a recipe/)
  })

  it('a prompt-set draft lists its prompts and offers Keep as prompts, Make a recipe and Keep as note', () => {
    const html = render('prompt-set', ['Summarise my week', 'List three wins'])
    expect(html).toContain('aria-label="Copy prompt 2"')
    expect(buttons(html).filter((label) => label !== 'Copy')).toEqual(['Keep as prompts', 'Make a recipe', 'Keep as note', 'Discard'])
  })

  it.each(['content', 'not-classified', 'waiting', undefined] as const)('a %s draft offers only Keep and Discard', (classification) => {
    expect(buttons(render(classification))).toEqual(['Keep', 'Discard'])
  })
})
