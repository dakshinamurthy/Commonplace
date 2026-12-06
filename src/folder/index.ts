// Folder watch: read images and markdown from a folder the user chose, into notes, on Sync.
export { askAccess, checkAccess, chooseFolder } from './folderAccess'
export type { ChosenFolder, Folder, FolderAccess } from './folderAccess'
export { syncFolder } from './syncFolder'
export type { FileReading, Skipped, SyncResult } from './syncFolder'
