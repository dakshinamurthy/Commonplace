// What a classified draft offers (R-003, R-004, DoD-2; prototype v1 `offer` and `actions`). Make a
// recipe works on a recipe draft (T-012) and on a prompt set (T-013).
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Classification } from '../../notes'
import { DraftActions } from './DraftActions'

const noop = () => undefined
const render = (classification: Classification | undefined, prompts?: string[]) =>
  renderToStaticMarkup(<DraftActions classification={classification} prompts={prompts} onKeep={noop} onDiscard={noop} onMakeRecipe={noop} makingRecipe={false} />)
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((match) => match[1])

describe('DraftActions', () => {
  it('a recipe draft offers Make a recipe, then Keep and Discard', () => {
    const html = render('recipe')
    expect(buttons(html)).toEqual(['Make a recipe', 'Keep', 'Discard'])
    expect(html).toMatch(/<button type="button" class="primary">Make a recipe/)
  })

  it('a prompt-set draft lists its prompts and offers Keep as prompts, Make a recipe and Keep as note', () => {
    const html = render('prompt-set', ['Summarise my week', 'List three wins'])
    expect(html).toContain('aria-label="Copy prompt 2"')
    expect(buttons(html).filter((label) => label !== 'Copy')).toEqual(['Keep as prompts', 'Make a recipe', 'Keep as note', 'Discard'])
    expect(html).toMatch(/<button type="button">Make a recipe/)
  })

  it.each(['content', 'not-classified', 'waiting', undefined] as const)('a %s draft offers only Keep and Discard', (classification) => {
    expect(buttons(render(classification))).toEqual(['Keep', 'Discard'])
  })
})
