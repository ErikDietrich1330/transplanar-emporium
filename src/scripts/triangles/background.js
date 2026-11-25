// Triangle background: draws the grid and sets up the whole one-way animation once.
// Used by TriangleBackground.astro, which passes in the settings (see its comments).
//
// Every fade is set up at the start with its own delay (CSS transitions for the triangles and
// the cover, one Web Animation per coast line segment), so nothing runs frame by frame.
//
// The grid, fill order and water color functions are copies of those in
// public/scripts/grid-transition.js (that file is served as-is, so the two can't share code).
// The only grid difference: here it is turned 90 degrees, so its lines run up and down.

const SVGNS = 'http://www.w3.org/2000/svg';

// ---- Grid ----------------------------------------------------------------------------------
// Triangles covering the window, with a lattice corner exactly at the window's center, so the
// six triangles around it form the center hexagon, which turns last. `lines` counts lines
// across the window's longer side.
function triangleCells(W, H, lines) {
  const cx = W / 2, cy = H / 2, h = Math.max(W, H) / (lines + 1), s = (2 * h) / Math.sqrt(3);
  const P = (a, b) => [cx + b * h, cy + a * s + (b * s) / 2];
  const bMax = Math.ceil(W / h / 2) + 2, aMax = Math.ceil(H / s) + bMax + 2, out = [];
  for (let b = -bMax; b <= bMax; b++) for (let a = -aMax; a <= aMax; a++) {
    out.push([P(a, b), P(a + 1, b), P(a, b + 1)]);
    out.push([P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)]);
  }
  return out;
}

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

// Keep the triangles that show in the window, and note for each its neighbours, whether it
// touches the window's edge, its distance from the center, and whether it is in the center
// hexagon. Also lists every side once (grid lines) and every shared side (coast line).
function buildGrid(W, H, lines) {
  const cx = W / 2, cy = H / 2, key = (p) => Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10);
  const cells = [];
  for (const pts of triangleCells(W, H, lines)) {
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
  const seen = new Map(), sides = new Map(), shared = [];
  cells.forEach((c, i) => c.pts.forEach((p, k) => {
    const q = c.pts[(k + 1) % c.pts.length], sk = [key(p), key(q)].sort().join('|');
    if (seen.has(sk)) { const j = seen.get(sk); cells[i].nb.push(j); cells[j].nb.push(i); shared.push([j, i, p, q]); } else seen.set(sk, i);
    if (!sides.has(sk)) sides.set(sk, [p, q]);
  }));
  return { cells, sides: [...sides.values()], shared };
}

// Turning order: random, but only ever a triangle next to the window's edge or to one that has
// already turned, never one whose turning would leave land cut off (so no lakes appear), and
// the center hexagon last. `bias` favours triangles far from the center.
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

// Seeded random numbers: the same seed gives the same sequence, so a resize can rebuild the
// same layout of Colors and turning order.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Colors -------------------------------------------------------------------------------
// Any CSS color (a theme variable's value: #hex, rgb(), hsl(), a name) -> [hue, sat %, light %].
// A canvas turns whatever format it is into #rrggbb or rgba(...), which is easy to read.
function cssToHsl(css) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillStyle = css;
  const v = ctx.fillStyle;
  let r, g, b;
  if (v[0] === '#') { const n = parseInt(v.slice(1), 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
  else [r, g, b] = v.match(/[\d.]+/g).map(Number);
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, s * 100, l * 100];
}

// A water color per triangle: random variation around --water, plus the center-to-edge
// gradients (lighter toward the edges, more saturated toward the center).
function waterColors(cells, water, o, rand) {
  const [h, s, l] = water, maxD = Math.max(...cells.map((c) => c.dist)) || 1;
  const vary = (base, range, lo, hi) => Math.min(hi, Math.max(lo, base + (rand() * 2 - 1) * range));
  return cells.map((c) => {
    const out = c.dist / maxD - 0.5;   // -0.5 at the center, +0.5 at the farthest edge
    const hue = vary(h, o.hueRange, -720, 720);
    const sat = vary(s - o.satToCenter * out, o.satRange, 0, 100);
    const lig = vary(l + o.lightToEdge * out, o.lightRange, 0, 100);
    return `hsl(${hue.toFixed(1)} ${sat.toFixed(1)}% ${lig.toFixed(1)}%)`;
  });
}

// A land color per triangle, no two neighbours alike. Each triangle has at most three
// neighbours, so with six Colors there is always one free.
function landColors(cells, names, rand) {
  const pick = new Array(cells.length).fill(-1), visit = [...cells.keys()];
  for (let i = visit.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [visit[i], visit[j]] = [visit[j], visit[i]]; }
  for (const i of visit) {
    const taken = new Set(cells[i].nb.map((j) => pick[j]));
    const free = names.map((_, k) => k).filter((k) => !taken.has(k));
    pick[i] = free.length ? free[Math.floor(rand() * free.length)] : Math.floor(rand() * names.length);
  }
  return pick.map((k) => names[k]);
}

// ---- The background ------------------------------------------------------------------------
export function initTriangleBackground(svg, o) {
  const seed = (Math.random() * 2 ** 32) >>> 0;
  const t0 = performance.now();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function draw() {
    const W = window.innerWidth, H = window.innerHeight;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.style.width = W + 'px';
    svg.style.height = H + 'px';

    const waterCss = getComputedStyle(svg).getPropertyValue('--water').trim();
    if (!waterCss) console.warn('TriangleBackground: the theme sets no --water color.');
    const grid = buildGrid(W, H, o.lines), rand = mulberry32(seed), n = grid.cells.length;
    const water = waterColors(grid.cells, cssToHsl(waterCss || '#003b94'), o, rand);
    const order = fillOrder(grid, o.bias, rand);
    const land = landColors(grid.cells, o.landColors, rand);
    const rank = new Array(n); order.forEach((cell, k) => { rank[cell] = k; });

    // Timeline, in milliseconds from page load: triangle k (in turning order) starts turning
    // at hold + k x step, the last finishes at lastEnd, then the cover fades in.
    const step = Math.max(0, o.fadeMs + o.gapMs);
    const turnAt = (i) => o.holdMs + rank[i] * step;
    const lastEnd = o.holdMs + (n - 1) * step + o.fadeMs, total = lastEnd + o.coverMs;
    // Reduced motion: skip straight to the end. Otherwise carry on from the time so far (so a
    // rebuild after a resize picks up where it was).
    const now = reduceMotion ? total : performance.now() - t0;

    const landG = document.createElementNS(SVGNS, 'g'), waterG = document.createElementNS(SVGNS, 'g');
    const fades = [];
    grid.cells.forEach((c, i) => {
      const points = c.pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
      // Land, filled with the theme variable (set as a style: attributes can't use var()).
      // A thin stroke in the same color hides hairline seams between triangles.
      const a = document.createElementNS(SVGNS, 'polygon');
      a.setAttribute('points', points); a.setAttribute('stroke-width', '0.75');
      a.style.fill = a.style.stroke = `var(${land[i]})`;
      landG.appendChild(a);
      // Water, on top of the land, fading in over it.
      const b = document.createElementNS(SVGNS, 'polygon');
      b.setAttribute('points', points); b.setAttribute('stroke-width', '0.75');
      b.setAttribute('fill', water[i]); b.setAttribute('stroke', water[i]);
      b.style.opacity = '0';
      waterG.appendChild(b);
      fades.push([b, o.fadeMs, turnAt(i)]);
    });

    // Grid lines.
    const lines = document.createElementNS(SVGNS, 'path');
    lines.setAttribute('d', grid.sides.map(([p, q]) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(''));
    lines.setAttribute('fill', 'none'); lines.setAttribute('stroke-width', o.lineWidth); lines.setAttribute('stroke-linejoin', 'round');
    lines.style.stroke = 'var(--dividers)';
    if (!(o.lineWidth > 0)) lines.style.display = 'none';

    // Coast: one segment per shared side, showing while exactly one of its two triangles has
    // turned to water. It fades in as the first turns and out as the second does.
    const coast = document.createElementNS(SVGNS, 'g');
    coast.setAttribute('fill', 'none'); coast.setAttribute('stroke-width', o.coastWidth); coast.setAttribute('stroke-linecap', 'round');
    coast.style.stroke = 'var(--coast)';
    const coastAnims = [];
    if (o.coastWidth > 0 && total > 0) {
      const at = (ms) => Math.min(1, Math.max(0, ms / total));
      for (const [i, j, p, q] of grid.shared) {
        const first = Math.min(turnAt(i), turnAt(j)), second = Math.max(turnAt(i), turnAt(j));
        if (second - first < 1) continue;                  // both turn together: never coast
        const inEnd = Math.min(first + o.fadeMs, second), outEnd = Math.min(second + o.fadeMs, total);
        const seg = document.createElementNS(SVGNS, 'path');
        seg.setAttribute('d', `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`);
        seg.style.opacity = '0';
        coast.appendChild(seg);
        coastAnims.push([seg, [
          { opacity: 0, offset: 0 }, { opacity: 0, offset: at(first) }, { opacity: 1, offset: at(inEnd) },
          { opacity: 1, offset: at(second) }, { opacity: 0, offset: at(outEnd) }, { opacity: 0, offset: 1 },
        ]]);
      }
    }

    // The final cover: the page background color over everything.
    const cover = document.createElementNS(SVGNS, 'rect');
    cover.setAttribute('width', W); cover.setAttribute('height', H);
    cover.style.fill = 'var(--bg)';
    cover.style.opacity = '0';
    fades.push([cover, o.coverMs, lastEnd]);

    svg.replaceChildren(landG, waterG, lines, coast, cover);

    // Start every fade: each a CSS opacity transition with its own delay. A negative delay
    // (after a resize) starts it part-way through.
    void svg.getBoundingClientRect();
    for (const [el, dur, at] of fades) el.style.transition = `opacity ${dur}ms ease-in-out ${at - now}ms`;
    void svg.getBoundingClientRect();
    for (const [el] of fades) el.style.opacity = '1';
    for (const [seg, frames] of coastAnims) {
      const anim = seg.animate(frames, { duration: total, fill: 'forwards' });
      anim.currentTime = Math.max(0, now);
    }
  }

  draw();
  // Rebuild for the new window size after a resize settles, carrying on from the same point.
  let timer = 0;
  window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(draw, 150); });
}