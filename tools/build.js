#!/usr/bin/env node
'use strict';
/*
 * Danna — AI Creator Portfolio · site generator
 *
 * Rebuilds every page of the portfolio as a native, full-bleed HTML section from the editable
 * masters (Portfolio_Upwork_V3/04_Master_Editable/svg): real selectable text in the original
 * fonts, independent images, integrated films and the original decorative vectors.
 * Desktop keeps each composition exactly (absolute layout in container units); below the
 * breakpoint every section re-flows from the reading order declared in tools/site.json.
 *
 *   node tools/build.js             images + fonts + index.html
 *   node tools/build.js --html      index.html only (no image encoding)
 *   node tools/build.js --force     re-encode every image
 *   node tools/build.js --verify    check that every local reference in index.html exists
 * Films: node tools/videos.js
 *
 * The masters and the original exports are only read, never modified.
 */
const fs = require('fs');
const path = require('path');
const { readSVG, parseTransform } = require('./lib/svg');

const ROOT = path.resolve(__dirname, '..');
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.json'), 'utf8'));
const MASTER = path.resolve(__dirname, CFG.master);
const SVGDIR = path.join(MASTER, 'svg');
const FONTDIR = path.join(MASTER, 'fonts');
const OUT_IMG = path.join(ROOT, 'assets', 'img');
const OUT_FONT = path.join(ROOT, 'assets', 'fonts');
const argv = process.argv.slice(2);
const has = (k) => argv.includes(k);

function load(name) {
  for (const p of [__dirname, ROOT, path.resolve(ROOT, '../v8/_build')]) {
    try { return require(require.resolve(name, { paths: [p] })); } catch { /* next */ }
  }
  throw new Error(`Missing dependency "${name}": run "npm install" inside tools/`);
}

/* ------------------------------------------------------------------ fonts */
const FONTS = {
  'CourierPrime-Regular': { cls: 'f-cp', fam: 'DP Courier', w: 400, st: 'normal', file: 'CourierPrime-Regular.ttf' },
  'InterTight-Regular': { cls: 'f-i4', fam: 'DP Inter', w: 400, st: 'normal', file: 'InterTight-Regular.ttf' },
  'InterTight-Medium': { cls: 'f-i5', fam: 'DP Inter', w: 500, st: 'normal', file: 'InterTight-Medium.ttf' },
  'InterTight-Bold': { cls: 'f-i7', fam: 'DP Inter', w: 700, st: 'normal', file: 'InterTight-Bold.ttf' },
  'InterTight-Italic': { cls: 'f-ii', fam: 'DP Inter', w: 400, st: 'italic', file: 'InterTight-Italic.ttf' },
  'SourceSerif460pt-Light': { cls: 'f-s3', fam: 'DP Serif', w: 300, st: 'normal', file: 'SourceSerif4-Light.ttf' },
  'SourceSerif460pt-Regular': { cls: 'f-s4', fam: 'DP Serif', w: 400, st: 'normal', file: 'SourceSerif4-Regular.ttf' },
  'SourceSerif460pt-Italic': { cls: 'f-si', fam: 'DP Serif', w: 400, st: 'italic', file: 'SourceSerif4-Italic.ttf' },
  'WindSong-Regular': { cls: 'f-ws', fam: 'DP WindSong', w: 400, st: 'normal', file: 'WindSong-Regular.ttf' },
};
let fontkit = null;
const fkCache = {};
function fontOf(ps) {
  if (!FONTS[ps]) throw new Error('Unknown font ' + ps);
  if (!fkCache[ps]) {
    fontkit = fontkit || load('fontkit');
    const open = fontkit.openSync || (fontkit.default && fontkit.default.openSync);
    fkCache[ps] = open(path.join(FONTDIR, FONTS[ps].file));
  }
  return fkCache[ps];
}
function measure(ps, text, fs, ls) {
  const f = fontOf(ps);
  return (f.layout(text).advanceWidth * fs) / f.unitsPerEm + ls * [...text].length;
}
const psName = (ff) => (ff ? ff.split(',')[0].trim().replace(/['"]/g, '') : null);

/* ------------------------------------------------------------- geometry */
const I = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
function partMat({ fn, a }) {
  if (fn === 'translate') return [1, 0, 0, 1, a[0], a[1] || 0];
  if (fn === 'scale') return [a[0], 0, 0, a[1] ?? a[0], 0, 0];
  if (fn === 'matrix') return a.slice(0, 6);
  if (fn === 'rotate') {
    const r = (a[0] * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), cx = a[1] || 0, cy = a[2] || 0;
    return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
  }
  throw new Error('transform ' + fn);
}
const matOf = (parts) => parts.reduce((m, p) => mul(m, partMat(p)), I);
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
function invert(m) {
  const d = m[0] * m[3] - m[1] * m[2];
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
}
function ptsBox(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
const corners = (b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
// local box + matrix -> centre-anchored box with rotation (the masters use no skew)
function place(b, m) {
  const sx = Math.hypot(m[0], m[1]);
  const sy = (m[0] * m[3] - m[1] * m[2]) / sx;
  let rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
  if (Math.abs(rot) < 0.01) rot = 0;
  const [cx, cy] = apply(m, [b.x + b.w / 2, b.y + b.h / 2]);
  const w = b.w * sx, h = b.h * sy;
  return { x: cx - w / 2, y: cy - h / 2, w, h, rot, sx, aabb: ptsBox(corners(b).map((p) => apply(m, p))) };
}
const union = (a, b) => {
  if (!a) return b; if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const r3 = (v) => { const n = Math.round(v * 1000) / 1000; return Object.is(n, -0) ? 0 : n; };
const r2 = (v) => { const n = Math.round(v * 100) / 100; return Object.is(n, -0) ? 0 : n; };
const num = (v, d = 0) => (v === undefined || v === null || v === '' ? d : parseFloat(v));

/* ------------------------------------------------------------- helpers */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (s) => esc(s).replace(/"/g, '&quot;');
const style = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}:${v}`).join(';');
function luminance(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0.5;
  let h = m[1]; if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function hexRGB(hex) {
  let h = hex.replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
}

/* ---------------------------------------------------------------- images */
const STEPS = [480, 800, 1200, 1600, 2000, 2800];
const IMAGES = new Map(); // abs path -> record
async function imageRecord(abs) {
  if (IMAGES.has(abs)) return IMAGES.get(abs);
  if (!fs.existsSync(abs)) throw new Error('Missing image ' + abs);
  const sharp = load('sharp');
  const meta = await sharp(abs).metadata();
  const ext = path.extname(abs);
  let base = path.basename(abs, ext).replace(/[^\w-]+/g, '-').replace(/-+/g, '-').toLowerCase();
  if ([...IMAGES.values()].some((r) => r.base === base)) base = path.basename(path.dirname(abs)).toLowerCase() + '-' + base;
  const nat = meta.width;
  const widths = STEPS.filter((w) => w < nat - 40);
  widths.push(Math.min(nat, 2800));
  const rec = { abs, base, natW: nat, natH: meta.height, alpha: !!meta.hasAlpha, widths: [...new Set(widths)] };
  IMAGES.set(abs, rec);
  return rec;
}
const imgURL = (rec, w) => `assets/img/${rec.base}-${w}.webp`;
const pickWidth = (rec, target) => rec.widths.find((w) => w >= target) || rec.widths[rec.widths.length - 1];
async function encodeImages() {
  const sharp = load('sharp');
  sharp.concurrency(2);
  fs.mkdirSync(OUT_IMG, { recursive: true });
  const jobs = [];
  for (const rec of IMAGES.values()) {
    for (const w of rec.widths) {
      const out = path.join(ROOT, imgURL(rec, w));
      if (!has('--force') && fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(rec.abs).mtimeMs) continue;
      jobs.push({ rec, w, out });
    }
  }
  let done = 0;
  const run = async ({ rec, w, out }) => {
    const opts = rec.alpha ? { quality: 86, alphaQuality: 92, effort: 5, smartSubsample: true } : { quality: 84, effort: 5, smartSubsample: true };
    await sharp(rec.abs).resize({ width: w, withoutEnlargement: true, kernel: 'lanczos3' }).webp(opts).toFile(out);
    if (++done % 50 === 0) console.log(`  images ${done}/${jobs.length}`);
  };
  const queue = jobs.slice();
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await run(queue.shift()); }));
  // drop variants that no longer belong to any image
  const keep = new Set([...IMAGES.values()].flatMap((r) => r.widths.map((w) => path.basename(imgURL(r, w)))));
  let removed = 0;
  for (const f of fs.readdirSync(OUT_IMG)) if (!keep.has(f)) { fs.unlinkSync(path.join(OUT_IMG, f)); removed++; }
  console.log(`images: ${jobs.length} encoded, ${keep.size} variants in use${removed ? `, ${removed} stale removed` : ''}`);
}

/* --------------------------------------------------------------- filters */
function cssFilterOf(ref, defs) {
  const id = (ref.match(/#([^)]+)\)/) || [])[1];
  const f = id && defs[id];
  if (!f) return null;
  const parts = [];
  for (const c of f.node.children) {
    if (c.tag === 'feDropShadow') {
      const a = c.attrs;
      const col = a['flood-color'] || '#000';
      parts.push(`drop-shadow(calc(${num(a.dx)} * var(--u)) calc(${num(a.dy)} * var(--u)) calc(${num(a.stdDeviation)} * var(--u)) rgb(${hexRGB(col)} / ${num(a['flood-opacity'], 1)}))`);
    } else if (c.tag === 'feGaussianBlur') parts.push(`blur(calc(${num(c.attrs.stdDeviation)} * var(--u)))`);
  }
  return parts.join(' ') || null;
}

/* ------------------------------------------------------------- sections */
const ANIMS = new Set(['fade', 'rise', 'hero', 'title', 'title-left', 'title-right', 'title-split', 'title-script', 'track', 'words', 'story',
  'mask-left', 'mask-right', 'mask-up', 'mask-down', 'mask-center', 'wipe', 'split-left', 'split-right', 'tilt', 'fade-scale', 'draw', 'arch',
  'float', 'envelope', 'venn', 'blinds', 'stagger', 'stagger-left', 'rise-photo']);
const report = [];

async function buildSection(sec, idx) {
  const svgPath = path.join(SVGDIR, sec.svg);
  const page = readSVG(fs.readFileSync(svgPath, 'utf8'));
  const { W, H, leaves, defs } = page;
  const P = `s${String(idx + 1).padStart(2, '0')}`;
  const prefix = (s) => s.replace(/url\(#([^)]+)\)/g, `url(#${P}-$1)`).replace(/(xlink:)?href="#([^"]+)"/g, `href="#${P}-$2"`);
  const notes = [];

  // ---- classify -------------------------------------------------------
  const hide = new Set(sec.hide || []);
  const isPlay = (l) => l.groups.some((g) => g.cls === 'v7-play');
  const isVideoVeil = (l) => /v7_degradado_video/.test(l.attrs.fill || '');
  for (const l of leaves) {
    if (isVideoVeil(l)) hide.add(l.order);
    if (/^v7_folio$/.test(l.id || '')) hide.add(l.order);
  }
  let bg = null; let tex = null; const bands = [];
  const special = new Set();
  for (const l of leaves) {
    if (hide.has(l.order)) continue;
    if (l.kind === 'rect' && /^fondo/.test(l.id || '')) {
      const b = l.bbox;
      if (!bg && b.y <= 1 && b.w >= W - 1) bg = l.attrs.fill;
      else bands.push({ box: b, fill: l.attrs.fill, order: l.order });
      special.add(l.order);
    } else if (l.kind === 'image' && l.order <= 2 && !tex) {
      const b = l.bbox;
      if (b.x <= 1 && b.y <= 1 && b.w >= W - 2 && b.h >= H - 2) { tex = l; special.add(l.order); }
    }
  }
  bg = bg || '#ffffff';

  // ---- resolve refs ----------------------------------------------------
  const claimed = new Map(); // order -> block
  const resolve = (ref, block) => {
    let out;
    if (typeof ref === 'number') out = leaves.filter((l) => l.order === ref);
    else if (typeof ref === 'string' && ref.startsWith('g:')) out = leaves.filter((l) => l.groups.some((g) => g.id === ref.slice(2)));
    else if (typeof ref === 'string') out = leaves.filter((l) => l.id === ref);
    else throw new Error('bad ref ' + JSON.stringify(ref));
    if (!out.length) throw new Error(`${sec.svg}: ref ${JSON.stringify(ref)} matches nothing`);
    out = out.filter((l) => !special.has(l.order) && !hide.has(l.order));
    for (const l of out) {
      if (claimed.has(l.order)) throw new Error(`${sec.svg}: element ${l.order} is claimed twice`);
      claimed.set(l.order, block);
    }
    return out;
  };

  function mkBlock(spec, parent) {
    const k = spec.k === 'chip' ? 'unit' : spec.k;
    const b = { spec, k, parent, own: [], deco: [], items: [], props: new Map() };
    for (const ref of spec.r || []) {
      if (ref && typeof ref === 'object') {
        const ls = resolve(ref.r, b);
        ls.forEach((l) => b.props.set(l.order, ref));
        b.own.push(...ls);
      } else b.own.push(...resolve(ref, b));
    }
    for (const ref of spec.deco || []) b.deco.push(...resolve(ref, b));
    b.items = (spec.items || []).map((s) => mkBlock(s, b));
    return b;
  }
  const blocks = sec.blocks.map((s) => mkBlock(s, null));
  const walkBlocks = (fn, list = blocks) => list.forEach((b) => { fn(b); walkBlocks(fn, b.items); });

  // films: the poster image becomes a <video>; the master's own PLAY mark becomes its play button
  const films = [];
  walkBlocks((b) => {
    if (!b.spec.video) return;
    const poster = leaves.find((l) => l.order === b.spec.video.ref);
    const parent = poster.groups[poster.groups.length - 1];
    const play = leaves.filter((l) => isPlay(l) && !isVideoVeil(l) && parent && l.groups.some((g) => g.node === parent.node));
    play.forEach((l) => { claimed.set(l.order, b); hide.delete(l.order); });
    b.film = { block: b, poster, play, cfg: CFG.videos[b.spec.video.name], name: b.spec.video.name };
    if (!b.film.cfg) throw new Error('unknown video ' + b.spec.video.name);
    films.push(b.film);
  });

  const loose = leaves.filter((l) => !claimed.has(l.order) && !hide.has(l.order) && !special.has(l.order));
  for (const l of loose) if (l.kind === 'text') notes.push(`desktop-only text ${l.order} "${l.lines.map((x) => x.runs.map((r) => r.text).join('')).join(' ').slice(0, 40)}"`);

  // ---- element models -------------------------------------------------
  const models = new Map();
  for (const l of leaves) {
    if (special.has(l.order) || (hide.has(l.order) && !claimed.has(l.order))) continue;
    models.set(l.order, await model(l));
  }

  async function model(l) {
    const M = matOf(l.transforms);
    if (l.kind === 'image') {
      const href = l.attrs['xlink:href'] || l.attrs.href;
      const abs = path.resolve(path.dirname(svgPath), href);
      const rec = await imageRecord(abs);
      const pl = place(l.localBox, M);
      const par = l.attrs.preserveAspectRatio || 'xMidYMid meet';
      const fit = par === 'none' ? 'fill' : /slice/.test(par) ? 'cover' : 'contain';
      const decor = /(^|\/)V7_|\/decor\//.test(href) || fit === 'contain';
      return { l, type: 'img', rec, pl, fit, box: pl.aabb, clip: clipCSS(l, M, pl), opacity: l.opacity, filter: l.filter ? cssFilterOf(l.filter, defs) : null, decor };
    }
    if (l.kind === 'text') return textModel(l, M);
    // vectors keep their original markup, wrapped in the inherited group attributes
    const strokeW = num(l.attrs['stroke-width'], l.attrs.stroke ? 1 : 0);
    let box = l.bbox ? { ...l.bbox } : { x: 0, y: 0, w: 1, h: 1 };
    const pad = strokeW / 2;
    box = { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad };
    if (box.w < 1) { box.x -= (1 - box.w) / 2; box.w = 1; }
    if (box.h < 1) { box.y -= (1 - box.h) / 2; box.h = 1; }
    let markup = l.raw;
    for (let i = l.wrappers.length - 1; i >= 0; i--) {
      const at = Object.entries(l.wrappers[i]).map(([k, v]) => ` ${k}="${escA(v)}"`).join('');
      markup = `<g${at}>${markup}</g>`;
    }
    return { l, type: 'svg', box, markup: prefix(markup) };
  }

  function clipCSS(l, M, pl) {
    if (!l.clip) return null;
    const id = (l.clip.ref.match(/#([^)]+)\)/) || [])[1];
    const cp = defs[id];
    if (!cp) { notes.push('missing clip ' + id); return null; }
    const shape = cp.node.children.find((c) => c.tag !== '#text');
    const Mc = mul(matOf(l.clip.transforms), matOf(parseTransform(shape.attrs.transform)));
    const T = mul(invert(M), Mc);
    const lb = l.localBox;
    let pts, rx = 0, axis = Math.abs(T[1]) < 1e-6 && Math.abs(T[2]) < 1e-6;
    if (shape.tag === 'rect') {
      const a = shape.attrs;
      pts = corners({ x: num(a.x), y: num(a.y), w: num(a.width), h: num(a.height) });
      rx = num(a.rx);
    } else if (shape.tag === 'path') {
      const nums = (shape.attrs.d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number);
      pts = []; for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      axis = false;
    } else { notes.push('clip shape ' + shape.tag); return null; }
    const lp = pts.map((p) => apply(T, p));
    if (axis) {
      const b = ptsBox(lp);
      const t = ((b.y - lb.y) / lb.h) * 100, r = ((lb.x + lb.w - b.x - b.w) / lb.w) * 100;
      const bo = ((lb.y + lb.h - b.y - b.h) / lb.h) * 100, le = ((b.x - lb.x) / lb.w) * 100;
      const round = rx ? ` round calc(${r3(rx * Math.abs(T[0]) * pl.sx)} * var(--u))` : '';
      if (Math.max(t, r, bo, le) <= 0.01 && !round) return null;
      return `inset(${r3(t)}% ${r3(r)}% ${r3(bo)}% ${r3(le)}%${round})`;
    }
    return `polygon(${lp.map(([x, y]) => `${r3(((x - lb.x) / lb.w) * 100)}% ${r3(((y - lb.y) / lb.h) * 100)}%`).join(',')})`;
  }

  function textModel(l, M) {
    const a = l.attrs;
    const ps0 = psName(a['font-family']);
    const fs0 = num(a['font-size'], 16);
    const fill0 = a.fill || l.wrappers.map((w) => w.fill).filter(Boolean).pop() || '#000';
    const ls0 = num(a['letter-spacing'], 0);
    const anchor = a['text-anchor'] || 'start';
    if (!FONTS[ps0]) throw new Error(`${sec.svg}: font ${ps0}`);
    const lines = l.lines.map((ln) => {
      const lineLs = num(ln.ls, ls0);
      const runs = ln.runs.map((r) => ({ text: r.text, ps: psName(r.fontFamily) || ps0, fill: r.fill || fill0, ls: num(r.ls, lineLs), fs: num(r.fontSize, fs0) }));
      runs.forEach((r) => { if (!FONTS[r.ps]) throw new Error(`${sec.svg}: font ${r.ps}`); if (r.fs !== fs0) notes.push(`mixed size in text ${l.order}`); });
      const w = runs.reduce((s, r) => s + measure(r.ps, r.text, r.fs, r.ls), 0);
      const left = anchor === 'end' ? ln.x - w : anchor === 'middle' ? ln.x - w / 2 : ln.x;
      return { x: ln.x, y: ln.y, ls: lineLs, runs, w, left, text: runs.map((r) => r.text).join('') };
    });
    let box = null;
    for (const ln of lines) box = union(box, { x: ln.left, y: ln.y - 0.8 * fs0, w: Math.max(ln.w, 0.1), h: fs0 });
    const pl = place(box, M);
    return {
      l, type: 'text', ps: ps0, fs: fs0 * pl.sx, fs0, fill: fill0, anchor, lines, lbox: box, pl, box: pl.aabb,
      opacity: l.opacity, filter: l.filter ? cssFilterOf(l.filter, defs) : null,
      maxW: Math.max(...lines.map((x) => x.w)) / fs0,
    };
  }

  // ---- block boxes -----------------------------------------------------
  const boxOf = (b) => {
    let box = null;
    for (const l of [...b.own, ...b.deco]) box = union(box, models.get(l.order).box);
    for (const it of b.items) box = union(box, boxOf(it));
    b.box = box;
    return box;
  };
  blocks.forEach(boxOf);
  const allOrders = (b) => [...b.own, ...b.deco].map((l) => l.order).concat(...b.items.map(allOrders));
  walkBlocks((b) => {
    if (b.k !== 'unit' && b.k !== 'link') return;
    const mine = new Set(allOrders(b));
    const lo = Math.min(...mine), hi = Math.max(...mine);
    b.atomic = ![...models.values()].some((m) => !mine.has(m.l.order) && !(b.film && b.film.play.includes(m.l)) && m.l.order > lo && m.l.order < hi && overlaps(m.box, b.box));
    b.z = lo + 1;
  });

  // ---- emit -------------------------------------------------------------
  const geo = (box, origin) => ({ '--x': r2(box.x - origin.x), '--y': r2(box.y - origin.y), '--w': r2(box.w), '--h': r2(box.h) });
  let imgCount = 0;

  function emitLeaf(m, origin, ctx) {
    const l = m.l;
    const props = ctx.block && ctx.block.props.get(l.order);
    const mcls = ctx.desktopOnly ? 'd-only' : ctx.inUnit ? 'm-abs' : m.type === 'text' ? 'm-flow' : 'm-hide';
    if (m.type === 'img') {
      if (ctx.film && ctx.film.poster.order === l.order) return emitFilm(m, origin, ctx.film, mcls);
      const rec = m.rec;
      const g = geo({ x: m.pl.x, y: m.pl.y, w: m.pl.w, h: m.pl.h }, origin);
      const st = style({ ...g, '--z': l.order + 1, rotate: m.pl.rot ? `${r3(m.pl.rot)}deg` : null, 'object-fit': m.fit !== 'fill' ? m.fit : null, 'clip-path': m.clip, opacity: m.opacity < 1 ? r3(m.opacity) : null, filter: m.filter });
      const dvw = r2((m.pl.w / W) * 100);
      const mvw = Math.min(100, Math.round((ctx.mfrac || 0.9) * (m.pl.w / (ctx.unitW || m.pl.w)) * 100));
      const srcset = rec.widths.map((w) => `${imgURL(rec, w)} ${w}w`).join(', ');
      const alt = m.decor ? '' : `${sec.title} — image ${++imgCount}`;
      const src = imgURL(rec, pickWidth(rec, 1200));
      const load = idx === 0 ? ' fetchpriority="high"' : ' loading="lazy"';
      return `<img class="e i ${mcls}" src="${src}" srcset="${srcset}" sizes="(min-width: 1080px) ${dvw}vw, ${Math.max(mvw, 20)}vw" width="${Math.round(m.pl.w)}" height="${Math.round(m.pl.h)}" alt="${escA(alt)}"${load} decoding="async" style="${st}">`;
    }
    if (m.type === 'svg') return emitSVG([m], origin, mcls, ctx);
    return emitText(m, origin, mcls, props, ctx);
  }

  function emitSVG(ms, origin, mcls, ctx) {
    let box = null; ms.forEach((m) => { box = union(box, m.box); });
    const g = geo(box, origin);
    const draw = ctx.draw ? ' data-draw' : '';
    return `<svg class="e v ${mcls}" viewBox="${r2(box.x)} ${r2(box.y)} ${r2(box.w)} ${r2(box.h)}" preserveAspectRatio="none" aria-hidden="true" focusable="false"${draw} style="${style({ ...g, '--z': ms[0].l.order + 1 })}">${ms.map((m) => m.markup).join('')}</svg>`;
  }

  function emitText(m, origin, mcls, props, ctx) {
    const l = m.l, f = FONTS[m.ps];
    const g = geo({ x: m.pl.x, y: m.pl.y, w: m.pl.w, h: m.pl.h }, origin);
    const lb = m.lbox, fs0 = m.fs0;
    const heading = m.fs0 >= 30;
    const fit = heading ? r3(1 / Math.max(m.maxW, 0.5)) : null;
    const lhs = m.lines.length > 1 ? (m.lines[m.lines.length - 1].y - m.lines[0].y) / (m.lines.length - 1) / fs0 : 0;
    const mlh = heading ? (lhs ? Math.min(Math.max(lhs, 0.95), 1.25) : 1.08) : Math.min(Math.max(lhs || 1.45, 1.38), 1.7);
    const st = style({
      ...g, '--z': l.order + 1, '--fs': r3(m.fs), '--mfs': `${mobileSize(m.fs0)}px`, '--fit': fit, '--mlh': r3(mlh),
      color: m.fill, rotate: m.pl.rot ? `${r3(m.pl.rot)}deg` : null, opacity: m.opacity < 1 ? r3(m.opacity) : null, filter: m.filter,
      '--ta': m.anchor === 'middle' ? 'center' : m.anchor === 'end' ? 'right' : null,
    });
    const linkTo = props && props.href ? props.href : null;
    const tag = linkTo ? 'a' : ctx.textTag || 'span';
    const cls = `e t ${f.cls} ${mcls}${heading ? ' th' : ''}${props && props.deco ? ' t-deco' : ''}`;
    const sub = ctx.block && ctx.block.spec.links && ctx.block.spec.links[String(l.order)];
    const parts = [];
    m.lines.forEach((ln, i) => {
      if (i) parts.push(heading || /^\s*([·•—–-]|\d+[.)]\s)/.test(ln.text) ? '<br class="lb">' : ' ');
      const pos = m.anchor === 'end' ? `--rx:${r3((lb.x + lb.w - ln.x) / fs0)}em` : `--lx:${r3((ln.x - lb.x) / fs0)}em`;
      const lcls = `l${m.anchor === 'end' ? ' ae' : m.anchor === 'middle' ? ' am' : ''}`;
      let html = ln.runs.map((r) => {
        const rf = FONTS[r.ps];
        const rs = style({ color: r.fill !== m.fill ? r.fill : null, 'letter-spacing': r.ls !== ln.ls ? `${r3(r.ls / fs0)}em` : null });
        const t = esc(r.text);
        return rf.cls !== f.cls || rs ? `<span class="${rf.cls}"${rs ? ` style="${rs}"` : ''}>${t}</span>` : t;
      }).join('');
      if (sub && ln.text.includes(sub.match)) html = html.replace(esc(sub.match), `<a class="tl" href="${escA(sub.href)}">${esc(sub.match)}</a>`);
      const lsx = ln.ls ? `;letter-spacing:${r3(ln.ls / fs0)}em` : '';
      parts.push(`<span class="${lcls}" style="${pos};--ly:${r3((ln.y - 0.8 * fs0 - lb.y) / fs0)}em${lsx}"><span class="li">${html}</span></span>`);
    });
    const extra = [];
    if (linkTo) extra.push(`href="${escA(linkTo)}"`);
    if (props && props.current) extra.push('aria-current="true"');
    if (props && props.deco) extra.push('aria-hidden="true"');
    return `<${tag} class="${cls}"${extra.length ? ' ' + extra.join(' ') : ''} style="${st}">${parts.join('')}</${tag}>`;
  }

  function emitFilm(m, origin, film, mcls) {
    const v = film.cfg;
    const g = geo({ x: m.pl.x, y: m.pl.y, w: m.pl.w, h: m.pl.h }, origin);
    const rec = m.rec;
    const poster = imgURL(rec, pickWidth(rec, film.name === 'cover' ? 2000 : 1400));
    const srcs = [];
    if (v.keepWebm) srcs.push(`<source src="assets/media/${film.name}.webm" type='video/webm; codecs="vp9, opus"'>`);
    if (v.copy) srcs.push(`<source src="assets/media/${film.name}.mp4" type="video/mp4">`);
    const rs = (v.renditions || []).slice().sort((a, b) => b.w - a.w);
    rs.forEach((r, i) => srcs.push(`<source src="assets/media/${film.name}-${r.w}.mp4" type="video/mp4"${i < rs.length - 1 ? ' media="(min-width: 900px)"' : ''}>`));
    // the master's own PLAY mark (circle, triangle and running time) is the manual play button
    let mark = '';
    if (film.play.length) {
      const pm = film.play.map((l) => models.get(l.order));
      let pbox = null; pm.forEach((x) => { pbox = union(pbox, x.box); });
      const inner = pm.map((x) => (x.type === 'svg' ? emitSVG([x], pbox, 'm-abs', {}) : emitText(x, pbox, 'm-abs', null, {}))).join('');
      // on phones the mark grows from the film edge it sits against
      const pox = pbox.x + pbox.w / 2 > m.box.x + m.box.w / 2 ? '100%' : '0%';
      mark = `<button type="button" class="pm" aria-label="Play with sound: ${escA(v.label)}" style="${style({ ...geo(pbox, { x: m.pl.x, y: m.pl.y }), '--pox': pox })}">${inner}</button>`;
    }
    return `<div class="e film ${mcls}${film.name === 'cover' ? ' film-hero' : ''}" data-film="${film.name}" style="${style({ ...g, '--z': m.l.order + 1 })}">`
      + `<video class="fv" muted playsinline loop preload="${film.name === 'cover' ? 'auto' : 'none'}" poster="${poster}" aria-label="${escA(v.label)}" disablepictureinpicture>${srcs.join('')}</video>`
      + mark
      + `<div class="vc" role="group" aria-label="Film controls">`
      + `<button type="button" class="vc-b vc-play" aria-label="Play"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="i-play" d="M4 2.5v11l9-5.5z"/><path class="i-pause" d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/></svg></button>`
      + `<button type="button" class="vc-b vc-sound" aria-pressed="false"><span class="vc-off">Sound off</span><span class="vc-on">Sound on</span></button>`
      + `<span class="vc-bar" aria-hidden="true"><i></i></span>`
      + `<button type="button" class="vc-b vc-full" aria-label="Full screen"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></button>`
      + `</div></div>`;
  }

  function emitList(list, origin, c) {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const mm = models.get(list[i].order);
      if (mm.type === 'svg') {
        const run = [mm];
        while (i + 1 < list.length) {
          const nx = models.get(list[i + 1].order);
          if (nx.type !== 'svg' || list[i + 1].order !== run[run.length - 1].l.order + 1) break;
          run.push(nx); i++;
        }
        out.push(emitSVG(run, origin, c.desktopOnly ? 'd-only' : c.inUnit ? 'm-abs' : 'm-hide', c));
      } else out.push(emitLeaf(mm, origin, c));
    }
    return out.join('');
  }

  function emitBlock(b, origin, parentCtx = {}) {
    const s = b.spec;
    const isUnit = b.k === 'unit' || b.k === 'link';
    const box = b.box;
    const attrs = [];
    const cls = ['b', `b-${b.k}`];
    if (isUnit) cls.push('u');
    if (s.cls) cls.push(s.cls);
    if (s.a) { if (!ANIMS.has(s.a)) throw new Error('unknown animation ' + s.a); attrs.push(`data-a="${s.a}"`); }
    if (s.par) attrs.push(`data-par="${s.par}"`);
    if (s.parImg) attrs.push(`data-par-img="${s.parImg}"`);
    const m = s.m || {};
    if (m.bleed) cls.push('m-bleed');
    if (m.band) { attrs.push(`data-tone="${luminance(m.band) < 0.35 ? 'dark' : 'light'}"`, `data-bg="${m.band}"`, 'data-mtone'); cls.push('m-band'); }
    if (b.atomic) cls.push('atomic');
    const st = { ...geo(box, origin) };
    if (b.atomic) st['z-index'] = b.z;
    if (m.w) st['--mw'] = m.w;
    if (m.align) st['--ma'] = m.align === 'center' ? 'center' : m.align === 'end' ? 'flex-end' : 'flex-start';
    if (m.band) st['--band'] = m.band;
    if (m.pan) st['--pan'] = m.pan;
    if (parentCtx.index !== undefined) st['--i'] = parentCtx.index;
    const tag = s.tag || (b.k === 'link' ? 'a' : 'div');
    const mfrac = m.bleed ? 1 : parentCtx.mfrac ? parentCtx.mfrac : m.w ? (parseFloat(m.w) / 100) * 0.9 : 0.9;
    const ctx = {
      block: b, inUnit: isUnit, unitW: isUnit ? box.w : null, mfrac, film: b.film,
      textTag: ['div', 'ul', 'ol', 'nav', 'section'].includes(tag) ? 'p' : 'span',
      draw: ['draw', 'venn', 'arch'].includes(s.a),
    };
    const o2 = { x: box.x, y: box.y };
    const own = b.own.slice();
    if (isUnit) own.sort((x, y) => x.order - y.order);
    let inner = emitList(own, o2, ctx);
    if (b.deco.length) inner += emitList(b.deco.slice().sort((x, y) => x.order - y.order), o2, { ...ctx, desktopOnly: true });
    const c = s.cls || '';
    const itemFrac = /mgrid3|toolkit/.test(c) ? 0.3 : /mgrid2|masonry/.test(c) ? 0.45 : /mscroll/.test(c) ? 0.8 : null;
    b.items.forEach((it, i) => { inner += emitBlock(it, o2, { index: i, mfrac: itemFrac }); });
    if (b.k === 'link' && s.text) {
      // A label that replaces the master's: the button is drawn natively with the master's outline,
      // corner radius, typeface and side padding, widened around the same centre to fit the new label.
      const ms = b.own.map((l) => models.get(l.order));
      const tm = ms.find((x) => x.type === 'text');
      const rm = ms.find((x) => x.type === 'svg');
      const ra = rm.l.attrs;
      const oldW = tm.lines.reduce((w, ln) => Math.max(w, ln.w), 0);
      const pad = (num(ra.width, box.w) - oldW) / 2;
      const newW = measure(tm.ps, s.text, tm.fs, tm.lines[0].ls);
      const w = Math.max(box.w, newW + 2 * pad);
      const nb = { x: box.x + box.w / 2 - w / 2, y: box.y, w, h: box.h };
      const cst = {
        ...geo(nb, origin), 'z-index': b.z, '--fs': r2(tm.fs), '--mfs': `${mobileSize(tm.fs)}px`,
        '--bw': r2(num(ra['stroke-width'], 1)), '--bc': ra.stroke || 'currentColor', color: tm.fill,
      };
      return `<a class="${cls.filter((k) => k !== 'u').concat('cta-n', FONTS[tm.ps].cls).join(' ')}" href="${escA(s.href)}"${attrs.length ? ' ' + attrs.join(' ') : ''} style="${style(cst)}"><span class="cta-l">${esc(s.text)}</span></a>`;
    }
    if (b.k === 'link') {
      const up = s.href === '@upwork';
      const href = up ? '#contact' : s.href;
      const extra = up ? ' data-upwork aria-disabled="true"' : '';
      if (tag === 'a') return `<a class="${cls.join(' ')}" href="${escA(href)}"${extra}${attrs.length ? ' ' + attrs.join(' ') : ''} style="${style(st)}">${inner}</a>`;
      inner = `<a class="link-fill" href="${escA(href)}"${extra}>${inner}</a>`;
    }
    if (s.label) attrs.push(`aria-label="${escA(s.label)}"`);
    const html = `<${tag} class="${cls.join(' ')}"${attrs.length ? ' ' + attrs.join(' ') : ''} style="${style(st)}">${inner}</${tag}>`;
    return m.pan ? `<div class="pan">${html}</div>` : html;
  }

  // ---- section ---------------------------------------------------------
  const body = [];
  const tone0 = sec.tone || (tex ? await textureTone(tex) : luminance(bg) < 0.35 ? 'dark' : 'light');
  for (const z of sec.tones || []) body.push(`<i class="zone d-only" data-tone="${z[2]}" data-bg="${z[2] === 'dark' ? '#1e1e1e' : bg}" style="${style(geo({ x: 0, y: z[0], w: W, h: z[1] - z[0] }, { x: 0, y: 0 }))}"></i>`);
  for (const bd of bands) body.push(`<div class="e band d-only" data-tone="${luminance(bd.fill) < 0.35 ? 'dark' : 'light'}" data-bg="${bd.fill}" style="${style({ ...geo(bd.box, { x: 0, y: 0 }), '--z': bd.order + 1, background: bd.fill })}"></div>`);
  blocks.forEach((b) => body.push(emitBlock(b, { x: 0, y: 0 })));
  if (loose.length) body.push(emitList(loose.slice().sort((a, b) => a.order - b.order), { x: 0, y: 0 }, { desktopOnly: true, textTag: 'span' }));
  const defsHTML = Object.keys(defs).length
    ? `<svg class="defs" aria-hidden="true" focusable="false" width="0" height="0"><defs>${Object.values(defs).map((d) => prefix(d.raw.replace(/\bid="([^"]+)"/g, `id="${P}-$1"`))).join('')}</defs></svg>`
    : '';

  let texURL = null;
  if (tex) {
    const rec = await imageRecord(path.resolve(path.dirname(svgPath), tex.attrs['xlink:href'] || tex.attrs.href));
    texURL = imgURL(rec, rec.widths[rec.widths.length - 1]);
  }
  const sst = style({ '--W': W, '--H': H, '--bg': bg, 'background-color': bg, 'background-image': texURL ? `url(${texURL})` : null });
  const html = `<section class="s s-${sec.key}${texURL ? ' has-tex' : ''}" id="${sec.id}" data-tone="${tone0}" data-bg="${bg}" aria-label="${escA(sec.title)}" style="${sst}">\n`
    + `<div class="stage">${body.join('\n')}</div>${defsHTML}\n</section>`;
  report.push({ key: sec.key, notes, loose: loose.length, films: films.length });
  return html;
}

async function textureTone(tex) {
  try {
    const sharp = load('sharp');
    const abs = path.resolve(SVGDIR, tex.attrs['xlink:href'] || tex.attrs.href);
    const { channels } = await sharp(abs).stats();
    const [r, g, b] = channels.map((c) => c.mean / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4 ? 'dark' : 'light';
  } catch { return 'light'; }
}

// mobile type scale: design size -> px (headings are also capped to the column width in CSS)
function mobileSize(fs) {
  const v = fs < 40 ? 0.42 * fs + 8.4 : 0.3 * fs + 13.2;
  return Math.round(Math.max(v, 12.5) * 10) / 10;
}

/* ----------------------------------------------------------------- page */
// The master's TTFs, served as WOFF2 copies (same glyphs, about a third of the weight)
const woff2Name = (file) => file.replace(/\.ttf$/i, '.woff2');
async function copyFonts() {
  fs.mkdirSync(OUT_FONT, { recursive: true });
  const wawoff2 = load('wawoff2');
  const faces = [];
  const keep = new Set();
  for (const f of Object.values(FONTS)) {
    const src = path.join(FONTDIR, f.file), name = woff2Name(f.file), dst = path.join(OUT_FONT, name);
    keep.add(name);
    if (has('--force') || !fs.existsSync(dst) || fs.statSync(dst).mtimeMs < fs.statSync(src).mtimeMs) {
      fs.writeFileSync(dst, Buffer.from(await wawoff2.compress(fs.readFileSync(src))));
    }
    faces.push(`@font-face{font-family:"${f.fam}";src:url("../assets/fonts/${name}") format("woff2");font-weight:${f.w};font-style:${f.st};font-display:swap;ascent-override:80%;descent-override:20%;line-gap-override:0%}`);
  }
  for (const old of fs.readdirSync(OUT_FONT)) if (!keep.has(old)) fs.unlinkSync(path.join(OUT_FONT, old));
  fs.writeFileSync(path.join(ROOT, 'css', 'fonts.css'), `/* generated by tools/build.js — the portfolio's own typefaces with matched line metrics */\n${faces.join('\n')}\n`);
}

function navHTML() {
  const items = CFG.nav.map((n) => `<li><a href="${n.href}">${esc(n.label)}</a></li>`).join('');
  return `<header class="nav" data-tone="dark">
  <a class="nav-brand" href="#home" aria-label="Danna AI-Creator, back to top">DANNA AI-CREATOR //</a>
  <button type="button" class="nav-toggle" aria-expanded="false" aria-controls="nav-menu"><span class="nav-open">Menu</span><span class="nav-close">Close</span></button>
  <nav class="nav-menu" id="nav-menu" aria-label="Sections"><ul>${items}</ul></nav>
</header>`;
}

function pageHTML(sections) {
  const s = CFG.site;
  const url = s.url ? s.url.replace(/\/$/, '') + '/' : '';
  const og = `${url}assets/meta/og-image.jpg`;
  return `<!DOCTYPE html>
<html lang="${s.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(s.title)}</title>
<meta name="description" content="${escA(s.description)}">
<meta name="theme-color" content="${s.themeColor}">
${url ? `<link rel="canonical" href="${url}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:title" content="${escA(s.title)}">
<meta property="og:description" content="${escA(s.description)}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
${url ? `<meta property="og:url" content="${url}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escA(s.title)}">
<meta name="twitter:description" content="${escA(s.description)}">
<meta name="twitter:image" content="${og}">
<link rel="icon" href="favicon.ico" sizes="any">
<link rel="icon" href="assets/meta/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="assets/meta/apple-touch-icon.png">
<link rel="manifest" href="site.webmanifest">
<link rel="preload" href="assets/fonts/SourceSerif4-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/CourierPrime-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/WindSong-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="css/fonts.css">
<link rel="stylesheet" href="css/site.css">
<script>document.documentElement.classList.add('js');if(!matchMedia('(prefers-reduced-motion: reduce)').matches){document.documentElement.classList.add('anim');setTimeout(function(){if(!window.__dpReady)document.documentElement.classList.remove('anim')},3000)}</script>
<script src="site.config.js" defer></script>
<script src="js/main.js" defer></script>
</head>
<body>
<a class="skip" href="#about-me">Skip to content</a>
${navHTML()}
<main id="main">
${sections.join('\n')}
</main>
</body>
</html>
`;
}

/* --------------------------------------------------------------- verify */
function verify() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const refs = new Set();
  html.replace(/(?:src|href|poster)="([^"#][^"]*)"/g, (_, u) => { refs.add(u); return ''; });
  html.replace(/srcset="([^"]+)"/g, (_, u) => { u.split(',').forEach((p) => refs.add(p.trim().split(/\s+/)[0])); return ''; });
  html.replace(/url\(([^)#][^)]*)\)/g, (_, u) => { refs.add(u.replace(/['"]/g, '')); return ''; });
  fs.readFileSync(path.join(ROOT, 'css', 'fonts.css'), 'utf8').replace(/url\("\.\.\/([^"]+)"\)/g, (_, u) => { refs.add(u); return ''; });
  const missing = [...refs].filter((u) => !/^(https?:|mailto:|data:)/.test(u) && !fs.existsSync(path.join(ROOT, decodeURI(u.split('?')[0]))));
  const ids = new Set(); html.replace(/\sid="([^"]+)"/g, (_, i) => { ids.add(i); return ''; });
  const anchors = []; html.replace(/href="#([^"]+)"/g, (_, a) => { if (!ids.has(a)) anchors.push(a); return ''; });
  if (missing.length || anchors.length) {
    console.error('missing files:', missing, '\nbroken anchors:', anchors);
    process.exit(1);
  }
  console.log(`verified ${refs.size} references and every in-page anchor — nothing missing`);
}

/* ----------------------------------------------------------------- main */
async function main() {
  if (has('--verify')) return verify();
  const t0 = Date.now();
  const sections = [];
  for (let i = 0; i < CFG.sections.length; i++) sections.push(await buildSection(CFG.sections[i], i));
  await copyFonts();
  fs.writeFileSync(path.join(ROOT, 'index.html'), pageHTML(sections));
  for (const r of report) if (r.notes.length || r.loose) console.log(`${r.key.padEnd(11)} desktop-only:${r.loose} ${[...new Set(r.notes)].join(' | ')}`);
  console.log(`index.html: ${CFG.sections.length} sections, ${IMAGES.size} images`);
  if (!has('--html')) await encodeImages();
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
main().catch((e) => { console.error(e.stack || e); process.exit(1); });
