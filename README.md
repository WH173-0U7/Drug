# Back Room

Offline-first mobile tycoon game about running a drug business. Real drug names and story events loosely based on real cases; production itself is abstract.

## Play it
- **Android app (APK):** https://github.com/WH173-0U7/Drug/releases/download/latest/BackRoom.apk
  - Install once. After that the app updates itself from the website whenever it opens (see *How updates work*).
  - If Chrome blocks it, open the release page instead, https://github.com/WH173-0U7/Drug/releases/tag/latest, tap `BackRoom.apk`, then tap **Keep** / **Download anyway**. Open it from Files and allow "Install unknown apps" for Chrome or Files when asked.
- **In a browser:** https://wh173-0u7.github.io/Drug/ (on Android Chrome: menu → Add to Home screen).
- **Locally:** `python3 -m http.server`, then open `http://localhost:8000`. Tests: `node test.js`.

## What's in the game (progress so far)
**Current focus: weed only.** Cocaine and meth are locked for now.

The loop: **buy gear and supplies (Market) → grow weed (Lab) → find clients and sell to them (Street) → buy upgrades.** **Everything runs on the real clock** (there are no in-game days). You start with $200, 50 REP, 0 heat. The header shows cash, bagged weed, REP and heat.

### Tabs
| Tab | What you do |
|---|---|
| **Lab** | Grow room (weed), then the event log. The cooking section shows as locked. |
| **Market** | Grow gear (pots, watering can, scissors: one-time) and grow supplies (seeds, soil). Supply prices change every 10 real minutes. |
| **Street** | Your clients by district: who's asking for weed (the tab shows a count, e.g. "Street (2)"), sell to them, or go find new ones. Shows each district's price and real bust risk. |
| **Upgrades** | Spend cash on permanent upgrades. |

### Products
| Product | Needs | Cook time | Base price | Unlocks at |
|---|---|---|---|---|
| Weed | grown, see Grow room | ~4 min + chores | $45 | start |
| Cocaine | 3 Raw Crop, 1 Precursors | 14s | $140 | **locked for now** |
| Meth | 2 Lab Supplies, 2 Precursors | 22s | $300 | **locked for now** |

Cocaine and meth are kept in the code with `locked: true` in `RECIPES` (src/game.js); remove that flag to bring one back (it previously unlocked at $500 / $3,000 earned). Each cook makes 4 units (+2 per Bigger Batches level). Ingredients: Raw Crop (~$8), Lab Supplies (~$14), Precursors (~$25), with price swings of 0.6× to 1.6× every 10 minutes. Recipes are deliberately abstract.

### Grow room (weed)
Weed is grown, not cooked, and works like a real (time-compressed) grow:
1. **Gear (one-time):** Pots ($25 each, max 6, each holds one plant and is reusable), Watering Can ($15), Trimming Scissors ($12).
2. **Supplies (used up):** Seeds (~$10) and Potting Soil (~$6) per plant.
3. **Chores take real time and you do one at a time** (you're one person):

| Chore | Takes | Needs |
|---|---|---|
| Fill pot with soil | 45s | 1 soil |
| Plant seed | 15s | 1 seed |
| Water | 30s | watering can |
| Harvest | 60s | scissors, plant ready |
| Trim & bag | 90s | scissors, buds dry |
| Clear dead plant | 10s | |

4. **Growing:** a plant only grows while it has water. Stages: Seedling → Vegetative → Flowering → Ready. About 4 minutes of watered growth to harvest (months in real life). One watering lasts 2.5 minutes (Drip Irrigation upgrade: +50% per level).
5. **Drying out:** a sprouted plant with no water loses health and dies after 2 minutes dry. A just-planted seed just waits for water. Plants don't wither while being watered or while you're away.
6. **Harvest → dry → trim:** harvesting gives up to 8 units (fewer if health was low). Buds dry for 90 seconds on the drying rack (1 to 2 weeks in real life), then Trim & bag turns them into sellable weed at 100% purity.

Shortest first harvest from a fresh pot: about 8 to 9 minutes. All timings are constants in `GROW` / `ACTIONS` in `src/game.js`.

### Clients (Street)
You can only sell to clients, and only when they ask. Each client runs on their own real-time clock:
- **They text you** when they want weed: "Mikey wants 2". The request **waits up to 3 real hours**. Sell before then (their usual amount, or whatever you have if you're short).
- After buying, they go **quiet for 2 to 6 real hours**, then text again.
- **Ignore a request** and they give up until next time. **Ignore 3 in a row** and they find another dealer.
- **New clients find you on their own:** the first after about 30 minutes, then roughly every 90 minutes at 50 REP (every 45 minutes at 100 REP, about 2h 15m at 0 REP).
- **Or go looking:** "Find a client" is a 5-minute chore in a district (it uses your hands like the grow chores).
- **Referrals:** selling good weed (80%+ purity) has a 15% chance the client sends you a friend in the same district.
- Up to 10 clients. Each sale is one bust roll for that district.
- Client timers keep running while the app is closed.

### Districts
| District | Price multiplier | Base bust risk per sale | Client buys per visit | Unlocks at |
|---|---|---|---|---|
| The Docks | 1.0× | 4% | 1 to 2 | start |
| Downtown | 1.4× | 10% | 1 to 3 | start |
| Uptown Club | 2.0× | 18% | 2 to 4 | start |
| Dark Web Market | 1.7× | 7% | 3 to 6 | $5,000 earned |

Real bust risk = base × (1 + heat ÷ 50), so at 50 heat it's doubled.

### Price formula
Price = base × product demand × district multiplier × (0.4 + 0.6 × purity) × (0.7 + 0.6 × REP ÷ 100).
- **Demand** per product drifts every 10 real minutes (0.5× to 1.8×) and drops a little with every unit you sell.

### Cutting (hidden for now)
**Weed can't be cut** (people don't really do that). Cutting only applies to cocaine and meth, so the Store tab is hidden while they're locked. The code is still there. Each unit of filler adds one unit of product and lowers purity (cutting 1:1 halves purity, which is still more total money).
| Agent | Cost | Danger |
|---|---|---|
| Baby Powder | $3 | none |
| Baking Soda | $4 | low |
| Creatine | $9 | very low |
| Sketchy Filler | $1 | high |

Dangerous filler can cause a **customer death** when you sell (see heat).

### Reputation (REP, 0 to 100)
- Selling product above 60% purity raises REP, below 60% lowers it.
- Higher REP means higher prices (up to 1.3×), but above 60 REP it also raises heat over time.

### Heat (0 to 100): only three sources, on purpose
1. **Busts:** +20 heat, lose 80% of stock (less with Hidden Stash) and pay a 15% cash fine. **Busts only ever happen when you sell**, never from time passing or from heat alone.
2. **High reputation:** above 60 REP, heat rises over time (at 100 REP: +12 per real hour before cooling).
3. **Deaths** from bad filler: +35 heat and −25 REP. (Can't happen right now, since weed can't be cut.)

Selling volume adds no heat. Heat cools by 6 per real hour (+4 per Lawyer level), so a bust (+20) takes about 3 hours to cool off. The bribe event also cools it.

### Upgrades
| Upgrade | Effect | Max level | First cost |
|---|---|---|---|
| Faster Gear | Cooking 15% faster per level (hidden while cooking is locked) | 8 | $150 |
| Bigger Batches | +2 units per cook (hidden while cooking is locked) | 8 | $200 |
| Lawyer | Heat cools faster | 6 | $300 |
| Hidden Stash | Busts take less stock | 5 | $250 |
| Drip Irrigation | Plants stay watered 50% longer | 4 | $180 |

Costs grow with each level.

### Random story events (25% chance every 10 real minutes, only while playing)
Informant talking (your next sale has double bust risk; shown on Street) · Rival crew hits your stash (−30% product) · Border seizure (−40% ingredients) · Celebrity scandal (demand up) · Marketplace shutdown (+$150) · Bribed cop (pay $100, −20 heat).

### Saving and offline
Auto-saves on the device. While the game is closed, up to 7 days of real time count: your current chore finishes, plants grow as long as their water lasts, buds dry, clients text (and give up if you don't answer), new clients find you, heat cools and prices move. No events, busts or plant deaths happen while away. Saves from the previous version are upgraded automatically (your cash and stock are kept).

### Not built yet
Customer types, eras, achievements, more products and districts, sound, a proper balance pass. See *Next ideas* below.

## Content rule (important)
Real drug names and crime-story events are fine. **Do not add real synthesis details** (real chemicals, quantities, steps) or real-world guidance on which substances cut which drugs or in what amounts. Recipes use generic inputs (Raw Crop, Lab Supplies, Precursors). Cutting-agent numbers are arbitrary game balance.

## Files
- `src/game.js`: all game logic and balance constants, no DOM (testable in Node).
- `src/ui.js`: rendering, input, save/load (localStorage key `backroom-save`, bump `VERSION` and extend `migrate()` in game.js when the save format changes).
- `src/style.css`, `index.html`, `manifest.webmanifest`, `icon.svg`: the PWA.
- `src/version.js`: build number and release notes. **On every release bump `BUILD` (currently 11) and add a `NOTES` entry**: installed copies compare `BUILD` to offer the update, and show the notes in the menu.
- `sw.js`: service worker. Network-first (always tries the live site), falls back to the cache offline.
- `test.js`: logic tests.
- `android/`: Gradle project for a WebView app that loads `https://wh173-0u7.github.io/Drug/`. Signed with a fixed key committed in the repo (fine for sideloading, not for Play Store).
- `.github/workflows/build-apk.yml`: on every push to `main`, builds the APK and republishes it as the `latest` release.

## How updates work
Push to `main` → GitHub Pages redeploys (about a minute) → the installed app picks it up. No reinstall.
- **Menu (☰, top right):** shows your build and whether an update is out, with **Check for updates**, **Update now**, an **auto-update** toggle, and **What's new** notes for every build (plus what's coming, when an update is ready).
- The game checks for a new build when it opens, when you come back to it, and every 5 minutes while open. When one is out, a blue **"Update ready · tap to update"** bar appears.
- **Auto-update** (on by default): when you open or return to the app and an update is out, it installs it by itself. It never reloads in the middle of playing; then you get the bar instead.
- Updating saves first, reopens on the same tab, and shows "Updated to build N ✓".
- Offline, the app opens the last version it saw.
- Only changes to `android/` (app name, icon, permissions) need a new APK install.

## Status / where we left off
- Game logic and tests pass (`node test.js`). The UI was checked in headless Chromium at Nothing Phone 2 size (412×915): all 5 tabs lay out without overflow, no console errors, cook/buy/sell flow works. Fixed: the 500 ms re-render was replacing buttons mid-press (dropped mouse clicks); Street now shows the real heat-adjusted bust risk. Still not tried on the actual phone.
- GitHub Pages was enabled by the owner. The Pages build succeeded; the site itself wasn't reachable from the dev sandbox, so it's unverified.
- The APK built successfully and is on the `latest` release (about 8 KB). The owner **could not download it on their phone** (Nothing Phone 2, Android, Chrome). Likely causes: Chrome's unsafe-file block, or the link opened in another app. Not yet resolved. They needed to try the release page and tap Keep. Waiting on exact error wording.
- The APK has never been installed or run, so the WebView wrapper is untested.

## Next ideas
- Check the app on the phone.
- Grow room ideas: seed strains with different yield/quality, grow lights, a bigger room, hiring a grower to do chores, making buying supplies take time too.
- Clients: preferences (strain, quality), bigger orders as trust grows, phone notifications when a client texts (needs an APK change).
- Balance: plants and chores run in minutes while clients run in hours; consider slowing growth to match.
- Real-case "eras" (e.g. 1980s cartel era, marketplace era) at the level of public history and headlines.
- More districts/products, achievements, balance pass (nothing has been playtested).
- Optionally wrap with Capacitor for a bundled/offline-first build or a Play Store release.
