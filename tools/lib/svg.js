'use strict';
/*
 * Minimal reader for the portfolio's master SVGs (machine-written, well-formed, no comments/CDATA).
 * Returns the page size, the <defs> by id and every painted leaf element in paint order with its
 * geometry, inherited group attributes and raw markup, so build.js can rebuild the page in HTML.
 */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e] ?? m;
  });
}

function parseXML(src) {
  src = src.replace(/<\?xml[^>]*\?>/, '').replace(/<!--[\s\S]*?-->/g, '');
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<\/?([a-zA-Z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) { top.children.push({ tag: '#text', text: decode(m[4]) }); continue; }
    if (m[0][1] === '/') { stack.pop(); continue; }
    const attrs = {};
    m[2].replace(/([\w:.-]+)\s*=\s*"([^"]*)"/g, (_, k, v) => { attrs[k] = decode(v); return ''; });
    const node = { tag: m[1], attrs, children: [], start: m.index };
    top.children.push(node);
    if (!m[3]) stack.push(node);
  }
  return root.children.find((n) => n.tag === 'svg');
}

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function serialize(n) {
  if (n.tag === '#text') return escText(n.text);
  const a = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('');
  if (!n.children.length) return `<${n.tag}${a}/>`;
  return `<${n.tag}${a}>${n.children.map(serialize).join('')}</${n.tag}>`;
}

const num = (v, d = 0) => (v === undefined || v === '' ? d : parseFloat(v));

// transform="rotate(a cx cy)" | "rotate(a)" | "translate(x y) rotate(a) scale(s)" -> parts
function parseTransform(t) {
  if (!t) return [];
  const out = [];
  t.replace(/(\w+)\s*\(([^)]*)\)/g, (_, fn, args) => { out.push({ fn, a: args.trim().split(/[\s,]+/).map(Number) }); return ''; });
  return out;
}

// rough bbox of a path / polygon: every number pair is treated as a point (control points included)
function pointsBBox(nums) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i], y = nums[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// bbox of a path from its on-curve points and control points (good enough for layout boxes)
function pathBBox(d) {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const pts = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0;
  const n = () => parseFloat(tok[i++]);
  const isNum = () => i < tok.length && !/^[a-zA-Z]$/.test(tok[i]);
  while (i < tok.length) {
    if (/^[a-zA-Z]$/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'Z') { x = sx; y = sy; continue; }
    if (!isNum()) { i++; continue; }
    const ax = (v) => (rel ? x + v : v), ay = (v) => (rel ? y + v : v);
    if (C === 'M' || C === 'L' || C === 'T') {
      const nx = ax(n()), ny = ay(n()); x = nx; y = ny; pts.push(x, y);
      if (C === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
    } else if (C === 'H') { x = rel ? x + n() : n(); pts.push(x, y); }
    else if (C === 'V') { y = rel ? y + n() : n(); pts.push(x, y); }
    else if (C === 'C') { const a = [ax(n()), ay(n()), ax(n()), ay(n()), ax(n()), ay(n())]; pts.push(...a); x = a[4]; y = a[5]; }
    else if (C === 'S' || C === 'Q') { const a = [ax(n()), ay(n()), ax(n()), ay(n())]; pts.push(...a); x = a[2]; y = a[3]; }
    else if (C === 'A') {
      const rx = n(), ry = n(); n(); n(); n();
      const nx = ax(n()), ny = ay(n());
      // include the arc's possible extent around both ends
      pts.push(x, y, nx, ny);
      pts.push(Math.min(x, nx), Math.min(y, ny), Math.max(x, nx), Math.max(y, ny));
      if (rx && ry && Math.abs(nx - x) < 1e-6 && Math.abs(ny - y) < 1e-6) pts.push(x - rx, y - ry, x + rx, y + ry);
      x = nx; y = ny;
    } else i++;
  }
  return pointsBBox(pts);
}
function rotatePoint(x, y, a, cx, cy) {
  const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}
function applyTransformBBox(b, parts) {
  if (!b || !parts.length) return b;
  let pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
  for (let i = parts.length - 1; i >= 0; i--) {
    const { fn, a } = parts[i];
    if (fn === 'rotate') pts = pts.map(([x, y]) => rotatePoint(x, y, a[0], a[1] || 0, a[2] || 0));
    else if (fn === 'translate') pts = pts.map(([x, y]) => [x + a[0], y + (a[1] || 0)]);
    else if (fn === 'scale') pts = pts.map(([x, y]) => [x * a[0], y * (a[1] ?? a[0])]);
  }
  return pointsBBox(pts.flat());
}

function elementBBox(n) {
  const a = n.attrs;
  switch (n.tag) {
    case 'rect': case 'image': return { x: num(a.x), y: num(a.y), w: num(a.width), h: num(a.height) };
    case 'line': return pointsBBox([num(a.x1), num(a.y1), num(a.x2), num(a.y2)]);
    case 'circle': return { x: num(a.cx) - num(a.r), y: num(a.cy) - num(a.r), w: 2 * num(a.r), h: 2 * num(a.r) };
    case 'ellipse': return { x: num(a.cx) - num(a.rx), y: num(a.cy) - num(a.ry), w: 2 * num(a.rx), h: 2 * num(a.ry) };
    case 'path': return pathBBox(a.d || '');
    case 'polygon': case 'polyline': return pointsBBox((a.points || '').trim().split(/[\s,]+/).map(Number));
    default: return null;
  }
}
function groupBBox(n) {
  let box = null;
  const walk = (k, parts) => {
    if (k.tag === '#text') return;
    const p = parts.concat(parseTransform(k.attrs.transform));
    if (k.tag === 'g' || k.tag === 'a') { k.children.forEach((c) => walk(c, p)); return; }
    let b = k.tag === 'text' ? textBBox(k) : elementBBox(k);
    b = applyTransformBBox(b, p);
    if (b) box = box ? union(box, b) : b;
  };
  n.children.forEach((c) => walk(c, []));
  return box;
}
function union(a, b) {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
// approximate text box: baseline +/- font size; width estimated at 0.55em per character
function textBBox(n) {
  const fs = num(n.attrs['font-size'], 16);
  const lines = textLines(n, {});
  let box = null;
  for (const l of lines) {
    const len = l.runs.reduce((s, r) => s + r.text.length, 0);
    const w = len * fs * 0.55;
    const anchor = n.attrs['text-anchor'] || 'start';
    const x = anchor === 'end' ? l.x - w : anchor === 'middle' ? l.x - w / 2 : l.x;
    const b = { x, y: l.y - fs * 0.8, w, h: fs };
    box = box ? union(box, b) : b;
  }
  return box;
}

function textLines(n, inherited) {
  const lines = [];
  let cur = null;
  const baseLs = n.attrs['letter-spacing'];
  const push = (text, attrs) => {
    if (!cur) { cur = { x: num(n.attrs.x), y: num(n.attrs.y), ls: baseLs, runs: [] }; lines.push(cur); }
    cur.runs.push({ text, fontFamily: attrs['font-family'], ls: attrs['letter-spacing'], fill: attrs.fill, fontSize: attrs['font-size'] });
  };
  for (const c of n.children) {
    if (c.tag === '#text') { if (c.text.length && (n.attrs['xml:space'] === 'preserve' || c.text.trim())) push(c.text, {}); continue; }
    if (c.tag !== 'tspan') continue;
    if (c.attrs.x !== undefined || c.attrs.y !== undefined) {
      cur = { x: num(c.attrs.x, cur ? cur.x : 0), y: num(c.attrs.y, cur ? cur.y : 0), ls: c.attrs['letter-spacing'] ?? baseLs, runs: [] };
      lines.push(cur);
    }
    const txt = c.children.map((k) => (k.tag === '#text' ? k.text : k.children.map((z) => z.text || '').join(''))).join('');
    // nested tspans with their own fonts are flattened into runs
    if (c.children.some((k) => k.tag === 'tspan')) {
      for (const k of c.children) {
        if (k.tag === '#text') push(k.text, c.attrs);
        else push(k.children.map((z) => z.text || '').join(''), { ...c.attrs, ...k.attrs });
      }
    } else push(txt, c.attrs);
  }
  return lines.filter((l) => l.runs.some((r) => r.text.length));
}

/**
 * Flatten a master SVG into painted leaves.
 * Each leaf: { kind, tag, id, groups:[{id,cls}], attrs, inherited:{transform[],clip,opacity,filter}, bbox, raw, ... }
 */
function readSVG(src) {
  const svg = parseXML(src);
  const [vx, vy, W, H] = (svg.attrs.viewBox || `0 0 ${svg.attrs.width} ${svg.attrs.height}`).split(/\s+/).map(Number);
  const defs = {};
  const leaves = [];
  let order = 0;

  const collectDefs = (n) => {
    for (const c of n.children) if (c.tag !== '#text' && c.attrs.id) defs[c.attrs.id] = { node: c, raw: serialize(c) };
  };

  function walk(n, ctx) {
    for (const c of n.children) {
      if (c.tag === '#text' || c.tag === 'title' || c.tag === 'desc') continue;
      if (c.tag === 'defs') { collectDefs(c); continue; }
      const a = c.attrs;
      const own = parseTransform(a.transform);
      const next = {
        groups: ctx.groups,
        transforms: ctx.transforms,
        wrappers: ctx.wrappers,
        clip: ctx.clip,
        opacity: ctx.opacity,
        filter: ctx.filter,
      };
      if (c.tag === 'g' || c.tag === 'a') {
        const wrap = {};
        for (const k of ['transform', 'clip-path', 'opacity', 'filter', 'fill', 'stroke', 'style']) if (a[k] !== undefined) wrap[k] = a[k];
        walk(c, {
          groups: ctx.groups.concat([{ id: a.id || null, cls: a.class || null, node: c }]),
          transforms: ctx.transforms.concat(own),
          wrappers: ctx.wrappers.concat(Object.keys(wrap).length ? [wrap] : []),
          clip: a['clip-path'] ? { ref: a['clip-path'], transforms: ctx.transforms.concat(own) } : ctx.clip,
          opacity: (ctx.opacity ?? 1) * num(a.opacity, 1),
          filter: a.filter || ctx.filter,
        });
        continue;
      }
      const leaf = {
        order: order++,
        tag: c.tag,
        id: a.id || null,
        cls: a.class || null,
        attrs: a,
        node: c,
        groups: next.groups,
        transforms: next.transforms.concat(own),
        ownTransform: own,
        groupTransforms: next.transforms,
        wrappers: next.wrappers,
        clip: a['clip-path'] ? { ref: a['clip-path'], transforms: next.transforms.concat(own) } : next.clip,
        opacity: (next.opacity ?? 1) * num(a.opacity, 1),
        groupOpacity: next.opacity ?? 1,
        filter: a.filter || next.filter,
        raw: serialize(c),
      };
      leaf.kind = c.tag === 'text' ? 'text' : c.tag === 'image' ? 'image' : c.tag === 'rect' ? 'rect' : 'shape';
      const b = c.tag === 'text' ? textBBox(c) : elementBBox(c);
      leaf.localBox = b;
      leaf.bbox = applyTransformBBox(b, leaf.transforms);
      if (leaf.kind === 'text') leaf.lines = textLines(c, {});
      leaves.push(leaf);
    }
  }
  walk(svg, { groups: [], transforms: [], wrappers: [], clip: null, opacity: 1, filter: null });
  return { W, H, vx, vy, title: (svg.children.find((n) => n.tag === 'title') || { children: [] }).children.map((t) => t.text).join(''), defs, leaves, svg };
}

module.exports = { readSVG, parseXML, serialize, parseTransform, pathBBox, union, decode, groupBBox };
