# CLAUDE.md

Project instructions for Claude Code. Read this before making changes.

## What this is

A personal portfolio site for original game design work — tabletop RPGs and other
games. Each project gets its own page with visuals, descriptive text, and links out
to Kickstarter and itch.io. Expect 5–10 pages eventually; content is added over time.

**Audience:** prospective backers, players, and collaborators. Someone landing here
should understand what a project *feels like* within a few seconds, then find the
link to back or download it.

## Working with the repo owner

The owner is advanced with SQL, intermediate with Python, and has limited JavaScript
experience. He has used GitHub before, but not for personal projects. He is on
Windows 11.

This matters for how you work:

- **Explain before you run.** For any git, npm, or deployment command, say what it
  does and what it changes before executing. He is learning this stack deliberately,
  not delegating it blindly.
- **Prefer the boring, legible solution** over the clever one. Code he can read in
  six months beats code that saves ten lines.
- **Don't silently add dependencies.** Propose, explain the tradeoff, wait.
- Analogies to SQL and Python are useful and welcome.

## Stack — settled, do not drift

| Layer | Choice |
| --- | --- |
| Framework | Astro |
| Content | Markdown + content collections |
| Styling | Plain CSS with custom properties. No Tailwind, no CSS-in-JS. |
| Code host | GitHub |
| Site host | Cloudflare Pages |
| DNS | Cloudflare (domain registered at Namecheap, nameservers delegated) |
| Contact form | Hosted handler (Formspree or similar) + Cloudflare Turnstile |
| File downloads | itch.io, linked from project pages |

These were chosen deliberately. If you think a change is warranted, raise it and
explain why — don't just introduce it.

**Do not add:** React, Vue, Svelte, or any client-side framework. A component island
is warranted only if a feature genuinely cannot work without it, and only after
discussion. This site should ship close to zero JavaScript.

## Repo structure

```
src/
  content/
    projects/          one .md file per project
  layouts/
    BaseLayout.astro   shared shell — nav, footer, head, view transitions
    ProjectLayout.astro
  components/          shared, theme-agnostic
  styles/
    global.css         reset, type scale, layout primitives
    themes/            one file per project theme
  pages/
public/
  downloads/           only small files; large ones live on itch.io
```

## Content model

Each project is a Markdown file in `src/content/projects/`. The collection schema is
the contract — think of it as a table definition. If a field is required and missing,
the build should fail loudly rather than render an empty slot.

Required front matter:

- `title`
- `blurb` — one or two sentences, used on the homepage index
- `theme` — the theme slug, matching a file in `src/styles/themes/`
- `heroImage`
- `status` — e.g. `in-development`, `crowdfunding`, `released`
- `order` — controls homepage sequence

Optional: `kickstarterUrl`, `itchUrl`, `gallery`, `publishDate`.

Adding a project should be: add a `.md` file, add its images, add a theme file, push.
No code changes to the index page.

## Theming system

The shell stays constant — navigation, footer, and page structure are consistent
everywhere so the site never feels like three separate websites. What changes per
project is the *skin*, expressed entirely as CSS custom properties.

Every theme file defines the same token contract:

```css
[data-theme="slug"] {
  --bg, --bg-elevated, --ink, --ink-muted,
  --accent, --accent-secondary,
  --font-display, --font-body,
  --border-style, --radius,
  --texture   /* optional background image or gradient */
}
```

`ProjectLayout.astro` sets `data-theme` from front matter. Nothing else should need
to know which project it's rendering.

Where a project needs different *structure* rather than a different skin, add a
layout variant — but reach for tokens first.

### MVP scope

Three pages ship first: the homepage and two project pages. Other projects and their
themes come later, and the system should absorb them without refactoring.

**Homepage** — restrained and neutral. It is the frame around the work, not a
competitor to it. Let the project cards carry the color.

**Project A — escaping a continent as it breaks apart.** Direction: geological and
tectonic. Cold, wet, unstable. Basalt and ash grays, deep ocean blue, and a single
sulfurous accent that reads as fissure light rather than generic warm-orange.
Structural device: fracture lines as dividers — asymmetric, slightly off-axis rules.
Avoid literal earthquake animation; a persistent slight misalignment communicates
instability better and costs nothing in performance.

**Project B — schools of magic contesting a power vacuum.** Direction: factional and
heraldic. A muted smoke-gray ground with each school carrying its own accent
(oxidized copper, deep amethyst, dried crimson), so the palette itself encodes the
conflict. Structural device: sigils and faction marks used as section anchors. This
is the more maximalist of the two — let it be, and keep Project A disciplined by
contrast.

Pick actual hex values during the design pass and record them in the theme file.
Avoid the generic AI-design defaults: cream-and-terracotta, near-black with a single
acid accent, or hairline-rule broadsheet layouts. The subject matter here is specific
enough to earn something specific.

## Non-negotiables

**Performance.** Smooth on mid-range phones and older laptops, not just a fast
desktop.

- Image budget: roughly 200–400 KB total per page after optimization.
- Always use Astro's `<Image>` component. Never a raw `<img>` for content imagery —
  responsive `srcset` and modern formats are the point.
- No web fonts beyond two families. Subset them. `font-display: swap`.
- Lighthouse performance target: 90+ on mobile emulation. Check before merging
  anything visual.

**Motion.** View transitions via Astro's `<ClientRouter />`. Degrade to instant
navigation where unsupported — that is an acceptable outcome, not a bug to patch
with JavaScript.

- Wrap all animation in `@media (prefers-reduced-motion: reduce)` guards. A
  fracturing-continent effect is exactly the kind that triggers motion sickness.
- Transitions under 300ms. This is navigation, not a cutscene.

**Accessibility floor.** Visible keyboard focus, semantic landmarks, alt text on
every content image, 4.5:1 contrast for body text. Themed backgrounds are where
contrast quietly breaks — verify per theme, not once globally.

**Security.** The site is static, so there is no database and no server-side
rendering of user input. Keep it that way.

- Contact form posts to a hosted handler. Never hand-roll mail sending — email
  header injection is the real risk and the provider handles it.
- Turnstile plus a honeypot field. No CAPTCHA that makes people identify traffic
  lights.
- **Never put a plain `mailto:` with the real address in the HTML.** Scrapers harvest
  those within days.
- No secrets in the repo. `.env` is gitignored; anything sensitive goes in the
  Cloudflare Pages dashboard.

**Assets.** Commit web-sized masters only — roughly 2000–2500px on the long edge.
Archival scans stay in cloud storage. Git keeps every version of every binary
forever, and the repo never shrinks.

## Workflow

- `main` is the deploy branch. Push to `main` triggers a Cloudflare Pages build.
- Preview builds run on pull requests. Use them for anything visual.
- `npm run dev` locally before pushing. Never push a build you haven't seen render.
- Commit messages: plain description of what changed. No convention overhead.
- Run `npm run build` locally before pushing — catching a schema error there is
  faster than waiting on CI.

## Copy voice

Write from the reader's side of the screen. Plain verbs, sentence case, specific over
clever. Say what a game is and what playing it feels like; don't sell it. Buttons name
their action exactly — "Back on Kickstarter," "Download the quickstart" — and keep
that name through the whole flow.
