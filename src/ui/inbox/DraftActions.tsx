import type { Classification } from '../../notes'
import { PromptBlocks } from './PromptBlocks'

type Props = {
  classification: Classification | undefined
  prompts: readonly string[] | undefined
  onKeep: (asPrompts: boolean) => void
  onDiscard: () => void
}

// The draft's buttons, by what Claude classified it as (R-003, R-004; prototype v1). A recipe or a
// prompt set is offered more, but stays a note unless the user asks (DoD-2). Make a recipe is
// disabled until it is wired (tasks.md T-012, T-013).
export function DraftActions({ classification, prompts, onKeep, onDiscard }: Props) {
  const isPromptSet = classification === 'prompt-set'
  const offersMore = isPromptSet || classification === 'recipe'
  return (
    <>
      {classification === 'recipe' && (
        <div className="offer">
          <p className="hint">This looks like steps to reach an outcome. It stays a note; a recipe is made only if you ask.</p>
          <MakeRecipe primary />
        </div>
      )}
      {isPromptSet && (
        <div className="offer">
          <p className="hint">This looks like a set of prompts. Keep them as prompts, or make a recipe that runs them.</p>
          <PromptBlocks prompts={prompts ?? []} label="Prompts found" />
          <button type="button" className="primary" onClick={() => onKeep(true)}>
            Keep as prompts
          </button>
          <MakeRecipe primary={false} />
        </div>
      )}
      <button type="button" className={offersMore ? undefined : 'primary'} onClick={() => onKeep(false)}>
        {isPromptSet ? 'Keep as note' : 'Keep'}
      </button>
      <button type="button" onClick={onDiscard}>
        Discard
      </button>
    </>
  )
}

function MakeRecipe({ primary }: { primary: boolean }) {
  return (
    <button type="button" className={primary ? 'primary' : undefined} disabled>
      Make a recipe
    </button>
  )
}
