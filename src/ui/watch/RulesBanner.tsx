import { useRef } from 'react'
import type { CustomRules } from './loadRules'

type RulesBannerProps = { custom: CustomRules | undefined; onChoose: (file: File) => void; onUseDefault: () => void }

// The "Load custom rules…" button and, while a file is loaded, the banner that says the verdicts
// come from it (F-6: a loaded file overrides the default with a visible sign), with the button that
// drops it again (R-014). The name is only text.
export function RulesBanner({ custom, onChoose, onUseDefault }: RulesBannerProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="rules-source">
      <button type="button" onClick={() => input.current?.click()}>
        Load custom rules…
      </button>
      <input
        ref={input}
        type="file"
        accept=".md,text/markdown"
        hidden
        aria-label="Load rules file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // so the same file can be picked again after an edit
          if (file) onChoose(file)
        }}
      />
      {custom && (
        <div className="banner" role="status">
          <p>Using custom rules from {custom.name} (this tab only)</p>
          <button type="button" onClick={onUseDefault}>
            Use default rules
          </button>
        </div>
      )}
    </div>
  )
}
