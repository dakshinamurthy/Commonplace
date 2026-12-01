// What a rules file may hold. The file is attacker-controlled (F-6), so each limit keeps one
// cell, row or file from making the tab slow or the error unreadable (D-21, M-6).
export const LIMITS = {
  fileBytes: 256 * 1024,
  rows: 200,
  conditionsPerRow: 10,
  cellChars: 500,
  placeholdersPerReason: 50,
} as const
