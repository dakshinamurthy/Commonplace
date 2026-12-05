import { useState } from 'react'
import { deleteRecipe } from '../../recipes/api'
import { logFailure } from '../logFailure'
import { notifyRecipesChanged } from './useRecipes'

// Delete on a card (UF-007): asks first, in the card; the helper then removes the recipe's launchd
// job, the recipe and its runs, and the list reloads without it.
export function DeleteRecipe({ recipeId, disabled }: { recipeId: string; disabled: boolean }) {
  const [asking, setAsking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string>()

  const remove = () => {
    setDeleting(true)
    setError(undefined)
    deleteRecipe(recipeId).then(notifyRecipesChanged, (failure: unknown) => {
      logFailure('Could not delete the recipe.', failure)
      setError(failure instanceof Error ? failure.message : String(failure))
      setDeleting(false)
      setAsking(false)
    })
  }

  if (!asking) {
    return (
      <>
        <button type="button" disabled={disabled} onClick={() => setAsking(true)}>Delete</button>
        {error && <p role="alert">{error}</p>}
      </>
    )
  }
  return (
    <div className="recipe-confirm" role="group" aria-label="Delete this recipe?">
      <p>Delete this recipe and its schedule?</p>
      <button type="button" disabled={deleting} onClick={remove}>Yes, delete</button>
      <button type="button" disabled={deleting} autoFocus onClick={() => setAsking(false)}>Cancel</button>
    </div>
  )
}
