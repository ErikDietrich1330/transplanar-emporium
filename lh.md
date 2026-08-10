# Lighthouse audit — transplanaremporium.com

Run: 2026-07-31T23:41:27.946Z · Scores: Performance 100 · Accessibility 91 · Best Practices 96 · SEO 85 · Agentic Browsing 67

## Performance (100/100)

- **Network dependency tree** (score 0, weight 0 — informational only, doesn't affect the score) — The longest critical-request chain is 22.5s, driven entirely by `static.cloudflareinsights.com/beacon.min.js` (the Cloudflare Web Analytics script), which failed to resolve during this run.
- **Max Potential First Input Delay** (score 0.63, 210 ms) — The longest single main-thread task could delay input response by up to 210ms.

## Accessibility (91/100)

- **Background and foreground colors do not have a sufficient contrast ratio** (score 0) — The `.status` label ("IN-DEVELOPMENT") on project cards renders `#8a8a86` on white, a 3.46:1 ratio against the 4.5:1 minimum required for body text; this hits both project cards on the homepage.

## Best Practices (96/100)

- **Browser errors were logged to the console** (score 0) — A single network error: `net::ERR_NAME_NOT_RESOLVED` for `static.cloudflareinsights.com/beacon.min.js`, i.e. the Cloudflare Analytics beacon script failed to load.

## SEO (85/100)

- **Document does not have a meta description** (score 0) — No `<meta name="description">` tag is present on the page, so search engines have nothing to show as a result snippet.
- **robots.txt is not valid** (score 0, 3 errors found) — Requesting `/robots.txt` returns the site's `index.html` (no real robots.txt file exists), so the "file" Lighthouse parsed is actually HTML, which fails robots.txt syntax validation.

## Agentic Browsing (67/100)

- **llms.txt does not follow recommendations** (score 0) — No `llms.txt` file exists (same fallback-to-index.html behavior as robots.txt); flagged for missing an H1 header and containing no links.

---
Notes:
- The Cloudflare Analytics beacon failure (Performance's dependency-tree finding and the Best Practices console error) may be the same transient DNS blip during this specific run rather than a persistent site issue — worth re-running to confirm before treating it as a real bug.
- `robots.txt` and `llms.txt` failures share one root cause: neither file exists, so requests for them fall through to `index.html` instead of 404ing or serving real files.
