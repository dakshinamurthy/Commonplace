import { afterEach, describe, expect, it, vi } from 'vitest'

const worker = { recognize: vi.fn(), terminate: vi.fn() }
const createWorker = vi.fn()
vi.mock('tesseract.js', () => ({ createWorker, OEM: { LSTM_ONLY: 1 } }))

afterEach(() => {
  vi.clearAllMocks()
})

// TC-SEC-008, the code half: the worker, the WebAssembly core and the language data all come from
// this app's own folder, never from a CDN (F-8, M-8, ADR 0004).
describe('createOcrWorker', () => {
  it('starts Tesseract with local paths, a real worker file instead of a blob, and no cache', async () => {
    createWorker.mockResolvedValue(worker)
    const { createOcrWorker } = await import('./worker')

    await createOcrWorker('https://app.example/base/')

    expect(createWorker).toHaveBeenCalledTimes(1)
    const [lang, engine, options] = createWorker.mock.calls[0] ?? []
    expect(lang).toBe('eng')
    expect(engine).toBe(1)
    expect(options).toMatchObject({
      workerPath: 'https://app.example/base/ocr/worker.min.js',
      corePath: 'https://app.example/base/ocr',
      langPath: 'https://app.example/base/ocr',
      workerBlobURL: false,
      cacheMethod: 'none',
    })
  })

  it('returns the recognised text and ends the worker on terminate', async () => {
    worker.recognize.mockResolvedValue({ data: { text: 'Agent guide' } })
    createWorker.mockResolvedValue(worker)
    const { createOcrWorker } = await import('./worker')
    const ocr = await createOcrWorker('https://app.example/')
    const image = new Blob(['x'], { type: 'image/png' })

    expect(await ocr.recognize(image)).toBe('Agent guide')
    await ocr.terminate()

    expect(worker.recognize).toHaveBeenCalledWith(image)
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('fails with a static message when Tesseract reports an error while loading', async () => {
    createWorker.mockImplementation(async (_lang: string, _engine: number, options: { errorHandler: (arg: string) => void }) => {
      options.errorHandler('Network error while fetching https://secret.example/eng.traineddata.gz')
      return new Promise(() => undefined)
    })
    const { createOcrWorker } = await import('./worker')

    const failure = await createOcrWorker('https://app.example/').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toBe('The OCR worker could not start.')
  })
})
