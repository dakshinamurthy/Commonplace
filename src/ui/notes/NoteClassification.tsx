import type { Note } from '../../notes'
import { PromptBlocks } from '../inbox/PromptBlocks'

const LINES: Record<NonNullable<Note['classification']>, string> = {
  content: 'Classified as content',
  recipe: 'Classified as a recipe',
  'prompt-set': 'Classified as a prompt set',
  'not-classified': 'Not classified',
}

// What Claude classified a kept note as (R-100), and, for a note kept as prompts, its prompts with
// Copy (R-004). A note from before classification has none and shows nothing (D-3).
export function NoteClassification({ classification, prompts }: Pick<Note, 'classification' | 'prompts'>) {
  if (!classification) return null
  return (
    <>
      <p className="hint">{LINES[classification]}</p>
      {prompts && <PromptBlocks prompts={prompts} />}
    </>
  )
}
