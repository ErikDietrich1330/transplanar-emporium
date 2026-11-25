/*
 * Grid page transition (cover, then reveal).
 *
 * Each project listed in TRANSITIONS below has its own transition, used both ways: going from
 * the home page to that project, and from that project back to the home page.
 *   1. Clicking the link draws a grid over the current page and fills its cells one at a time,
 *      from the window's edges inward, until the window is covered.
 *   2. The browser then loads the next page, while the cover stays on screen.
 *   3. The next page starts out covered (drawn before anything else on the page) and reveals
 *      itself by clearing the cells in reverse, center first.
 * The back/forward buttons play the reveal (step 3) when going to or from a listed project.
 * The home page has no transition of its own: arriving from anywhere else, it loads normally.
 * Visitors with "reduce motion" turned on get normal page changes.
 *
 * This file lives in /public, so it is served as-is (not bundled), and is loaded by a plain
 * <script> in BaseLayout.astro's <head>. Loading it there, before the page's content, is what
 * lets an arriving page show the cover from its very first frame.
 */
(function () {
  'use strict';

  // -------------------------------------------------------------------------------------------
  // Settings. One entry per project that gets a transition, keyed by the project's address
  // name (the part after /projects/ in its URL). Each entry is used both to and from that
  // project. Other projects keep normal page changes.
  //   shape        'triangle' or 'square'
  //   lines        how many horizontal grid lines cross the window's height (the grid's density)
  //   coverMs      length of the cover, in milliseconds
  //   revealMs     length of the reveal, in milliseconds
  //   bias         0 = evenly random fill order; higher = the front closes in more evenly
  //   lineWidth    grid line width in pixels (0 for no lines)
  //   lineColor    grid line color
  //   fillColor    cell color, halfway between the center and the edges of the window
  //   hueRange, satRange, lightRange   random variation either side, in degrees / % / %
  //   lightToEdge  how much lighter cells get from center to edge (%), negative for darker
  //   satToCenter  how much more saturated cells get from edge to center (%)
  // -------------------------------------------------------------------------------------------
  const TRANSITIONS = {
    'escape-from-ria': {
      shape: 'triangle',
      lines: 8,
      coverMs: 1200,
      revealMs: 600,
      bias: 0.5,
      lineWidth: 0.5,
      lineColor: '#0b23e0',
      fillColor: '#003b94',
      hueRange: 5,
      satRange: 5,
      lightRange: 5,
      lightToEdge: 30,
      satToCenter: 100,
    },
  };

  const LINE_SHARE = 0.12;      // share of each half spent fading the lines in (cover) or out (reveal)
  const HOME_PATHS = ['/'];       // the home page's address(es): leaving a project for these plays its cover
  const NOTE_KEY = 'gridTransition';
  const LAST_KEY = 'gridTransitionLast';
  const NOTE_MAX_AGE_MS = 15000; // ignore a note left by a cover that didn't lead here soon after
  const MAX_WAIT_MS = 2500;      // longest the cover waits for the next page to finish loading
  const SETTLE_FRAMES = 4;       // smooth frames in a row needed before the reveal starts
  const SMOOTH_FRAME_MS = 25;    // a frame quicker than this counts as smooth (60 fps is ~17 ms)
  const SETTLE_MAX_MS = 800;     // longest to wait for smooth frames after loading
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const SVGNS = 'http://www.w3.org/2000/svg';
  const slugOf = (path) => { const m = /^\/projects\/([^/]+)\/?$/.exec(path); return m ? m[1] : null; };

  // -------------------------------------------------------------------------------------------
  // Grid shapes. Each returns cells covering the window, with a lattice corner exactly at the
  // window's center, so the cells around the center form a neat cluster (a hexagon of 6
  // triangles, or 4 squares) that fills last.
  // -------------------------------------------------------------------------------------------
  const GRIDS = {
    triangle(W, H, lines) {
      const cx = W / 2, cy = H / 2, h = H / (lines + 1), s = (2 * h) / Math.sqrt(3);
      const P = (a, b) => [cx + a * s + (b * s) / 2, cy + b * h];
      const bMax = Math.ceil(H / h / 2) + 2, aMax = Math.ceil(W / s) + bMax + 2, out = [];
      for (let b = -bMax; b <= bMax; b++) for (let a = -aMax; a <= aMax; a++) {
        out.push([P(a, b), P(a + 1, b), P(a, b + 1)]);
        out.push([P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)]);
      }
      return out;
    },
    square(W, H, lines) {
      const cx = W / 2, cy = H / 2, s = H / (lines + 1);
      const P = (a, b) => [cx + a * s, cy + b * s];
      const bMax = Math.ceil(H / s / 2) + 1, aMax = Math.ceil(W / s / 2) + 1, out = [];
      for (let b = -bMax; b < bMax; b++) for (let a = -aMax; a < aMax; a++)
        out.push([P(a, b), P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)]);
      return out;
    },
  };

  // Area of a polygon (shoelace formula).
  function area(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; }
    return Math.abs(s) / 2;
  }
  // Clip a polygon to the window rectangle (Sutherland–Hodgman), to find what shows on screen.
  function clipToRect(pts, W, H) {
    const sides = [
      [(p) => p[0] >= 0, (a, b) => { const t = (0 - a[0]) / (b[0] - a[0]); return [0, a[1] + t * (b[1] - a[1])]; }],
      [(p) => p[0] <= W, (a, b) => { const t = (W - a[0]) / (b[0] - a[0]); return [W, a[1] + t * (b[1] - a[1])]; }],
      [(p) => p[1] >= 0, (a, b) => { const t = (0 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), 0]; }],
      [(p) => p[1] <= H, (a, b) => { const t = (H - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), H]; }],
    ];
    let out = pts;
    for (const [inside, cut] of sides) {
      const inp = out; out = [];
      for (let i = 0; i < inp.length; i++) {
        const a = inp[i], b = inp[(i + 1) % inp.length];
        if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); }
        else if (inside(a)) out.push(cut(a, b));
      }
      if (!out.length) break;
    }
    return out;
  }

  // Build the grid for this window: keep the cells that show, and note for each its neighbours
  // (cells sharing a side), whether it touches the window's edge, its distance from the center,
  // and whether it is in the center cluster. Also collects each side once, for drawing lines.
  function buildGrid(cfg, W, H) {
    const cx = W / 2, cy = H / 2, key = (p) => Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10);
    const cells = [];
    for (const pts of GRIDS[cfg.shape](W, H, cfg.lines)) {
      const clipped = clipToRect(pts, W, H);
      if (clipped.length < 3 || area(clipped) < 1) continue;
      const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      cells.push({
        pts,
        edge: area(clipped) < area(pts) - 0.5 || pts.some(([x, y]) => x <= 0.5 || y <= 0.5 || x >= W - 0.5 || y >= H - 0.5),
        dist: Math.hypot(mx - cx, my - cy),
        center: pts.some(([x, y]) => Math.hypot(x - cx, y - cy) < 0.5),
        nb: [],
      });
    }
    const seen = new Map(), sides = new Map();
    cells.forEach((c, i) => c.pts.forEach((p, k) => {
      const q = c.pts[(k + 1) % c.pts.length], sk = [key(p), key(q)].sort().join('|');
      if (seen.has(sk)) { const j = seen.get(sk); cells[i].nb.push(j); cells[j].nb.push(i); } else seen.set(sk, i);
      if (!sides.has(sk)) sides.set(sk, [p, q]);
    }));
    return { cells, sides: [...sides.values()] };
  }

  // Fill order: random, but only ever a cell next to the window's edge or to an already-filled
  // cell, never one whose filling would split the unfilled area in two (so no holes appear),
  // and the center cluster last. `bias` favours cells far from the center.
  function fillOrder(grid, bias, rand) {
    const { cells } = grid, n = cells.length, filled = new Uint8Array(n), remaining = new Set(cells.keys()), order = [];
    const maxD = Math.max(...cells.map((c) => c.dist)) || 1;
    const staysConnected = (skip) => {
      const left = remaining.size - 1; if (left <= 0) return true;
      let start = -1; for (const i of remaining) if (i !== skip && (start < 0 || cells[i].center)) start = i;
      const seenSet = new Set([start]), stack = [start];
      while (stack.length) for (const j of cells[stack.pop()].nb) if (j !== skip && remaining.has(j) && !seenSet.has(j)) { seenSet.add(j); stack.push(j); }
      return seenSet.size === left;
    };
    while (remaining.size) {
      const onlyCenter = [...remaining].every((i) => cells[i].center);
      let cand = [...remaining].filter((i) => (onlyCenter || !cells[i].center) && (cells[i].edge || cells[i].nb.some((j) => filled[j])));
      if (!cand.length) cand = [...remaining];
      let pick = -1;
      while (cand.length) {
        const w = cand.map((i) => Math.pow(cells[i].dist / maxD, bias) + 1e-6), tot = w.reduce((a, b) => a + b, 0);
        let r = rand() * tot, k = 0; while (k < w.length - 1 && (r -= w[k]) > 0) k++;
        if (staysConnected(cand[k])) { pick = cand[k]; break; }
        cand.splice(k, 1);
      }
      if (pick < 0) pick = [...remaining][0];
      remaining.delete(pick); filled[pick] = 1; order.push(pick);
    }
    return order;
  }

  // Seeded random numbers: the same seed gives the same sequence, so the arriving page can
  // recreate exactly the colors and order the leaving page used.
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // '#rrggbb' -> [hue 0-360, saturation 0-100, lightness 0-100]
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, s * 100, l * 100];
  }
  // A color per cell: random variation around fillColor, plus the center-to-edge gradients.
  function cellColors(cells, cfg, rand) {
    const [h, s, l] = hexToHsl(cfg.fillColor), maxD = Math.max(...cells.map((c) => c.dist)) || 1;
    const vary = (base, range, lo, hi) => Math.min(hi, Math.max(lo, base + (rand() * 2 - 1) * range));
    return cells.map((c) => {
      const out = c.dist / maxD - 0.5;   // -0.5 at the center, +0.5 at the farthest edge
      const hue = vary(h, cfg.hueRange, -720, 720);
      const sat = vary(s - cfg.satToCenter * out, cfg.satRange, 0, 100);
      const lig = vary(l + cfg.lightToEdge * out, cfg.lightRange, 0, 100);
      return `hsl(${hue.toFixed(1)} ${sat.toFixed(1)}% ${lig.toFixed(1)}%)`;
    });
  }

  // -------------------------------------------------------------------------------------------
  // The overlay: one full-window <svg> above everything, with a polygon per cell (hidden until
  // filled) and the grid lines on top.
  // -------------------------------------------------------------------------------------------
  let overlay = null, raf = 0;

  function draw(cfg, seed) {
    const W = window.innerWidth, H = window.innerHeight;
    const grid = buildGrid(cfg, W, H), rand = mulberry32(seed);
    const colors = cellColors(grid.cells, cfg, rand);
    if (!overlay) {
      overlay = document.createElementNS(SVGNS, 'svg');
      overlay.setAttribute('aria-hidden', 'true');
      // Every size and position setting is fixed here, so no style on the site (such as
      // "svg { max-width: 100% }") can resize the overlay. Without this, a page with a
      // scrollbar could squeeze it to the width beside the scrollbar, and the grid would
      // jump slightly when one page hands over to the next.
      overlay.style.cssText = 'position:fixed;top:0;left:0;margin:0;padding:0;border:0;'
        + 'min-width:0;min-height:0;max-width:none;max-height:none;transform:none;'
        + 'z-index:2147483000;pointer-events:none;display:block';
      overlay.setAttribute('preserveAspectRatio', 'none');
      document.documentElement.appendChild(overlay);   // <html> exists even before <body> does
    }
    overlay.style.visibility = 'visible';
    overlay.style.width = W + 'px';            // the window's full size, in pixels, on every page
    overlay.style.height = H + 'px';
    overlay.setAttribute('viewBox', `0 0 ${W} ${H}`);
    overlay.replaceChildren();
    const fills = document.createElementNS(SVGNS, 'g');
    const polys = grid.cells.map((c, i) => {
      const p = document.createElementNS(SVGNS, 'polygon');
      p.setAttribute('points', c.pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' '));
      p.setAttribute('fill', colors[i]);
      p.setAttribute('stroke', colors[i]);    // a thin stroke in the same color hides hairline seams
      p.setAttribute('stroke-width', '1');
      p.style.visibility = 'hidden';
      fills.appendChild(p);
      return p;
    });
    const lines = document.createElementNS(SVGNS, 'path');
    lines.setAttribute('d', grid.sides.map(([a, b]) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`).join(''));
    lines.setAttribute('fill', 'none');
    lines.setAttribute('stroke', cfg.lineColor);
    lines.setAttribute('stroke-width', cfg.lineWidth);
    lines.setAttribute('stroke-linejoin', 'round');
    overlay.append(fills, lines);
    return { polys, lines, order: fillOrder(grid, cfg.bias, rand) };
  }

  function animate(ms, step, done) {
    cancelAnimationFrame(raf);
    const t0 = performance.now();
    const frame = (now) => { const t = Math.min(1, (now - t0) / ms); step(t); if (t < 1) raf = requestAnimationFrame(frame); else if (done) done(); };
    raf = requestAnimationFrame(frame);
  }

  function hide() { cancelAnimationFrame(raf); if (overlay) { overlay.style.visibility = 'hidden'; overlay.style.pointerEvents = 'none'; } }

  // Lines fade in, then cells fill one at a time; `done` runs once the window is covered.
  function cover(cfg, seed, done) {
    const { polys, lines, order } = draw(cfg, seed), n = order.length;
    overlay.style.pointerEvents = 'auto';      // block clicks while covering
    lines.style.opacity = '0';
    let shown = 0;
    animate(cfg.coverMs, (t) => {
      lines.style.opacity = String(Math.min(1, t / LINE_SHARE));
      const want = Math.ceil(Math.max(0, (t - LINE_SHARE) / (1 - LINE_SHARE)) * n);
      while (shown < want) polys[order[shown++]].style.visibility = 'visible';
    }, done);
  }

  // Fully covered straight away (used by the arriving page). Returns what reveal() needs.
  function coverNow(cfg, seed) {
    const d = draw(cfg, seed);
    d.polys.forEach((p) => { p.style.visibility = 'visible'; });
    d.lines.style.opacity = '1';
    return d;
  }

  // Cells clear in reverse fill order (center first), then the lines fade.
  function reveal(cfg, d) {
    overlay.style.pointerEvents = 'none';
    const order = d.order.slice().reverse(), n = order.length;
    let cleared = 0;
    animate(cfg.revealMs, (t) => {
      const want = Math.ceil(Math.min(1, t / (1 - LINE_SHARE)) * n);
      while (cleared < want) d.polys[order[cleared++]].style.visibility = 'hidden';
      d.lines.style.opacity = String(1 - Math.max(0, (t - (1 - LINE_SHARE)) / LINE_SHARE));
    }, hide);
  }

  // -------------------------------------------------------------------------------------------
  // Arriving. A page starts covered and reveals itself once loaded when:
  //   - it was reached through a cover (a fresh note left by the page before, naming this page
  //     and the project whose transition was used), or
  //   - it was reached by the back/forward buttons and either it is a listed project page
  //     (its own transition) or the page just left was one (that project's transition).
  // -------------------------------------------------------------------------------------------
  function readStored(key) {
    try {
      const v = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (v && Date.now() - v.time < NOTE_MAX_AGE_MS) return v;
    } catch (e) { /* storage unavailable: treat as nothing stored */ }
    return null;
  }
  function writeStored(key, v) {
    try { sessionStorage.setItem(key, JSON.stringify({ ...v, time: Date.now() })); } catch (e) { /* no storage: normal page changes */ }
  }
  // Once the page has loaded, wait for it to settle before revealing: a page with heavy
  // start-up work (like the home page's background) can hold up the first several frames,
  // which would make the reveal jump. "Settled" means SETTLE_FRAMES smooth frames in a row,
  // or SETTLE_MAX_MS after loading, whichever comes first.
  function whenSettled(go) {
    const t0 = performance.now();
    let last = t0, smooth = 0;
    const frame = (now) => {
      smooth = now - last < SMOOTH_FRAME_MS ? smooth + 1 : 0;
      last = now;
      if (smooth >= SETTLE_FRAMES || now - t0 > SETTLE_MAX_MS) go(); else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  function arrive(cfg, seed) {
    const d = coverNow(cfg, seed);
    let started = false;
    const go = () => { if (!started) { started = true; reveal(cfg, d); } };
    const settle = () => whenSettled(go);
    if (document.readyState === 'complete') settle();
    else { window.addEventListener('load', settle, { once: true }); setTimeout(go, MAX_WAIT_MS); }
  }
  const randomSeed = () => (Math.random() * 2 ** 32) >>> 0;
  const samePage = (a, b) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

  // For back/forward: whose transition to use, if any. This page's own if it is a listed
  // project; otherwise the project page just left, if it was one.
  function backForwardCfg() {
    if (hereCfg) return hereCfg;
    const last = readStored(LAST_KEY);
    return last && last.slug ? TRANSITIONS[last.slug] : null;
  }

  const hereSlug = slugOf(location.pathname), hereCfg = (hereSlug && TRANSITIONS[hereSlug]) || null;
  if (!reduceMotion.matches) {
    const note = readStored(NOTE_KEY);
    try { sessionStorage.removeItem(NOTE_KEY); } catch (e) { /* nothing to remove */ }
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (note && samePage(note.to, location.pathname) && TRANSITIONS[note.slug]) arrive(TRANSITIONS[note.slug], note.seed);
    else if (nav && nav.type === 'back_forward' && backForwardCfg()) arrive(backForwardCfg(), randomSeed());
  }

  // Pages restored from the browser's back/forward cache don't reload, so handle them here
  // the same way; a page with no transition to play just clears any cover left on it.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    const cfg = !reduceMotion.matches && backForwardCfg();
    if (cfg) arrive(cfg, randomSeed()); else hide();
  });

  // Every page notes, as it is left, whether it was a listed project page (read by
  // backForwardCfg on the next page).
  window.addEventListener('pagehide', () => writeStored(LAST_KEY, { slug: hereCfg ? hereSlug : null }));

  // -------------------------------------------------------------------------------------------
  // Leaving. A click plays a cover when it goes:
  //   - to a listed project page (that project's transition), or
  //   - from a listed project page to the home page (this project's transition).
  // (A plain left click only: new-tab and modified clicks behave normally.)
  // -------------------------------------------------------------------------------------------
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target instanceof Element && e.target.closest('a[href]');
    if (!link || link.target && link.target !== '_self') return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || reduceMotion.matches) return;
    if (samePage(url.pathname, location.pathname)) return;
    const toSlug = slugOf(url.pathname);
    const slug = toSlug && TRANSITIONS[toSlug] ? toSlug
      : hereCfg && HOME_PATHS.some((h) => samePage(h, url.pathname)) ? hereSlug
      : null;
    if (!slug) return;
    e.preventDefault();
    const seed = randomSeed();
    writeStored(NOTE_KEY, { slug, to: url.pathname, seed });
    // Start fetching the next page now, so it's ready by the time the cover finishes.
    const pre = document.createElement('link'); pre.rel = 'prefetch'; pre.href = url.href; document.head.appendChild(pre);
    cover(TRANSITIONS[slug], seed, () => { location.href = url.href; });
  });
})();