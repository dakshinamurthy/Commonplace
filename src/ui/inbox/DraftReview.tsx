import { type Draft, categoryOf, safeHttpUrl, sourceOf } from '../../notes'
import { useAttachmentUrl } from '../useAttachmentUrl'
import { LinkCard } from '../LinkCard'
import { SafeLink } from '../SafeLink'
import { StorageFull } from '../StorageFull'
import { TextField } from '../TextField'
import { Thumbnail } from '../Thumbnail'
import { ClassificationLine } from './ClassificationLine'
import { Review } from '../recipes/RecipeDialog'
import { DraftActions } from './DraftActions'
import { FollowRepoOffer, isRepoLink } from './FollowRepoOffer'
import { RepeatedHint } from './RepeatedHint'
import { useDraftForm } from './useDraftForm'
import { useMakeRecipe } from './useMakeRecipe'
import { useRepeated } from './useRepeated'

// Everything here is plain text in form fields or JSX text, never HTML (D-14).
export function DraftReview({ draft }: { draft: Draft }) {
  const { values, setField, error, storageFull, keep, discard, retry, edits } = useDraftForm(draft)
  const recipe = useMakeRecipe(draft, edits)
  const repeated = useRepeated(values.title, values.text, values.urls.split('\n'))
  const isLink = sourceOf(draft) === 'link'

  return (
    <section aria-labelledby="review-heading">
      <h2 id="review-heading">Review draft</h2>
      <div className="review">
        {isLink ? <LinkSource draft={draft} /> : <Screenshot attachmentId={draft.attachmentId} />}
        <div className="fields">
          <TextField label="Title" value={values.title} onChange={(value) => setField('title', value)} />
          <TextField label="Text" value={values.text} onChange={(value) => setField('text', value)} rows={6} />
          {!isLink && <OcrStatus draft={draft} />}
          {!isLink && <ClassificationLine classification={draft.classification} onRetry={() => void retry()} />}
          <TextField label="Tags" value={values.tags} onChange={(value) => setField('tags', value)} hint="Separated by commas" />
          <Category tags={draft.tags} />
          {!isLink && (
            <>
              <TextField label="URLs" value={values.urls} onChange={(value) => setField('urls', value)} rows={2} hint="One per line, http or https" />
              <LinkList urlsText={values.urls} onChange={(urls) => setField('urls', urls)} />
            </>
          )}
        </div>
      </div>
      {repeated && <RepeatedHint note={repeated} />}
      {error && <p role="alert">{error}</p>}
      {storageFull && <StorageFull />}
      <Actions draft={draft} recipe={recipe} onKeep={(asPrompts) => void keep(asPrompts)} onDiscard={discard} />
    </section>
  )
}

type ActionsProps = { draft: Draft; recipe: ReturnType<typeof useMakeRecipe>; onKeep: (asPrompts: boolean) => void; onDiscard: () => Promise<void> }

// The draft's buttons, or New recipe's Review step while Make a recipe has a pipeline (D-22).
// A repo link is offered Follow repo first; following it discards the draft.
function Actions({ draft, recipe, onKeep, onDiscard }: ActionsProps) {
  const repoUrl = sourceOf(draft) === 'link' && isRepoLink(draft.urls[0]) ? draft.urls[0] : undefined
  return (
    <>
      {recipe.busy && <p role="status">Claude Code is reading the steps…</p>}
      {recipe.error && <p role="alert">{recipe.error}</p>}
      {recipe.pipeline ? (
        <section aria-labelledby="new-recipe-heading">
          <h2 id="new-recipe-heading">New recipe</h2>
          <Review pipeline={recipe.pipeline} onSave={recipe.save} onCancel={recipe.cancel} />
        </section>
      ) : (
        <>
          {repoUrl && <FollowRepoOffer url={repoUrl} onFollowed={onDiscard} />}
          <DraftActions classification={draft.classification} prompts={draft.prompts} offersMore={Boolean(repoUrl)} onKeep={onKeep} onDiscard={() => void onDiscard()} onMakeRecipe={() => void recipe.make()} makingRecipe={recipe.busy} />
        </>
      )}
    </>
  )
}

function Screenshot({ attachmentId }: { attachmentId: string | undefined }) {
  const imageUrl = useAttachmentUrl(attachmentId)
  if (!imageUrl) return <p>Loading image…</p>
  return (
    <div className="review-thumb">
      <Thumbnail imageUrl={imageUrl} alt="Uploaded screenshot" />
    </div>
  )
}

// A link draft shows its address in place of a screenshot, and what the title fetch is doing
// (R-004, R-005, R-009). A failed fetch is an alert, since the user now has to type the title.
function LinkSource({ draft }: { draft: Draft }) {
  const url = draft.urls[0] ?? ''
  return (
    <div className="link-source">
      <p className="link-card">
        <SafeLink url={url} />
      </p>
      {draft.fetchStatus === 'pending' && <p role="status">Getting the title and summary…</p>}
      {draft.fetchStatus === 'failed' && <p role="alert">Couldn't get this page's title. Type it yourself.</p>}
      {draft.fetchStatus === 'done' && <p className="hint">{fromInstagram(url) ? CAPTION_MISSING : 'Title and summary come from the page itself.'}</p>}
    </div>
  )
}

// Imported Instagram items have no caption: the export doesn't carry it (instagram-import R-100).
const CAPTION_MISSING = "The caption isn't available from Instagram; add your own notes."

function fromInstagram(url: string): boolean {
  return /^https:\/\/(www\.)?instagram\.com\//.test(url)
}

// A category is read-only (instagram-import D-8), so it is shown beside the tags, not in them.
export function Category({ tags }: { tags: readonly string[] | undefined }) {
  const category = categoryOf(tags)
  return category ? <p className="hint">Category: {category}</p> : null
}

// What OCR is doing or found, in words (R-002, wireframe 1). It describes the reading, not the box:
// the reviewer may have typed their own text since.
function OcrStatus({ draft }: { draft: Draft }) {
  const message = ocrMessage(draft)
  return message ? <p role="status" className="hint">{message}</p> : null
}

function ocrMessage(draft: Draft): string | undefined {
  if (draft.ocrStatus === 'pending') return 'Reading text…'
  if (draft.ocrStatus === 'failed') return 'The text could not be read. You can type it in and still keep this.'
  return draft.ocrText === '' ? 'No text found' : undefined
}

// The addresses in the URLs field as link cards (R-007). Editing or deleting one changes the URLs
// field, the same as editing its line, so a wrong address OCR found never reaches the note; an
// edited address is checked like every URL (M-7).
function LinkList({ urlsText, onChange }: { urlsText: string; onChange: (urlsText: string) => void }) {
  const urls = urlsText.split('\n').map((line) => line.trim()).filter(Boolean)
  if (urls.length === 0) return null
  const replace = (index: number, url?: string) => onChange(urls.flatMap((old, i) => (i !== index ? [old] : url ? [url] : [])).join('\n'))
  const save = (index: number) => async (url: string) => {
    const href = safeHttpUrl(url)
    if (!href) return 'Each URL must start with http:// or https://.'
    replace(index, href)
    return undefined
  }
  return (
    <ul className="urls" aria-label="Links">
      {urls.map((url, index) => (
        <li key={`${index}-${url}`}>
          <LinkCard url={url} onSave={save(index)} onDelete={() => replace(index)} />
        </li>
      ))}
    </ul>
  )
}
