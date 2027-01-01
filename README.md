# Burner

Offline-first mobile tycoon game about running a drug business. Real drug names and story events loosely based on real cases; production itself is abstract.

## Play it
- **Android app (APK):** https://github.com/WH173-0U7/Drug/releases/download/latest/Burner.apk
  - Install once. After that the app updates itself from the website whenever it opens (see *How updates work*).
  - If Chrome blocks it, open the release page instead, https://github.com/WH173-0U7/Drug/releases/tag/latest, tap `Burner.apk`, then tap **Keep** / **Download anyway**. Open it from Files and allow "Install unknown apps" for Chrome or Files when asked.
- **In a browser / iPhone:** https://wh173-0u7.github.io/Drug/ (share this link with Apple users). On iPhone/iPad open it in **Safari** → Share → **Add to Home Screen**: it gets the Burner icon, opens full screen, works offline and updates itself. Saves stay on that device. On Android Chrome: menu → Add to Home screen.
- **Locally:** `python3 -m http.server`, then open `http://localhost:8000`. Tests: `node test.js`.

## What's in the game (progress so far)
You grow weed, buy pills, tabs and powder from your plug, and later make your own in the Lab.

The loop: **buy gear and supplies (shops on the map in Maps) → grow weed (Grow) → sell to clients (Messages) → buy upgrades (Upgrades app).** **Everything runs on the real clock** (there are no in-game days). You start with **$200.00, a shack with room for 2 pots, 5 g of weed to sell while your first plants grow, and no gear** (50 REP, 0 heat). Money shows cents and weights show decimals. The header shows cash, bagged weed, REP and heat, plus the ☰ menu (**Settings**, **Help**). The **Activity** log (times, icons, filters) is Activity. Every log entry is timestamped and tagged (💵 sale, 🌱 grow, 💬 client, 👷 crew, 🚨 heat, 📰 news, 🏠 base). A strip at the top of every screen shows the chore you're doing. Timers show hours, minutes and seconds (e.g. `2h 05m 30s`).

### The burner phone (layout)
The game is laid out like a burner phone (`src/ui.js`: `APPS`, `phoneView`, `appTop`, `setTab`). It opens on the **home screen**: a big clock and date (and city), a **Today** card (up to 3 clients waiting with Reply, the plug's unread text, plants ready / thirsty / dead, dried batches to trim, plug drop-offs, bills owed or due within 3 days, a raid coming, lying low, crew on shift), the app grid (Bank, Garage, Crew, Scanner, Listings, Upgrades, Activity, Settings), the getting-started checklist (a fold, ✕ dismisses it; it and the Today card share a scrolling area, `.homefeed`, so the home screen itself never scrolls) and a dock (Messages, Grow, Stash, Maps). App icons carry badges (unread chats; plants ready or dead plus dried batches; bills owed; a raid coming). Each app has a sticky title bar with ‹ (home), and its sections as tabs; apps zoom open from their icon. Chats (`threadHtml`) show day lines, the time on each text and grouped bubbles, with the reply bar pinned to the bottom (`body.inchat`); incoming texts show as a heads-up notification (`#textpop`). Android/browser back closes what's on top (away card, menu, open chat), then returns to the app you jumped from by a link, then to the home screen; on the home screen it asks for a second press to exit. Old `tab:sub` links map to apps in `goto` (`msgs:@plug` opens the plug's chat; `data-chatgo` opens a client's chat). **Full screen:** the Android app hides the system status and navigation bars (`immersive()` in `MainActivity.java`, re-applied on focus; an edge swipe shows them briefly), and the web manifest asks for `fullscreen`. The game shows no fake status bar (the space goes to the game) and always shows its own nav bar (`#navbar`: ◀ back = `goBack()`, ● home closes sheets and chats and opens the home screen, ☰ toggles Settings). The side job (a 4 h shift) is in Bank while cash plus bank is under $500, not on the Today card. The Android app's `BurnerHaptics` bridge (`MainActivity.java`) ticks when an app opens; in a browser it falls back to a short vibration where supported.

**While you were away:** after 15+ minutes away, `catchUp` builds `s.away` (sales, day job, bills, plug drop-offs and debts, new and lost clients, texts waiting, plants ready or dry, batches dried, crew and heat events) and the UI shows it as a card until you tap Got it. Saves record `s.lastSeen` as how far the game has actually run, so a paused app catches up instead of losing the time.

**Android permissions:** internet, vibrate, and notifications. The game asks for notifications once, on the first launch of an app that has the bridge (`askedNotify` in localStorage). ☰ › Settings › Phone shows the bridge status, with Test vibration, Allow notifications and Test notification buttons. The page can call `BurnerNotify.allowed()`, `BurnerNotify.ask()` (shows Android 13+'s permission prompt) and `BurnerNotify.show(id, title, text)` when a feature first needs them. When you leave the app, `G.upcoming(s)` (clients' next texts, pre-written so the notification matches what lands in the chat, moved to the morning if due overnight; the next new person reaching out, id 6100, generic text since who it is isn't rolled yet; harvest ready / pot dry / drying done; plug drop-offs and debt due; day-job shift over) is handed to `BurnerNotify.schedule(id, ms, title, text)`; the phone fires them via `AlarmManager` (`Alarms.java`, inexact so no extra permission) and they're cleared with `BurnerNotify.clear()` when you come back. Each kind can be switched off in Settings › Phone (`alert:<kind>` in localStorage). **While you're playing**, a text that arrives (client or plug) shows a banner at the top (`#textpop`, 5 s, tap to open the chat) with a haptic tick; not for the chat that's open, nor for what came in while you were away (the away card covers that). It follows the Client texts switch.

**Top bar:** cash, bank, REP and heat, plus ☰ (Settings and Help; the Settings app opens the same sheet).

| App | What you do |
|---|---|
| **Messages** (dock) | **Chats**: what you're selling (summary, change it in Stash), Mark all read, your plug pinned, then *Waiting on you* (soonest first) and *Earlier*, each with a tier tag (User / Regular / Dealer / Wholesale, New for numbers you haven't dealt with). **Contacts**: saved A–Z, unknown numbers. No way to go looking for clients: they find you. |
| **Grow** (dock) | **Pots** as two-across cards (needs you first, then a "Growing fine" fold; seed count on top; Premium tag). **Drying**. **Press** (only once you have a press or plug pills). Gear is bought at the shops on the map. |
| **Stash** (dock) | Each product: amount, grade, street price, plug price, drought/flood tag and its Selling switch; seeds; what's locked; the secret stash. |
| **Maps** (dock) | A drawn map of the city (`mapsView`, `SPOTS`, `mapSvg`; a list of the same spots under it). Pins: **Your places** (base, bills, go between them), **Airport** (flights to your places, flight bag, cities), and shops that sell instantly: **Green Thumb Hydro** (grow, harvest, odor gear), **Westside Medical Supply** (press gear, fillers), **Corner Mart** (scale, baggies), **Cash & Pawn** (laptop), **Auto Sales** (vehicles). ‹ on a spot goes back to the map. What each shop sells: `SHOP` in ui.js. |
| **Bank** | Deposit / withdraw, cash-report warnings, Paying (how you pay), monthly bills (each place, lawyer, vehicles), and a side job (a 4 h legit shift) while cash plus bank is under $500. |
| **Garage** | Vehicles you own (who drives, sell); the dealer is on the map. |
| **Crew** | Two departments (build 135, `crewView`): Growers grouped by the place they are working at, then off shift, with "Book all" (`bookAll`); Runners grouped by out or free. One row per person; tap for their ID card (stats, book hours, let go). |
| **Scanner** | Heat, the police case, lie low, and the Lawyer. |
| **Listings** (`realty`) | The only place to rent or buy buildings (`realtorView`), with a city picker once more than one is open. |
| **Upgrades** (`shop`) | Upgrades to your place. |
| **Activity** | The full log with filters. |


### Products
| Product | Needs | Cook time | Base price | Unlocks at |
|---|---|---|---|---|
| Weed | grown, see Grow room | ~7 days + chores | $10 per gram | start |
| Xanax | the plug | 2–4 h delivery | ~$5 a bar (costs ~$2.25) | start |
| LSD | the plug | 2–4 h delivery | ~$7 a tab (costs ~$3) | REP 55 |
| Adderall | the plug | 2–4 h delivery | ~$8 a pill (costs ~$4) | REP 60 |
| MDMA | the plug | 2–4 h delivery | ~$14 a pill (costs ~$6) | REP 65 |
| Meth | the plug or the Lab | 2–4 h delivery | ~$40–78 a gram by area and REP (costs ~$22) | REP 68 |
| Cocaine | the plug or the Lab | 2–4 h delivery | ~$80–156 a gram by area and REP (costs ~$55) | REP 72 |

**Sold by the gram (build 123, save v44):** cocaine and meth are `PLUG` entries with `unit: 'gram'` (`byGram(r)`): whole grams, "3 g of cocaine" (`amount`), no pill looks in the price. Clients: users 1–2 g, heavy users 3–7 g, dealers 28–56 g, wholesale 250–500 g. Meth sells best at the Docks, cocaine Uptown (`bias`). The old cook system (`RECIPES` cooking, Raw Crop / Lab Supplies / Precursors, cutting agents, Faster Gear / Bigger Batches) was removed; v43 saves drop those fields.

### The plug (pinned in Messages)
**Supply limits and tiers (build 111, save v41):** each plug gets a monthly amount per drug (`STOCK`: Xanax 600, LSD 400, Adderall 500, MDMA 300 units, meth 400 g, cocaine 250 g, × tier × (0.6 + trust/100)); orders count against it (`plug.stock`), and it refills every 30 days (`restockAt`, `restockClock`). The cap is fixed at each refill (`plug.capTrust`, build 134; the chem contact does the same): trust you earn mid-month raises the next refill, so buying them out really empties them. Seeds and fillers aren't limited. `TIERS`: Street plug → Connect (REP 70: 3× stock, 15% off, 100 min, 3,000 max a drop) → Source (REP 85: 8×, 30% off, 500 min, 8,000 max). At the next tier's REP the plug offers an intro (`plug.intro`, `tierClock`); `takeIntro(s, yes)` swaps in a new contact (orders in transit carry over; debt must be paid first); no = asked again in 7 days. No heat from any of it.

A supplier you text: a named contact with their own number (names are retired like everyone else's). The thread works like texting: **What you got?** (they reply with today's price per unit) and **Any deals?** (they reply with the bulk discounts: 10% off 50+, 20% off 100+, 30% off 500+, 1,000 max a drop). To order, pick the product, type how many and tap Send; they reply with the total, or tell you you're short. You pay up front and it's dropped off 2–4 real hours later (works while the app is closed; they text when it's dropped). Plug prices drift a little over time. Your first order of a product puts it on what you're selling (you can turn it off in Chats). Pills carry a bit less cop risk than weed for Adderall (0.8×); MDMA (1.3×) and LSD (1.2×) carry more. Settings live in `PLUG` / `PACKS` in `src/game.js`. Only one plug at a time; `newPlug()` makes a fresh one (name, number, empty thread), ready for a future "your plug got burned, find a new one" feature.

**What the plug sells grows with your REP, cheapest on the street first (owner's request):** Xanax and regular seeds from the start; LSD at REP 55, premium seeds at 58, Adderall at 60, MDMA at 65, meth at 68, cocaine at 72 (`PLUG[r].rep`, `SEEDS[r].rep`). Once reached it stays unlocked (`s.unlocked`), and the plug texts you. Locked items can't be ordered or put on your selling menu.

**Seeds come from the plug** (illegal, so not in any shop): regular ($8, genetics 0.8, 50 max a drop) and premium ($15, genetics 0.95). Planting uses premium first.

**Weed quality** (`s.purity.weed`, 0–1; graded Schwag < 0.66 ≤ Mids < 0.76 ≤ Good < 0.88 ≤ Top shelf): a batch = seed genetics × (0.75 + 0.25 × plant health) × drying (0.85, +0.075 rack, +0.075 dehumidifier). Batches mix into your stock's average; it goes stale toward 0.7 without a vacuum sealer. Weed price × (0.3 + 0.8 × quality); REP per sale (quality − 0.5) × 2. Clients react: top shelf sometimes gets talked about (extra buzz, they come back sooner); mids and schwag can get complaints (they wait longer). New games start with 5 g of Good (0.875).

**Market** (`MARKET`): every 10-minute market tick there's a 1-in-120 chance (about once per 20 hours of play) that one of the drugs you deal right now (weed, and what your plug sells you) hits a **drought** (street ×1.35, plug ×1.6, and the plug loses half of what's left of it this month: `droughtCut`; no per-order cap, build 125) or a **flood** (street ×0.75, plug ×0.8) for 2–5 real days. The plug texts about pill events; weed events go in the news. Shown in Drugs › Stock.

**Relationship** (`PLUG_REL`): trust 0–100 (starts 25), shown in the chat header as Cold / New / Solid / Tight. Each paid order builds it (+2, more for big orders); texting an order you can't pay for costs 2; going quiet over 14 days slowly drifts it down to 20. Cold (under 15) means prices 15% up; above 40 prices come down, to 10% off at 100. At 50+ the plug offers to **front** you when you're short (up to trust × $20, one front at a time): take it and you owe the full price in 3 days (**Pay back** in the chat, partial payments OK). Paying on time +5. Late: a text a day, −10 then −5 a day, and after a week they cut you off (trust 0, no orders) until you pay. No heat from any of this.


### Grow room (weed)
Weed is grown, not cooked, and works like a real (time-compressed) grow:
1. **Gear (one-time, real retail prices):** Pots ($8, 5-gallon fabric, reusable; how many fit depends on your base), Watering Can ($15), Trimming Scissors ($15), Outlet Timer ($12, needed to flower).
2. **Supplies (used up, fixed prices):** Seed $12 each; potting soil $18 per 50 L bag, which fills 2 pots.
3. **Chores take real time and you do one at a time** (you're one person):

| Chore | Takes | Needs |
|---|---|---|
| Fill pot with soil | 45s | half a bag of soil |
| Plant seed | 15s | 1 seed |
| Water | 30s | watering can |
| Harvest | 60s | scissors, plant ready |
| Trim & bag | 90s | scissors, buds dry |
| Clear dead plant | 10s | |

4. **Growing:** a plant only grows while it has water. Stages: Seedling → Vegetative → Flowering → Ready. Time scale: **one real week covers a whole grow.** About **7 days** of watered growth to harvest (3 to 4 months in real life: seedling ~2 weeks, veg ~4 to 6, flower ~8 to 10). One watering lasts about a day, so a plant needs about 7 waterings (Drip Irrigation upgrade: +50% per level).
5. **Drying out:** a sprouted plant with no water stops growing, loses health and dies after about a day dry. A just-planted seed just waits for water. Plants don't wither while being watered or while you're away.
6. **Harvest → dry → trim (real weights):** a healthy plant gives about **400 g wet**, which dries to about **100 g** (buds lose ~75% of their weight; real indoor potted plants yield roughly 50 to 150 g). Low health gives less (down to 40%). Buds dry for 1 day (7 to 14 days hanging in real life), then Trim & bag adds the dry grams to your stock (quality 85% to 100% depending on drying gear).

Shortest first harvest from a fresh pot: about 8 days (plant to bagged weed), less with gear; the starter 5 g and the side job carry you until then. Balance: a healthy pot makes ~100 g a week (~$1,000), so a 2-pot shack makes about $200 a day: real monthly rent and bills matter. Income was slowed on purpose (build 36) so bills on the real clock count. All timings are constants in `GROW` / `ACTIONS` in `src/game.js`.

### The city grid (Maps, build 148, save v51)
Owner's request: the map is a procedurally generated grid of blocks you can tap, and every block is something. The basics are in; more is meant to be built on it (territory features, gangs doing things).
- **Layout:** `cityMap(s, cid)` builds a city from `s.mapSeed` + the city (nothing else is saved): 6 columns by 7 rows (8 in the big cities), a band of blocks per neighborhood (docks, downtown, uptown; side by side or stacked, either way round), and water at the edge or a river through town with bridges. Each city gets the airport (two blocks), 6 shops (`MAP_SHOPS`), the bank, a police station downtown, one rival gang hideout per neighborhood (`GANGS`, made-up names), the shack and the 7 buildings on the market (`NEARBY`). The rest is ordinary city (`FILL`), free for later.
- **Who holds what:** `cityBlocks(s)` puts your places on their blocks. **Owner:** `you` = bought, so it's your territory (`territory(s)` counts them), `rent` = a hideout you rent, `gang`, `police` or nobody. Places from older saves with no fixed building take a free block.
- **On screen:** `drawCity` in ui.js draws it once per layout; the blocks are buttons on top (`data-block`, shops open right away). The card under the map shows the block you tapped: go there, heat and case, how strong that neighborhood's gang is (`rivalAt`), or See listing. Renting and buying stay in the Listings app (owner's rule), which now shows each building's neighborhood.

### Bases (Maps)
Your base sets the limits and drives progression. **Bills run on the real clock:** rent (the listed monthly amount) plus the metered power are billed together every **30 real days**. You start with the first month's rent paid, and moving in pays the first month at the new place. If you can't cover a bill, you owe the rest and it comes out of your cash automatically as money comes in. **Each place is billed on its own: rent (property tax if you own it), power, and water** (about 2.5 gal a day per growing plant at ~1.6¢/gal, `WATER_DAY` = $0.04). Power and water are only billed while something is growing there. **Still owing 30 days after a bill was due gets you evicted** (notice 7 days before). With several places you lose only that one: its pots and plants are sold for half, its gear goes to the place you're at, its crew comes with you, you grab its stash, and its debt follows you. With only one place you land back in the starter shack, extra pots (and their plants) are sold for half, crew you have no room for walk, Drip and Stash stay behind, gear that doesn't fit goes into storage, and what you owe still follows you. Home shows monthly rent, estimated power per month, power used so far and a countdown to the next bill. **Power:** gear that plugs in uses electricity while plants are growing, at real rates ($0.16/kWh), metered per real day: LED light $0.36, clip fan $0.08, portable AC $1.92, dehumidifier $0.58, carbon filter fan $0.38 per unit. Only the units your growing plants need run (spares stay unplugged). Pots, gear and stash stay at their own place.

**Listings (Listings app):** each open city has a fixed set of nearby buildings (`NEARBY`, `cityListings`, seeded by city so every save sees the same addresses and prices): two apartments, two houses, two warehouse units and a farmhouse. They stay on the market until you rent or buy one; give it up and it's back (`refreshListings`, places remember their listing as `prop.lid`). No browsing, no expiry.

**Buying outright:** every listing can also be bought (`price`, about ±20% around the type's price: shack $45k, apartment $240k, house $420k, warehouse $1.5M, farmhouse $2M), and you can buy any place you rent now (Maps, two taps). An owned place pays property tax instead of rent (`TAX_YEAR` 1.5% of the price a year, billed monthly: ~$300/mo on a $240k apartment) and can't be evicted; if its power and water bills go unpaid for 30 days the utilities are cut (`rent.off`): no power bill, and its plants stop growing until you pay. Raids don't take a place you own. **Several places (no straight upgrade):** renting or buying a listing adds a place; you keep the ones you have. Each place has its own pots, drying, gear, Drip and Stash upgrades, hiding spot and rent (`PLACE_KEYS`; the one you're at is unpacked into the save, the others sit in `s.others`). Go between them in Maps (not in the middle of a chore there). Plants at other places keep growing and drying, their growers keep working, and phone alerts name the place. Growers work at the place where their shift was booked (`w.at`). Police watch your biggest grow and raid that place: with several places you keep half your product and supplies, and only that place's growers are arrested. **Browse listings** in Maps from the start (a 10-minute chore on your phone: the phone you're playing on is the dealer's phone). You get 3 listings, each up for 24 hours, mostly one type up, sometimes two, sometimes the same type. Each listing has its own move-in cost, rent and pot space (about ±20% around the type's typical numbers below). The type sets which equipment fits, upgrade caps and lab space.

| Type (typical numbers) | Move-in | Rent / month | Pots | (old crew room, unused) | Equipment that fits | Lab space | Upgrade caps |
|---|---|---|---|---|---|---|---|
| Shack (start) | — | $500 | 2 | 0 | small gear (all Basics, timer, light, fan, meters, nutrients, rack, jars, sealer) | no | Drip 1, Stash 1 |
| One-bed apartment | $5,000 | $1,400 | 4 (+4 per tent, 1 tent) | 1 | + tent, carbon filter, dehumidifier | no | Drip 1, Stash 2 |
| House | $25,000 | $2,000 | 8 (+4 per tent, 2 tents) | 2 | + trimming machine, AC | no | Drip 3, Stash 3 |
| Warehouse unit | $120,000 | $4,500 | 24 (+4 per tent, 4 tents) | 4 | all (+ CO2) | yes | Drip 4, Stash 5 |
| Rural farmhouse | $500,000 | $3,000 | 50 (+4 per tent, 6 tents) | 6 | all | yes | none |

Lab space is where the Lab goes (Grow › Lab). Old saves were placed in the smallest base that fits their pots and crew.

### Gear (shops on the map, real retail prices)
Bulky gear **covers a set number of pots per unit**, so a bigger grow needs more units (the shop shows how many of your pots are covered; units cover pots in order). Small items are one per operation. Gear that doesn't fit your place goes into storage.

| Group | Item | Price | Covers | Effect |
|---|---|---|---|---|
| Basics | Watering Can | $15 | | needed to water |
| | Trimming Scissors | $15 | | needed to harvest and trim |
| | Digital Scale | $25 | | without one you eyeball bags and give away ~10% extra |
| | Laptop + VPN | $600 | | access the Dark Web Market (also needs $5,000 earned); seized in a base raid |
| Grow | Outlet Timer | $12 | 4 pots | 12/12 light schedule: **plants can't flower without one** (they stall at the end of veg) |
| | LED Grow Light | $100 | 2 pots | +25% yield |
| | Clip Fan | $25 | 2 pots | airflow, stronger stems, no mold: +5% yield |
| | Soil Moisture Meter | $12 | | warns you (log + tag) when a plant is getting dry |
| | pH Meter | $20 | | +10% yield |
| | Nutrient Kit | $45 | 6 pots | +15% yield |
| | Grow Tent (2×4 ft) | $120 | | +4 pot spaces each (apartment 1, house 2, warehouse 4, farm 6) |
| | Portable AC | $400 | 8 pots | plants grow 10% faster |
| | CO2 Kit | $500 | 20 pots | +20% yield |
| Harvest | Drying Rack | $30 | 4 harvests | drying quality (see below) |
| | Dehumidifier | $220 | 10 harvests | drying quality (see below) |
| | Curing Jars (set) | $30 | 4 pots | weed sells up to 10% higher (share of pots covered) |
| | Vacuum Sealer | $80 | | stock stays fresh; without it stored weed slowly goes stale (−3% quality per real day, down to 70%) |
| | Trimming Machine | $250 | | trimming 3× faster (90s → 30s) |
| Stealth | Carbon Filter + Fan | $150 | 8 pots | hides the grow smell: a police case builds up to 30% slower (share of pots covered) |

- **Drying quality:** buds dried without gear come out at 85% quality; a drying rack adds 7.5% and a dehumidifier 7.5% (100% with both). Quality sets price and REP.
- Yield effects stack (multiply). Small gear fits anywhere; tents, carbon filter and dehumidifier need an apartment; trimming machine and AC a house; CO2 a warehouse.

### Crew (Crew)
It's an illegal business, so you can't hire strangers: **only trusted clients** (★, 3+ purchases from you, saved contact) can be hired, from their chat. Hiring takes them off your client list. Crew **don't live at your place**, so your base doesn't limit them (up to 8 people per city). Instead you **book paid shifts** for growers when you need help: type the hours (1–12 at a time, more can be added while on shift) and pay up front. Off shift they do nothing and cost nothing; when a shift ends they finish the job in hand and go home.
- **Grower** ($15/h): does grow chores on their own during a booked shift, most urgent first: harvest, water thirsty plants (under 35%), trim dry buds, clear dead plants, plant, fill pots, then top up any pot under 90% (driest first) so a paid hour isn't spent idle. **They cover every place you have in that city** (builds 156 and 158): plants to harvest, thirsty ones and batches to trim at another place nobody is on (`findUrgent`, `callFor`) come before the small jobs where they are (clearing, planting, filling, topping up), and with two or more growers at one place, one leaves for it right away. With nothing left to do where they are, they head to the place with the most work not already covered (`growerMoves`). The drive is `ACTIONS.drive`, 10 min; nobody sets off with less shift than that left. `crewClock` runs chores back to back within a step, so one-minute steps while away don't slow them down. Crew lists each place with what it still needs and who's there or on the way (`coverHtml`). They bring the hand tools: one watering can and one pair of scissors in the city is enough for them (`kit`, `cityTool`); you still need one where you work yourself. Every tick `crewCheck` makes sure a grower is at a place you have and that a job ends where it started. Idle on shift, Crew says what they're waiting for (`growerNeeds`: watering can, scissors, seeds, soil); when a shift ends, Activity lists what's still to do in the city (`cityTodo`, `shiftsOver`). Letting them go (or losing the place) mid-job gives the soil or seed back (`dropJob`).
- **What's shared in a city and what isn't:** product, supplies, cash and crew are the city's. The scale, laptop, jars and sealer work from any of your places there (`townHas`, `jarShare`); all other gear only works at the place it's in. Home, the Grow badge and the away card cover every place in the city (`needsYou`, `awaySummary`). Lab orders go to the city they were ordered in (`order.city`). Uses your supplies and tools, works alongside you, and never on the same pot as someone else.
- **Runner** (a cut, not a wage: `CREW.roles.runner.cut` = 15% of each sale they deliver, taken from the cash when they hand it over; `w.runs` and `w.earned` are tracked so the cut can later grow with experience via `runnerCut(s, w)`): no shifts to book, and they **only go when you send them** (`sendRunner(s, name, d, first, only)`, `sendBlock`, `freeRunners`): **Send <name>** in a client's chat (one free runner), or **Who goes** in the run planner (any runner, up to 5 stops). Same trip times as you, faster with a vehicle you give them. Since build 126 they never pick clients on their own, so nothing goes out while you're away unless you sent it. Stops while you lie low. Save v38 refunds runners' unused paid hours ($12/h) to the bank. Runners don't screen clients (except rumored ones): if they deliver to a cop and it's a bust, the runner is arrested.
- **Jail (`JAIL`, `s.jail`, build 141):** an arrested runner leaves `workers` for `s.jail` (you lose the deal's product, heat +10 as before, no fine). `bailFor(value, priors)`: half the deal's value, $500–$10,000, +50% per earlier arrest, paid from the bank then cash (`bailOut`). They keep their crew spot; after 7 real days without bail they take a plea and are gone (`jailClock`), or free the spot right away with **Leave** (`leaveInJail`). Shown on top of Crew › Runners, on the Today card and as a badge on the Crew app; the phone warns a day before. A flagged client's chat reminds you a runner can take the fall. Growers caught in a raid (on shift there) are still gone for good. A bust ends the run, yours or a runner's: the stops after it are still waiting. A runner who can't make a sale says so in Activity. Someone who dies from a batch had already paid: it counts as a sale and the runner gets their cut. Gear in use can't be sold (`sellToolBlock`: a tent with pots in it, a reactor with a batch in it). Notifications (`upcoming`) skip texts that won't come: closed to new clients, the line cut off, or you'll have landed in another city by then.
- **Crew belong to a city (build 142):** `workers` and `jail` are in `STOCK_KEYS`, so they stay behind when you fly like your stock does. While you're gone, booked growers finish their shift (`crewClock` through `withPlace`), runners who were out finish their run (`awayRuns` + `withCity`; the money, heat and any arrest land in that city) and jail timers run; bail can be wired from anywhere. `crewIn(s, city)`, `crewCities`, `allCrew`, `allJail` read across cities. A vehicle's driver has to be crew in the vehicle's city. Losing a city's last place sends its growers home, still on your crew. Save v47 puts existing crew in the city of the place they were hired or last booked at.
- Let someone go with **Let go** (tap twice).
- Your crew keeps working while the app is closed.

### Running costs (build 145)
- **Refills** (`REFILL`, `s.left[id]` per place): nutrients and CO2 last 14 days of growing at full use, a carbon filter 90 (it also wears while ripe plants wait). At zero the gear does nothing (`covered`/`coverage`). A plant's nutrient and CO2 bonus counts only the growth it was fed for (`p.fed`, `p.gas`). Keep a refill under half the gear's price, or selling and rebuying gets cheaper.
- **Baggies** (`ing.baggie`, `PACK`): required for every client sale, 1 per 28 g or 50 pills. Orders on the way have theirs set aside (`packsFree`).
- **Restock** (`s.pay.restock`: hand / auto) buys refills and baggies on its own, paid like bills.
- **Phone** (`PHONE`, `s.phone`): $30 a month. Unpaid: the client clock stops until there's money. New number (Scanner, $45, once a month): halves the case, drops clients with under 3 buys and no open order.
- **Deposit** (`P.deposit`, `moveIn`): a month's rent on top of move-in for new leases. Back to the bank on `moveOut` (less metered power and water) or when you buy the place; lost to a raid, and to an eviction (it goes toward the debt).
- **Closing costs** (`CLOSING`, `buyTotal`): 3% on top of any property price.

### Moving apps (build 144)
Hold a home screen app (450 ms) to start arranging, then drag it. Within the grid or the dock the others shift; between them two apps swap, so the dock always has 4. Done, back, home or an empty spot ends it. The order is per phone (localStorage `homeApps`, not in the save); `homeLayout()` repairs old or broken ones and adds new apps to the end of the grid. Reset: Settings › Appearance. A new app only needs `APPS` plus `GRID`.

### Paying (build 143)
- **Buying things:** pick cash or bank on the confirm tap (`payBtns` in ui.js), or set a default in Bank › Paying or Settings › Gameplay (`s.pay.buy`: ask / cash / bank). `payOptions(s, amt, keep)` lists what covers it alone; if neither does, both are used together. The UI sets the pick with `payWith(how)` around the tap and game code pays with `spend(s, amt)`. Shops, gear, pots, upgrades, vehicles, property, flights, the lawyer's first month and bail all work this way.
- **Automatic payments** (bills, gas, repairs, the lawyer's month) use `payFrom`, which takes from `s.pay.bills` first (bank by default) and the other for the rest.
- **Cash only:** your plug, the chem contact, crew wages.
- A new purchase needs `spend()` in game.js, its button in `BUY_ATTRS` and its price in `costOf` (ui.js).

### Clients
- **Chats** are sorted into Waiting on you, On the way (someone is delivering to them: `carrier(c)` in ui.js, `enRoute` in game.js; shows who and how long; their patience is paused) and Earlier. The Today card has one row for all orders on the way.
- **Portrait detail (build 135):** who someone is (skin, hair color, style, clothes, glasses, beard) comes from the first random stream `R`; extra detail (jaw, age, haircut variant, clothes cut) from `R2`. Add new detail with `R2` so known faces never change.
- **Portraits follow gender (`faceSvg(name, kind, sex)`, build 133, owner's request):** always pass the person's `sex`. `HAIR_F` / `HAIR_M` hold the styles; beards, stubble and heavy brows are men only, lashes and lip color women only. New names come only from `CLIENTS.male` / `CLIENTS.female` (`unisex` is kept to read old saves).
- **Habits grow (`CLIENTS.growth`, `orderCap`, `orderUp`, `growHabit`; build 132, owner's request):** every 3 full orders of a product at decent quality (purity ≥ 0.6), a light user, heavy user or dealer steps their usual amount up: weed along a ladder (1, 2, 3.5, 5, 7, 10, 14, 21, 28, 42, 56 … g), pills and grams about +25%. Cap = 2× the biggest normal order for their tier (weed: 7 g light, 28 g heavy, 224 g dealer). Wholesale stays put. Counted in `c.grown[r]`; they sometimes text it in their voice (`VIBES[].more`). The client info shows Order size (Growing, up to X / At their max / Steady).
- **Personalities (`VIBES`, `vibeOf`):** every client texts in one of 8 voices (Laid-back, Polite, Hyper, Nervous, Blunt, Party, Chatty, Impatient) from first text to last: asks, follow-ups halfway through the wait (`nudge`), giving up, thanks, reviews, and replies to "I'm out" and offers. Stored as `c.vibe` on new clients; older saves derive it from the name. Cops get voices the same way (no tell). Shown as Vibe in the client info once you've met.
You can only sell to clients, and only when they ask. Each client runs on their own real-time clock:
- **Messaging:** every client texts from their own made-up number (`(XXX) 555-01YY`, the range reserved for fiction). New numbers show as just a number. Once you've dealt with them they tell you their name; **save the contact** when you trust them (only saved contacts can be hired). Each chat has a thread, the waiting request with Send / No, Save, Hire and Block, and a **contact page** (tap the name or the **i**; build 150, owner's request: stats don't go above the first text) with what they prefer, known since, orders, total spent, total bought per product, last deal, ignored requests, referrals, who vouched for them and any red flags (the **i** carries a red count). The plug and the chem contact have one too (trust, refills, what you owe, what's not on the menu yet), and their menu folds out right above the order box.
- **What you're selling:** toggles at the top of Chats (weed on at the start). Clients only ask for things you're selling, and new people only come for those. A client whose only products you've stopped selling goes quiet and, after 3 rounds of that, finds someone else.
- **Out of it?** Answer a request with **I'm out**: they're fine with it (it doesn't count as ignoring them) and check back sooner than usual. Or **Offer** something else you have: pick the product, type the amount (once per request; offering way more than they usually take makes a yes less likely): they'll likely take something they already use, sometimes something close (Adderall/Xanax, MDMA/LSD), less often anything else, and big buyers rarely. Some who try it add it to what they buy. Turned down, they back off like you were out.
- **What they want:** most clients only use one thing (weed, or one plug product); about 1 in 4 also buys a second product. A referred friend usually wants the same thing as the client who sent them.
- **They text you** when they want something: "need 5 MDMA pills". The request **waits a few real hours** (longer for big buyers, see Waits). Sell before then (their usual amount, or whatever you have if you're short).
- After buying, they go quiet for a while (depends on the kind of buyer, below), then text again.
- **Kinds of buyer (fixed for life: a light user stays a light user):**

| Kind | Order | Texts again after | Waits | Shows up |
|---|---|---|---|---|
| Light user | 1 g, 2 g, eighth | 6 h–1 day | 6 h | always |
| Heavy user | eighth, quarter, half | 1–2.5 days | 9 h | more with REP |
| Dealer | ounce, 2 oz, QP (112 g) | 2.5–5 days | 16 h | from 40 REP |
| Wholesale | half pound, pound (454 g) | 5–10 days | 24 h | from 70 REP |

  Districts tilt the odds (Docks: mostly light users, no wholesale; Uptown: more heavy users; Dark Web: mostly dealers and wholesale). **Dealers and wholesale buyers only take their full order.** 
- **Daytime hours (`HOURS`):** people text from 10:00 to midnight on your phone's clock. A text due overnight comes the next morning (each person a little later than 10:00), new clients also only reach out in the daytime, and patience doesn't run down overnight. Phone alerts are planned for those morning times too.
- **Hand delivery (build 79):** selling takes your time like a chore: a trip there and back (`DISTRICTS[].tripMs` is the drive: Docks 20 min, Downtown 30, Uptown Club 40; times `RIDES[s.ride].mult`: on foot ×2 = 40 / 60 / 80 min, the only ride for now; vehicles are planned and will add entries to `RIDES`); the sale and its bust roll happen when you arrive. One at a time, so you can't do chores meanwhile; the client's patience doesn't run out while someone is on the way. Dark Web orders ship (instant). Runners go on foot. Cancel to turn back (the client keeps waiting).
- **Ignore a request** and they give up until next time. **Ignore 3 in a row** and they find another dealer.
- **New clients find you on their own:** the first after about 30 minutes; while you have fewer than 8 (not counting dealers and wholesale) someone new comes at least every 1.25 h (`fewWalkInMs`); otherwise about every 3 h at base (`walkInMs`), adjusted then based on REP and how much you've been selling (word of mouth: each sale adds buzz that fades by half every 3 days). Selling nothing at 50 REP: about every 12 hours; selling steadily: every 2–3 hours; faster with high REP. Stock doesn't matter: they come for what you say you sell.
- **No going out looking:** clients only come by word of mouth (walk-ins and referrals).
- **Referrals:** selling good product (80%+ purity) has a 30% chance the client sends you a friend in the same district.
- **How many clients (build 113, save v43): no fixed cap.** `TURF` in game.js: each neighborhood has a set number of buyers (`pool`: Docks 20, Downtown 30, Uptown 24, Dark web 30, × the city's size), rival dealers work each one (`s.rival[d]`, 0–1, starts 0.5) and you get a share = 0.15 + 0.35 × REP/100 + 0.3 × service − 0.3 × rival (8–85%). Room there = pool × share (about 27 street clients at REP 50, 50+ for a big name with great service); at most 15% of it can be dealers/wholesale. New people only come where there's room, slower as you fill it (`walkInMs`). **Service** (`s.service`, 0–1, starts 0.6) rises with each sale (more for a quick answer) and drops when someone gives up; it also scales referrals. A client giving up feeds the rival there (+0.04), each sale weakens them a little; rivals drift back toward 0.5 over a few weeks. Over your room somewhere, rivals poach clients (8%/hour while awake, newest first, regulars with 10+ buys mostly stay). Shown in Messages › Contacts › Your market. Per city (`CITY_KEYS`).
- **Client timers and time away (build 153, owner's rule):** a text that comes in while the app is closed is marked `c.unseen` and its patience doesn't run until you open the game (`catchUp` clears the mark). An order you had already seen keeps counting while you're away, so one absence can cost a client at most one miss. Nobody is poached by rivals or leaves over what you don't sell while the app is closed.
- **Names:** every client, worker and plug is a man or a woman (`sex: m/f`, half and half) with a matching first name (~150 male, ~115 female, plus ~25 unisex names used for either) and one of ~260 last names; about a third also go by a nickname (~120 for anyone, plus a few that only fit men or women). Game text uses he/she for them (`pro(c)`). Saves from before build 61 get a gender from the first name. A full name is never used twice in a save, even after that person dies, leaves or is blocked; nicknames are unique among the people you currently know.

### Undercover cops (the only way to get busted)
Some new clients are **undercover cops**. A cop **builds a case**: 15% chance they move in on the first sale, 30% on the second, 45% on the third, and so on (max 90%); the cop is then gone. Dealers are 1.5× and wholesale buyers 2× as likely to be cops. Honest clients never bust you. You get some control:
- **Chat list:** avatars are silhouettes until saved; a ring in the tier color once you know the buyer (`ring-<tier>`), a red dot for any red flag or rumor. Swipe a row right to deliver, left to mark read (pointer handlers near the end of ui.js; a drag never counts as a tap). Threads show bubble tails, "Delivered" under your last text, and typing dots for ~1 s before a reply that arrives while the chat is open (`typer`).
- **Runs (`RUN`, `runStops`, `startRun`):** one trip to a neighborhood covers everyone waiting there (the client you opened goes first, then by least time left, as far as your stock stretches), max 5 stops, each extra stop +10 min. Runners go on the stops you pick, like you. A delivery task lists its stops in `task.stops` (`stopsOf`); each handoff and its bust roll happen on arrival, stop by stop. **Run planner (UI `planView`, `runCands`, `startRun(s,d,first,only)`):** Run opens a checklist; red-flagged or rumored clients start unticked; only ticked clients go. Swipe-to-deliver and runners skip red-flagged clients.
- **No new clients (`s.closed`, `setClosed`):** a toggle in Messages. Word of mouth and referrals stop reaching you; scouting still works.
- **🚩 Red flags only come after the fact:** a new client never shows any at first contact. After each sale to a cop there's a 30% chance you notice a tell (logged as "Something seems off about ..."), so a cop can bust you before you spot anything. Honest clients give false positives from the same list of tells: 8% after each sale (16% for the Nervous personality), up to 2 (`CLIENTS.honestMax`). So 1-2 flags could be anyone; 3+ is always a cop. Street rumors (informant event) name a real cop half the time when there is one. `CLIENTS.copTellGrow`, `CLIENTS.honestTell`, `CLIENTS.honestMax`. (Build 130, owner's request: harder to tell.)
- **Street rumors:** the informant event names a client ("talks to cops"): right 70% of the time when there's a cop. Runners won't deliver to a rumored client.
- **Referrals are safer:** a friend vouched for by an honest client is a cop ¼ as often (a cop's "friend" is 3× as likely).
- **Cut off** (Messages, or on Waiting for flagged clients, tap twice) drops a client for good. Ignoring them also works (3 misses and they leave).
- Hiring a cop as crew = instant bust.
- Share of new clients who are cops = district base × (1 + heat ÷ 50), max 60%.

### Vehicles (Garage app; the dealer is on the map)
Deliveries are on foot by default (`FOOT`, ×2 the drive: 40 / 60 / 80 min). Vehicles are real models at roughly real 2026 US prices (`VEHICLES`): used Schwinn bike $250 (×1.4), Rad Power RadCity 5 e-bike $1,700 (×1.2), Honda Metropolitan 50cc $2,900 (×1.1), Honda Rebel 500 $6,800 (×0.95), 2012 Honda Civic $9,500, 2015 Ford F-150 $21,000, 2026 Toyota Camry Hybrid $30,000, 2026 Toyota RAV4 Hybrid $34,000, 2026 BMW 5 Series $60,000 (cars ×1: in city traffic they're all about as fast; better ones break down less and cost less to fix). Each vehicle is parked in the city you bought it in (`s.cars`: model, city, driver, miles driven, monthly due, owed, shop time) and has a driver: you, a runner you hand the keys to, or nobody (runners walk otherwise). Costs: gas paid each trip from the bank, then cash (trip miles = drive time × 20 mph, $3.20/gal, premium ×1.2); a monthly bill of insurance + registration + upkeep (bikes: upkeep only); unpaid bills keep it off the road (uninsured) until paid. Breakdowns: per trip `fail` × (1 + total miles / 100k) (used cars start with miles): a repair bill in the model's range, 1–3 days in the shop, and the rest of that trip on foot. Selling back: 75% (new) or 80% (used) of the price, less for miles driven. Real brand names are used with the owner's OK; rename before any store release.

### Districts
**Prices are meant to match real US street prices** (owner's request): weed ~$10/g in the cheap area up to ~$15 in the rich one ($35–52 an eighth, $200–300 an ounce, bulk cheaper), Adderall $8–13, Xanax bars $5–7, molly $15–22, acid $7–11 a tab, before quality, REP (0.7×–1.3×), city and market swings. Neighborhoods differ by 20–50%, not double.
| District | Price multiplier | Undercover share of new clients | Buyers | Unlocks at |
|---|---|---|---|---|
| The Docks | 1.0× (~$10/g) | 6% | mostly light users | start |
| Downtown | 1.2× | 12% | mixed | start |
| Uptown Club | 1.5× | 20% | more heavy users | start |
| Dark Web Market | 1.3× | 10% | mostly dealers and wholesale | $5,000 earned + a laptop |

At 50 heat the undercover share doubles.

### Cities (Maps › Airport)
You start in Columbus, OH. Other real cities open with REP: Atlanta 55, Chicago 60, Miami 65, Los Angeles 70, New York 75 (`CITIES` in game.js). Each city has its own three neighborhoods (same roles as Docks / Downtown / Uptown Club, real-ish names), its own clients, plug, heat, case file, market and walk-ins (`CITY_KEYS`: the city you're in is unpacked into the save, the others sit in `s.cities[id]`, frozen while you're away; heat and the case cool for the time you were gone). Cities differ in street prices (weed and pill multipliers), police risk (cop chance ×), and rent and house prices (×). You can browse and rent or buy places in any open city from where you are; plants there keep growing. Flying there is a chore (`travel`): 2.5 h plus distance (Columbus→NYC 3.5 h, →LA 7 h) and a ticket ($90 + 12¢ a mile). **Cash and stock stay put:** cash on hand, product, supplies, cutting agents and pill pools are per city too (`STOCK_KEYS`, part of `CITY_KEYS`); a place in another city grows, harvests and pays bills with that city's stock (`withStock`, used by `withPlace`). **Flight bag:** you choose what to take (`travel(s, placeId, { cash, r, n })`). US domestic flights have no cash limit, but big amounts get flagged and seized (civil forfeiture): up to $10k is safe, then the seizure chance is (cash − $10k) / $100k, max 60%, all of it lost, no heat. You can pack up to 28 g of weed or 60 pills; security finds it 3% + up to 17% more by amount, which is a bust (fine + heat, product lost, flight missed). Cancelling a flight unpacks the bag. **Bank** (Bank, `s.bank`): one account for every city; deposit and withdraw cash where you are. Bills, the lawyer, property and tickets are paid from the bank first, then cash on hand (`payFrom`); shop, plug, crew and bribes are cash only. **Bank reports** (like real US banks, `BANK`, `depositRisk`): cash deposits over $10,000 in a day (rolling 24 h, `s.bankLog`) trigger a Currency Transaction Report: heat +5, +1 per $10k over, max +25, once per day's total. A Suspicious Activity Report (heat +15, at most once per 30 days, `s.sarAt`) fires on structuring (3+ deposits of $10k or less in 30 days totalling over $10k) or on more than $50k cash in 30 days. These are the only bank heat sources (owner approved); withdrawals don't add heat. Crew, lawyer and REP are global. A raid keeps half your product only if you have another place in the same city. Police only raid places in the city you're in. Landing somewhere new gives you a new plug and no clients yet.

### Price formula
Price per gram = $10 × demand × district multiplier × (0.4 + 0.6 × purity) × (0.7 + 0.6 × REP ÷ 100).
- **Bulk discount** like real street prices: up to an eighth full price ($35 at $10/g), quarter ×0.86, half ×0.79, ounce ×0.71, 2 oz ×0.66, QP ×0.6, half pound ×0.55, pound ×0.5.
- Weed stock is tracked in grams (shown as `350 g` or `1.25 kg`). Old saves were converted at 3.5 g per old unit.
- **Demand** drifts every 10 real minutes (0.5× to 1.8×) and drops a little with every gram you sell.
- **REP** moves per sale (not per gram).

### Pressing pills (Grow › Press, gear at the medical supply store)
Everything is powder by weight (build 134, save v45, owner's request: pressing used to be plain number adding). One made-up pill weight for every drug: `PILL_G` = 0.5 g. Four steps on one bench:

1. **Crush** (`crush`, 10 s + 0.4 s a pill): plug pills (Adderall or Xanax) become powder in that drug's jar, `s.pow[r]` (stored in pills' worth, shown in grams; Lab powder lands in the same jar). Cancel gives the pills back.
2. **Pour** (`pour`): grams of drug powder and fillers into the bowl, `s.bowl = { r, parts: {k: grams}, act, tnt, even, stirs, recipe }`. One drug per bowl, 500 g max, and nothing comes back out. Anything new leaves it in layers (`even` 0.1).
3. **Mix** (`stir`, 20 s + 0.2 s a gram): by hand 70% → 80% → 85% even, never better; the Powder Mixer reaches 97% in one go, twice as fast. You can press an uneven bowl, but it makes duds (less strength), worse-looking pills and "hot" ones (more risk).
4. **Press** (`startPress`, 30 s + 1 s a pill, max 500 a run): bowl grams ÷ 0.5 = pills. Press some or all; the rest stays in the bowl, and cancel puts the powder back.

Other code: `FILLERS`, `PRESS`, `pressPlan` (what the bowl would make), `sickness` in `src/game.js`; `benchSvg` (the drawn bowl, mortar and press) in `src/ui.js`. A raid takes the bowl, and powder like any product.

- **Gear:** Hand Pill Press $450 (required), Powder Mixer $200, Custom Stamp Set $150 (logo or a copy of the real imprint), Colors & Coating $120 (pick a color, cleaner finish), Test Kits $80 (shows the bowl's risk; without them it's unknown). All fit any place.
- **Fillers** are made-up, medicine-sounding names, not real products or substances (content rule: never real fillers, and never a real medicine under a fake name). Sold by the gram:

| Filler | Where | Cost per g | Strength per g | Look | Risk |
|---|---|---|---|---|---|
| Pressadine (`bulk`) | medical supply | $1 | none (dilutes) | worse | none |
| Calvexa (`binder`) | medical supply | $3 | none (dilutes) | better | none |
| Quellex Coat (`coat`) | medical supply | $20 | none | much better, a pinch does it | none |
| Velorin Base (`pbase`) | Plug, REP 62, max 30 g/order | $6 | same as real pills (110%) | better | none |
| Sorvane, street name "sorv" (`booster`) | Plug, REP 57, max 4 g/order | $60 | 40 pills' worth | — | toxic |

- **What comes out:** strength = active content per pill vs. a real pill; look = finish (filler share, stamp, color, evenness, plus a bonus for a convincing copy of the real pill: real imprint + right color and shape); risk per pill = toxicity + the strongest pills being over 130% strength, both worse the less even the bowl is. Pressed pills are their own kind (below).
- **Selling:** price × (0.4 + 0.6 × strength) × (1 + 0.25 × (look − 0.85)); REP from strength is capped at 100%. Each sale of risky stock can make the buyer sick: −3 REP, they text you about it and stay away much longer. 1 in 12 sicknesses is a death (the existing death rule: +35 heat, −25 REP, the client is gone).
- **Kinds** (build 146, save v50, owner's request: pressed pills used to average into the plug's): originals (`o`), lab-made (`lab`), each recipe (`r3`), and unnamed batches by design and strength stay apart, each with its own count, strength, risk, look and design. One kind sits in the usual fields (`s.prod`, `purity`, `taint`, `look`, `brand`; `s.kind[r]` = which), the rest in `s.shelf[r]`; `withKind` runs a sale or price as if a kind were the only one, and `'xanax#r3'` names one kind in the press bench, secret stash and flight bag. Stash shows a Sell / Keep button per kind (`s.keep`). Clients get pressed first, then lab-made, then originals: the first kind that covers the order (`kindFor`), or the one you pick in their chat (`c.kind`, for that order; settled once someone is on the way). One order is never filled from two kinds. Powder still blends: it's one jar per drug.
- **Powder is its own product** (build 147, owner's request): Stash › Powder lists each jar (grams, strength, risk, how many pills it makes). `'xanax#pow'` names it, counted in grams, for the secret stash (same room as the pills it came from) and the flight bag (max 30 g); `putBack` returns it to the jar. It's never a kind, so clients, offers and prices don't see it until it's pressed.
- **Recipes:** name a batch before pressing to save it (`rec.mix` = grams of each filler per 10 g of drug powder, + logo, color, shape). Each recipe has a Measure row: type the grams of drug powder and the whole mix is poured into an empty bowl. Pouring anything else in makes it a different batch. It tracks pills made, sold and sick reports; 50 sold with nobody sick = **Proven ✓**.

### Lab (Grow › Lab, build 112, save v42)
Make your own drugs as an abstract system; nothing is a real process. All data lives in `LAB` (game.js):
- **Where:** only a place with lab space (warehouse unit, farmhouse); `s.lab` is the batch at the place you're at (in `PLACE_KEYS`, so each place has its own). Lab gear (`TOOLS` cat `lab`, real kinds of lab equipment at rough real prices) only fits those places.
- **Inputs:** invented reagents in `INGREDIENTS` with `lab:`. `'shop'` ones (Dravex Solvent, Kelmor Wash, Tirocene Catalyst, blotter sheets, capsules) are sold at **Apex Scientific Supply** on the map; `'chem'` precursors (Pyrazene-B → Xanax, Phenoryl-A → Adderall, Lumeryl-M → MDMA, Calixine-L → LSD, Ferrocyl-T → meth, Andeva Base → cocaine) only from the **chem contact** (`CHEM`, `s.chem`, pinned in Messages): they reach out through your plug at REP 60 once you have lab space; paid up front, ships in 10–20 h, monthly amount per item × (0.6 + trust/100), price 15% over list when new down to 10% under at full trust. A precursor shows once its drug is unlocked.
- **Batches:** `LAB.drugs[r]` = stages `{ name, ms, use, gear, dry }`, `yield` per reactor (1–3 reactors), `risk` per stage, `heat` per stage, `out`. You start each stage (`labNext`; its inputs go in then) and it runs on the real clock, also offline and at your other places (`labClock`); a phone alert fires when it's done. Xanax ~13 h → 3,000 doses, Adderall ~12 h → 2,000, MDMA ~19 h → 1,500 capsules, LSD ~17 h → 5,000 tabs.
- **Risk:** a stage can fail and ruin the batch (`risk` × 0.8 with a hood, × 0.3 on drying with a vacuum oven, × skill); a batch can be toxic (18%, 6% with a hood, × skill), which carries its risk per unit into what you sell (the existing sickness system; test kits show it on pressed pills, the Lab Analyzer shows purity and toxic on the batch so you can dump it). Skill = 5% better per finished batch, up to 12 (`s.stats.labs`).
- **Output:** `out: 'powder'` (Xanax, Adderall) goes to `s.pow[r]` `{ n, purity, taint }` (per city, in `STOCK_KEYS`) and you press it in Grow › Press with "From: Lab powder"; `out: 'prod'` (MDMA capsules, LSD blotter, meth and cocaine in grams) goes straight to stock. Meth: 450 g a batch, heat 10, risk 0.12; cocaine: 300 g, heat 7, risk 0.07. Purity 0.72 base, +0.10 rotary evaporator, +0.05 oven, + skill, ±0.05.
- **Adding a drug:** a `PLUG` entry (so it sells), a precursor in `INGREDIENTS` (`lab: 'chem', for: id`) plus `CHEM.stock`, and a `LAB.drugs` entry.

### Cancelling
Your current chore shows at the top with **Cancel** (**Leave early** for the day job): `cancelTask` returns unused soil or the seed, and a day job pays $15 for each full hour worked. Crew chores and plug orders can't be cancelled (the plug is already on the way).

### Secret stash (Stash)
A hiding spot at your place, measured in liters: shack 2 L, apartment 5 L, house 15 L, warehouse 60 L, farmhouse 200 L (`BASES[].stash`), and each Hidden Stash upgrade level adds that again. Space per unit (`STASH_L`): weed 0.02 L/g, a pill or tab 0.5 ml, cash 0.055 L per $1,000. Drugs and cash in it (`s.stash`) are safe from busts and base raids (which also don't find the upgrade), but can't be sold or spent until taken out. Bills are paid from cash on hand only: take stashed money out yourself to cover them (the bill text reminds you when there is some). Moving or getting evicted somewhere smaller brings what doesn't fit back out (`stashFit`).

### Reputation (REP, 0 to 100)
- Each sale of product above 60% purity raises REP, below 60% lowers it: ((purity − 0.5 for weed, 0.6 for pills) × 2 × `REP_K` 0.008), so pure weed gives +0.008 a sale.
- Higher REP means higher prices (up to 1.3×), but above 80 REP it also raises heat over time.
- **The game is meant to take many months of real time (owner's request).** REP gains slow down the higher it gets (above 50, each sale's gain × ((100 − REP) ÷ 50)^1.5). A busy seller (~25 good sales a day) reaches about 55 in a month (Xanax, Atlanta), 60 in two, 70 in ~5 months, 75 in ~8, 80 in ~a year, 90 in ~2 years. Sickness costs 1 REP, a death 10.

### Heat (0 to 100): only a few sources, on purpose
1. **Busts:** only when you sell to an undercover cop (never from time or heat alone). You lose that deal's product and get no payment, pay a fine of $200 + the deal's value (from cash on hand, never more than you have), and heat +20. **Nothing at home is touched.** A runner who gets caught goes to jail instead (see Crew › Jail; you lose the deal, heat +10, no fine). Hiring an undercover cop: heat +20 and the police case jumps to 60.
   - **Raids come from a police case** (`CASE`), not from busts: while heat is over 50 the case grows by (heat − 50) × 0.085 per real hour (up to 30% slower with Carbon Filters), and cools 1.5/hour under 50. Signs at 25 / 50 / 75 (Scanner shows Quiet / Being watched / Under investigation / Raid coming). At 100 they raid your **biggest grow** (most pots): that place's plants, pots, drying buds, lab batch, equipment and upgrades (except the Hidden Stash) are seized, plus your product and supplies (all of them with one place, half with several); that place's growers who are on shift are arrested (or finishing a job; off shift they're at home); heat ≥ 80, case resets. The secret stash, cash, clients and runners are kept. A case never completes while you're away (it waits at 99.9). At heat 90 a raid takes about a day.
2. **High reputation:** above 80 REP, a big name keeps heat at a floor of (REP − 80) × 3, max 60, minus 5 per Lawyer level. Heat creeps up to that floor at (REP − 80) × 0.6 per real hour and cools back down to it, never below. REP alone can't push heat past 60, so base raids need busts on top of a big name.
3. **Deaths** from bad filler: +35 heat and −10 REP. (Can't happen right now, since weed can't be cut.)
4. **Bank reports** (Bank): cash deposits over $10k in a day (CTR) or suspicious patterns (SAR). See Cities › Bank.
5. **Lab stages** (build 112, owner-approved): each stage you start adds the drug's `heat` (4–10), halved by a Fume Hood.

Selling volume adds no heat. Heat cools by 3 per real hour (+2 per Lawyer level) down to the REP floor, three times as fast while **lying low** (Scanner: no deals by you or runners until you switch it off). The bribe event also cools it.

### Upgrades (Upgrades app)
| Upgrade | Effect | Max level | First cost |
|---|---|---|---|
| Hidden Stash | Adds your place's stash space again per level (cap set by the place) | 5 | $250 |
| Drip Irrigation | Plants stay watered 50% longer | 4 | $180 |

**Lawyer** (Scanner › Lawyer, `LAWYERS`): a monthly retainer, not a one-time buy. Six tiers: strip-mall lawyer $500/mo, defense attorney $1,500, criminal defense firm $3,500, ex-prosecutor $7,500, top-firm partner $15,000, connected fixer $30,000. Each tier cools heat 2/h faster and lowers the big-name floor by 5. Hiring or switching pays the new tier's first month; the bill comes every 30 real days from cash on hand (`lawyerClock`), and if you can't pay they drop you (no debt). Letting them go gives no refund. Not tied to a place, and raids don't touch them.

Costs grow with each level.

### Random story events (25% chance every 10 real minutes, only while playing)
Informant talking (names a client who talks to cops: usually right) · Celebrity scandal (demand up) · Marketplace shutdown (2–3 new clients reach out over the next hour or so, daytime only: no cash, you still have to sell). No event ever just hands you money, and there is no robbery event for now (no way yet to see or defend against the risk) · Bribed cop (pay $100, −20 heat; only when your heat is 15 or more).

### Never stuck
- **Work a shift** (Home, shows when you have under $500): 4 hours of your time for $60.
- **Sell gear back** (at the shop that sells it, tap twice) for half price, and your last pot if it's empty.

### Saving and offline
Auto-saves on the device. While the game is closed, up to 7 days of real time count (simulated minute by minute): your current chore finishes, your crew keeps working, plants grow as long as their water lasts, buds dry, clients text (new texts wait for you; only orders you'd already seen can run out), new clients find you, heat cools and prices move. No events or plant deaths happen while away, and you make no sales yourself; your runners keep delivering, so a runner can still sell to a cop and get busted. Saves from the previous version are upgraded automatically (your cash and stock are kept).

### Not built yet
Seed strains, eras, achievements, more products and districts, sound, phone notifications, a proper balance pass. See *Next ideas* below.

## Content rule (important)
Real drug names and crime-story events are fine. **Do not add real synthesis details** (real chemicals, quantities, steps) or real-world guidance on which substances cut which drugs or in what amounts. Lab recipes use invented reagents and generic stage names (Prep, React, Wash, Dry, Crystallize); none stands for a real chemical or step. There is no cutting of powders.

## Files
- `src/game.js`: all game logic and balance constants, no DOM (testable in Node).
- `src/ui.js`: rendering, input, save/load (localStorage key `backroom-save`, kept from the old name "Back Room" so saves carry over, bump `VERSION` and extend `migrate()` in game.js when the save format changes).
- **Look (builds 98–101):** wallpapers, slim heads-up banner, money pop (`moneyPop`: your share, sales minus runner cuts, `stats.cuts`), empty-state heroes (`hero`), chat avatars/rings/swipes, growth rings on pots (`gring`, live `gring`/`wpct`/`hpct`), stash tiles with drawn product art (`ART`), realistic night street map (`buildMap`, cached per city in `MAPC`; per-city `RIVERS`, `STREETS`, `FWYS`) + shop storefronts (`STORE`), bank card + deposit bars (`bankCard`), heat gauge, Activity timeline (`timeline`).
- **Icons/motion (107):** drawn app glyphs (`GLYPH` in ui.js, emoji in `APPS` is the fallback), app zoom-in from the icon, icon pop on return (`leftApp`); light theme has a day map (`html.light .rmap`).
- **Line icons (121):** `LINE` + `lineIco(k)` (app-icon style) for Activity (`CAT`), the Today rows (portraits via `avatar`/`plugAvatar`/`chemAvatar`, else tinted `ti-<k>` tiles) and Settings (`.sic`).
- **Bank & scanner (120):** `bankCard` (guilloche, chip, NFC, expiry), `heatHtml(true)` scanner device (LED by case level, dial ticks/zones, LCD channel + 10-code); lawyer portrait `faceSvg(name, 'lawyer')`.
- **Portraits (119):** `faceSvg(name, kind)` seeded by name, cached in `FACES`; used by `avatar` (saved contacts), `plugAvatar` (gold chain), `chemAvatar` (safety glasses) and crew ID cards.
- **Vehicle art (rebuilt in 136):** `vehArt(id)` 128×64 side views at each model's real proportions (`drawVeh`: `wheel(x, r, spokes, dark)`, `spoked`, `car({body, crease, glass, pillars, seams, handles, wx, r, …})`), colors in `VCOL`; `.vart` is the studio backdrop. Axles and ground line up at y 57.
- **Property photos (rebuilt in 136):** `bldArt(type, id)` 120×90, seeded by listing id (`P.prop.lid` for owned places, so a place keeps its listing photo); sky is day, sunset, overcast or evening, and every type has a lit front and a shaded side wall. Shown in Listings and Your places. `bldArt` and `vehArt` are built once per key (`once`), because the screen re-renders often.
- **Grow & lab art (116):** `plantSvg(st, g, health, water)` (serrated `fanLeaf`/`leaflet`, bud clusters), `potArt` (fabric pot, wet soil), `rackSvg` (clips, hanging branches), `reactorSvg` (lab bench).
- **Product art (115):** `ART`/`artSvg`/`art(key)` in ui.js: 64×64 drawn SVGs for products, seeds, soil, lab powder (`pow:<drug>`), fillers (`tubArt`), lab reagents (`LAB_ART`: one kind of container each, blotter, capsules); cached in `ARTC`. Used in Stash tiles, plug/chem menus, Lab, press fillers, shop rows. Build 136: `lgr`/`zipBag`/`heap` helpers, one container per filler in `tubArt` (sack, pharmacy jar, shaker tin, amber vial, foil pouch), `cola` buds on plants and racks.
- **Pills and lab supplies (138):** `tablet`, `barPill`, `capsule` draw product pills; `pressed(shape, w, color)` sinks a mark into a pill in its own color; `LOGO` holds the stamp logos as paths (never font symbols: Android draws ⚡ and ♥ as emoji) for `pillSvg`. `PRE` maps each precursor to its own container in `LAB_ART`. `fitTxt` keeps label text inside its width on any phone font.
- **Gear art (137):** `GEAR`/`gearArt(id)` in ui.js: a 64×64 drawing for every tool, the pot and both upgrades; `withGear(id, rowHtml)` puts the thumbnail in front of a list row (supplies use their product art). New tool in `G.TOOLS` = add its drawing to `GEAR`. Displays on lab gear show words, never real settings.
- **Small icons (137):** `EI`/`ico.<name>` are drawn 24×24 icons used instead of emoji in the interface (`.ei`, sized by the text around them); `emo(e)` maps an emoji coming from game.js (vehicle icons) to one. Chat texts keep real emoji. Don't put new emoji in the UI: add an icon. `LINE` maps Activity, Today and Settings keys to these icons (`lineIco`); the outline set is gone (138).
- **Art (108):** `plantSvg` (pots by stage), `vehArt`/`VCOL` (vehicles), `bldArt` (listing photos), crew `.idcard`.
- **Cleanup (109):** plug `plugcard` (fold `plug:card`, `data-plugpick`), Upgrades `.upcard`, Settings pages (`sub.menu` = home | look | play | phone | updates | new | help | data; `forceOpen` shows a fold body without its header), Getting started cards (`.obrow`).
- **Grow art (110):** drying racks (`rackSvg`), pill press preview (`pillSvg`, `prPreview`).
- `src/wall.js`: home-screen wallpapers, basic only by the owner's request (Gradient = default, Plain, Black) or **Your photo**: Settings › Appearance › Upload photo, shrunk to ≤1280 px JPEG and kept in localStorage `wallimg` (CSS var `--wallimg`, with a light scrim so home text stays readable). Choice in localStorage `wall`; old themed choices fall back to Gradient. The APK's `MainActivity` opens the phone's photo picker for file inputs (`onShowFileChooser`).
- `src/theme.js`: color themes (6 presets, custom accent and "good" colors; saved per device in localStorage `burner-theme`, set in ☰ › Settings › Appearance). Anything with text on it uses `--fill` (the accent, deepened until white text reads at 4.5:1) and `--bad-fill`; `--acc` is for text, rings and bars.
- `src/style.css`, `index.html`, `manifest.webmanifest`: the PWA. Icon and logo (a burner flip phone): `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable.png`, `logo.svg` (shown in the ☰ menu); the Android launcher icon is an adaptive icon in `android/app/src/main/res/mipmap-*`.
- `src/version.js`: build number and release notes. **On every release bump `BUILD` (currently 36) and add a `NOTES` entry**: installed copies compare `BUILD` to offer the update, and show the notes in the menu.
- `sw.js`: service worker. Network-first (tries the live site), but falls back to the cache right away when the phone is offline, or after 1.2 s if the connection hangs (then skips the network for 30 s); late answers still refresh the cache.
- `test.js`: logic tests.
- `android/`: Gradle project for a WebView app that loads `https://wh173-0u7.github.io/Drug/`. Signed with a fixed key committed in the repo (fine for sideloading, not for Play Store).
- `.github/workflows/build-apk.yml`: on every push to `main`, builds the APK and republishes it as the `latest` release.

## How updates work
Push to `main` → GitHub Pages redeploys (about a minute) → the installed app picks it up. No reinstall.
- **Menu (☰, top right) › Settings:** **Erase all data** (two taps) starts a fresh game. Also shows your build and whether an update is out, with **Check for updates**, **Update now**, an **auto-update** toggle, and **What's new** notes for every build (plus what's coming, when an update is ready).
- The game checks for a new build when it opens, when you come back to it, and every 5 minutes while open. When one is out, a blue **"Update ready · tap to update"** bar appears.
- **Auto-update** (on by default): when you open or return to the app and an update is out, it installs it by itself. It never reloads in the middle of playing; then you get the bar instead.
- Updating saves first, reopens on the same tab, and shows "Updated to build N ✓".
- Offline, the app opens the last version it saw.
- Only changes to `android/` (app name, icon, permissions) need a new APK install.
- The game was renamed from "Back Room" to Burner in build 31. Internal ids keep the old name on purpose: the app id `com.backroom.game` and signing key (so the new APK installs over the old one) and the save key `backroom-save` (so saves carry over).

## Status / where we left off
- Current build: **158** (see `NOTES` in `src/version.js` for per-build changes).
- Tests pass (`node test.js`). Every feature is checked in headless Chromium at Nothing Phone 2 size (412×915) with touch: every app, grow room, clients, the ☰ menu and the update flow, no console errors.
- The owner has the APK installed. It loads the GitHub Pages site and updates itself (menu / auto-update), so the APK only needs reinstalling for `android/` changes.
- Not yet played start to finish in real time: the real-clock timings (7-day grow, clients every few days, monthly bills) need real playtesting.

**Buying asks first (owner's request):** every purchase button (shop gear, pots, supplies, upgrades, lawyer, plug orders, crew shifts, renting, flights, taking a front) needs a second tap (`Confirm · …`, red); tapping anything else or 6 s cancels. Settings › Gameplay turns it off (localStorage `confirmBuy`). Buying or selling property and vehicles already had their own two-tap confirm. **Amount boxes start empty** (the usual amount is the placeholder), empty again after you buy, and when you leave the screen (`clearAmounts`).

**Quick switch (152):** with more than one place, the place name at the top of Grow, Stash, Upgrades, Maps (and in the gear shops' hint) is a button (`placeChip`, `placeMenu`, `placeOpen` in `src/ui.js`): pick another place in this city and stay on the same screen (`data-goplace`, optional `data-then="grow:pots"`). Same rules as `G.goBlock` (finish a chore first); places in other cities lead to the Airport. A dot, and a row on the Today card, mean another place has ready, thirsty, dead or dried plants and no grower on shift (`needsYou`).

**Read receipts:** a chat is unread when their last text is newer than `c.readAt`; opening it reads it, and Chats has "Mark all read". The Chats and Clients badges count unread chats (the plug's included).

**Back button:** Android's back (and the browser's) goes back one step in the game: closes the menu, the away card or an open chat, then returns to the previous screen, then Home; on Home it says "Press back again to exit". It works through browser history (`goBack`/`trackNav` in src/ui.js), so the APK needed no change: it already goes back in the page while there is history.

## Next ideas
- **Vehicles, more:** theft, parking, impounds, cargo space, a dealer's lot that changes.
- **Cities:** more cities, city-specific events, moving crew between cities.
- Playtest on the phone and tune timings and prices.
- Grow ideas: seed strains with different yield/quality, nutrients, a second grow room, making buying supplies take time too.
- Crew ideas: worker loyalty/skill, a trimmer role, workers stealing or snitching.
- Clients: preferences (strain, quality), bigger orders as trust grows.
- Real-case "eras" (e.g. 1980s cartel era, marketplace era) at the level of public history and headlines.
- More districts/products, achievements, balance pass (nothing has been playtested).
- Optionally wrap with Capacitor for a bundled/offline-first build or a Play Store release.
