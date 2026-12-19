# Back Room

Offline-first mobile tycoon game about running a drug business. Real drug names and story events loosely based on real cases; production itself is abstract.

## Run it
- Any static server: `python3 -m http.server`, then open `http://localhost:8000`.
- Hosted on GitHub Pages: https://wh173-0u7.github.io/Drug/
- Android app: https://github.com/WH173-0U7/Drug/releases/download/latest/BackRoom.apk (a WebView wrapper that loads the Pages site; see below).
- Tests: `node test.js`

## How the game works
Buy ingredients (Market) → cook product (Lab) → optionally cut it with filler (Store) → sell in districts (Street).

- **Products:** Weed, Cocaine, Meth. They unlock as total earnings grow.
- **Districts:** Docks, Downtown, Uptown Club, Dark Web Market (unlocks at $5,000 earned). Higher demand also means higher bust risk.
- **Cutting:** each filler unit adds one unit of product and lowers purity. Price = base × demand × district × (0.4 + 0.6 × purity) × reputation multiplier. Cutting 1:1 halves purity and is still profitable.
- **Reputation (REP):** rises when selling high-purity product, falls when selling cut product.
- **Heat** rises ONLY from these three things (the owner was specific about this):
  1. **Getting busted:** +20 heat, plus lost product and a fine. Bust chance per sale scales with district risk and current heat. The informant event also triggers a bust.
  2. **High reputation:** above 60 REP, heat creeps up each in-game day (the bigger your name, the more attention).
  3. **Deaths:** a bad batch (from dangerous filler) kills a customer: +35 heat and −25 REP.
  Selling volume does NOT add heat. Heat cools via the Lawyer upgrade, the bribe event and time.
- **Events:** random daily story events (informant, rival crew, border seizure, celebrity scandal, marketplace shutdown, bribe). They are skipped during offline catch-up.
- **Offline progress:** up to 8 hours, no events or raids while away.

## Content rule (important)
Real drug names and crime-story events are fine. **Do not add real synthesis details** (real chemicals, quantities, steps) or real-world guidance on which substances cut which drugs or in what amounts. Recipes use generic inputs (Raw Crop, Lab Supplies, Precursors). Cutting-agent numbers are arbitrary game balance.

## Files
- `src/game.js`: all game logic and balance constants, no DOM (testable in Node).
- `src/ui.js`: rendering, input, save/load (localStorage key `backroom-save`, bump `VERSION` in game.js to reset saves).
- `src/style.css`, `index.html`, `manifest.webmanifest`, `icon.svg`: the PWA.
- `sw.js`: service worker for offline. **Bump `CACHE` on every release** (currently `backroom-v6`) or installed copies won't update.
- `test.js`: logic tests.
- `android/`: Gradle project for a WebView app that loads `https://wh173-0u7.github.io/Drug/`. Signed with a fixed key committed in the repo (fine for sideloading, not for Play Store).
- `.github/workflows/build-apk.yml`: on every push to `main`, builds the APK and republishes it as the `latest` release.

## How updates work
Push to `main` → Pages redeploys → the installed app picks up the new version when opened online (service worker caches it for offline). Only changes to `android/` (name, icon, permissions) need a new APK install.

## Status / where we left off
- Game logic and tests pass (`node test.js`). The UI was checked in headless Chromium at Nothing Phone 2 size (412×915): all 5 tabs lay out without overflow, no console errors, cook/buy/sell flow works. Fixed: the 500 ms re-render was replacing buttons mid-press (dropped mouse clicks); Street now shows the real heat-adjusted bust risk. Still not tried on the actual phone.
- GitHub Pages was enabled by the owner. The Pages build succeeded; the site itself wasn't reachable from the dev sandbox, so it's unverified.
- The APK built successfully and is on the `latest` release (about 8 KB). The owner **could not download it on their phone** (Nothing Phone 2, Android, Chrome). Likely causes: Chrome's unsafe-file block, or the link opened in another app. Not yet resolved. They needed to try the release page and tap Keep. Waiting on exact error wording.
- The APK has never been installed or run, so the WebView wrapper is untested.

## Next ideas
- Check the app on the phone.
- Balance question: "Sell All" rolls bust risk once for the whole stack, so it is always safer than repeated "Sell 1". Decide if that's intended.
- Customer types who care about purity; a taste-test mechanic.
- Real-case "eras" (e.g. 1980s cartel era, marketplace era) at the level of public history and headlines.
- More districts/products, achievements, balance pass (nothing has been playtested).
- Optionally wrap with Capacitor for a bundled/offline-first build or a Play Store release.
