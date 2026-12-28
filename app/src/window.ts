// Where the dish stands in a photo (design/decisions.md): pixels in, a window or « not sure » out. No
// model, no library, no network, nothing imported: the same pixels always give the same numbers. The idea: the table
// reaches the edges of the photo, the dish does not. So each point is given the height of the smallest barrier of
// colour that stands between it and the edge (« minimum barrier distance »), and what is high is the dish.
//
// The method and its figures are those of two earlier drafts, tried on a set of photos. Two things differ from them: « not
// sure » is a true answer, and the dish's colour is the middle value of its pixels. Nothing draws with it yet: the rows
// it gives are in window-kept.ts, the pictures for the owner's eye in scripts/windows.mjs.

/** The number of this method, written in each row. A better one gets a new number, and every photo is worked out again. */
export const METHOD = 1;
/** The long side of the copy the figures below are made for, in pixels. */
export const SIDE = 160;

/** In fractions of the photo. `r`: the roundness of the corners, a part of each side; 0.5 is an oval. */
export type Window = { x: number; y: number; w: number; h: number; r: number };
export type Crop = { x: number; y: number; w: number; h: number };
/** `tone`: the dish's colour, `#rrggbb`. `why`: for the owner's page alone, never stored. */
export type Found = { sure: true; window: Window; crop: Crop; tone: string } | { sure: false; why: string; tone: string | null };

// « Not sure » when one of these holds. 0.6 and 0.18 are the first method's. All are to be set again on more photos.
const AGREES = 0.6;
const SMALLEST = 0.18;
const TOUCHES = 1; // one side touched is a plate the photo cuts
const FILLS = 0.85;

/** RGB bytes, three a point, row after row. Anything that is not such a picture is « not sure », never an error. */
export function findWindow(rgb: Uint8Array, W: number, H: number): Found {
  const no = (why: string, tone: string | null = null): Found => ({ sure: false, why, tone });
  if (!(W > 0 && H > 0) || rgb.length !== W * H * 3) return no("pas une image");
  const d = dish(rgb, W, H);
  if (!d) return no("rien trouvé");
  const tone = toneOf(rgb, d.keep);
  if (d.touch >= TOUCHES) return no(`touche ${d.touch} côté${d.touch > 1 ? "s" : ""}`, tone);
  if (d.keep.length / (W * H) > FILLS) return no("remplit la photo", tone);
  const f = frame(d, W, H);
  if (!(f.agrees >= AGREES)) return no(`accord ${f.agrees.toFixed(2)}`, tone);
  if (f.w < SMALLEST || f.h < SMALLEST) return no("trop petit", tone);
  const { x, y, w, h } = rounded(f);
  return { sure: true, window: { x, y, w, h, r: f.r }, crop: rounded(cropOf(f, W / H)), tone };
}

/** Four decimals, and never past the photo's edge. */
function rounded({ x, y, w, h }: Crop): Crop {
  const n4 = (v: number) => Math.round(v * 1e4) / 1e4, [left, top] = [n4(x), n4(y)];
  return { x: left, y: top, w: n4(Math.min(w, 1 - left)), h: n4(Math.min(h, 1 - top)) };
}

/** For a recipe's page: the window and a fifth more, between 4:5 and 7:5; the whole photo when it has not the room. */
function cropOf(f: Crop, ratio: number): Crop {
  let w = Math.min(1, f.w * 1.2), h = Math.min(1, f.h * 1.2);
  if ((w * ratio) / h > 7 / 5) h = (w * ratio) / (7 / 5);
  else if ((w * ratio) / h < 4 / 5) w = ((4 / 5) * h) / ratio;
  if (w > 1 || h > 1) return { x: 0, y: 0, w: 1, h: 1 };
  const inside = (middle: number, size: number) => Math.max(0, Math.min(1 - size, middle - size / 2));
  return { x: inside(f.x + f.w / 2, w), y: inside(f.y + f.h / 2, h), w, h };
}

/** The middle value of the dish's points, channel by channel: a mean turns every dish brown. */
function toneOf(rgb: Uint8Array, px: number[]): string {
  return `#${[0, 1, 2].map((c) => middle(px.map((i) => rgb[i * 3 + c]!)).toString(16).padStart(2, "0")).join("")}`;
}

const ascending = (a: number, b: number) => a - b;
const middle = (v: number[]) => v.sort(ascending)[v.length >> 1] ?? 0;
/** The value under which a part `f` of a sorted list stands. */
const quantile = (sorted: ArrayLike<number>, f: number) => sorted[Math.min(sorted.length - 1, (sorted.length * f) | 0)]!;

/** Lightness, green to red, blue to yellow: distances the eye agrees with. */
function lab(R: number, G: number, B: number): [number, number, number] {
  const light = (v: number) => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const r = light(R), g = light(G), b = light(B), c = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = c((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = c(0.2126 * r + 0.7152 * g + 0.0722 * b), z = c((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** The photo a little blurred, so that the grain of a cloth, or how the copy was made, weighs less. */
function blurred(rgb: Uint8Array, W: number, H: number): Float32Array {
  const SIDE_WEIGHT = 0.239, pass = (from: ArrayLike<number>, along: (x: number, y: number, by: number) => number) => {
    const to = new Float32Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
      to[(y * W + x) * 3 + c] = from[(y * W + x) * 3 + c]! * (1 - 2 * SIDE_WEIGHT) + (from[along(x, y, -1) * 3 + c]! + from[along(x, y, 1) * 3 + c]!) * SIDE_WEIGHT;
    }
    return to;
  };
  const held = (v: number, size: number) => Math.max(0, Math.min(size - 1, v));
  return pass(pass(rgb, (x, y, by) => y * W + held(x + by, W)), (x, y, by) => held(y + by, H) * W + x);
}

type Piece = { weight: number; px: number[] };
/** The pieces of a mask, each point joined to its four neighbours; the heaviest first. */
function pieces(mask: Uint8Array, S: Float32Array, W: number, H: number): Piece[] {
  const seen = new Uint8Array(W * H), out: Piece[] = [];
  for (let s = 0; s < W * H; s++) {
    if (!mask[s] || seen[s]) continue;
    const piece: Piece = { weight: 0, px: [] }, todo = [s];
    seen[s] = 1;
    while (todo.length) {
      const i = todo.pop()!, x = i % W;
      piece.weight += S[i]!;
      piece.px.push(i);
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && mask[j] && !seen[j]) { seen[j] = 1; todo.push(j); }
    }
    out.push(piece);
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** `times` over: each point beside one of value `v` takes it. The edge of the photo is left alone. */
function grow(mask: Uint8Array, W: number, H: number, times: number, v: 0 | 1): Uint8Array {
  for (let n = 0; n < times; n++) {
    const next = Uint8Array.from(mask);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (mask[i - 1] === v || mask[i + 1] === v || mask[i - W] === v || mask[i + W] === v) next[i] = v;
    }
    mask = next;
  }
  return mask;
}

/** How high a barrier of colour stands between each point and the edge of the photo, the three channels added. */
function barriers(channels: Float32Array[], W: number, H: number): Float32Array {
  const S = new Float32Array(W * H);
  for (const I of channels) {
    const U = Float32Array.from(I), L = Float32Array.from(I), D = new Float32Array(W * H).fill(1e9);
    for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0; if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) D[i] = 0; }
    const relax = (i: number, j: number) => {
      const u = Math.max(U[j]!, I[i]!), l = Math.min(L[j]!, I[i]!);
      if (u - l < D[i]!) { D[i] = u - l; U[i] = u; L[i] = l; }
    };
    for (let pass = 0; pass < 6; pass++) {
      if (pass % 2 === 0) for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) { const i = y * W + x; relax(i, i - 1); relax(i, i - W); }
      else for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x >= 0; x--) { const i = y * W + x; relax(i, i + 1); relax(i, i + W); }
    }
    for (let i = 0; i < W * H; i++) S[i]! += D[i]!;
  }
  return S;
}

/** Where a histogram of 64 parts best in two groups (Otsu). */
function cutOf(S: Float32Array, top: number): number {
  const hist = new Float64Array(64), N = S.length;
  for (const v of S) hist[Math.min(63, ((v / top) * 63) | 0)]! += 1;
  const sum = hist.reduce((s, v, i) => s + v * i, 0);
  let below = 0, sumBelow = 0, best = -1, cut = 20;
  for (let t = 0; t < 63; t++) {
    below += hist[t]!;
    sumBelow += t * hist[t]!;
    const above = N - below;
    if (!below || !above) continue;
    const v = below * above * (sumBelow / below - (sum - sumBelow) / above) ** 2;
    if (v > best) { best = v; cut = t; }
  }
  return cut;
}

/** `core`: the food. `keep`: with the rim of its plate. `box`: around `keep`, in points. `touch`: how many sides of the photo it reaches. */
type Dish = { core: number[]; keep: number[]; box: { x0: number; y0: number; x1: number; y1: number }; touch: number };

function dish(rgb: Uint8Array, W: number, H: number): Dish | null {
  const N = W * H, soft = blurred(rgb, W, H), ch = [0, 1, 2].map(() => new Float32Array(N)) as [Float32Array, Float32Array, Float32Array];
  for (let i = 0; i < N; i++) { const [l, a, b] = lab(soft[i * 3]!, soft[i * 3 + 1]!, soft[i * 3 + 2]!); ch[0][i] = l * 0.6; ch[1][i] = a; ch[2][i] = b; }
  const S = barriers(ch, W, H);
  // People put the dish towards the middle.
  for (let i = 0; i < N; i++) { const dx = (i % W) / W - 0.5, dy = ((i / W) | 0) / H - 0.52; S[i]! *= Math.exp(-(dx * dx + dy * dy) / 0.22); }
  const top = Float32Array.from(S).sort()[(N * 0.97) | 0] || 1;
  const high = ((Math.min(cutOf(S, top), 30) + 0.5) / 63) * top * 0.82;
  const mask = grow(grow(grow(Uint8Array.from(S, (v) => (v > high ? 1 : 0)), W, H, 2, 1), W, H, 4, 0), W, H, 2, 1);
  // The main piece, and any other of some size beside it: two bowls, three jars.
  const parts = pieces(mask, S, W, H);
  if (!parts.length) return null;
  const core = parts.filter((p) => p.weight > 0.12 * parts[0]!.weight).flatMap((p) => p.px);
  const keep = withRim(core, ch, S, high * 0.34, W, H);
  const xs = keep.map((i) => i % W).sort(ascending), ys = keep.map((i) => (i / W) | 0).sort(ascending), e = 0.004;
  const box = { x0: quantile(xs, e), y0: quantile(ys, e), x1: quantile(xs, 1 - e) + 1, y1: quantile(ys, 1 - e) + 1 };
  const touch = [box.x0 <= 3, box.y0 <= 3, box.x1 >= W - 3, box.y1 >= H - 3].filter(Boolean).length;
  return { core, keep, box, touch };
}

/**
 * The rim of a plate is often the colour of the cloth: what is even a little unlike the table is followed, but only
 * where it holds to the food, and not further than a rim goes.
 */
function withRim(core: number[], ch: [Float32Array, Float32Array, Float32Array], S: Float32Array, low: number, W: number, H: number): number[] {
  let [x0, y0, x1, y1] = [W, H, 0, 0];
  for (const i of core) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const rx = (x1 - x0) * 0.3 + 3, ry = (y1 - y0) * 0.3 + 3;
  const near = (i: number) => { const x = i % W, y = (i / W) | 0; return x > x0 - rx && x < x1 + rx && y > y0 - ry && y < y1 + ry; };
  // The table close by: a point of its colour, only darker, is the dish's shadow and not the dish.
  const cloth: number[] = [];
  for (let i = 0; i < W * H; i++) if (S[i]! <= low && near(i)) cloth.push(i);
  const [light, a, b] = ch.map((c) => middle(cloth.map((i) => c[i]!))) as [number, number, number];
  const shade = (i: number) => ch[0][i]! < light - 1 && ch[0][i]! > light * 0.45 && Math.hypot(ch[1][i]! - a, ch[2][i]! - b) < 7;
  const soft = new Uint8Array(W * H), inCore = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (S[i]! > low && near(i) && !shade(i)) soft[i] = 1;
  for (const i of core) soft[i] = inCore[i] = 1;
  const got = pieces(grow(grow(grow(soft, W, H, 1, 1), W, H, 4, 0), W, H, 3, 1), S, W, H).filter((p) => p.px.some((i) => inCore[i])).flatMap((p) => p.px);
  return got.length ? got : core;
}

/** How far out (1 is the edge) a point stands in a shape whose corners have the roundness `r`, its halves being 1. */
function out(u: number, v: number, r: number): number {
  if (r === 0.5) return Math.hypot(u, v);
  const c = 1 - 2 * r, side = Math.max(u, v);
  if (Math.min(u, v) <= c * side) return side; // on a straight side
  const A = 2 * c * c - 4 * r * r, B = -2 * c * (u + v), C = u * u + v * v; // on a corner: (u/k - c)² + (v/k - c)² = (2r)²
  if (Math.abs(A) < 1e-9) return -C / B;
  const q = Math.sqrt(Math.max(0, B * B - 4 * A * C)), ks = [(-B + q) / (2 * A), (-B - q) / (2 * A)].filter((k) => k >= side * 0.999);
  return Math.max(side, Math.min(...ks) || side);
}

/** The same shape asked only whether it holds the point: what the fitting asks a million times, with no root to take. */
const holds = (u: number, v: number, r: number): boolean => {
  const c = 1 - 2 * r;
  return u <= 1 && v <= 1 && (u <= c || v <= c || (u - c) ** 2 + (v - c) ** 2 <= 4 * r * r);
};

type Shape = { cx: number; cy: number; a: number; b: number; r: number };
/** An oval, then a rectangle with rounder to squarer corners. */
const ROUND = [0.5, 0.36, 0.26, 0.18];

/**
 * The soft shape that agrees best with the dish: an oval if it is one, else a rectangle with round corners; then as
 * large as it takes to hold ALL of the dish, and a little air.
 */
function frame(d: Dish, W: number, H: number): Window & { agrees: number } {
  const mask = new Uint8Array(W * H), { x0, y0, x1, y1 } = d.box;
  for (const i of d.keep) mask[i] = 1;
  /** What the shape and the dish have in common, over what either covers. */
  const agrees = (p: Shape) => {
    let hit = 0, all = 0;
    for (let y = Math.max(0, Math.floor(p.cy - p.b)); y < Math.min(H, Math.ceil(p.cy + p.b)); y++) {
      for (let x = Math.max(0, Math.floor(p.cx - p.a)); x < Math.min(W, Math.ceil(p.cx + p.a)); x++) {
        if (holds(Math.abs(x + 0.5 - p.cx) / p.a, Math.abs(y + 0.5 - p.cy) / p.b, p.r)) { all++; hit += mask[y * W + x]!; }
      }
    }
    return hit / (d.keep.length + all - hit);
  };
  let best: Shape = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, a: (x1 - x0) / 2, b: (y1 - y0) / 2, r: 0.5 }, value = -1;
  // A tray fills the corners of its own box, a plate leaves them empty: over the 46 photos the trays fill half of them
  // or more, no round dish more than two fifths. A tray never gets an oval.
  for (const r of corners(d.core, W, H) >= 0.5 ? ROUND.slice(2) : ROUND) {
    let p: Shape = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, a: (x1 - x0) / 2, b: (y1 - y0) / 2, r }, v = agrees(p);
    for (let step = 6; step >= 0.7; step /= 2) {
      for (let better = true, n = 0; better && n < 12; n++) {
        better = false;
        for (const k of ["cx", "cy", "a", "b"] as const) for (const by of [-step, step]) {
          const t = { ...p, [k]: p[k] + by };
          if (t.a < 6 || t.b < 6) continue;
          const w = agrees(t);
          if (w > v + 1e-4) { p = t; v = w; better = true; }
        }
      }
    }
    if (r === 0.5) v += 0.025; // a plate is an oval more often than not
    if (v > value) { best = p; value = v; }
  }
  /** How large the shape must be to hold the part `q` of these points. */
  const reach = (px: number[], cx: number, cy: number, a: number, b: number, r: number, q: number) =>
    quantile(Float64Array.from(px, (i) => out(Math.abs((i % W) + 0.5 - cx) / a, Math.abs(((i / W) | 0) + 0.5 - cy) / b, r)).sort(), q);
  // Larger first, then squarer corners when the photo ends too soon.
  const air = value < 0.8 ? 1.09 : 1.05;
  let got = { x: 0, y: 0, w: 1, h: 1, r: best.r };
  for (const r of ROUND.filter((r) => r <= best.r)) {
    const { cx, cy, a, b } = best;
    const k = Math.max(1, reach(d.core, cx, cy, a, b, r, 0.995), value > 0.92 ? 0 : reach(d.keep, cx, cy, a, b, r, 0.97)) * air;
    const left = Math.max(0, cx - a * k), right = Math.min(W, cx + a * k), up = Math.max(0, cy - b * k), down = Math.min(H, cy + b * k);
    got = { x: left / W, y: up / H, w: (right - left) / W, h: (down - up) / H, r };
    if (reach(d.core, (left + right) / 2, (up + down) / 2, (right - left) / 2, (down - up) / 2, r, 0.99) <= 1.005) break;
  }
  return { ...got, agrees: value };
}

/** How much of the four corners of its box — outside the oval that touches its sides — the dish fills, 0 to 1. */
function corners(px: number[], W: number, H: number): number {
  const mask = new Uint8Array(W * H), hit = [0, 0, 0, 0], all = [0, 0, 0, 0];
  for (const i of px) mask[i] = 1;
  const xs = px.map((i) => i % W).sort(ascending), ys = px.map((i) => (i / W) | 0).sort(ascending);
  const x0 = quantile(xs, 0.01), y0 = quantile(ys, 0.01), a = (quantile(xs, 0.99) + 1 - x0) / 2, b = (quantile(ys, 0.99) + 1 - y0) / 2;
  for (let y = 0; y < 2 * b; y++) for (let x = 0; x < 2 * a; x++) {
    const u = (x + 0.5 - a) / a, v = (y + 0.5 - b) / b;
    if (u * u + v * v <= 1) continue;
    const k = (u > 0 ? 1 : 0) + (v > 0 ? 2 : 0);
    all[k]! += 1;
    hit[k]! += mask[(y0 + y) * W + x0 + x]!;
  }
  return hit.reduce((s, h, i) => s + h / (all[i] || 1), 0) / 4;
}
