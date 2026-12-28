// A small reader of PNG (design/decisions.md): the points of an 8-bit picture as RGB bytes, for when
// the Images binding does not give them raw (window-kept.ts). It reads what a resizer writes — grey, colour or a palette,
// see-through or not — and refuses the rest by an error: another depth, an interlaced one, one cut short. The zlib part is the
// runtime's own DecompressionStream. The format: https://www.w3.org/TR/png-3/. It imports nothing.

/** Bytes a point for each colour type of the format: grey, colour, palette, grey and alpha, colour and alpha. */
const BYTES: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** `side`: the largest side taken, so that a picture nobody asked for is never unfolded in memory. */
export async function readPng(b: Uint8Array, side: number): Promise<{ rgb: Uint8Array; width: number; height: number }> {
  if (b.length < 33 || SIGNATURE.some((v, i) => b[i] !== v)) throw new Error("not a PNG");
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), parts: Uint8Array[] = [];
  let width = 0, height = 0, type = -1, palette: Uint8Array = new Uint8Array();
  for (let at = 8; at + 12 <= b.length;) {
    const length = view.getUint32(at), name = String.fromCharCode(...b.subarray(at + 4, at + 8)), data = b.subarray(at + 8, at + 8 + length);
    if (data.length !== length) throw new Error("a PNG cut short");
    if (name === "IHDR") {
      [width, height, type] = [view.getUint32(at + 8), view.getUint32(at + 12), b[at + 17]!];
      if (b[at + 16] !== 8 || !(type in BYTES) || b[at + 20] !== 0) throw new Error("a PNG of a kind not read here");
      if (!width || !height || width > side || height > side) throw new Error(`a PNG of ${width} × ${height}`);
    } else if (name === "PLTE") palette = data;
    else if (name === "IDAT") parts.push(data);
    else if (name === "IEND") break;
    at += 12 + length;
  }
  if (type < 0) throw new Error("a PNG with no header");
  const bytes = BYTES[type]!, line = width * bytes, raw = await unfold(parts, (line + 1) * height), points = new Uint8Array(line * height);
  // Each line is written as its difference with what is already known, in the way its first byte names.
  for (let y = 0; y < height; y++) {
    const how = raw[y * (line + 1)]!, from = y * (line + 1) + 1, to = y * line;
    if (how > 4) throw new Error("a PNG whose lines cannot be read");
    for (let x = 0; x < line; x++) {
      const left = x >= bytes ? points[to + x - bytes]! : 0, up = y ? points[to + x - line]! : 0, corner = x >= bytes && y ? points[to + x - line - bytes]! : 0;
      points[to + x] = raw[from + x]! + (how === 1 ? left : how === 2 ? up : how === 3 ? (left + up) >> 1 : how === 4 ? nearest(left, up, corner) : 0);
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++) {
    rgb[i * 3 + c] = type === 3 ? palette[points[i]! * 3 + c] ?? 0 : points[i * bytes + (type === 0 || type === 4 ? 0 : c)]!;
  }
  return { rgb, width, height };
}

/** The format's « Paeth »: of the three, the one nearest to left + up - corner. */
function nearest(left: number, up: number, corner: number): number {
  const l = Math.abs(up - corner), u = Math.abs(left - corner), c = Math.abs(left + up - 2 * corner);
  return l <= u && l <= c ? left : u <= c ? up : corner;
}

/** The zlib part, which must hold exactly the points its header announces: reading stops at the first byte too many. */
async function unfold(parts: Uint8Array[], size: number): Promise<Uint8Array> {
  const folded = new ReadableStream<Uint8Array>({ start(c) { for (const p of parts) c.enqueue(p); c.close(); } });
  const out = new Uint8Array(size), reader = folded.pipeThrough(new DecompressionStream("deflate") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  let held = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (held + value.length > size) { await reader.cancel().catch(() => {}); throw new Error("a PNG longer than it says"); }
    out.set(value, held);
    held += value.length;
  }
  if (held !== size) throw new Error("a PNG cut short");
  return out;
}
