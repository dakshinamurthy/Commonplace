import { describe, expect, it } from 'vitest'
import { blocksOf } from './partBlocks'

describe('blocksOf', () => {
  it('splits text and a pipe table, keeping cells as plain text', () => {
    const text = 'Table 1 gives territories.\n| Species | North |\n|---|---:|\n| Lapwing | 0 |\n| <b>Rail</b> | 6 |\nAfter the table.'
    expect(blocksOf(text)).toEqual([
      { kind: 'text', text: 'Table 1 gives territories.' },
      { kind: 'table', head: ['Species', 'North'], rows: [['Lapwing', '0'], ['<b>Rail</b>', '6']] },
      { kind: 'text', text: 'After the table.' },
    ])
  })

  it('keeps a pipe line with no divider under it as text', () => {
    expect(blocksOf('| not a table |\nplain')).toEqual([{ kind: 'text', text: '| not a table |\nplain' }])
  })

  it('gives nothing for empty text', () => {
    expect(blocksOf('  \n')).toEqual([])
  })
})
