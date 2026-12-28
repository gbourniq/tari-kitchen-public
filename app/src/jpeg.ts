// The published path's check of a photo (design/architecture.md §5, « Photos », v2.4): a JPEG by its bytes, its size
// read from its frame header, and — the server strips, it does not refuse — every tag block taken out while walking the
// markers: APP1 and APP3 to APP13, APP15 and COM (Exif, XMP, IPTC, comments) are dropped; APP0, APP2 (the colour profile) and
// APP14 are kept; everything else is copied byte for byte. Apple's encoder writes a small Exif block into every JPEG
// a canvas makes, so refusing it refused every photo from an iPhone. A marker walk only: no decoder.

export type JpegCheck = { ok: true; width: number; height: number; bytes: Uint8Array } | { ok: false; reason: "not_jpeg" };

const NOT_JPEG = { ok: false, reason: "not_jpeg" } as const;
const dropped = (marker: number) => (marker >= 0xe1 && marker <= 0xed && marker !== 0xe2) || marker === 0xef || marker === 0xfe;

export function cleanJpeg(b: Uint8Array): JpegCheck {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return NOT_JPEG;
  const kept: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  let width = 0;
  let height = 0;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return NOT_JPEG;
    const marker = b[i + 1]!;
    if (marker === 0xff) { i += 1; continue; } // a fill byte
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { kept.push(b.subarray(i, i + 2)); i += 2; continue; } // no length
    if (marker === 0xd9) break; // end of image
    const length = (b[i + 2]! << 8) | b[i + 3]!;
    if (length < 2 || i + 2 + length > b.length) return NOT_JPEG;
    // A start-of-frame segment (C0–CF, except C4, C8 and CC): precision, then height and width.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && length >= 7) {
      height = (b[i + 5]! << 8) | b[i + 6]!;
      width = (b[i + 7]! << 8) | b[i + 8]!;
    }
    if (marker === 0xda) break; // start of scan: the image data follows, copied whole below
    if (!dropped(marker)) kept.push(b.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  if (!(width > 0 && height > 0)) return NOT_JPEG;
  kept.push(b.subarray(i));
  const bytes = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of kept) { bytes.set(part, at); at += part.length; }
  return { ok: true, width, height, bytes };
}
