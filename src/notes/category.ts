// The category of an imported item is the tag `category:<name>` (instagram-import D-4). It is
// read-only (D-8): editable tag fields hide it, and every save puts the original back.
const PREFIX = 'category:'

export function categoryOf(tags: readonly string[] = []): string | undefined {
  return tags.find((tag) => tag.startsWith(PREFIX))?.slice(PREFIX.length)
}

export function withoutCategory(tags: readonly string[] = []): string[] {
  return tags.filter((tag) => !tag.trim().toLowerCase().startsWith(PREFIX))
}

// What the user typed, minus any category they typed, plus the category the record already had.
export function keepCategory(original: readonly string[] = [], typed: readonly string[]): string[] {
  const category = original.find((tag) => tag.startsWith(PREFIX))
  return [...withoutCategory(typed), ...(category ? [category] : [])]
}
