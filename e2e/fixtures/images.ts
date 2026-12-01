import { deflateSync } from 'node:zlib'

// Test images built as bytes, so no binary fixtures sit in the repository. The header builders
// produce only what `validateUpload` reads; `blankPng` is a complete PNG a browser can decode.

export const MB = 1024 * 1024

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0))
}

function uint32(value: number): number[] {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]
}

function uint16(value: number): number[] {
  return [(value >>> 8) & 255, value & 255]
}

function littleEndian24(value: number): number[] {
  return [value & 255, (value >>> 8) & 255, (value >>> 16) & 255]
}

// A PNG signature plus an IHDR chunk that declares the size; there is no image data after it.
export function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const ihdr = [...uint32(width), ...uint32(height), 8, 6, 0, 0, 0]
  return Uint8Array.from([...PNG_SIGNATURE, ...uint32(13), ...ascii('IHDR'), ...ihdr, 0, 0, 0, 0])
}

// SOI, an APP0 segment (which must be skipped), then a baseline start-of-frame segment.
export function jpegHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const app0 = [0xff, 0xe0, ...uint16(16), ...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]
  const sof0 = [0xff, 0xc0, ...uint16(11), 8, ...uint16(height), ...uint16(width), 1, 1, 0x11, 0]
  return Uint8Array.from([0xff, 0xd8, ...app0, ...sof0])
}

// RIFF container with a VP8X chunk, which stores width-1 and height-1 as 24-bit values.
export function webpHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const vp8x = [...ascii('VP8X'), 10, 0, 0, 0, 0, 0, 0, 0, ...littleEndian24(width - 1), ...littleEndian24(height - 1)]
  return Uint8Array.from([...ascii('RIFF'), 22, 0, 0, 0, ...ascii('WEBP'), ...vp8x])
}

// Lossy WebP: a `VP8 ` chunk whose frame header holds 14-bit little-endian width and height.
export function webpLossyHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const frame = [0, 0, 0, 0x9d, 0x01, 0x2a, width & 255, width >>> 8, height & 255, height >>> 8]
  return Uint8Array.from([...ascii('RIFF'), 22, 0, 0, 0, ...ascii('WEBP'), ...ascii('VP8 '), 10, 0, 0, 0, ...frame])
}

// Lossless WebP: a `VP8L` chunk with a 0x2f signature and width-1, height-1 packed in 14 bits each.
export function webpLosslessHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const packed = (width - 1) | ((height - 1) << 14)
  const size = [packed & 255, (packed >>> 8) & 255, (packed >>> 16) & 255, (packed >>> 24) & 255]
  return Uint8Array.from([...ascii('RIFF'), 22, 0, 0, 0, ...ascii('WEBP'), ...ascii('VP8L'), 5, 0, 0, 0, 0x2f, ...size])
}

// Right-pads a buffer with zeros to an exact size.
export function padTo(bytes: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
  const padded = new Uint8Array(size)
  padded.set(bytes)
  return padded
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): number[] {
  const body = Uint8Array.from([...ascii(type), ...data])
  return [...uint32(data.length), ...body, ...uint32(crc32(body))]
}

// A plain white 8-bit RGB PNG, e.g. the 400x300 `blank.png` of the test plan.
export function blankPng(width: number, height: number): Uint8Array<ArrayBuffer> {
  const ihdr = Uint8Array.from([...uint32(width), ...uint32(height), 8, 2, 0, 0, 0])
  const row = new Uint8Array(1 + width * 3).fill(255)
  row[0] = 0
  const pixels = Buffer.concat(Array.from({ length: height }, () => row))
  const idat = deflateSync(pixels)
  return Uint8Array.from([...PNG_SIGNATURE, ...chunk('IHDR', ihdr), ...chunk('IDAT', idat), ...chunk('IEND', new Uint8Array())])
}
