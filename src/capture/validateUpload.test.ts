import { describe, expect, it } from 'vitest'
import {
  jpegHeader,
  MB,
  padTo,
  pngHeader,
  webpHeader,
  webpLosslessHeader,
  webpLossyHeader,
} from '../../e2e/fixtures/images'
import { validateUpload } from './validateUpload'

// The two messages are the exact R-001 / D-18 wording shown to the user.
const NOT_AN_IMAGE = 'File must be a PNG, JPEG or WebP under 10 MB'
const TOO_LARGE = 'Image is too large: max 25 megapixels'

// TC-017: validation reads the bytes, never the file name or the browser's `type` field.
describe('TC-017 validateUpload accepts', () => {
  it.each([
    ['PNG', pngHeader(400, 300), 'image/png'],
    ['JPEG', jpegHeader(400, 300), 'image/jpeg'],
    ['WebP (extended)', webpHeader(400, 300), 'image/webp'],
    ['WebP (lossy)', webpLossyHeader(400, 300), 'image/webp'],
    ['WebP (lossless)', webpLosslessHeader(400, 300), 'image/webp'],
  ])('a %s', (_name, bytes, mime) => {
    expect(validateUpload(bytes)).toEqual({ ok: true, mime, width: 400, height: 300 })
  })

  it('an image of exactly 10 MB', () => {
    expect(validateUpload(padTo(pngHeader(400, 300), 10 * MB))).toMatchObject({ ok: true })
  })

  it('an image of exactly 25 megapixels', () => {
    expect(validateUpload(pngHeader(5000, 5000))).toMatchObject({ ok: true })
  })
})

describe('TC-017 validateUpload rejects with the R-001 message', () => {
  it('a text file', () => {
    const bytes = new TextEncoder().encode('just some text, not an image')
    expect(validateUpload(bytes)).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('a file of 10 MB plus one byte', () => {
    const bytes = padTo(pngHeader(400, 300), 10 * MB + 1)
    expect(validateUpload(bytes)).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('a GIF', () => {
    const gif = Uint8Array.from([...'GIF89a'].map((c) => c.charCodeAt(0)).concat([1, 0, 1, 0, 0, 0, 0]))
    expect(validateUpload(gif)).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('an empty file', () => {
    expect(validateUpload(new Uint8Array())).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })
})

// TC-SEC-005 (M-5): the size comes from the header, so nothing is decoded to learn it.
describe('TC-017 validateUpload rejects images over 25 megapixels', () => {
  it.each([
    ['PNG', pngHeader(30000, 30000)],
    ['JPEG', jpegHeader(30000, 30000)],
    ['WebP (extended)', webpHeader(16000, 16000)],
    ['WebP (lossless)', webpLosslessHeader(16000, 16000)],
    ['PNG one pixel over', pngHeader(5000, 5001)],
  ])('a %s', (_name, bytes) => {
    expect(validateUpload(bytes)).toEqual({ ok: false, message: TOO_LARGE })
  })
})

describe('TC-017 validateUpload rejects look-alikes', () => {
  it('a PNG signature with no header after it', () => {
    expect(validateUpload(pngHeader(1, 1).slice(0, 12))).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('a PNG signature whose first chunk is not IHDR', () => {
    const bytes = pngHeader(400, 300)
    bytes.set([0x74, 0x45, 0x58, 0x74], 12)
    expect(validateUpload(bytes)).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('a PNG that declares a zero width', () => {
    expect(validateUpload(pngHeader(0, 300))).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('a RIFF container that is not WebP', () => {
    const wave = webpHeader(400, 300)
    wave.set([0x57, 0x41, 0x56, 0x45], 8)
    expect(validateUpload(wave)).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })

  it('a JPEG with no start-of-frame segment', () => {
    expect(validateUpload(jpegHeader(400, 300).slice(0, 22))).toEqual({ ok: false, message: NOT_AN_IMAGE })
  })
})
