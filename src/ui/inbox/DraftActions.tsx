import type { Classification } from '../../notes'
import { PromptBlocks } from './PromptBlocks'

type Props = {
  classification: Classification | undefined
  prompts: readonly string[] | undefined
  offersMore?: boolean // another offer above (Follow repo) holds the primary button
  onKeep: (asPrompts: boolean) => void
  onDiscard: () => void
  onMakeRecipe: () => void
  makingRecipe: boolean
}

// The draft's buttons, by what Claude classified it as (R-003, R-004; prototype v1). A recipe or a
// prompt set is offered more, but stays a note unless the user asks (DoD-2).
export function DraftActions({ classification, prompts, offersMore: offeredAbove, onKeep, onDiscard, onMakeRecipe, makingRecipe }: Props) {
  const isPromptSet = classification === 'prompt-set'
  const offersMore = [offeredAbove, isPromptSet, classification === 'recipe'].some(Boolean)
  return (
    <>
      {classification === 'recipe' && (
        <div className="offer">
          <p className="hint">This looks like steps to reach an outcome. It stays a note; a recipe is made only if you ask.</p>
          <MakeRecipe primary onClick={makingRecipe ? undefined : onMakeRecipe} />
        </div>
      )}
      {isPromptSet && (
        <div className="offer">
          <p className="hint">This looks like a set of prompts. Keep them as prompts, or make a recipe that runs them.</p>
          <PromptBlocks prompts={prompts ?? []} label="Prompts found" />
          <button type="button" className="primary" onClick={() => onKeep(true)}>
            Keep as prompts
          </button>
          <MakeRecipe primary={false} onClick={makingRecipe ? undefined : onMakeRecipe} />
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

function MakeRecipe({ primary, onClick }: { primary: boolean; onClick?: () => void }) {
  return (
    <button type="button" className={primary ? 'primary' : undefined} disabled={!onClick} onClick={onClick}>
      Make a recipe
    </button>
  )
}
