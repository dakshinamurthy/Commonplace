// A document a recipe asks for (a resume) is uploaded once and kept on disk by the helper
// (~/.commonplace/documents); these are what Claude Code's Read tool can open.
export const DOCUMENT_TYPES = ['application/pdf', 'text/plain', 'text/markdown']

// Browsers often give .md files no type; the helper accepts only known types, so name it.
export function readDocument(file: File): Promise<string> {
  return readAsDataUrl(file.type ? file : new File([file], file.name, { type: 'text/markdown' }))
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
