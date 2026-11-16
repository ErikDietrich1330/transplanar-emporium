/*
 * Spectre tiling generation, ported to JavaScript from spectre.c and related
 * files in Simon Tatham's Portable Puzzle Collection:
 * https://www.chiark.greenend.org.uk/~sgtatham/puzzles/
 * Algorithm write-up:
 * https://www.chiark.greenend.org.uk/~sgtatham/quasiblog/aperiodic-spectre/
 *
 * The Spectre tile was discovered by D. Smith, J. S. Myers, C. S. Kaplan and
 * C. Goodman-Strauss: https://arxiv.org/abs/2305.17743
 *
 * Changes from the original: translated to JavaScript; the transition tables
 * are stored as packed arrays; the collection's random number generator is
 * replaced by a caller-supplied function returning numbers in [0, 1); the
 * breadth-first search can be resumed with larger bounds; vertices are
 * returned as floating-point coordinates (unit edge length) relabelled to
 * the corner numbering used by the page.
 *
 * Licence of the original code:
 *
 * This software is copyright (c) 2004-2024 Simon Tatham.
 *
 * Portions copyright Richard Boulton, James Harvey, Mike Pinna, Jonas
 * Kölker, Dariusz Olszewski, Michael Schierl, Lambros Lambrou, Bernd
 * Schmidt, Steffen Bauer, Lennard Sprong, Rogier Goossens, Michael
 * Quevillon, Asher Gordon, Didi Kohen, Ben Harris and Anders Höglund.
 *
 * Permission is hereby granted, free of charge, to any person
 * obtaining a copy of this software and associated documentation files
 * (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge,
 * publish, distribute, sublicense, and/or sell copies of the Software,
 * and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be
 * included in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 * EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS
 * BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
 * ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
 * CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const TathamSpectre = (function () {
  // Transition tables (from spectre-tables-auto.h and spectre-tables-manual.h), packed one
  // character per value (alphabet below). Hex types G,D,J,L,X,P,S,F,Y are separated by '/', and
  // within each the fields hexmap|hexin|specmap|specin|hexedges|specedges|subhexes|poss.
  // Map entries are stored as (internal*20 + hi, lo); edges as (startindex, len); poss as (hi, lo),
  // whose probability is always that of hex type hi. The final field is poss_spectre.
  const PACKED = 'M5N5L0201211K2N4313022211001O1P1N0K0M4P0Q032L1K1P2M200515044N1M3O04342Q1N2P541403433|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3Q2P4P3O5O4O3|22212012111002010052L7L6L5L441403130KDKCKBKA515045444342|K8K7K6K5K4K3K2K1K0L3L2L1L0LDLCLBLAL9L8K9|02235385D5I2|03336392B6H3|7406512|021222324252627282/M5N5L0131211K2N4302120141002O1P1N0K0M4P0Q031L1K1P2M201005453N1M3O052R1Q1N2P5R0403332Q2P451504241|O3O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4|3022212011100100515042414031|K7K6K5K4K3K2K1K0KDKCKBKAK9K8|033582A4E3H5|0222437293C2|75064174|051525354555657585/M5N5L0131211K2N4302120141001O1P1N0K0M4P0Q031L1K1P2M200545352N1M3O051R1Q1N2P5R0343332Q2P450414035|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4O3|3022212011100201005150424140|K8K7K6K5K4K3K2K1K0KDKCKBKAK9|02257296F2H5|0332538193C2|75068175|06/M5N5L0131211K2N4302120141001O1P1N0K0M4P0Q031L1K1P2M200555453N1M3O052R1Q1N2P5R0403332Q2P451504241|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4O3|3022212011100201005042414031|K8K7K6K5K4K3K2K1K0KDKCKBKAK9|02257294D3G6|03325382A3D1|75068174|60/M5N5L0201211K2N4302322211001O1P1N0K0M4P0Q031L1K1P2M200545352N1M3O051R1Q1N2P5R0343332Q2P450414035|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4O3|3021201211100201005150424140|K8K7K6K5K4K3K2K1K0KDKCKBKAK9|02235496F2H5|0333628193C2|78068175|01141737576467/M5N5L0201211K2N4302322211001O1P1N0K0M4P0Q031L1K1P2M200555453N1M3O052R1Q1N2P5R0403332Q2P451504241|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4O3|3021201211100201005042414031|K8K7K6K5K4K3K2K1K0KDKCKBKAK9|02235494D3G6|03336282A3D1|78068174|0411212731476171/M5N5L0111004K2N4302120120302O1P1N0K0M4P0Q031L1K1P2M201005453N1M3O052R1Q1N2P5R0403332Q2P451504241|O3O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4|3022212003020100515042414031|K7K6K5K411100504K3K2K1K0KDKCKBKAK9K8|055382A4E3H5|066283B2D3G2|35064174|031323334353637383/M5N5L0131211K2N4302120141001O1P1N0K0M4P0Q031L1K1P2M200545352N1M3O051R1Q1N2P5R0403332Q2P450434241|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4O3|3022212011100201005150414031|K8K7K6K5K4K3K2K1K0KDKCKBKAK9|02257294D4H5|03325382A2C2|75068178|00101620263036404650566670768086/M5N5L0201211K2N4302322211001O1P1N0K0M4P0Q031L1K1P2M200545352N1M3O051R1Q1N2P5R0403332Q2P450434241|O2M1M0K5K4K3L5L4L3L2N3Q5Q4Q3R5R4R3R2P3O5O4O3|3021201211100201005150414031|K8K7K6K5K4K3K2K1K0KDKCKBKAK9|02235494D4H5|03336282A2C2|78068178|2434414451547477818487/00011020304050607080';
  const TABLES = (() => {
    const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    const PROB = [10000000, 10000000, 1270167, 1270167, 7459667, 7459667, 10000000, 17459667, 13810500];
    const nums = (s) => Array.from(s, (ch) => A.indexOf(ch));
    const map = (s) => { const v = nums(s), r = []; for (let i = 0; i < v.length; i += 2) r.push(v[i] >= 20 ? 1 : 0, v[i] % 20, v[i + 1]); return r; };
    const poss = (s) => { const v = nums(s), r = []; for (let i = 0; i < v.length; i += 2) r.push(v[i], v[i + 1], PROB[v[i]]); return r; };
    const parts = PACKED.split('/');
    const hex = parts.slice(0, 9).map((p) => { const f = p.split('|');
      return { hexmap: map(f[0]), hexin: map(f[1]), specmap: map(f[2]), specin: map(f[3]),
               hexedges: nums(f[4]), specedges: nums(f[5]), subhexes: nums(f[6]), poss: poss(f[7]) }; });
    return { hex, possSpectre: poss(parts[9]) };
  })();
  const HEX = TABLES.hex;
  const HEX_G = 0;

  // ---- Points: integer combinations of {1, d, d^2, d^3}, d = exp(i pi/6) ----
  const padd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
  const psub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
  const pmulD = (x) => [-x[3], x[0], x[1] + x[3], x[2]];       // d^4 = d^2 - 1
  function pmul(a, b) {
    let r = [a[0] * b[3], a[1] * b[3], a[2] * b[3], a[3] * b[3]];
    for (let i = 2; i >= 0; i--) { r = pmulD(r); for (let j = 0; j < 4; j++) r[j] += a[j] * b[i]; }
    return r;
  }
  function protCalc(s) {
    s = ((s % 12) + 12) % 12; let r = [1, 0, 0, 0], dp = [0, 1, 0, 0];
    for (;;) { if (s & 1) r = pmul(r, dp); s >>= 1; if (!s) break; dp = pmul(dp, dp); }
    return r;
  }
  const ROT = []; for (let s = 0; s < 12; s++) ROT.push(protCalc(s));
  const prot = (s) => ROT[((s % 12) + 12) % 12];

  const SPECTRE_ANGLES = [-3, -2, 3, -2, -3, 2, -3, 2, -3, -2, 0, -2, 3, -2];

  function place(u, v, indexOfU) {
    const verts = new Array(14); let disp = psub(v, u);
    for (let i = 0; i < 14; i++) {
      verts[(i + indexOfU) % 14] = u; u = padd(u, disp);
      disp = pmul(disp, prot(SPECTRE_ANGLES[(i + 1 + indexOfU) % 14]));
    }
    return verts;
  }

  // ---- Combinatorial coordinates ----
  // sc = { index, c: [[index, type], ...] }; the last entry has index -1.
  const copyCoords = (sc) => ({ index: sc.index, c: sc.c.map((h) => [h[0], h[1]]) });

  function choosePoss(rand, poss) {
    let limit = 0; for (let i = 2; i < poss.length; i += 3) limit += poss[i];
    let value = Math.floor(rand() * limit); const n = poss.length / 3;
    for (let i = 0; i + 1 < n; i++) { if (value < poss[3*i + 2]) return [poss[3*i], poss[3*i + 1]]; value -= poss[3*i + 2]; }
    return [poss[3*(n-1)], poss[3*(n-1) + 1]];
  }

  function Context(rand) {
    this.rand = rand;
    const [hi, lo] = choosePoss(rand, TABLES.possSpectre);
    this.proto = { index: lo, c: [[-1, hi]] };
    // Orientation: even for the common class of Spectres, odd for the rare class (index 1).
    this.orientation = Math.floor(rand() * 6) * 2 + this.proto.index;
    const minusSqrt3 = padd(prot(5), prot(-5));
    const basicEdge = pmul(padd(prot(0), prot(-3)), prot(this.orientation));
    const diagonal = padd(basicEdge, pmul(basicEdge, prot(-3)));
    this.start0 = pmul(diagonal, minusSqrt3);
    this.start1 = padd(this.start0, basicEdge);
  }
  Context.prototype.extend = function (sc, n) {
    const P = this.proto;
    while (P.c.length < n) {
      const h = HEX[P.c[P.c.length - 1][1]];
      const [hi, lo] = choosePoss(this.rand, h.poss);
      P.c[P.c.length - 1][0] = lo; P.c.push([-1, hi]);
    }
    while (sc.c.length < n) {
      const k = sc.c.length - 1;
      sc.c[k][0] = P.c[k][0]; sc.c.push([-1, P.c[k + 1][1]]);
    }
  };
  Context.prototype.stepHex = function (sc, depth, edge) {
    this.extend(sc, depth + 2);
    let h = HEX[sc.c[depth + 1][1]];
    let m = 3 * (6 * sc.c[depth][0] + edge), internal = h.hexmap[m], hi = h.hexmap[m + 1], lo = h.hexmap[m + 2];
    if (!internal) {
      const recedge = this.stepHex(sc, depth + 1, hi);
      h = HEX[sc.c[depth + 1][1]];
      const start = h.hexedges[2 * recedge], len = h.hexedges[2 * recedge + 1];
      m = 3 * (start + len - 1 - lo); hi = h.hexin[m + 1]; lo = h.hexin[m + 2];
    }
    sc.c[depth][0] = hi; sc.c[depth][1] = h.subhexes[hi];
    return lo;
  };
  Context.prototype.step = function (sc, edge) {
    let h = HEX[sc.c[0][1]];
    let m = 3 * (14 * sc.index + edge), internal = h.specmap[m], hi = h.specmap[m + 1], lo = h.specmap[m + 2];
    while (!internal) {
      const recedge = this.stepHex(sc, 0, hi);
      h = HEX[sc.c[0][1]];
      const start = h.specedges[2 * recedge], len = h.specedges[2 * recedge + 1];
      m = 3 * (start + len - 1 - lo); internal = h.specin[m]; hi = h.specin[m + 1]; lo = h.specin[m + 2];
    }
    sc.index = hi;
    return lo;
  };

  // ---- Output: floating-point vertices, unit edges, page corner numbering ----
  const S3 = Math.sqrt(3), INV = 1 / (2 * Math.SQRT2);
  const toXY = (p) => [((2*p[0] + p[2]) + S3 * p[1]) * INV, ((2*p[3] + p[1]) + S3 * p[2]) * INV];
  // The page numbers corners the other way round: page corner i = Tatham vertex (6 - i) mod 14.
  const relabel = (verts) => { const out = new Array(14); for (let i = 0; i < 14; i++) out[i] = toXY(verts[((6 - i) % 14 + 14) % 14]); return out; };
  const keyOf = (verts) => verts[0].join(',') + ';' + verts[1].join(',');

  // A resumable breadth-first search over the tiling.
  function Tiling(rand) {
    this.ctx = new Context(rand);
    this.placed = new Map();     // key -> tile, for every tile accepted so far
    this.waiting = new Map();    // key -> tile, found but outside the bounds so far
    this.queue = []; this.qi = 0;
    this.tiles = [];             // accepted tiles, in discovery order
    const verts = place(this.ctx.start0, this.ctx.start1, 0);
    const t = { verts, sc: copyCoords(this.ctx.proto), xy: relabel(verts) };
    this.waiting.set(keyOf(verts), t);
    this.start = t;              // the starting tile (accepted on the first grow)
  }
  // Accept every tile reachable from the start whose vertices all satisfy inside(x, y).
  Tiling.prototype.grow = function (inside) {
    const ok = (t) => t.xy.every(([x, y]) => inside(x, y));
    for (const [k, t] of this.waiting) if (ok(t)) { this.waiting.delete(k); this.placed.set(k, t); this.tiles.push(t); this.queue.push(t); }
    while (this.qi < this.queue.length) {
      const t = this.queue[this.qi++];
      for (let edge = 0; edge < 14; edge++) {
        const sc = copyCoords(t.sc);
        const dst = this.ctx.step(sc, edge);
        const verts = place(t.verts[(edge + 1) % 14], t.verts[edge], dst);
        const k = keyOf(verts);
        if (this.placed.has(k) || this.waiting.has(k)) continue;
        const n = { verts, sc, xy: relabel(verts) };
        if (ok(n)) { this.placed.set(k, n); this.tiles.push(n); this.queue.push(n); }
        else this.waiting.set(k, n);
      }
    }
    return this.tiles;
  };
  return { Tiling };
})();
export default TathamSpectre;
