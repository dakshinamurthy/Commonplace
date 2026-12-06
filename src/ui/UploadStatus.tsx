// Where an upload has got to (D-4): the dialog stays open while the text is read and Claude
// classifies it, so it can say Ignored once it knows (OQ-1).
export type UploadProgress = { phase: 'reading' } | { phase: 'classifying' } | { phase: 'ignored'; reason: 'no-text' | 'unsafe' }

const IGNORED = { 'no-text': 'Ignored: no text found', unsafe: 'Ignored: looks unsafe' }

// The file name is the user's one way to find an ignored image again (D-33, security F-5).
export function UploadStatus({ progress, fileName }: { progress: UploadProgress | undefined; fileName: string }) {
  if (!progress) return null
  if (progress.phase === 'ignored') return <p role="alert">{`${IGNORED[progress.reason]}. Nothing was kept from ${fileName}.`}</p>
  return <p role="status">{progress.phase === 'reading' ? 'Reading text…' : 'Classifying…'}</p>
}
