import { useEffect, useState } from 'react'
import { listRecipes } from '../../recipes/api'
import type { Recipe } from '../../recipes/recipe'
import { logFailure } from '../logFailure'

export const RECIPES_CHANGED = 'commonplace-recipes-changed'

export function notifyRecipesChanged(): void {
  window.dispatchEvent(new Event(RECIPES_CHANGED))
}

export type RecipesState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; recipes: Recipe[] }

// The saved recipes, read again whenever one is added, run or deleted.
export function useRecipes(): RecipesState {
  const [state, setState] = useState<RecipesState>({ status: 'loading' })
  useEffect(() => {
    const load = () =>
      listRecipes().then(
        (recipes) => setState({ status: 'ready', recipes }),
        (failure: unknown) => {
          logFailure('Could not read the recipes.', failure)
          setState({ status: 'failed' })
        },
      )
    void load()
    window.addEventListener(RECIPES_CHANGED, load)
    return () => window.removeEventListener(RECIPES_CHANGED, load)
  }, [])
  return state
}
