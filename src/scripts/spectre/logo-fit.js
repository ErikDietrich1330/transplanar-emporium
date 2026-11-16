// Monotile logo fit: places the logo artwork on the tile by measuring the artwork itself,
// so it doesn't matter where the logo sat in its design document or how the file was cropped.
//
// How it works: it finds the smallest circle that encloses the logo, then moves and scales
// the artwork so that circle sits at the tile's logo position (ANCHOR) with radius
// LOGO_R x logoScale. That circle is what the overlap and spacing checks were based on:
// LOGO_R is the largest size at which the simplified logo outline never touches a
// neighbouring logo. logoScale (below 1) gives extra room for a logo whose shape differs
// from that outline.
//
// Expects, inside `root`:
//   - <g class="monotile-measure-logo"> in a hidden <svg>: a copy of the logo used only for
//     measuring (inside an <svg> with no viewBox, so its coordinates are the artwork's own);
//   - <g class="monotile-logo-place"> inside the logo definition: the group this script moves
//     and scales into place.
import { ANCHOR, LOGO_R } from './background.js';

// Points along every shape in `g`, in the artwork's coordinates. Shapes are sampled densely
// along their outlines, which is accurate enough for fitting a circle.
function outlinePoints(g) {
  const pts = [];
  for (const el of g.querySelectorAll('path, polygon, polyline, rect, circle, ellipse, line')) {
    const len = el.getTotalLength();
    if (!len) continue;
    const m = el.getCTM();                      // includes any transforms from its groups
    const n = 2000;
    for (let i = 0; i <= n; i++) {
      const p = el.getPointAtLength((len * i) / n);
      pts.push(m ? [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f] : [p.x, p.y]);
    }
  }
  return pts;
}

// Smallest circle enclosing all the points (Welzl's algorithm, in its simple iterative form).
// Returns [centreX, centreY, radius].
function enclosingCircle(points) {
  const pts = points.slice();
  for (let i = pts.length - 1; i > 0; i--) {    // shuffle: keeps the algorithm fast on average
    const j = Math.floor(Math.random() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  const inside = (c, p) => Math.hypot(p[0] - c[0], p[1] - c[1]) <= c[2] * (1 + 1e-9) + 1e-9;
  const two = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2];
  const three = (a, b, c) => {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-12) return null;        // the three points are in a line
    const sa = a[0] ** 2 + a[1] ** 2, sb = b[0] ** 2 + b[1] ** 2, sc = c[0] ** 2 + c[1] ** 2;
    const x = (sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / d;
    const y = (sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / d;
    return [x, y, Math.hypot(a[0] - x, a[1] - y)];
  };
  let c = [pts[0][0], pts[0][1], 0];
  for (let i = 1; i < pts.length; i++) {
    if (inside(c, pts[i])) continue;
    c = [pts[i][0], pts[i][1], 0];
    for (let j = 0; j < i; j++) {
      if (inside(c, pts[j])) continue;
      c = two(pts[i], pts[j]);
      for (let k = 0; k < j; k++) {
        if (inside(c, pts[k])) continue;
        c = three(pts[i], pts[j], pts[k]) || c;
      }
    }
  }
  return c;
}

export function fitMonotileLogo(root, { logoScale }) {
  const measure = root.querySelector('.monotile-measure-logo');
  const place = root.querySelector('.monotile-logo-place');
  if (!measure || !place) return;
  const [cx, cy, r] = enclosingCircle(outlinePoints(measure));
  const s = (LOGO_R * logoScale) / r;
  // Read right to left: centre the circle on the origin, scale it to size, move it to ANCHOR.
  place.setAttribute('transform', `translate(${ANCHOR[0]} ${ANCHOR[1]}) scale(${s}) translate(${-cx} ${-cy})`);
}
