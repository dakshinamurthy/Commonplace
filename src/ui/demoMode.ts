// The standalone demo (D-13) is this same code built by `vite.demo.config.ts`, which sets
// `VITE_DEMO`. In the served build the variable is not set, so none of the demo behaviour applies.
// Read on each call so a test can switch the demo on and off.
export function isDemo(): boolean {
  return import.meta.env.VITE_DEMO === 'true'
}

// Shown in place of the upload box: the demo has no OCR, because `file://` cannot load the OCR
// data under its CSP (D-13, security E-1).
export const UPLOAD_DISABLED_MESSAGE = 'Upload needs the served app'

// M-11: the demo shares a browser profile with whatever else was opened from disk.
export const DEMO_BANNER = 'Demo: do not store sensitive screenshots'
