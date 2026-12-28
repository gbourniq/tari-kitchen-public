#!/usr/bin/env node
// shoot.mjs — the screenshots and checks of one candidate look, as design/look.md §1 asks (README.md beside it).
//
//   node app/looks/shoot.mjs <candidate> [--browser chrome|chromium|webkit] [--root <dir>] [--out <dir>] [--scale device|css]
//
// For each page of shared/expected.json, opens <root>/<candidate>/<page>.html from disk (root: app/looks) at the
// size of a phone, waits for its fonts and images, saves <out>/<candidate>-<page>.png (out: design/look; at the
// phone's 3 pixels per CSS px, or 1 with --scale css), checks the page and prints one JSON report.
// Exit 0: every check passed · 1: a check failed · 2: a usage or setup error.

import { chromium, devices, webkit } from 'playwright';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const EXPECTED = JSON.parse(readFileSync(path.join(HERE, 'shared', 'expected.json'), 'utf8'));
// design/look.md §1: 393 × 852 CSS px, a phone's whole screen, as a Home Screen icon opens a site. Playwright's descriptor
// keeps Safari's 393 × 659 (its bars deducted); its user agent, scale 3, mobile and touch are kept.
const SIZE = { width: 393, height: 852 };
const LIMITS = { minText: 16, bodyText: 18, minTap: 48 };   // design/look.md §13: nothing under 16 px, body 18, buttons 48 tall
const BROWSERS = {
  chrome: { launch: () => chromium.launch({ channel: 'chrome' }), what: "this Mac's own Google Chrome" },
  chromium: { launch: () => chromium.launch(), what: "Playwright's Chromium (macOS 14 or later)" },
  webkit: { launch: () => webkit.launch(), what: "Playwright's WebKit, nearest an iPhone's Safari (macOS 14 or later)" },
};

function stop(message) {
  console.error(`shoot.mjs: ${message}\nusage: node app/looks/shoot.mjs <candidate> [--browser chrome|chromium|webkit] [--root <dir>] [--out <dir>] [--scale device|css]`);
  process.exit(2);
}

function parseArgs(argv) {
  const opts = { browser: 'chrome', root: HERE, out: path.join(REPO, 'design', 'look'), scale: 'device' };
  const names = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) { names.push(argv[i]); continue; }
    const key = argv[i].slice(2);
    if (!(key in opts) || i + 1 >= argv.length) stop(`unknown option or missing value: ${argv[i]}`);
    opts[key] = argv[(i += 1)];
  }
  if (names.length !== 1 || !/^[\w-]+$/.test(names[0])) stop('name one candidate, e.g. livre');
  if (!BROWSERS[opts.browser]) stop(`--browser is one of ${Object.keys(BROWSERS).join(', ')}`);
  if (!['device', 'css'].includes(opts.scale)) stop('--scale is device or css');
  return { candidate: names[0], browser: opts.browser, root: path.resolve(opts.root), out: path.resolve(opts.out), scale: opts.scale };
}

// Runs inside the page: phase "settle" waits for images and fonts, "layout" measures, "words" reads the text.
// One function, so its helpers are written once; Playwright sends it to the page as source.
async function inPage({ phase, width, minText, bodyText, minTap, spec, recipes }) {
  const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const round = (n) => Math.round(n * 10) / 10;
  const visible = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1;   // a 1 px box is text kept for a screen reader only
  };
  const nameOf = (el) => norm(el.getAttribute('aria-label')
    || (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    || el.innerText || el.value || [...(el.labels ?? [])].map((label) => label.innerText).join(' ')
    || [...el.querySelectorAll('img[alt], [aria-label]')].map((x) => x.getAttribute('alt') || x.getAttribute('aria-label')).join(' ')
    || el.title);
  const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${[...el.classList].map((c) => `.${c}`).join('')}`
    + (norm(el.innerText) ? ` « ${norm(el.innerText).slice(0, 40)} »` : '');

  if (phase === 'settle') {
    const images = [...document.images];
    for (const img of images) if (img.loading === 'lazy') img.loading = 'eager';
    await Promise.all(images.map((img) => (img.complete ? null : new Promise((done) => {
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    }))));
    await Promise.all(images.map((img) => img.decode().catch(() => null)));
    await document.fonts.ready;
    const fonts = { loaded: new Set(), error: new Set() };
    for (const face of document.fonts) fonts[face.status]?.add(face.family.replace(/^["']|["']$/g, ''));
    return {
      brokenImages: images.filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute('src')),
      fontsLoaded: [...fonts.loaded], fontsFailed: [...fonts.error],
    };
  }

  if (phase === 'layout') {
    const size = (el, pseudo) => parseFloat(getComputedStyle(el, pseudo).fontSize);
    const small = [];
    const belowBody = [];
    const note = (el, text, px) => {
      if (px < minText) small.push({ text: norm(text).slice(0, 50), px: round(px), in: el.tagName.toLowerCase() });
      else if (px < bodyText) belowBody.push(`« ${norm(text).slice(0, 30)} » at ${round(px)} px`);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (norm(node.data) && node.parentElement && visible(node.parentElement)) note(node.parentElement, node.data, size(node.parentElement));
    }
    for (const el of document.querySelectorAll('input:not([type="hidden"]), textarea, select')) {
      if (visible(el)) note(el, el.placeholder || el.value || el.type, size(el));
    }
    const all = [...document.body.querySelectorAll('*')].filter(visible);
    for (const el of all) {   // generated words and numbers: a step number in ::before, an <ol>'s marker
      for (const pseudo of ['::before', '::after']) {
        const content = getComputedStyle(el, pseudo).content.replace(/url\([^)]*\)/g, '');
        if (/counters?\(|attr\(|"[^"]*[\p{L}\p{N}][^"]*"/u.test(content)) note(el, `${pseudo} ${content}`, size(el, pseudo));
      }
      const style = getComputedStyle(el);
      if (style.display === 'list-item' && /decimal|roman|alpha|latin|greek/.test(style.listStyleType)) note(el, '::marker', size(el, '::marker'));
    }

    const controls = new Set(all.filter((el) => el.matches('button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], input[type="image"], input[type="file"], summary')));
    for (const input of document.querySelectorAll('input[type="file"]')) for (const label of input.labels ?? []) if (visible(label)) controls.add(label);
    const shortButtons = [...controls].map((el) => ({ name: nameOf(el) || describe(el), px: round(el.getBoundingClientRect().height) })).filter((b) => b.px < minTap);

    const out = new Set();
    const scrollers = new Set();
    for (const el of all) {
      const box = el.getBoundingClientRect();
      if (box.right <= width + 1 && box.left >= -1) continue;
      let clipped = false;
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        const overflow = getComputedStyle(up).overflowX;
        const upBox = up.getBoundingClientRect();
        if (overflow === 'visible' || upBox.right > width + 1 || upBox.left < -1) continue;
        if (overflow === 'auto' || overflow === 'scroll') scrollers.add(describe(up));
        clipped = true;
        break;
      }
      if (!clipped) out.add(el);
    }
    const outermost = [...out].filter((el) => !out.has(el.parentElement))
      .map((el) => { const box = el.getBoundingClientRect(); return `${describe(el)} from ${round(box.left)} to ${round(box.right)} px`; });

    return {
      meta: document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? null,
      layoutWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
      small, belowBody, shortButtons, out: outermost, scrollers: [...scrollers],
    };
  }

  // phase "words": the page's own letters, CSS text-transform set aside (« Desserts » set in capitals stays « Desserts »)
  const neutral = document.createElement('style');
  neutral.textContent = '*, *::before, *::after { text-transform: none !important; }';
  document.head.append(neutral);
  try {
    const text = norm(document.body.innerText);
    const lower = text.toLocaleLowerCase('fr');
    const count = (needle) => {
      let n = 0;
      for (let at = text.indexOf(needle); needle && at !== -1; at = text.indexOf(needle, at + needle.length)) n += 1;
      return n;
    };
    const tappable = [...document.querySelectorAll('a[href], [role="link"], button, [role="button"], input[type="button"], input[type="submit"], input[type="image"], input[type="file"], summary, label')].filter(visible);
    const fields = [...document.querySelectorAll('input, textarea')].filter(visible);
    const must = (spec.must ?? []).map((item) => {
      const want = norm(item.text);
      let found = count(want);
      if (item.where === 'label') found = tappable.filter((el) => nameOf(el).includes(want)).length;
      if (item.where === 'hint') found += fields.filter((el) => norm(el.placeholder || el.getAttribute('aria-placeholder')) === want).length;
      const result = { ...(item.id ? { id: item.id } : { from: item.from }), text: item.text, found, min: item.min ?? 1 };
      if (item.tap) {
        const exact = tappable.filter((el) => nameOf(el) === want);
        result.tap = item.tap;
        const carriers = exact.length || item.exact ? exact : tappable.filter((el) => nameOf(el).includes(want));
        result.heights = carriers.map((el) => round(el.getBoundingClientRect().height));
      }
      return result;
    });
    const never = [...(spec.never ?? []), ...(spec.no_recipes ? recipes : [])].filter((t) => lower.includes(norm(t).toLocaleLowerCase('fr')));
    const links = tappable.filter((el) => el.matches('a[href], [role="link"]'));
    const shownRecipes = spec.all_recipes
      ? recipes.map((title) => ({ title, shown: count(norm(title)) > 0, link: links.some((el) => nameOf(el).includes(norm(title))) }))
      : null;
    const typing = [...document.querySelectorAll('textarea, input, select, [contenteditable]:not([contenteditable="false"])')]
      .filter((el) => visible(el) && !(el.tagName === 'INPUT' && /^(file|hidden|button|submit|reset|image|checkbox|radio|range|color)$/.test(el.type)));
    return { must, never, recipes: shownRecipes, typing: typing.length };
  } finally {
    neutral.remove();
  }
}

const args = parseArgs(process.argv.slice(2));
const report = { candidate: args.candidate, ok: false, browser: null, device: null, failures: [], warnings: [], pages: {} };
const fail = (page, message) => report.failures.push(`${page}: ${message}`);
const warn = (page, message) => report.warnings.push(`${page}: ${message}`);
const shown = (p) => { const rel = path.relative(process.cwd(), p); return rel.startsWith('..') ? p : rel; };
const shortUrl = (url) => (url.startsWith('file:') ? shown(fileURLToPath(url)) : url.replace(/^https?:\/\//, '').slice(0, 100));
const quote = (s) => `« ${s} »`;

let browser;
try {
  browser = await BROWSERS[args.browser].launch();
} catch (error) {
  stop(`${args.browser} (${BROWSERS[args.browser].what}) did not start: ${error.message.split('\n')[0]}`);
}
const iphone = devices['iPhone 15'];
const { defaultBrowserType, ...phone } = iphone ?? { deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const context = await browser.newContext({ ...phone, viewport: SIZE, screen: SIZE, locale: 'fr-FR', colorScheme: 'light' });
report.browser = `${args.browser} ${browser.version()} — ${BROWSERS[args.browser].what}`;
report.device = `${iphone ? "Playwright's phone" : 'a phone by hand'} at ${SIZE.width} × ${SIZE.height} CSS px, scale ${phone.deviceScaleFactor}, mobile, touch`
  + (args.scale === 'css' ? '; PNGs saved at 1 pixel per CSS px' : '');
mkdirSync(args.out, { recursive: true });

for (const [name, spec] of Object.entries(EXPECTED.pages)) {
  const file = path.join(args.root, args.candidate, `${name}.html`);
  const entry = (report.pages[name] = { file: shown(file) });
  if (!existsSync(file)) { fail(name, `no page at ${shown(file)}`); continue; }
  const page = await context.newPage();
  const brokenLoads = [];
  page.on('requestfailed', (r) => brokenLoads.push(`${shortUrl(r.url())} (${r.failure()?.errorText ?? 'failed'})`));
  page.on('response', (r) => { if (r.status() >= 400) brokenLoads.push(`${shortUrl(r.url())} (HTTP ${r.status()})`); });
  page.on('pageerror', (error) => warn(name, `script error: ${error.message}`));
  try {
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => warn(name, 'the network was still busy after 30 s'));
    const loaded = await page.evaluate(inPage, { phase: 'settle' });
    const layout = await page.evaluate(inPage, { phase: 'layout', width: SIZE.width, ...LIMITS });
    const shot = path.join(args.out, `${args.candidate}-${name}.png`);
    await page.screenshot({ path: shot, fullPage: spec.shot === 'full', animations: 'disabled', scale: args.scale });
    const words = await page.evaluate(inPage, { phase: 'words', spec, recipes: EXPECTED.recipes });
    entry.screenshot = `${shown(shot)} (${SIZE.width} × ${spec.shot === 'full' ? layout.height : SIZE.height} CSS px, ${Math.round(statSync(shot).size / 1024)} KB)`;

    const checks = (entry.checks = {});
    const missing = words.must.filter((m) => m.found < m.min);
    for (const m of missing) fail(name, `${quote(m.text)} (${m.id ?? m.from}) shown ${m.found} time(s), ${m.min} expected`);
    checks.strings = { ok: missing.length === 0, expected: words.must.length, missing: missing.map((m) => m.text) };

    const notTappable = words.must.filter((m) => m.tap && m.heights.length === 0);
    const shortTaps = words.must.filter((m) => m.tap && m.heights.some((h) => h < LIMITS.minTap));
    for (const m of notTappable) fail(name, `${quote(m.text)} is on no button or link`);
    for (const b of layout.shortButtons) fail(name, `button ${quote(b.name)} is ${b.px} px tall (${LIMITS.minTap} at least)`);
    for (const m of shortTaps) {   // a word the generic button check above has not already named
      if (layout.shortButtons.some((b) => b.name.includes(m.text))) continue;
      const text = `${quote(m.text)} is ${Math.min(...m.heights)} px tall (${LIMITS.minTap} at least)`;
      if (m.tap === 'button') fail(name, text); else warn(name, `${text}, a link`);
    }
    checks.buttons = {
      ok: notTappable.length === 0 && layout.shortButtons.length === 0 && !shortTaps.some((m) => m.tap === 'button'),
      under_48px: layout.shortButtons, not_tappable: notTappable.map((m) => m.text),
    };

    for (const t of words.never) fail(name, `${quote(t)} shows here; design/look.md §13 say it never does`);
    if ((spec.never ?? []).length || spec.no_recipes) checks.absent = { ok: words.never.length === 0, shown: words.never };

    if (words.recipes) {
      const lost = words.recipes.filter((r) => !r.shown || !r.link);
      for (const r of lost) fail(name, `the recipe ${quote(r.title)} ${r.shown ? 'is not a link' : 'is missing'}`);
      checks.recipes = {
        ok: lost.length === 0, expected: words.recipes.length,
        missing: words.recipes.filter((r) => !r.shown).map((r) => r.title),
        not_links: words.recipes.filter((r) => r.shown && !r.link).map((r) => r.title),
      };
    }

    if (spec.fields) {   // design/look.md §13: one text box in her section, nothing to type into on the readers' pages
      const [least, most] = spec.fields;
      const ok = words.typing >= least && words.typing <= most;
      if (!ok) fail(name, `${words.typing} place(s) to type into; design/look.md §13 allows ${least === most ? least : `${least} to ${most}`}`);
      checks.typing = { ok, fields: words.typing };
    }

    if (layout.small.length) {
      const some = layout.small.slice(0, 3).map((s) => `${quote(s.text)} at ${s.px} px`).join(', ');
      fail(name, `${layout.small.length} text run(s) under ${LIMITS.minText} px, e.g. ${some}`);
    }
    if (layout.belowBody.length) {
      warn(name, `${layout.belowBody.length} text run(s) under the ${LIMITS.bodyText} px body size — a date or a tag only (design/look.md §13), e.g. ${layout.belowBody.slice(0, 3).join(', ')}`);
    }
    checks.text_size = { ok: layout.small.length === 0, under_16px: layout.small.slice(0, 10), from_16_to_18px: layout.belowBody.length };

    const sideways = layout.scrollWidth > SIZE.width + 1;
    if (sideways) fail(name, `the page scrolls sideways: ${layout.scrollWidth} px wide on a ${SIZE.width} px screen`);
    for (const o of layout.out.slice(0, 5)) fail(name, `wider than the screen: ${o}`);
    for (const s of layout.scrollers) warn(name, `a sideways scroller inside the page: ${s}`);
    checks.overflow = { ok: !sideways && layout.out.length === 0, page_width: layout.scrollWidth, sticking_out: layout.out.slice(0, 5) };

    const zoomOff = /user-scalable\s*=\s*(no|0)\b|maximum-scale\s*=\s*(0(\.\d*)?|1(\.0*)?)(?![\d.])/i.test(layout.meta ?? '');
    if (layout.meta === null) fail(name, 'no <meta name="viewport">: a phone lays the page out at 980 px');
    if (zoomOff) fail(name, `the viewport forbids zooming (${layout.meta}); design/look.md §13 keeps pinch to zoom on`);
    if (layout.layoutWidth !== SIZE.width) fail(name, `laid out at ${layout.layoutWidth} px, not ${SIZE.width}`);
    checks.viewport = { ok: layout.meta !== null && !zoomOff && layout.layoutWidth === SIZE.width, meta: layout.meta };

    const broken = [...new Set([...brokenLoads, ...loaded.brokenImages.map((src) => `image ${src}`)])];
    for (const b of broken) fail(name, `did not load: ${b}`);
    for (const f of loaded.fontsFailed) fail(name, `font did not load: ${f}`);
    checks.loading = { ok: broken.length === 0 && loaded.fontsFailed.length === 0, fonts: loaded.fontsLoaded, failed: [...broken, ...loaded.fontsFailed] };
  } catch (error) {
    fail(name, `could not be shot: ${error.message.split('\n')[0]}`);
  } finally {
    await page.close();
  }
}

await browser.close();
report.ok = report.failures.length === 0;
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
