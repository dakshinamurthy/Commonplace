import { useState } from 'react'
import { logFailure } from '../logFailure'

type Clipboard = Pick<globalThis.Clipboard, 'writeText'>

// A prompt set's prompts, each with its own Copy (R-004). Prompts are model text, so they are JSX
// text in a <pre>, never HTML and never a link (ADR 0006, security SC-005); hidden characters were
// stripped by the store before they got here (D-36).
export function PromptBlocks({ prompts, label = 'Prompts' }: { prompts: readonly string[]; label?: string }) {
  const [copied, setCopied] = useState<string>()
  if (prompts.length === 0) return null
  const copy = async (prompt: string, index: number) => setCopied(await copyPrompt(prompt, index, navigator.clipboard))
  return (
    <>
      <ol className="prompt-blocks" aria-label={label}>
        {prompts.map((prompt, index) => (
          <li key={index} className="prompt-block">
            <pre>{prompt}</pre>
            <button type="button" aria-label={`Copy prompt ${index + 1}`} onClick={() => void copy(prompt, index)}>
              Copy
            </button>
          </li>
        ))}
      </ol>
      {copied && <p role="status" className="hint">{copied}</p>}
    </>
  )
}

// Writes one prompt to the clipboard and returns what to tell the user; a refused write is said,
// not swallowed.
export async function copyPrompt(prompt: string, index: number, clipboard: Clipboard): Promise<string> {
  try {
    await clipboard.writeText(prompt)
    return `Copied prompt ${index + 1}`
  } catch (failure) {
    logFailure('Could not copy the prompt.', failure)
    return `Couldn't copy prompt ${index + 1}. Select it and copy it yourself.`
  }
}
