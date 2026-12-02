export const OCR_FILES: ReadonlyArray<readonly [string, string]>
export function copyOcrAssets(options: { modulesDir: string; outDir: string }): void
export function verifyOcrAssets(options: { outDir: string; sumsFile?: string }): string[]
