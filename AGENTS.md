# AGENTS.md

## Developer Commands
- **Dev Server**: `npm run dev` (serves the repo with `serve`).
- **Server + Tunnel**: `npm run dev:all` (concurrently starts the dev server and an `ngrok` tunnel — used by the visual feedback loop).
- **Theme Audit (verify)**: `node playwright_visuals/audit_themes.js` — captures a screenshot of every theme via headless Chromium. Treat this as the verification step before committing theme/rendering changes.
- **Screenshot Bridge**: `node screenshot_bridge.js` — local HTTP service on `:3000` that captures `index.html` on demand.

## Architecture
- **Single-Page App**: Pure HTML/CSS/JS. Entry point is `index.html`.
- **State Management**: `AppState` class handles configuration and query string synchronization.
- **Rendering**: 2D Canvas API. `main_2d.js` manages the animation loop and `Particle` lifecycle.
- **Theme System**: Strategy pattern. `Theme` base class in `themes.js` defines `update()` and `draw()`. New themes must implement these methods.
- **Audio**: Removed (commit `0e71c0f`). No `AudioManager`/`audio.js` remains; do not reference it.

## Visual Automation (Ready Signal & Handshake)
Borrowed from the Washodo Ward handbook to prevent blank or wrong screenshots.
- The app must expose a readiness signal: `main_2d.js` sets `document.body.dataset.loaded = "true"` and `document.body.dataset.theme = <theme>` after `init()` and the **first rendered frame**.
- Automation (Playwright) must wait for `body[data-loaded="true"]` **and** verify `body[data-theme]` matches the theme under audit *before* capturing — never rely on bare `waitForTimeout()`, since theme bootstrapping and URL loading race with the capture.
- When auditing a URL-parametrized theme (`?theme=X`), the handshake is the only reliable proof the requested theme actually took effect.

## Logging Discipline
- **No logs in hot paths**: `Theme.update()`/`draw()` run per-particle per-frame. Never `console.log` inside them (example of what to avoid: the leftover `console.log("DEBUG: Killing fragment…")` in `FireworksTheme`).
- **Anti-silent-failure**: any branch that silently skips work must log at `WARN`/`DEBUG`. In particular, `THEMES[appState.theme] || THEMES['default']` silently falls back when the dropdown and `THEMES` registry drift apart — keep `index.html` options and `THEMES` keys in sync, and log a `WARN` when a requested theme key is missing.
- **Structured prefixes** in Node scripts: `[ScreenshotBridge] …`, `[ThemeAudit] …` with `| key: value` context.

## Development & Verification
- **Run**: `npm run dev`, or open `index.html` in a modern browser.
- **Shell Hygiene**: Run **one command per tool call**. Do not chain commands with `&&`, `;`, or `|` — OpenCode asks for permission and flags compound commands, which slows down iteration. If you need multiple steps, issue them as separate calls (they can be parallelized when independent).
- **Verification**:
    - Use the UI sliders/pickers to test real-time updates.
    - Use "Copy Config URL" to verify that state persists via query parameters.
    - Test new themes by adding a class to `themes.js`, updating the `THEMES` mapping, **and** updating the `index.html` dropdown (all three must stay in sync). The `CONNECTION_THEMES` set in `main_2d.js` also needs updating for themes that should show particle connection lines.
    - Before committing theme/rendering changes, run `node playwright_visuals/audit_themes.js` and inspect the `playwright_visuals/theme_audit/*.png` output.
    - If headless Chromium is unavailable, smoke-test all themes with the Node-VM harness: `node tests/smoke_test.js` (loads `themes.js`/`ui.js`/`main_2d.js`, runs animation frames for every theme against a stub canvas context, and exercises the fireworks explosion + unknown-theme fallback paths).

## Key Constraints & Quirks
- **Query String Priority**: `AppState.loadFromQueryString()` runs on init; URL parameters override default state.
- **Performance**: FPS is tracked and displayed in the UI. Avoid heavy computations in `Theme.update()` as it runs per-particle per-frame. The connection-line pass in `animate()` is O(n²) — keep its excluded-theme list in sync when adding themes.
- **Theme Drift**: `deathstar`, `tempest`, `lightsaber`, `stars` were removed from `themes.js`; `index.html` options referencing them are dead entries and should be removed or re-registered. Likewise `particles`/`triangles` map to `default`/`shapes` — use the registry keys.
- **Canvas Scaling**: `resize()` resets all particles; it ensures the canvas fills `window.innerWidth/Height`.
