// Monotile logo background: places a logo on every tile of a Spectre tiling, and at chosen
// corner meeting points, from a single seed. Optionally cycles: every so often a pattern from
// a new seed crossfades in over the old one. Logo rules, tie-break and sizes were worked out
// and verified for the simplified TE outline: no overlaps, adjacent corner logos at least 30°
// apart, at least eight corner logos per tile.
import TathamSpectre from './tatham-spectre.js';

const TILE_AREA = 8.196152422706632;   // area of one Spectre, in square edge lengths
// ANCHOR and LOGO_R are also used by logo-fit.js, which places the logo artwork to match.
export const ANCHOR = [1.34, 0.82];    // tile logo centre inside the reference tile
export const LOGO_R = 0.58;            // radius of the circle enclosing the logo, in edge lengths
const MARGIN = 10;                     // extra tiling generated around the visible area

// Corner logos: meeting-point code (corners present, ascending) -> [reference corner, angle].
// The logo is centred on the meeting point and turned clockwise on screen by the angle,
// starting from the orientation of the reference tile's own logo.
const CORNER_LOGOS = {
  '0+4': [4, 111.25],       // Q2.01
  '0+8': [8, 26.25],        // Q2.02
  '2+8': [8, 190],          // Q2.04
  '6+8': [6, 276.25],       // Q2.07
  '0+2+10': [0, 45],        // Q3.01
  '0+6+10': [6, 135],       // Q3.02
  '0+10+12': [12, 225],     // Q3.03
  '10+12+12': [10, 285],    // Q3.04
  '0+2+2+6': [0, 162.5],    // Q4.01
  '0+2+6+12': [12, 317.5],  // Q4.02
  '1+5': [1, 223.75],       // T2.02
  '1+9': [9, 290],          // T2.04
  '3+13': [3, 298.75],      // T2.06
  '7+13': [13, 235],        // T2.08
  '11+13': [11, 327.5],     // T2.10
  '3+3+7': [7, 37.5],       // T3.01
  '3+7+7': [3, 75],         // T3.02
  '5+5+11': [11, 142.5],    // T3.04
  '5+9+11': [5, 165],       // T3.05
  '5+11+11': [5, 195],      // T3.06
  '9+11+11': [9, 97.5],     // T3.08
};
// Three identical corners (rotated copies of one tile): the reference is the tile whose
// signature (codes at its corners v0..v13) is unique among the three, alphabetically first if
// several are; if all three match, the point is a true symmetry centre and stays empty.
const TIE_BREAK_LOGOS = {
  '5+5+5': [5, 273.75],     // T3.03
  '7+7+7': [7, 71.25],      // T3.07
};

// Reference Spectre, page corner numbering (v0 at the origin, v0->v1 along +x).
const SQ3 = Math.sqrt(3) / 2;
const SPECTRE = [
  [0, 0], [1, 0], [1.5, -SQ3], [1.5 + SQ3, -SQ3 + 0.5], [1.5 + SQ3, 1.5 - SQ3],
  [2.5 + SQ3, 1.5 - SQ3], [3 + SQ3, 1.5], [3, 2], [3 - SQ3, 1.5],
  [2.5 - SQ3, 1.5 + SQ3], [1.5 - SQ3, 1.5 + SQ3], [0.5 - SQ3, 1.5 + SQ3],
  [-SQ3, 1.5], [0, 1],
];
// Affine transforms [a, b, c, d, e, f]: x' = a*x + b*y + c, y' = d*x + e*y + f
const mul = (A, B) => [
  A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2],
  A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5],
];
const tp = (M, [x, y]) => [M[0] * x + M[1] * y + M[2], M[3] * x + M[4] * y + M[5]];
const trot = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0]; };
const ttrans = (x, y) => [1, 0, x, 0, 1, y];
function fitTransform([p0, p1]) {
  const a = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
  return [Math.cos(a), -Math.sin(a), p0[0], Math.sin(a), Math.cos(a), p0[1]];
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SVGNS = 'http://www.w3.org/2000/svg';

// One monotile pattern drawn into its own <svg>. It only draws logos down to the depth asked
// for, so a fresh pattern costs only what is on (or just below) the screen.
class PatternLayer {
  constructor(svg, { seed, width, pxPerTile, minTiles, logoHref }) {
    this.svg = svg; this.g = svg.querySelector('g'); this.logoHref = logoHref;
    this.seed = seed; this.width = width;
    this.tiling = new TathamSpectre.Tiling(mulberry32(seed));
    const tilesAcross = Math.max(minTiles, width / pxPerTile);
    this.scale = width / (tilesAcross * Math.sqrt(TILE_AREA));
    this.origin = tp(fitTransform(this.tiling.start.xy), ANCHOR);
    this.tileM = []; this.tileKeys = []; this.meet = new Map(); this.rendered = 0; this.count = 0;
    this.g.replaceChildren();
  }
  toScreen([x, y]) { return [this.scale * (x - this.origin[0]) + this.width / 2, this.scale * (y - this.origin[1])]; }
  growTo(height) {
    const k = this.scale, [ox, oy] = this.origin, half = this.width / 2 / k;
    const x0 = ox - half - MARGIN, x1 = ox + half + MARGIN, y0 = oy - MARGIN, y1 = oy + height / k + MARGIN;
    const tiles = this.tiling.grow((x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
    for (let ti = this.tileM.length; ti < tiles.length; ti++) {
      const xy = tiles[ti].xy; this.tileM.push(fitTransform(xy));
      this.tileKeys.push(xy.map((p, i) => {
        const key = Math.round(p[0] * 1e3) + ',' + Math.round(p[1] * 1e3);
        let e = this.meet.get(key); if (!e) this.meet.set(key, e = { q: p, corners: [], tiles: [] });
        e.corners.push(i); e.tiles.push(ti);
        return key;
      }));
    }
  }
  logosInStrip(y0, y1) {
    const out = [], pad = LOGO_R * this.scale, W = this.width;
    const onStrip = ([X, Y]) => Y >= y0 && Y < y1 && X > -pad && X < W + pad;
    this.tileM.forEach((M) => { if (onStrip(this.toScreen(tp(M, ANCHOR)))) out.push(M); });
    const codeOf = (e) => e.code || (e.code = e.corners.slice().sort((a, b) => a - b).join('+'));
    const sig = (ti) => this.tileKeys[ti].map((kk) => codeOf(this.meet.get(kk))).join(',');
    for (const e of this.meet.values()) {
      if (!onStrip(this.toScreen(e.q))) continue;
      const key = codeOf(e); let corner, deg, ref;
      if (CORNER_LOGOS[key]) { [corner, deg] = CORNER_LOGOS[key]; ref = e.tiles[e.corners.indexOf(corner)]; }
      else if (TIE_BREAK_LOGOS[key]) {
        [corner, deg] = TIE_BREAK_LOGOS[key];
        const sg = e.tiles.map(sig), count = {}; sg.forEach((x) => { count[x] = (count[x] || 0) + 1; });
        const uniq = e.tiles.map((ti, i) => [sg[i], ti]).filter(([x]) => count[x] === 1)
          .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
        if (!uniq.length) continue;
        ref = uniq[0][1];
      } else continue;
      const P0 = SPECTRE[corner];
      out.push(mul(mul(mul(this.tileM[ref], ttrans(P0[0], P0[1])), trot(deg * Math.PI / 180)), ttrans(-ANCHOR[0], -ANCHOR[1])));
    }
    return out;
  }
  // Draw logos down to `depth` px from the top of the page. Returns time spent, in ms.
  renderTo(depth) {
    if (depth <= this.rendered) return 0;
    const t0 = performance.now();
    this.growTo(depth);
    const k = this.scale, G = [k, 0, this.width / 2 - k * this.origin[0], 0, k, -k * this.origin[1]];
    const frag = document.createDocumentFragment();
    for (const M of this.logosInStrip(this.rendered, depth)) {
      const T = mul(G, M), use = document.createElementNS(SVGNS, 'use');
      use.setAttribute('href', this.logoHref);
      use.setAttribute('transform', `matrix(${T[0].toFixed(5)} ${T[3].toFixed(5)} ${T[1].toFixed(5)} ${T[4].toFixed(5)} ${T[2].toFixed(2)} ${T[5].toFixed(2)})`);
      frag.appendChild(use);
    }
    this.count += frag.childNodes.length;
    this.g.appendChild(frag);
    this.rendered = depth;
    return performance.now() - t0;
  }
}

/**
 * Background in `root`, which holds two <svg class="monotile-layer"><g></g></svg> layers.
 * If `cycle` is on, every `holdMs` the hidden layer gets a new seed and crossfades in over
 * `fadeMs`, following the CSS timing function `easing`. Logos are drawn lazily, only to a
 * screen or so below the current scroll position, so a new pattern never draws the whole page.
 */
export function initMonotileBackground(root, opts = {}) {
  const o = { pxPerTile: 180, minTiles: 1, cycle: true, holdMs: 15000, fadeMs: 3000, easing: 'ease-in-out', logoHref: '#monotile-logo', onStatus: () => {}, ...opts };
  const svgs = [...root.querySelectorAll('svg.monotile-layer')];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let layers = [null, null], front = 0, timer = null, fading = false, seq = 0;
  const stats = { lastBuildMs: 0, logos: 0, swaps: 0 };

  const pageHeight = () => Math.max(innerHeight, document.body.offsetHeight);
  const wantDepth = () => Math.min(pageHeight(), scrollY + innerHeight * 2);
  const newSeed = () => (Math.random() * 2 ** 32) >>> 0;
  const make = (i, seed) => new PatternLayer(svgs[i], { seed, width: root.clientWidth, pxPerTile: o.pxPerTile, minTiles: o.minTiles, logoHref: o.logoHref });

  function sizeSvgs() {
    const h = pageHeight(), w = root.clientWidth;
    root.style.height = h + 'px';
    for (const s of svgs) { s.setAttribute('width', w); s.setAttribute('height', h); s.setAttribute('viewBox', `0 0 ${w} ${h}`); }
  }
  function report() {
    stats.logos = layers.reduce((n, l) => n + (l ? l.count : 0), 0);
    o.onStatus({ ...stats, seed: layers[front] && layers[front].seed, fading });
  }
  function extend() {
    const d = wantDepth();
    for (const l of layers) if (l) l.renderTo(d);
    report();
  }
  // Build the hidden layer's next pattern when the browser is idle.
  function prepareNext(done) {
    const back = 1 - front;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 50));
    idle(() => {
      const l = make(back, newSeed());
      stats.lastBuildMs = l.renderTo(wantDepth());
      layers[back] = l;
      report();
      done && done();
    }, { timeout: 2000 });
  }
  function swap() {
    if (document.hidden || reduceMotion.matches) return schedule();
    const back = 1 - front;
    if (!layers[back]) return prepareNext(swap);
    layers[back].renderTo(wantDepth());            // catch up with any scrolling since it was built
    fading = true; report();
    svgs[back].style.opacity = '1';
    svgs[front].style.opacity = '0';
    const me = ++seq;
    setTimeout(() => {
      if (me !== seq) return;
      layers[front] = null; svgs[front].querySelector('g').replaceChildren();
      front = back; fading = false; stats.swaps++;
      prepareNext(); schedule();
    }, o.fadeMs + 50);
  }
  function schedule() { clearTimeout(timer); if (o.cycle && !fadingIn) timer = setTimeout(swap, o.holdMs); }

  // Start (or restart) the background. With fadeIn (on page load), the first pattern fades in
  // from the plain page background, and the second pattern isn't built until that fade has
  // finished, so loading the page only has to draw one layer of logos. Without fadeIn (after
  // a resize, for example) the first pattern appears straight away.
  let fadingIn = false;
  function start(fadeIn = false) {
    seq++; clearTimeout(timer); fading = false;
    const fade = fadeIn && !reduceMotion.matches;
    // Set the starting opacities with transitions off, so nothing fades unless meant to.
    for (const s of svgs) s.style.transition = 'none';
    svgs[0].style.opacity = fade ? '0' : '1'; svgs[1].style.opacity = '0'; svgs[1].querySelector('g').replaceChildren();
    void root.offsetWidth;
    for (const s of svgs) s.style.transition = `opacity ${o.fadeMs}ms ${o.easing}`;
    sizeSvgs();
    front = 0; layers = [make(0, opts.seed ?? newSeed()), null];
    stats.lastBuildMs = layers[0].renderTo(wantDepth());
    report();
    if (fade) {
      fadingIn = true;
      requestAnimationFrame(() => { svgs[0].style.opacity = '1'; });
      const me = seq;
      setTimeout(() => {
        if (me !== seq) return;
        fadingIn = false;
        if (o.cycle) { prepareNext(); schedule(); }
      }, o.fadeMs + 50);
    } else {
      fadingIn = false;
      if (o.cycle && !reduceMotion.matches) { prepareNext(); schedule(); }
    }
  }

  let raf = 0;
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; extend(); }); }, { passive: true });
  let lastW = root.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - lastW) > 1) { lastW = root.clientWidth; start(); }
    else { sizeSvgs(); extend(); }
  }).observe(document.body);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
  reduceMotion.addEventListener('change', () => start());

  start(true);
  return {
    stats,
    next: () => { clearTimeout(timer); swap(); },
    setTiming: (holdMs, fadeMs, easing) => { o.holdMs = holdMs; o.fadeMs = fadeMs; if (easing) o.easing = easing; for (const s of svgs) s.style.transition = `opacity ${fadeMs}ms ${o.easing}`; schedule(); },
  };
}
