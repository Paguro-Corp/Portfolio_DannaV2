/*
 * Danna — AI Creator Portfolio · behaviour
 * navigation (tone follows the section beneath it), scroll reveals, light parallax and the films.
 * Vanilla JavaScript, no dependencies.
 */
(() => {
  'use strict';
  window.__dpReady = true;
  const doc = document.documentElement;
  const cfg = window.SITE_CONFIG || {};
  const anim = doc.classList.contains('anim');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------------------------------------------------- Upwork link */
  const upwork = String(cfg.upworkUrl || '').trim();
  const upworkOK = /^https:\/\//i.test(upwork);
  $$('[data-upwork]').forEach((a) => {
    if (upworkOK) {
      a.href = upwork;
      a.target = '_blank';
      a.rel = 'noopener';
      a.removeAttribute('aria-disabled');
    } else {
      a.addEventListener('click', (e) => e.preventDefault());
    }
  });
  if (!upworkOK && $$('[data-upwork]').length) console.info('[portfolio] Set upworkUrl in site.config.js to activate the Upwork links.');

  /* ----------------------------------------------------------- navigation */
  const nav = document.querySelector('.nav');
  const toggle = nav.querySelector('.nav-toggle');
  const menu = nav.querySelector('.nav-menu');
  const navLinks = $$('a', menu);
  const sections = $$('main > section');

  function setMenu(open) {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
    if (open) navLinks[0].focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a') && nav.classList.contains('is-open')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); toggle.focus(); }
  });
  matchMedia('(min-width: 1080px)').addEventListener('change', () => setMenu(false));

  // In-page links: the browser scrolls there; if typefaces or images that arrived during the
  // scroll moved the target, settle exactly on it once the scroll ends.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    const id = a && a.getAttribute('href').slice(1);
    const target = id && document.getElementById(id);
    if (!target || e.defaultPrevented) return;
    let done = false;
    const settle = () => {
      if (done) return;
      done = true;
      const off = target.getBoundingClientRect().top;
      if (Math.abs(off) > 2) scrollBy({ top: off, behavior: 'instant' });
    };
    // the reader taking over the scroll cancels the correction
    const cancel = () => { done = true; };
    ['wheel', 'touchstart', 'keydown'].forEach((t) => addEventListener(t, cancel, { once: true, passive: true }));
    if ('onscrollend' in window) addEventListener('scrollend', settle, { once: true });
    setTimeout(settle, 2500);
  });

  // Opening an address with a section in it (…/#contact): the browser jumps there before the
  // typefaces arrive, and on phones the text above then re-flows. Land on the section again once
  // everything has loaded, unless the reader has started scrolling.
  const landing = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (landing) {
    let moved = false;
    const stop = () => { moved = true; };
    ['wheel', 'touchstart', 'keydown'].forEach((t) => addEventListener(t, stop, { once: true, passive: true }));
    const land = () => {
      if (moved) return;
      const off = landing.getBoundingClientRect().top;
      if (Math.abs(off) > 2) scrollBy({ top: off, behavior: 'instant' });
    };
    const ready = () => document.fonts.ready.then(() => requestAnimationFrame(land));
    if (document.readyState === 'complete') ready(); else addEventListener('load', ready, { once: true });
  }

  // every element that declares the tone of what lies beneath the bar
  const toned = $$('main [data-tone]');
  const targets = navLinks.map((a) => document.getElementById(a.getAttribute('href').slice(1)));
  function updateNav() {
    nav.classList.toggle('is-compact', scrollY > 8);
    const probe = Math.min(nav.offsetHeight, 70) / 2;
    let cur = null;
    for (const el of toned) {
      const r = el.getBoundingClientRect();
      if (r.height && r.top <= probe && r.bottom > probe) cur = el;
    }
    if (cur) {
      nav.dataset.tone = cur.dataset.tone;
      nav.style.setProperty('--nav-bg', cur.dataset.bg || '#1c1c1c');
    }
    // current chapter in the menu
    const line = innerHeight * 0.35;
    let idx = -1;
    sections.forEach((s, i) => { if (s.getBoundingClientRect().top <= line) idx = i; });
    let active = -1;
    targets.forEach((t, i) => { if (t && sections.indexOf(t) <= idx) active = i; });
    navLinks.forEach((a, i) => { if (i === active) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }

  /* -------------------------------------------------------------- reveals */
  let reveal = () => {};
  if (anim) {
    $$('[data-a]').forEach((b) => { Array.from(b.children).forEach((c, i) => c.style.setProperty('--k', i)); });
    $$('svg[data-draw]').forEach((svg) => {
      $$('path, line, polyline, polygon, circle, ellipse, rect', svg).forEach((s) => {
        const cs = getComputedStyle(s);
        if (cs.stroke && cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0) {
          s.setAttribute('pathLength', '1');
          s.classList.add('dr');
          if (cs.fill && cs.fill !== 'none') s.classList.add('df');
        }
      });
    });
    // Reveals are decided from each block's box, not an IntersectionObserver: a block waiting
    // behind a clip-path mask counts as invisible to the observer and would never be revealed.
    let pending = $$('[data-a]');
    reveal = () => {
      if (!pending.length) return;
      const vh = innerHeight;
      const hit = [];
      pending = pending.filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.width + r.height > 0 && r.top < vh * 0.92 && r.bottom > vh * 0.04) { hit.push(e); return false; }
        return true;
      });
      hit.forEach((e) => e.classList.add('is-in'));
    };
  }

  /* ------------------------------------------------------------- parallax */
  const pars = anim ? $$('[data-par]') : [];
  function parallax() {
    const vh = innerHeight;
    const k = innerWidth < 1080 ? 0.5 : 1;
    for (const el of pars) {
      const r = el.getBoundingClientRect();
      const top = r.top - (el._ty || 0);
      if (top > vh + 200 || top + r.height < -200) continue;
      const p = (top + r.height / 2 - vh / 2) / vh;
      const next = -p * parseFloat(el.dataset.par) * vh * k;
      el._ty = next;
      el.style.translate = `0 ${next.toFixed(1)}px`;
    }
  }

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; updateNav(); parallax(); reveal(); });
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  addEventListener('load', onScroll);
  updateNav();
  parallax();
  requestAnimationFrame(reveal);

  /* ---------------------------------------------------------------- films */
  const films = $$('[data-film]');
  const autoOK = !reduce && !saveData;
  const vis = new Map();

  function pauseOthers(f) {
    films.forEach((o) => { if (o !== f) { const v = o.querySelector('video'); if (!v.paused) v.pause(); } });
  }
  function autoPlay(f) {
    const v = f.querySelector('video');
    v.muted = true;
    const p = v.play();
    if (p && p.catch) p.catch(() => { f.classList.add('needs-tap'); });
  }
  function userPlay(f, sound) {
    const v = f.querySelector('video');
    delete f.dataset.userPaused;
    if (sound) v.muted = false;
    const p = v.play();
    if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(() => {}); });
  }
  function fullscreen(f, v) {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    if (v.requestFullscreen) v.requestFullscreen().catch(() => {});
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
    else if (f.requestFullscreen) f.requestFullscreen();
  }

  films.forEach((f) => {
    const v = f.querySelector('video');
    const play = f.querySelector('.vc-play');
    const snd = f.querySelector('.vc-sound');
    const full = f.querySelector('.vc-full');
    const bar = f.querySelector('.vc-bar');
    const pm = f.querySelector('.pm');
    f.classList.add('is-paused');
    v.addEventListener('play', () => {
      f.classList.remove('is-paused');
      f.classList.add('has-played');
      play.setAttribute('aria-label', 'Pause');
      pauseOthers(f);
    });
    v.addEventListener('pause', () => { f.classList.add('is-paused'); play.setAttribute('aria-label', 'Play'); });
    v.addEventListener('timeupdate', () => { if (v.duration) bar.style.setProperty('--p', `${(v.currentTime / v.duration) * 100}%`); });
    v.addEventListener('volumechange', () => {
      f.classList.toggle('is-sound', !v.muted);
      snd.setAttribute('aria-pressed', String(!v.muted));
    });
    play.addEventListener('click', () => {
      if (v.paused) userPlay(f, false);
      else { f.dataset.userPaused = '1'; v.pause(); }
    });
    snd.addEventListener('click', () => {
      v.muted = !v.muted;
      if (!v.muted && v.paused) userPlay(f, true);
    });
    full.addEventListener('click', () => fullscreen(f, v));
    if (pm) pm.addEventListener('click', () => userPlay(f, true));
    v.addEventListener('click', () => {
      f.classList.add('is-tapped');
      if (v.paused) userPlay(f, false);
      else { f.dataset.userPaused = '1'; v.pause(); }
    });
  });

  // one film at a time: the most visible plays (muted), anything leaving the view pauses
  function evaluate() {
    let best = null; let bestV = 0;
    films.forEach((f) => {
      const v = f.querySelector('video');
      const seen = vis.get(f) || 0;
      if (seen < 0.2 && !v.paused) v.pause();
      if (seen >= 0.6 && seen > bestV && !f.dataset.userPaused) { best = f; bestV = seen; }
    });
    if (!autoOK || !best) return;
    const v = best.querySelector('video');
    if (v.paused && !document.hidden) autoPlay(best);
  }
  if (films.length) {
    const vio = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        // large films count as seen once they fill most of the screen
        const byScreen = e.intersectionRect.height / Math.max(1, innerHeight);
        vis.set(e.target, Math.max(e.intersectionRatio, Math.min(1, byScreen * 1.25)));
      });
      evaluate();
    }, { threshold: [0, 0.1, 0.2, 0.4, 0.6, 0.8, 1] });
    films.forEach((f) => vio.observe(f));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) films.forEach((f) => { const v = f.querySelector('video'); if (!v.paused) v.pause(); });
      else evaluate();
    });
  }
})();
