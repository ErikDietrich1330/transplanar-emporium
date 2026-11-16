// Monotile glow: blurs the inset shape once into a PNG and puts it on the logo definition,
// so every logo copy reuses the same image instead of each one running its own blur filter.
//
// Expects, inside `root`:
//   - <svg class="monotile-measure"> kept in the page but invisible, holding two groups:
//     .monotile-measure-logo (the logo's shape) and .monotile-measure-inset (the inset's paths);
//   - <image class="monotile-glow"> in the logo definition; this script sizes it to the logo.
//
// Placing the inset, two ways:
//   - insetAsDrawn true: the inset keeps its position and size relative to the logo exactly
//     as drawn. Use this when both files were exported from the same design document (each
//     file's own cropping has already been undone, so only their relative position counts).
//   - insetAsDrawn false: the inset is centred on the logo and scaled to fit insetScale of
//     the logo's size, then moved by insetX / insetY (fractions of the logo's width / height),
//     wherever and however large it was drawn. A starting point for adjusting by eye.

// Blur the alpha values `a` (a w x h grid) with one box-blur pass of radius r.
// Three passes in a row look like a Gaussian blur.
function boxBlurAlpha(a, w, h, r) {
  if (r < 1) return;
  const tmp = new Float32Array(a.length), inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {                       // horizontal pass
    let s = 0; const row = y * w;
    for (let x = -r; x <= r; x++) s += a[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s * inv;
      s += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {                       // vertical pass
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      a[y * w + x] = s * inv;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

// Fill `shape` (a Path2D in artwork units), blur it by `blur` artwork units, colour it,
// and return it as a PNG data URL `pxWide` pixels across.
function renderGlowPng(shape, area, pxWide, blur, colour) {
  const k = pxWide / area.w, W = Math.round(pxWide), H = Math.round(area.h * k);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.setTransform(k, 0, 0, k, -area.x * k, -area.y * k);
  ctx.fillStyle = '#000';
  ctx.fill(shape);
  const img = ctx.getImageData(0, 0, W, H), d = img.data, a = new Float32Array(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[4 * i + 3];
  const sigma = blur * k, passes = 3;
  const r = Math.max(0, Math.round((Math.sqrt((12 * sigma * sigma) / passes + 1) - 1) / 2));
  for (let p = 0; p < passes; p++) boxBlurAlpha(a, W, H, r);
  const c = parseInt(colour.replace('#', '').slice(0, 6), 16);
  const R = c >> 16, G = (c >> 8) & 255, B = c & 255;
  for (let i = 0; i < a.length; i++) { d[4 * i] = R; d[4 * i + 1] = G; d[4 * i + 2] = B; d[4 * i + 3] = a[i]; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}

export function initMonotileGlow(root, { blur, color, insetAsDrawn, insetScale, insetX, insetY }) {
  const image = root.querySelector('.monotile-glow');
  const logoG = root.querySelector('.monotile-measure-logo');
  const insetG = root.querySelector('.monotile-measure-inset');
  if (!image || !logoG || !insetG) return;

  // Measure the logo and the inset (in the design document's coordinates).
  const lb = logoG.getBBox(), ib = insetG.getBBox();
  const area = { x: lb.x, y: lb.y, w: lb.width, h: lb.height };
  for (const [k, v] of Object.entries(area)) image.setAttribute({ w: 'width', h: 'height' }[k] || k, v);

  // Where the inset goes. As drawn: leave it where it is (no change). Otherwise: centre it on
  // the logo, scale it to fit insetScale of the logo, then nudge it by insetX / insetY.
  // (A DOMMatrix chain reads right to left: centre the inset on the origin, scale, move.)
  let place = new DOMMatrix();
  if (!insetAsDrawn) {
    const s = insetScale * Math.min(lb.width / ib.width, lb.height / ib.height);
    place = new DOMMatrix()
      .translate(lb.x + lb.width * (0.5 + insetX), lb.y + lb.height * (0.5 + insetY))
      .scale(s)
      .translate(-(ib.x + ib.width / 2), -(ib.y + ib.height / 2));
  }

  // Combine every path in the inset into one shape, keeping any transforms from its groups.
  const shape = new Path2D();
  for (const path of insetG.querySelectorAll('path')) {
    const m = path.getCTM();
    shape.addPath(new Path2D(path.getAttribute('d')), place.multiply(m ? new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]) : new DOMMatrix()));
  }
  // The blur setting is a fraction of the logo's width; convert it to the artwork's units.
  const blurUnits = blur * lb.width;
  // Render at about 1.5x the logo's size on screen (times the screen's pixel density),
  // and only redo it when that size changes a lot (for example, a big window resize).
  let renderedPx = 0;
  function update() {
    const logo = root.querySelector('.monotile-layer use');
    const onScreen = logo ? Math.max(...['width', 'height'].map((s) => logo.getBoundingClientRect()[s])) : 128;
    const px = Math.min(1024, Math.max(64, Math.ceil(onScreen * (window.devicePixelRatio || 1) * 1.5)));
    if (Math.abs(px - renderedPx) < px * 0.25) return;
    renderedPx = px;
    image.setAttribute('href', renderGlowPng(shape, area, px, blurUnits, color));
  }
  update();
  new ResizeObserver(update).observe(root);
}
