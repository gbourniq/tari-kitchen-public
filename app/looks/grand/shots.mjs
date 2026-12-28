#!/usr/bin/env node
// shots.mjs — the seven « Grand, as chosen » pictures of design/look.md (« To be shown to him before her section
// is built »), from this folder's static pages into shots/grand2-<key>.png.
//
//   node app/looks/grand/shots.mjs [--browser chrome|chromium]
//
// The same device as ../shoot.mjs: Playwright's phone at 393 × 852 CSS px, scale 3, French, light; each
// picture is one screen, as she holds it. Prints one JSON report. Exit 0: every check passed · 1: one failed.
// Not « on an iPhone »: a desktop browser at a phone's size.

import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'shots');
const SIZE = { width: 393, height: 852 };

// `must`: words copied from design/conversation.md §7 (and S15's reply), each to be found letter for letter in
// what the page shows or speaks (text, aria-label, alt, placeholder). `rest`: what the picture's moment needs.
const SHOTS = [
  { key: 'porte', page: 'porte.html',
    must: ['Toutes les recettes', 'Ma cuisine', 'Ton code', 'Effacer', 'Code oublié ? Demande à Guillaume.'],
    rest: { pinsOn: 2, keys: 12, fields: 0 } },
  { key: 'porte-refus', page: 'porte-refus.html',
    must: ['Toutes les recettes', 'Ma cuisine', 'Ton code', "Ce n'est pas le bon code. Essaie encore.", 'Effacer', 'Code oublié ? Demande à Guillaume.'],
    rest: { pinsOn: 0, keys: 12, fields: 0 } },
  { key: 'home-elle', page: 'home-elle.html',
    must: ['Tari Kitchen', 'Ma cuisine', 'Pour 6 personnes', 'Pour 4 personnes'],
    rest: { fields: 0 } },
  { key: 'photos', page: 'photos.html',
    must: ['Ma cuisine', 'Voir mon site', 'À compléter · 1', 'Photo', 'Parle ou écris ici', 'Envoyer', 'Enlever la photo', 'Envoi de la photo…', 'Publier', 'Corriger', 'Brouillon : pas encore publiée.'],
    rest: { tiles: 3, rings: 1, arrow: 'pale', fields: 1 } },
  { key: 'photos-pret', page: 'photos-pret.html',
    must: ['Ma cuisine', 'Voir mon site', 'À compléter · 1', 'Photo', 'Parle ou écris ici', 'Envoyer', 'Enlever la photo', 'Publier', 'Corriger', 'Brouillon : pas encore publiée.'],
    rest: { tiles: 3, rings: 0, arrow: 'ready', fields: 1 } },
  { key: 'elle-carte', page: 'elle-carte.html', hash: '#reponse',
    must: ['Ma cuisine', 'Voir mon site', "Elle a l'air bonne. C'est ta tarte au citron ?", 'Voici la recette', 'Photo du plat', 'Rangée dans : Desserts', 'Brouillon : pas encore publiée.', 'Publier', 'Corriger', 'Photo', 'Parle ou écris ici', 'Envoyer'],
    rest: { dots: 3, dotOn: 0, fields: 1 } },
  { key: 'recette-photos', page: 'recette-photos.html', hash: '#photo-2',
    must: ['Toutes les recettes', 'Photo du plat'],
    rest: { dots: 3, dotOn: 1, slide: 1, fields: 0 } },
];

function inPage({ must }) {
  const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const visible = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const spoken = [...document.querySelectorAll('[aria-label], [alt], [placeholder]')]
    .flatMap((el) => [el.getAttribute('aria-label'), el.getAttribute('alt'), el.getAttribute('placeholder')]);
  const all = norm([document.body.innerText, ...spoken].join(' \n '));
  const small = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!norm(node.data) || !el || !visible(el)) continue;
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px < 18) small.push(`« ${norm(node.data).slice(0, 30)} » at ${px} px`);
  }
  const short = [...document.querySelectorAll('button, a[href], summary')].filter(visible)
    .map((el) => ({ name: norm(el.getAttribute('aria-label') || el.innerText), px: Math.round(el.getBoundingClientRect().height), least: el.matches('.unpick') ? 44 : 48 }))
    .filter((b) => b.px < b.least).map((b) => `« ${b.name} » is ${b.px} px tall`);
  const strip = document.querySelector('.strip');
  const dots = [...document.querySelectorAll('.dots > i')];
  const send = document.querySelector('.send');
  const typing = [...document.querySelectorAll('textarea, input, select, [contenteditable]')].filter(visible).length;
  return {
    missing: must.filter((m) => !all.includes(norm(m))),
    small, short,
    sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
    pinsOn: document.querySelectorAll('.pins > i.on').length,
    keys: document.querySelectorAll('.keys > *').length,
    keySize: [...document.querySelectorAll('.key')].map((k) => Math.round(k.getBoundingClientRect().width)),
    tiles: document.querySelectorAll('.tile').length,
    rings: document.querySelectorAll('.ring').length,
    arrow: send ? (send.disabled ? 'pale' : send.classList.contains('ready') ? 'ready' : 'quiet') : null,
    dots: dots.length, dotOn: dots.findIndex((d) => d.classList.contains('on')),
    slide: strip ? Math.round(strip.scrollLeft / strip.clientWidth) : null,
    fields: typing,
    broken: [...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute('src')),
  };
}

const want = process.argv.includes('--browser') ? process.argv[process.argv.indexOf('--browser') + 1] : 'chrome';
const browser = await (want === 'chromium' ? chromium.launch() : chromium.launch({ channel: 'chrome' }));
const { defaultBrowserType, ...phone } = devices['iPhone 15'];
const context = await browser.newContext({ ...phone, viewport: SIZE, screen: SIZE, locale: 'fr-FR', colorScheme: 'light' });
mkdirSync(OUT, { recursive: true });
const report = { browser: `${want} ${browser.version()}`, device: `Playwright's phone at ${SIZE.width} × ${SIZE.height} CSS px, scale ${phone.deviceScaleFactor}`, ok: true, shots: {} };

for (const shot of SHOTS) {
  const page = await context.newPage();
  const failures = [];
  await page.goto(pathToFileURL(path.join(HERE, shot.page)).href + (shot.hash ?? ''), { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode().catch(() => null))));
  await page.waitForTimeout(300);   // the fragment's scroll has settled
  const file = path.join(OUT, `grand2-${shot.key}.png`);
  await page.screenshot({ path: file, animations: 'disabled' });
  const seen = await page.evaluate(inPage, { must: shot.must });
  for (const m of seen.missing) failures.push(`« ${m} » is not on the page`);
  for (const s of seen.small) failures.push(`text under 18 px: ${s}`);
  for (const s of seen.short) failures.push(`too short for a thumb: ${s}`);
  for (const b of seen.broken) failures.push(`image did not load: ${b}`);
  if (seen.sideways) failures.push('the page scrolls sideways');
  for (const [what, value] of Object.entries(shot.rest)) {
    if (seen[what] !== value) failures.push(`${what}: ${seen[what]}, ${value} expected`);
  }
  if (shot.rest.keys && seen.keySize.some((px) => px !== 76)) failures.push(`a key is not 76 px: ${seen.keySize.join(' ')}`);
  report.shots[shot.key] = { page: shot.page + (shot.hash ?? ''), png: path.relative(process.cwd(), file), failures };
  if (failures.length) report.ok = false;
  await page.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
