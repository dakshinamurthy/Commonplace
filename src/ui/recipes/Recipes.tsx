import type { Recipe } from '../../recipes/recipe'
import type { RunView } from '../../recipes/run'
import { Icon } from '../Icon'
import { DeleteRecipe } from './DeleteRecipe'
import { PipelineEditor } from './PipelineEditor'
import { PipelineView } from './PipelineView'
import { LastRun, RunStatus } from './RunStatus'
import { ScheduleRow } from './ScheduleRow'
import { useRecipes } from './useRecipes'
import { useRun } from './useRun'

// The Recipes tab: each saved recipe is a widget card with its pipes, a Run button and its result.
export function Recipes() {
  const state = useRecipes()
  if (state.status === 'loading') return <p role="status">Loading recipes…</p>
  if (state.status === 'failed') return <p role="alert">Could not read your recipes.</p>
  if (state.recipes.length === 0) return <p className="empty">No recipes yet. Add one from + New › Recipe.</p>
  return (
    <section className="recipes" aria-label="Recipes">
      {state.recipes.map((recipe) => (
        <RecipeCard key={recipe.id} recipe={recipe} />
      ))}
    </section>
  )
}

function RecipeCard({ recipe }: { recipe: Recipe }) {
  const { run, active, error, start, answer } = useRun(recipe)
  const { pipeline } = recipe
  return (
    <article className="recipe-card" aria-label={pipeline.title}>
      <header className="recipe-card-head">
        <h2>{pipeline.title}</h2>
        <div className="recipe-card-actions">
          <DeleteRecipe recipeId={recipe.id} disabled={active} />
          <button type="button" className="primary" disabled={active} onClick={start}>
            <Icon name="play" /> Run
          </button>
        </div>
      </header>
      <p>{pipeline.summary}</p>
      <CardPipeline recipe={recipe} run={run} active={active} />
      <ScheduleRow recipe={recipe} />
      {run && <RunStatus run={run} steps={pipeline.steps.length} onAnswer={answer} />}
      {error && <p role="alert">{error}</p>}
      {!active && recipe.lastRun && <LastRun lastRun={recipe.lastRun} />}
    </article>
  )
}

// While a run is going the pipes are read-only and show where it is; otherwise each opens an editor.
function CardPipeline({ recipe, run, active }: { recipe: Recipe; run?: RunView; active: boolean }) {
  if (active) return <PipelineView pipeline={recipe.pipeline} current={run?.step} found={run?.found} />
  return <PipelineEditor recipe={recipe} found={run?.found ?? recipe.lastRun?.found} />
}
