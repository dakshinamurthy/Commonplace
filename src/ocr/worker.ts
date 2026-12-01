import { createWorker, OEM } from 'tesseract.js'

// What the rest of the app sees of Tesseract: text out of an image, and a way to stop the worker.
export type OcrWorker = {
  recognize(image: Blob): Promise<string>
  terminate(): Promise<void>
}

const START_FAILED = 'The OCR worker could not start.'

// Starts the English OCR worker (ADR 0004). The worker script, the WebAssembly core and the language
// data are all read from `<base>ocr/`, which is this app's own folder (public/ocr/, see
// scripts/copy-ocr-assets.mjs); Tesseract's defaults would fetch them from a CDN (F-8, M-8).
//  - `workerBlobURL: false` starts the worker from its own file, so the CSP needs no `blob:` workers.
//  - `cacheMethod: 'none'` stops Tesseract keeping a second copy of the language data in IndexedDB.
//  - Tesseract's own errors can quote file names, so they are replaced by a fixed message (M-14).
export function createOcrWorker(base: string = appBase()): Promise<OcrWorker> {
  const folder = `${base.replace(/\/$/, '')}/ocr`
  return new Promise<OcrWorker>((resolve, reject) => {
    const failed = () => reject(new Error(START_FAILED))
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: `${folder}/worker.min.js`,
      corePath: folder,
      langPath: folder,
      workerBlobURL: false,
      cacheMethod: 'none',
      errorHandler: failed,
    }).then((worker) => resolve(wrap(worker)), failed)
  })
}

function wrap(worker: Awaited<ReturnType<typeof createWorker>>): OcrWorker {
  return {
    recognize: async (image) => (await worker.recognize(image)).data.text,
    terminate: async () => {
      await worker.terminate()
    },
  }
}

// The folder the app is served from, with a trailing slash (absolute, as Tesseract needs it).
function appBase(): string {
  return new URL(import.meta.env.BASE_URL, window.location.href).href
}
