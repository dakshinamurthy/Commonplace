import { describe, expect, it } from 'vitest'
import { importInstagram } from './importInstagram'
import { fakeSaved, savedItem } from './instagram/fakeExport'

const asFile = (value: unknown, name = 'saved_posts.json') => new File([JSON.stringify(value)], name, { type: 'application/json' })

// The refusals that happen before anything reaches the store (R-008, R-009).
describe('UT-07 importInstagram refusals', () => {
  it('refuses more than 5,000 saved items', async () => {
    const items = Array.from({ length: 5001 }, (_, i) => savedItem('someone', `p/C${i}`, 1772582400))
    expect(await importInstagram(asFile(fakeSaved(items)))).toEqual({ ok: false, message: 'This export has more than 5,000 saved items, more than one import can take.' })
  })

  it('treats an export with no readable items as not an export', async () => {
    const result = await importInstagram(asFile(fakeSaved([savedItem('x', 'stories/x/1', 0)]), 'odd.json'))
    expect(result).toEqual({ ok: false, message: "This isn't an Instagram export. odd.json has no saved_posts.json." })
  })
})
