import type { Recipe } from '../../recipes/recipe'
import type { RunView } from '../../recipes/run'
import { Icon } from '../Icon'
import { DeleteRecipe } from './DeleteRecipe'
import { PipelineEditor } from './PipelineEditor'
import { PipelineView } from './PipelineView'
import { ScheduleRow } from './ScheduleRow'
import { useRecipes } from './useRecipes'
import { useRun } from './useRun'

const OUTCOME = { done: 'Done', stopped: 'Stopped at your no', failed: 'Failed' } as const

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
      {run && <RunStatus recipe={recipe} run={run} onAnswer={answer} />}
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

function RunStatus({ recipe, run, onAnswer }: { recipe: Recipe; run: RunView; onAnswer: (allow: boolean) => void }) {
  const { steps } = recipe.pipeline
  if (run.status === 'running') return <p role="status">Running step {run.step + 1} of {steps.length}…</p>
  if (run.status === 'waiting') return <Ask step={steps[run.step]?.verb ?? ''} onAnswer={onAnswer} />
  return null
}

function Ask({ step, onAnswer }: { step: string; onAnswer: (allow: boolean) => void }) {
  return (
    <div className="recipe-ask" role="group" aria-label="Waiting for you">
      <p>Next: {step}. Go ahead?</p>
      <button type="button" className="primary" onClick={() => onAnswer(true)}>Allow once</button>
      <button type="button" onClick={() => onAnswer(false)}>Deny</button>
    </div>
  )
}

function LastRun({ lastRun }: { lastRun: NonNullable<Recipe['lastRun']> }) {
  return (
    <div className="recipe-result" role="region" aria-label="Result">
      <strong>{OUTCOME[lastRun.outcome]}</strong>
      {lastRun.result && <p>{lastRun.result}</p>}
    </div>
  )
}
