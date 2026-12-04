import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { plist } from './launchd'

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const paths = { node: '/opt/node/bin/node', script: '/repo/server/recipes/scheduled.ts', claude: '/usr/local/bin/claude', home: '/Users/me/.commonplace' }
const PLUTIL = '/usr/bin/plutil'

// TC-009, plist half (R-008, D-5): what launchd is told to run, and when.
describe('plist', () => {
  const xml = plist(ID, { days: [1, 4], time: '08:30' }, paths)

  it('names the job after the recipe and runs scheduled.ts with absolute paths', () => {
    expect(xml).toContain(`<key>Label</key>\n  <string>com.commonplace.recipe.${ID}</string>`)
    expect(xml).toContain(['<array>', '<string>/opt/node/bin/node</string>', '<string>--no-warnings</string>', '<string>/repo/server/recipes/scheduled.ts</string>', `<string>${ID}</string>`].join('\n    '))
  })

  it('has one calendar entry per chosen day', () => {
    const entries = [...xml.matchAll(/<key>Weekday<\/key><integer>(\d)<\/integer><key>Hour<\/key><integer>(\d+)<\/integer><key>Minute<\/key><integer>(\d+)<\/integer>/g)]
    expect(entries.map((m) => m.slice(1))).toEqual([
      ['1', '8', '30'],
      ['4', '8', '30'],
    ])
  })

  it('sets claude, the data folder and a PATH with node, and logs to the recipe log', () => {
    expect(xml).toContain('<key>COMMONPLACE_CLAUDE</key><string>/usr/local/bin/claude</string>')
    expect(xml).toContain('<key>COMMONPLACE_HOME</key><string>/Users/me/.commonplace</string>')
    expect(xml).toContain('<key>PATH</key><string>/opt/node/bin:/usr/bin:/bin</string>')
    expect(xml).toContain(`<key>StandardOutPath</key>\n  <string>/Users/me/.commonplace/logs/${ID}.log</string>`)
    expect(xml).toContain(`<key>StandardErrorPath</key>\n  <string>/Users/me/.commonplace/logs/${ID}.log</string>`)
  })

  it.skipIf(!existsSync(PLUTIL))('is a property list launchd can read', () => {
    const folder = mkdtempSync(join(tmpdir(), 'commonplace-plist-'))
    try {
      const file = join(folder, 'job.plist')
      writeFileSync(file, plist(ID, { days: [0, 6], time: '23:59' }, { ...paths, home: `/Users/me/a&b <"x'>` }))
      expect(execFileSync(PLUTIL, ['-lint', file]).toString()).toContain('OK')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})

// TC-SEC-06 (security F-6, D-22): no path can break out of its string, and only a UUID names a job.
describe('TC-SEC-06 plist safety', () => {
  it('escapes <&>"\' in every string', () => {
    const xml = plist(ID, { days: [1], time: '09:00' }, { node: '/a&b/node', script: '/x<y>/s.ts', claude: `/c"'/claude`, home: '/h&</home' })
    expect(xml).toContain('<string>/a&amp;b/node</string>')
    expect(xml).toContain('<string>/x&lt;y&gt;/s.ts</string>')
    expect(xml).toContain('<string>/c&quot;&apos;/claude</string>')
    expect(xml).toContain('<string>/h&amp;&lt;/home</string>')
    expect(xml).not.toMatch(/<string>[^<]*[<>"'][^<]*<\/string>/)
  })

  it.each(['../evil', 'abc', `${ID}/../x`, `${ID}\n`, ''])('rejects the id %j', (id) => {
    expect(() => plist(id, { days: [1], time: '09:00' }, paths)).toThrow(/recipe id/)
  })

  it('rejects a schedule that is not one', () => {
    expect(() => plist(ID, { days: [9], time: '09:00' }, paths)).toThrow(/schedule/)
  })
})
