import { cancelAllOcr } from '../../capture'
import { type DeleteAllResult, deleteAllData } from '../../notes'
import { deleteAllRecipes } from '../../recipes/api'
import { deleteAllRepos } from '../../repos/api'
import { revokeAllBlobUrls } from '../blobUrls'
import { clearSearchIndex } from '../notes/noteSearch'

// Delete all data (D-24, M-11), in this order: stop OCR so no late result writes a draft back
// (M-10), delete the database, then clear what this tab holds in memory. When another tab blocks
// the delete the data is still there, so the index and the images stay as they are. Recipes live on
// disk (~/.commonplace), so the helper removes those once the browser's data is gone. The repos
// helper goes first: it must close its index before that folder is removed (review #1, ADR 0012).
export async function deleteEverything(): Promise<DeleteAllResult> {
  cancelAllOcr()
  const result = await deleteAllData()
  if (!result.ok) return result
  await deleteAllRepos()
  await deleteAllRecipes()
  await clearSearchIndex()
  revokeAllBlobUrls()
  return result
}
