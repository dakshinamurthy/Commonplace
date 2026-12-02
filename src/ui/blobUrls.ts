// Every temporary `blob:` address the screens make for stored images, so Delete all can release them
// all at once (M-11). A screen still releases its own when it stops showing the image.
const live = new Set<string>()

export function createBlobUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob)
  live.add(url)
  return url
}

export function revokeBlobUrl(url: string): void {
  live.delete(url)
  URL.revokeObjectURL(url)
}

export function revokeAllBlobUrls(): void {
  for (const url of live) URL.revokeObjectURL(url)
  live.clear()
}

export function liveBlobUrlCount(): number {
  return live.size
}
