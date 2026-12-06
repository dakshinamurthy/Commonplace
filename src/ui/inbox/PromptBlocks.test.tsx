// TC-011 (R-004) and TC-SEC-12 (LLM02, GD-028): a prompt set's prompts, each with its own Copy.
// The click itself is E2E-003's; here, the markup and what Copy writes.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { copyPrompt, PromptBlocks } from './PromptBlocks'

describe('PromptBlocks', () => {
  it('lists each prompt with a Copy button named for its number', () => {
    const html = renderToStaticMarkup(<PromptBlocks prompts={['Summarise my week', 'List three wins', 'Plan Monday']} />)
    expect(html.match(/<li/g)).toHaveLength(3)
    expect(html).toContain('aria-label="Copy prompt 2"')
    expect(html).toContain('<pre>List three wins</pre>')
  })

  it('renders markup and javascript: in a prompt as text, never as an element or a link', () => {
    const html = renderToStaticMarkup(<PromptBlocks prompts={['<script>alert(1)</script>', 'javascript:alert(1)']} />)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<a')
  })

  it('shows nothing for no prompts', () => {
    expect(renderToStaticMarkup(<PromptBlocks prompts={[]} />)).toBe('')
  })
})

describe('copyPrompt', () => {
  it('writes that prompt to the clipboard and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    expect(await copyPrompt('List three wins', 1, { writeText })).toBe('Copied prompt 2')
    expect(writeText).toHaveBeenCalledWith('List three wins')
  })

  it('says when the clipboard refused', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('denied')))
    expect(await copyPrompt('x', 0, { writeText })).toBe("Couldn't copy prompt 1. Select it and copy it yourself.")
  })
})
