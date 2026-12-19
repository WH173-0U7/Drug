# Back Room: notes for Claude Code

Read README.md first: it has the game design, heat rules, file map, deploy flow and current status.

- Plain HTML/JS, no build step. Game logic lives in `src/game.js` (no DOM); run `node test.js` after changing it.
- Release checklist: bump `BUILD` in `src/version.js` and add a short player-facing `NOTES` entry (valid JSON; shown in the in-game menu; installed apps offer/apply the update when `BUILD` goes up); if the save format changes, bump `VERSION` in `src/game.js` and extend `migrate()` so old saves upgrade instead of being wiped.
- Heat rules are deliberate (busts, high reputation, deaths only). Do not add other heat sources without asking.
- Content rule: real drug names and story-style events are OK. Never add real synthesis steps, chemicals, quantities, or real-world cutting guidance. Keep recipes abstract.
- Pushing to `main` redeploys GitHub Pages and rebuilds the Android APK (`.github/workflows/build-apk.yml`).
- The owner is on Android (Nothing Phone 2) and tests by installing the APK / opening the Pages site.
