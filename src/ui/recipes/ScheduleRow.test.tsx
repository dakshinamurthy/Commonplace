import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ScheduleView, type ScheduleViewProps } from './ScheduleRow'

const noop = () => undefined
const render = (props: Partial<ScheduleViewProps>) =>
  renderToStaticMarkup(<ScheduleView draft={{ days: [1, 4], time: '08:30' }} on={false} saving={false} onToggle={noop} onTime={noop} onTurnOn={noop} onTurnOff={noop} {...props} />)
const pressed = (html: string) => [...html.matchAll(/aria-pressed="true"[^>]*aria-label="(\w+)"/g)].map((m) => m[1])

// TC-026 (R-008, D-16): the Schedule row's four states, as markup. Clicking and the keyboard are
// E2E-005's.
describe('TC-026 ScheduleView', () => {
  it('off: chips are toggle buttons Monday first, the chosen days pressed, a time and Turn on', () => {
    const html = render({})
    expect([...html.matchAll(/aria-label="(\w+day)"/g)].map((m) => m[1])).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
    expect(pressed(html)).toEqual(['Monday', 'Thursday'])
    expect(html).toContain('aria-pressed="false"')
    expect(html).toMatch(/<input type="time"[^>]*value="08:30"/)
    expect(html).toContain('>Off<')
    expect(html).toMatch(/<button type="button" class="primary">Turn on<\/button>/)
    expect(html).not.toContain('role="alert"')
  })

  it('off with no day picked: Turn on is disabled', () => {
    expect(render({ draft: { days: [], time: '09:00' } })).toMatch(/<button type="button" class="primary" disabled="">Turn on<\/button>/)
  })

  it('saving: says so and nothing can be pressed', () => {
    const html = render({ saving: true })
    expect(html).toContain('role="status"')
    expect(html).toContain('Saving…')
    expect(html).not.toMatch(/<button(?![^>]*disabled)[^>]*>/)
    expect(html).toMatch(/<input type="time"[^>]*disabled/)
  })

  it('on: names the days and time, chips locked, Turn off', () => {
    const html = render({ on: true })
    expect(html).toContain('Mondays and Thursdays at 08:30')
    expect(html).toMatch(/aria-label="Monday" disabled=""/)
    expect(html).toContain('>Turn off</button>')
    expect(html).not.toContain('Turn on')
  })

  it('error: shows the message as an alert and keeps the row usable', () => {
    const html = render({ error: "Couldn't turn on the schedule." })
    expect(html).toContain('<p role="alert">Couldn&#x27;t turn on the schedule.</p>')
    expect(html).toMatch(/<button type="button" class="primary">Turn on<\/button>/)
  })
})
