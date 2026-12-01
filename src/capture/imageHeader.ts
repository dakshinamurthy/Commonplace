export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp'
export type ImageHeader = { mime: ImageMime; width: number; height: number }

// Identifies PNG, JPEG and WebP by their magic bytes and reads the pixel size they declare, without
// decoding anything (D-18, M-5). Returns undefined for any other file or a header that is cut off.
export function readImageHeader(bytes: Uint8Array): ImageHeader | undefined {
  return readPng(bytes) ?? readJpeg(bytes) ?? readWebp(bytes)
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function startsWith(bytes: Uint8Array, offset: number, expected: number[] | string): boolean {
  const wanted = typeof expected === 'string' ? [...expected].map((char) => char.charCodeAt(0)) : expected
  return wanted.every((value, index) => bytes[offset + index] === value)
}

function uint16(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)
}

function uint32(bytes: Uint8Array, offset: number): number {
  return uint16(bytes, offset) * 65536 + uint16(bytes, offset + 2)
}

function littleEndian(bytes: Uint8Array, offset: number, length: number): number {
  let value = 0
  for (let index = length - 1; index >= 0; index--) value = value * 256 + (bytes[offset + index] ?? 0)
  return value
}

function readPng(bytes: Uint8Array): ImageHeader | undefined {
  // The signature is followed by the IHDR chunk, which always comes first and holds the size.
  if (bytes.length < 24 || !startsWith(bytes, 0, PNG_SIGNATURE) || !startsWith(bytes, 12, 'IHDR')) return undefined
  return { mime: 'image/png', width: uint32(bytes, 16), height: uint32(bytes, 20) }
}

// Start-of-frame markers carry the size; C4, C8 and CC share the range but are not frames.
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
}

function readJpeg(bytes: Uint8Array): ImageHeader | undefined {
  if (!startsWith(bytes, 0, [0xff, 0xd8, 0xff])) return undefined
  let position = 2
  // Each segment is 0xFF, a marker byte, then a 2-byte length that includes itself.
  while (position + 4 <= bytes.length) {
    if (bytes[position] !== 0xff) return undefined
    const marker = bytes[position + 1] ?? 0
    if (isStartOfFrame(marker)) {
      return { mime: 'image/jpeg', width: uint16(bytes, position + 7), height: uint16(bytes, position + 5) }
    }
    position += 2 + uint16(bytes, position + 2)
  }
  return undefined
}

function readWebp(bytes: Uint8Array): ImageHeader | undefined {
  if (!startsWith(bytes, 0, 'RIFF') || !startsWith(bytes, 8, 'WEBP')) return undefined
  const size = readWebpSize(bytes)
  return size && { mime: 'image/webp', ...size }
}

function readWebpSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (startsWith(bytes, 12, 'VP8X') && bytes.length >= 30) {
    return { width: littleEndian(bytes, 24, 3) + 1, height: littleEndian(bytes, 27, 3) + 1 }
  }
  if (startsWith(bytes, 12, 'VP8 ') && startsWith(bytes, 23, [0x9d, 0x01, 0x2a]) && bytes.length >= 30) {
    return { width: littleEndian(bytes, 26, 2) & 0x3fff, height: littleEndian(bytes, 28, 2) & 0x3fff }
  }
  if (startsWith(bytes, 12, 'VP8L') && bytes[20] === 0x2f && bytes.length >= 25) {
    const packed = littleEndian(bytes, 21, 4)
    return { width: (packed & 0x3fff) + 1, height: (Math.floor(packed / 0x4000) & 0x3fff) + 1 }
  }
  return undefined
}
