#!/usr/bin/env node
'use strict';
/*
 * Web copies of the portfolio films (the source files are never modified).
 *   node tools/videos.js [--force] [--ffmpeg <path>] [--only name,name]
 * Reads "videos" from tools/site.json and writes assets/media/<name>-<width>.mp4 (+ .webm when kept).
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.json'), 'utf8'));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const FFMPEG_CANDIDATES = [
  opt('--ffmpeg'),
  process.env.FFMPEG,
  path.resolve(ROOT, '../../Pagurai 2026-Github/Pagurai-websiteV2-2026/node_modules/ffmpeg-static/ffmpeg.exe'),
  'ffmpeg',
].filter(Boolean);
function findFfmpeg() {
  for (const c of FFMPEG_CANDIDATES) {
    const r = spawnSync(c, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
    if (r.status === 0 && /libx264/.test(r.stdout)) return c;
  }
  throw new Error('ffmpeg with libx264 not found: pass --ffmpeg <path> or set FFMPEG');
}

const SRC = path.resolve(__dirname, cfg.videoSources);
const OUT = path.join(ROOT, 'assets', 'media');
fs.mkdirSync(OUT, { recursive: true });
const only = opt('--only') ? opt('--only').split(',') : null;
const force = flag('--force');

function run(ff, args) {
  console.log('  ffmpeg ' + args.filter((a) => !/^-(hide_banner|y)$/.test(a)).join(' ').slice(0, 220));
  const r = spawnSync(ff, ['-hide_banner', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error('ffmpeg failed:\n' + String(r.stderr).slice(-2000));
}

const X264 = (crf, maxrate) => [
  '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-maxrate', maxrate, '-bufsize', String(parseInt(maxrate) * 2) + 'k',
  '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
  '-movflags', '+faststart',
];

function main() {
  const ff = findFfmpeg();
  console.log('ffmpeg:', ff);
  for (const [name, v] of Object.entries(cfg.videos)) {
    if (only && !only.includes(name)) continue;
    const src = path.join(SRC, v.source);
    if (!fs.existsSync(src)) throw new Error('missing source ' + src);
    console.log(`\n[${name}] ${v.source}`);
    if (v.copy) {
      const out = path.join(OUT, `${name}.mp4`);
      if (force || !fs.existsSync(out)) run(ff, ['-i', src, '-map', '0', '-c', 'copy', '-movflags', '+faststart', out]);
      continue;
    }
    if (v.keepWebm) {
      const out = path.join(OUT, `${name}.webm`);
      if (force || !fs.existsSync(out)) fs.copyFileSync(src, out);
    }
    const todo = (v.renditions || []).filter((r) => force || !fs.existsSync(path.join(OUT, `${name}-${r.w}.mp4`)));
    if (!todo.length) { console.log('  up to date'); continue; }
    const inArgs = v.start !== undefined ? ['-ss', String(v.start), '-t', String(v.duration), '-i', src] : ['-i', src];
    const fade = v.fade ? `,fade=t=in:st=0:d=0.5,fade=t=out:st=${(v.duration - 0.8).toFixed(3)}:d=0.8` : '';
    const afade = v.fade ? `afade=t=in:st=0:d=0.5,afade=t=out:st=${(v.duration - 0.8).toFixed(3)}:d=0.8` : null;
    // one decode, every rendition
    const split = todo.length > 1 ? `[0:v]split=${todo.length}${todo.map((_, i) => `[s${i}]`).join('')};` : '';
    const chains = todo.map((r, i) => `${todo.length > 1 ? `[s${i}]` : '[0:v]'}scale=${r.w}:${r.h}:flags=lanczos,setsar=1${fade},format=yuv420p[v${i}]`).join(';');
    const args = [...inArgs, '-filter_complex', split + chains];
    todo.forEach((r, i) => {
      args.push('-map', `[v${i}]`, '-map', '0:a?');
      args.push(...X264(r.crf, r.maxrate), '-g', '60');
      if (afade) args.push('-af', afade);
      args.push('-c:a', 'aac', '-b:a', r.w >= 1400 ? '160k' : '128k', '-ac', '2', path.join(OUT, `${name}-${r.w}.mp4`));
    });
    run(ff, args);
  }
  for (const f of fs.readdirSync(OUT)) console.log(`  ${f}  ${(fs.statSync(path.join(OUT, f)).size / 1048576).toFixed(1)} MB`);
}
main();
