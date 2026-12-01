# Animated Background Generator
[https://anibgmaker.somewatson.com](https://anibgmaker.somewatson.com)

A lightweight tool for creating customizable animated backgrounds for videos, streams, and shorts — directly in the browser.

## 🚀 Features
- **Diverse Themes**: From geometric shapes and particles to complex environments like Tron (City, Circuit, Disc Arena) and a dynamic Tropical Beach with layered lapping waves.
- **Customizable**: Real-time control over element count, speed, and colors (a primary color, two accents, and a background) — with a harmonious palette randomizer.
- **POV Movement**: Perspective-based visuals (Warp Speed, Tunnel Vision) for an immersive travel feel.
- **Neural-Net Connections**: Nearby particles are linked by fading lines in several themes for a "constellation" look.
- **Configuration Sharing**: Every setting is encoded into the URL query string — copy the link and anyone can open the exact same background.
- **Recording Ready**: A **Hide Menu** mode (or the `hideMenu=true` URL parameter) captures clean, distraction-free footage for OBS and similar tools.
- **Quick Navigation**: Previous/Next buttons for fast theme cycling, plus one-click randomizers.

## 🛠️ Technical Implementation
- **Rendering**: Pure 2D Canvas API — no dependencies, no build step.
- **Theme System**: Strategy pattern. `Theme` base class in `js/themes.js` defines `update()` and `draw()`. New themes implement these methods and register in the `THEMES` mapping.
- **State Management**: `AppState` serializes configuration to the URL query string for shareable, persistent links.
- **Visual Verification**: `playwright_visuals/` contains headless-Browser tooling for auditing every theme's rendered output (see `playwright_visuals/README.md`).

## 🎨 How to Use
1. Open `index.html` in any modern browser (or run `npm run dev`).
2. Select a theme from the dropdown or use the **Prev/Next** buttons to cycle through options.
3. Adjust the count and speed sliders to your liking.
4. Pick your colors.
5. Click **Copy Config URL** to share the exact configuration, or **Hide Menu** to record a clean background.
6. In OBS, add a **Browser Source** pointing at the URL, optionally with `hideMenu=true` in the query string.

## 🤝 Credits
This project was created by [Some Watson](https://somewatson.com) with the assistance of **opencode**, an AI software engineering agent.

## 📄 License
MIT License
