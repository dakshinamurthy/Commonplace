import { cancelAllOcr } from '../../capture'
import { type DeleteAllResult, deleteAllData } from '../../notes'
import { revokeAllBlobUrls } from '../blobUrls'
import { clearSearchIndex } from '../notes/noteSearch'

// Delete all data (D-24, M-11), in this order: stop OCR so no late result writes a draft back
// (M-10), delete the database, then clear what this tab holds in memory. When another tab blocks
// the delete the data is still there, so the index and the images stay as they are.
export async function deleteEverything(): Promise<DeleteAllResult> {
  cancelAllOcr()
  const result = await deleteAllData()
  if (!result.ok) return result
  await clearSearchIndex()
  revokeAllBlobUrls()
  return result
}
