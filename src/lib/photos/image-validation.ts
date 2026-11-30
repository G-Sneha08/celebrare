export function detectImageMime(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === "RIFF" &&
    readAscii(bytes, 8, 4) === "WEBP"
  ) {
    return "image/webp";
  }

  if (
    bytes.length >= 12 &&
    readAscii(bytes, 4, 4) === "ftyp" &&
    hasAvifBrand(bytes)
  ) {
    return "image/avif";
  }

  return null;
}

function hasAvifBrand(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length - 3, 64);

  for (let offset = 8; offset < end; offset += 4) {
    const brand = readAscii(bytes, offset, 4);

    if (brand === "avif" || brand === "avis") {
      return true;
    }
  }

  return false;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}
