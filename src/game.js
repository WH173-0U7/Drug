// Game logic (no DOM here, so it can be tested in Node).
(function (root) {
  const VERSION = 51; // older saves are migrated, not wiped (see migrate)
  // Everything runs on the real clock (no in-game days).
  const MIN = 60000, HOUR = 60 * MIN;
  const MARKET_MS = 10 * MIN;            // prices, demand and story events refresh this often
  const MAX_OFFLINE_MS = 7 * 24 * HOUR;  // time away that still counts

  // Real drug names for flavor, but production is abstract: generic inputs, no real chemistry.
  const INGREDIENTS = {
    // Grow supplies: real retail prices, fixed (store prices don't swing).
    seeds:      { name: 'Seed',             base: 12, grow: true, fixed: true, plug: true }, // from the plug now (see SEEDS)
    soil:       { name: 'Potting soil bag', base: 18, grow: true, fixed: true }, // 50 L bag, fills 2 pots
    baggie:     { name: 'Baggies',          base: 0.1, fixed: true }, // packaging: every sale uses some (see PACK)
    // Pill pressing filler powders sold in the shop (see FILLERS): price per gram.
    // Names are made up on purpose (medicine-sounding, not real products): see the content rule.
    bulk:       { name: 'Pressadine',   base: 1, fixed: true }, // bulking powder
    binder:     { name: 'Calvexa',      base: 3, fixed: true }, // binding agent
    coat:       { name: 'Quellex Coat', base: 20,  fixed: true }, // a coating
    // Lab reagents (see LAB). Every name is invented and none of them stands for a real chemical: the lab is
    // a game system (inputs, time, gear, risk), not chemistry. lab: 'shop' = the lab supply store on the map,
    // 'chem' = controlled, only from your chem contact (see CHEM).
    solv:       { name: 'Dravex Solvent',    base: 45,  fixed: true, lab: 'shop', unit: 'jug' },
    wash:       { name: 'Kelmor Wash',       base: 30,  fixed: true, lab: 'shop', unit: 'jug' },
    cat:        { name: 'Tirocene Catalyst', base: 180, fixed: true, lab: 'shop', unit: 'jar' },
    paper:      { name: 'Blank blotter sheet', base: 2, fixed: true, lab: 'shop', unit: 'sheet' }, // 100 tabs a sheet
    caps:       { name: 'Gel capsules (100)', base: 6,  fixed: true, lab: 'shop', unit: 'box' },
    prex:       { name: 'Pyrazene-B',  base: 350,  fixed: true, lab: 'chem', unit: 'drum', for: 'xanax' },
    prea:       { name: 'Phenoryl-A',  base: 300,  fixed: true, lab: 'chem', unit: 'pail', for: 'adderall' },
    prem:       { name: 'Lumeryl-M',   base: 500,  fixed: true, lab: 'chem', unit: 'jug', for: 'mdma' },
    prel:       { name: 'Calixine-L',  base: 2500, fixed: true, lab: 'chem', unit: 'vial', for: 'lsd' },
    prec:       { name: 'Andeva Base', base: 1800, fixed: true, lab: 'chem', unit: 'crate', for: 'cocaine' },
    prmt:       { name: 'Ferrocyl-T',  base: 400,  fixed: true, lab: 'chem', unit: 'flask', for: 'meth' },
  };

  // Grow room (weed). Hands-on actions take real time and you can only do one at a time.
  // Short chores use roughly real durations; the long biology (growing, drying) is compressed.
  const GROW = {
    potCost: 8, // 5-gallon fabric pot
    soilPerPot: 0.5,         // bags of soil to fill one pot
    yieldG: 100,      // grams of dried bud from a healthy indoor potted plant (real range ~50-150 g)
    wetRatio: 4,      // fresh-cut weight is ~4x dry: buds lose ~75% of their weight drying
    // Time scale for the biology: one real week covers a whole grow (real life ~3-4 months), so
    // monthly bills on the real clock actually matter.
    growMs: 7 * 24 * 3600000,  // seed to harvest while watered: 7 days (real life: seedling ~2 weeks,
                               // veg ~4-6 weeks, flower ~8-10 weeks)
    waterMs: 24 * 3600000,  // a full pot stays moist ~1 day (about 7 waterings per grow)
    witherMs: 24 * 3600000, // a dry plant goes from full health to dead in 1 day (not while you're away)
    dryMs: 24 * 3600000,    // drying harvested buds: 1 day (real life: 7-14 days hanging)
  };
  // Gear at real retail prices, in four groups. Bulky gear only covers so many pots per unit
  // (`covers`), so a bigger grow needs more units; small items are one per operation.
  const TOOLS = {
    // Basics
    can:      { cat: 'basics',  name: 'Watering Can',        cost: 15,  desc: 'Needed to water' },
    scissors: { cat: 'basics',  name: 'Trimming Scissors',   cost: 15,  desc: 'Needed to harvest and trim' },
    scale:    { cat: 'basics',  name: 'Digital Scale',       cost: 25,  desc: 'Exact weights: without one you eyeball bags and give away ~10% extra' },
    laptop:   { cat: 'basics',  name: 'Laptop + VPN',        cost: 600, desc: 'Access the dark web market (opens at $5,000 earned)' },
    // Pressing your own pills (Grow › Press)
    press:    { cat: 'press', name: 'Hand Pill Press',   cost: 450, desc: 'Crush pills into powder, blend it with fillers and press your own pills' },
    mixer:    { cat: 'press', name: 'Powder Mixer',      cost: 200, desc: 'Blends a whole bowl evenly in one go: no duds and far fewer "hot" pills that make people sick' },
    stamps:   { cat: 'press', name: 'Custom Stamp Set',  cost: 150, desc: 'Put a logo on your pills (or copy the real imprint): better looking pills sell better' },
    dyes:     { cat: 'press', name: 'Colors & Coating',  cost: 120, desc: 'Pick the color of your pills and give them a clean finish' },
    testkit:  { cat: 'press', name: 'Test Kits',         cost: 80,  desc: 'Check a batch before you sell it: shows how risky it is' },
    // Lab (Grow › Lab): only fits a place with lab space (warehouse, farmhouse). Real-world kinds of lab gear at
    // rough real prices; what they do in the game is made up (see LAB).
    reactor:  { cat: 'lab', name: 'Glass Reactor (50 L)',   cost: 12000, desc: 'The heart of the lab. Each one runs a full batch at once (up to 3)' },
    mantle:   { cat: 'lab', name: 'Heating Mantle',         cost: 1800,  desc: 'Needed for the reaction stage' },
    vacfilter:{ cat: 'lab', name: 'Vacuum Filtration Kit',  cost: 2400,  desc: 'Needed to wash a batch' },
    hood:     { cat: 'lab', name: 'Fume Hood',              cost: 6500,  desc: 'Vents the fumes: half the heat from cooking and far fewer toxic batches' },
    rotovap:  { cat: 'lab', name: 'Rotary Evaporator',      cost: 9000,  desc: 'Cleaner product (+10% purity) and every stage 20% faster' },
    oven:     { cat: 'lab', name: 'Vacuum Drying Oven',     cost: 4500,  desc: '+5% purity and far fewer batches lost while drying' },
    analyzer: { cat: 'lab', name: 'Lab Analyzer',           cost: 22000, desc: 'Tests every finished batch: exact purity and whether it\'s toxic, so you can dump a bad one' },
    capper:   { cat: 'lab', name: 'Capsule Filler',         cost: 600,   desc: 'Fills MDMA into capsules (needed for MDMA)' },
    blotter:  { cat: 'lab', name: 'Blotter Dosing Kit',     cost: 1200,  desc: 'Doses LSD onto blotter sheets (needed for LSD)' },
    // Grow
    timer:    { cat: 'grow',    name: 'Outlet Timer',        cost: 12,  covers: 4,  desc: 'Switches the light to 12/12: plants can\'t flower without one' },
    light:    { cat: 'grow',    name: 'LED Grow Light',      cost: 100, covers: 2,  power: 0.36, desc: '+25% yield (real light beats a window)' },
    fan:      { cat: 'grow',    name: 'Clip Fan',            cost: 25,  covers: 2,  power: 0.08, desc: 'Airflow: stronger stems, no mold: +5% yield' },
    hygro:    { cat: 'grow',    name: 'Soil Moisture Meter', cost: 12,               desc: 'Warns you when a plant is getting dry' },
    ph:       { cat: 'grow',    name: 'pH Meter',            cost: 20,               desc: 'Balanced soil: +10% yield' },
    nutes:    { cat: 'grow',    name: 'Nutrient Kit',        cost: 45,  covers: 6,  desc: 'Feeding schedule: +15% yield' },
    tent:     { cat: 'grow',    name: 'Grow Tent (2×4 ft)',  cost: 120,              desc: 'Room for 4 more pots' },
    ac:       { cat: 'grow',    name: 'Portable AC',         cost: 400, covers: 8,  power: 1.92, desc: 'Keeps the room cool: plants grow 10% faster' },
    co2:      { cat: 'grow',    name: 'CO2 Kit',             cost: 500, covers: 20, desc: 'Tank + controller: +20% yield' },
    // Harvest
    rack:     { cat: 'harvest', name: 'Drying Rack',         cost: 30,  covers: 4,  desc: 'Hang buds properly: better quality (holds 4 harvests)' },
    dehum:    { cat: 'harvest', name: 'Dehumidifier',        cost: 220, covers: 10, power: 0.58, desc: 'Controlled humidity while drying: better quality, no mold' },
    jars:     { cat: 'harvest', name: 'Curing Jars (set)',   cost: 30,  covers: 4,  desc: 'Cured buds sell for 10% more' },
    sealer:   { cat: 'harvest', name: 'Vacuum Sealer',       cost: 80,               desc: 'Stored weed keeps its quality (otherwise it slowly goes stale)' },
    trimmer:  { cat: 'harvest', name: 'Trimming Machine',    cost: 250,              desc: 'Trimming is 3x faster' },
    // Stealth
    filter:   { cat: 'stealth', name: 'Carbon Filter + Fan', cost: 150, covers: 8,  power: 0.38, desc: 'Kills the grow smell: a police case on your place builds up to 30% slower' },
  };
  // Power: \$ per real day per unit while it runs, at a real \$0.16/kWh: ~150 W light 15 h/day,
  // ~20 W clip fan 24 h, ~1 kW AC 12 h, ~300 W dehumidifier 12 h, ~100 W inline fan 24 h.
  // It adds up on the meter and is billed with the rent once a month (real clock).
  // Only the units needed for the plants you're growing run (spare gear stays unplugged).
  function powerPerDay(s) {
    const growing = s.pots.filter((p) => p.state === 'growing').length;
    if (!growing || s.rent.off) return 0;
    let d = 0;
    for (const id in TOOLS) if (TOOLS[id].power) d += Math.min(+s.tools[id] || 0, Math.ceil(growing / TOOLS[id].covers)) * TOOLS[id].power;
    return d;
  }
  // Water: a growing plant drinks about 2.5 gal a day; water + sewer runs about 1.6 cents a gallon.
  const WATER_DAY = 0.04;
  function waterPerDay(s) { return s.rent.off ? 0 : s.pots.filter((p) => p.state === 'growing').length * WATER_DAY; }
  // Gear that runs out: a kit lasts `days` of growing (all its pots in use), then does nothing until you refill it
  // (s.left[id] = share left, for all units at a place together). cost = a full refill for one unit; kept under half
  // the price of the gear, so selling a used-up one and buying new is never the cheaper refill.
  const REFILL = { nutes: { cost: 22, days: 14, name: 'nutrients', verb: 'Refill' }, co2: { cost: 35, days: 14, name: 'CO2', verb: 'Refill' }, filter: { cost: 70, days: 90, name: 'carbon filter', verb: 'Replace' } };
  const leftOf = (s, id) => (REFILL[id] ? Math.max(0, Math.min(1, (s.left || {})[id] ?? 1)) : 1);
  const refillCost = (s, id) => c2(REFILL[id].cost * (+s.tools[id] || 0) * (1 - leftOf(s, id)));
  function refillBlock(s, id) {
    if (!REFILL[id] || !(+s.tools[id] > 0)) return 'None here';
    const c = refillCost(s, id);
    return leftOf(s, id) > 0.95 || c < 0.01 ? 'Full' : funds(s) < c ? 'Need ' + cash(c) : '';
  }
  function refill(s, id) {
    if (refillBlock(s, id)) return false;
    const c = refillCost(s, id); spend(s, c); s.left[id] = 1;
    say(s, `${REFILL[id].verb}ed the ${REFILL[id].name}${atPlace(s)} for ${cash(c)}.`, 'grow'); return true;
  }
  const autoRestock = (s) => (s.pay || {}).restock === 'auto';
  // Use up `share` of what a full set covers; at zero, buy more on your own if you set that (Paying), or say it's out.
  function useUp(s, id, potMs) {
    const n = units(s, id); if (!n || !(potMs > 0) || leftOf(s, id) <= 0) return;
    const T = REFILL[id];
    s.left = s.left || {}; s.left[id] = Math.max(0, leftOf(s, id) - potMs / (n * TOOLS[id].covers) / (T.days * 24 * HOUR));
    if (s.left[id] > 0) return;
    const c = refillCost(s, id);
    if (autoRestock(s) && funds(s) >= c) { payFrom(s, c); s.left[id] = 1; s.stats.bills = c2((s.stats.bills || 0) + c); say(s, `${T.verb}ed the ${T.name}${atPlace(s)}: ${cash(c)}.`, 'grow'); }
    else say(s, `The ${T.name}${atPlace(s)} ran out. ${T.verb} it at ${id === 'filter' ? 'the hydro store, or the smell gets out' : 'the hydro store to keep the extra yield'}.`, 'grow');
  }
  const TOOL_CATS = { basics: 'Basics', grow: 'Grow', harvest: 'Harvest', stealth: 'Stealth', press: 'Pressing', lab: 'Lab' };

  // Bases: where you operate. Your base sets the limits: pot space, crew, which equipment fits,
  // upgrade caps and lab space. Rent and power are billed monthly on the real clock (see Bills).
  // Small gear fits anywhere; bulky or power-hungry gear needs a bigger place.
  const SMALL = ['laptop', 'can', 'scissors', 'scale', 'timer', 'light', 'fan', 'hygro', 'ph', 'nutes', 'rack', 'jars', 'sealer', 'press', 'mixer', 'stamps', 'dyes', 'testkit'];
  const BASES = [
    { id: 'closet', name: 'Shack', desc: 'A run-down shack at the edge of town. Leaky roof, cheap rent, and nobody asks questions. Room for a tiny grow.',
      cost: 0, price: 45000, rentMonth: 500, pots: 2, stash: 2, crew: 0, lab: false, tools: SMALL, caps: { drip: 1, stash: 1 } },
    { id: 'apartment', name: 'One-bed apartment', desc: 'Your own place. A corner of the bedroom fits a grow tent.',
      cost: 5000, price: 240000, rentMonth: 1400, pots: 4, stash: 5, crew: 1, tents: 1, lab: false, tools: SMALL.concat(['tent', 'filter', 'dehum']), caps: { drip: 1, stash: 2 } },
    { id: 'house', name: 'House', desc: 'A whole house: a spare room, a basement and space to convert.',
      cost: 25000, price: 420000, rentMonth: 2000, pots: 8, stash: 15, crew: 2, tents: 2, lab: false, tools: SMALL.concat(['tent', 'filter', 'dehum', 'trimmer', 'ac']), caps: { drip: 3, stash: 3 } },
    { id: 'warehouse', name: 'Warehouse unit', desc: 'An industrial unit with power, space and roll-up doors.',
      cost: 120000, price: 1500000, rentMonth: 4500, pots: 24, stash: 60, crew: 4, tents: 4, lab: true, tools: null, caps: { drip: 4, stash: 5 } },
    { id: 'farm', name: 'Rural farmhouse', desc: 'Acres of privacy and a big barn. Nobody drives by.',
      cost: 500000, price: 2000000, rentMonth: 3000, pots: 50, stash: 200, crew: 6, tents: 6, lab: true, tools: null, caps: {} },
  ];
  // Your current place: the type's rules (equipment, caps, lab) with the listing's own numbers (rent, pots, crew).
  const base = (s) => (s.prop ? Object.assign({}, BASES[s.base || 0], s.prop, { name: s.prop.name.replace(/^Rented house\b/, 'House') }) : BASES[s.base || 0]);

  // ---- Your places ----
  // You can rent several places at once; each is its own spot with its own pots, drying rack, gear, secret
  // stash, place upgrades (drip, hidden stash) and rent. The place you're at lives in the usual fields (s.base,
  // s.pots, s.tools...), so everything else works on "where you are"; the others wait in s.others and are
  // swapped in for a moment (withPlace) to grow, dry, bill rent and let their crew work.
  // Product, supplies and cash travel with you (one shared stock).
  const PLACE_KEYS = ['placeId', 'base', 'prop', 'pots', 'drying', 'tools', 'stash', 'stashQ', 'rent', 'owned', 'city', 'lab', 'left', 'deposit'];
  function packPlace(s) {
    const P = {}; for (const k of PLACE_KEYS) P[k] = s[k];
    P.up = { drip: s.up.drip || 0, stash: s.up.stash || 0 };
    return P;
  }
  function unpackPlace(s, P) {
    for (const k of PLACE_KEYS) s[k] = P[k];
    s.up.drip = P.up.drip || 0; s.up.stash = P.up.stash || 0;
  }
  // Run fn as if you were at place P (one of s.others), then come back.
  function withPlace(s, P, fn) {
    const go = () => { const here = packPlace(s); unpackPlace(s, P); try { return fn(); } finally { Object.assign(P, packPlace(s)); unpackPlace(s, here); } };
    return (P.city || 'columbus') !== (s.cityId || 'columbus') ? withStock(s, P.city, go) : go(); // a place in another city uses that city's stock and cash
  }
  const allPlaces = (s) => [packPlace(s), ...(s.others || [])]; // a snapshot: read-only
  const placeCount = (s) => 1 + (s.others || []).length;
  const placeName = (P) => (P.prop ? P.prop.name.replace(/^Rented house\b/, 'House') : BASES[P.base || 0].name); // old saves said "Rented house"
  const placeLow = (P) => { const n = placeName(P); return n.charAt(0).toLowerCase() + n.slice(1); }; // "the one-bed apartment · 12 Elm St"
  const atPlace = (s) => (placeCount(s) > 1 ? ` at the ${placeLow(s)}` : ''); // only says where once you have more than one place
  function emptyTools() { const t = {}; for (const id in TOOLS) t[id] = 0; return t; }
  function freshPlace(s, type, prop) {
    s.placeSeq = (s.placeSeq || 1) + 1;
    return { placeId: s.placeSeq, base: type, prop, pots: [], drying: [], tools: emptyTools(), stash: {}, stashQ: {}, rent: { due: MONTH_MS, owed: 0, late: 0, power: 0, water: 0 }, owned: false, left: {}, deposit: 0, city: prop && prop.city || s.cityId || 'columbus', up: { drip: 0, stash: 0 } };
  }
  // Busy with a chore at this place (you have to be there): finish or cancel it before going somewhere else.
  const PLACE_JOBS = ['fill', 'plant', 'water', 'harvest', 'clear', 'trim', 'press', 'crush', 'mix'];
  function goBlock(s, id) {
    if (id === s.placeId) return 'Here';
    if (!(s.others || []).some((P) => P.placeId === id)) return 'Gone';
    if (s.task && PLACE_JOBS.includes(s.task.kind)) return 'Finish your chore first';
    if (s.task && s.task.kind === 'travel') return 'In the air';
    if ((s.others.find((P) => P.placeId === id).city || 'columbus') !== (s.cityId || 'columbus')) return 'Fly there';
    return '';
  }
  function goPlace(s, id) {
    if (goBlock(s, id)) return false;
    const k = s.others.findIndex((P) => P.placeId === id), there = s.others[k];
    s.others[k] = packPlace(s); unpackPlace(s, there);
    s.others.sort((a, b) => a.placeId - b.placeId);
    say(s, `You're at the ${placeLow(there)} now.`, 'base');
    return true;
  }

  // ---- Cities ----
  // You start in Columbus. Each city has its own neighborhoods, clients, plug, police (heat and case),
  // market swings and street prices, and rent and house prices to match. The city you're in lives in the
  // usual fields (s.clients, s.plug, s.heat...); the others wait in s.cities while you're gone: their
  // clients don't text, their plug doesn't deliver, and heat cools. Places (and their crew) belong to a
  // city and keep growing and billing wherever you are. Getting there is a flight (hours and a ticket).
  // weed / pills = street price vs Columbus (weed is cheap where it's legal); rent / house = cost of a place.
  const CITIES = {
    columbus: { name: 'Columbus, OH',    lat: 39.96, lon: -83.0,   rep: 0,  rent: 1.0,  house: 1.0, weed: 1.0,  pills: 1.0,  risk: 1.0,  hoods: { docks: 'The Riverfront', downtown: 'Downtown', uptown: 'Short North' } },
    atlanta:  { name: 'Atlanta, GA',     lat: 33.75, lon: -84.39,  rep: 55, rent: 1.25, house: 1.3, weed: 1.1,  pills: 1.05, risk: 1.1,  hoods: { docks: 'The Rail Yards', downtown: 'Downtown', uptown: 'Buckhead' } },
    chicago:  { name: 'Chicago, IL',     lat: 41.88, lon: -87.63,  rep: 60, rent: 1.4,  house: 1.4, weed: 0.9,  pills: 1.1,  risk: 1.2,  hoods: { docks: 'The Lakefront', downtown: 'The Loop', uptown: 'Wicker Park' } },
    miami:    { name: 'Miami, FL',       lat: 25.76, lon: -80.19,  rep: 65, rent: 1.7,  house: 2.0, weed: 1.15, pills: 1.2,  risk: 1.25, hoods: { docks: 'The Port', downtown: 'Brickell', uptown: 'South Beach' } },
    la:       { name: 'Los Angeles, CA', lat: 34.05, lon: -118.24, rep: 70, rent: 2.0,  house: 3.0, weed: 0.75, pills: 1.2,  risk: 1.1,  hoods: { docks: 'The Harbor', downtown: 'Downtown LA', uptown: 'Hollywood' } },
    nyc:      { name: 'New York, NY',    lat: 40.71, lon: -74.0,   rep: 75, rent: 2.4,  house: 3.5, weed: 1.2,  pills: 1.35, risk: 1.35, hoods: { docks: 'The Waterfront', downtown: 'Midtown', uptown: 'Lower East Side' } },
  };
  // Your cash on hand, product and supplies stay in the city where you left them (STOCK_KEYS); the bank is everywhere.
  const STOCK_KEYS = ['cash', 'ing', 'prod', 'purity', 'taint', 'look', 'brand', 'pow', 'bowl', 'kind', 'shelf', 'keep', 'workers', 'jail']; // crew live in their city too
  const CITY_KEYS = ['clients', 'plug', 'heat', 'case', 'market', 'demand', 'walkIn', 'buzz', 'surge', 'low', 'rival', 'service', ...STOCK_KEYS];
  const city = (s) => CITIES[s.cityId || 'columbus'];
  const cityOpen = (s, id) => s.rep >= CITIES[id].rep || id === (s.cityId || 'columbus') || allPlaces(s).some((P) => (P.city || 'columbus') === id);
  const districtName = (s, d) => (d === 'darkweb' ? DISTRICTS.darkweb.name : city(s).hoods[d] || DISTRICTS[d].name);
  const districtName2 = (cid, d) => CITIES[cid].hoods[d] || ''; // in any city
  function miles(a, b) { // great-circle distance
    const A = CITIES[a], B = CITIES[b], r = Math.PI / 180, x = Math.sin((B.lat - A.lat) * r / 2) ** 2 + Math.cos(A.lat * r) * Math.cos(B.lat * r) * Math.sin((B.lon - A.lon) * r / 2) ** 2;
    return 3959 * 2 * Math.asin(Math.sqrt(x));
  }
  // A flight: airport time plus air time; the ticket goes up with distance.
  const travelMs = (a, b) => (a === b ? 0 : Math.round((2.5 + miles(a, b) / 450) * 4) / 4 * HOUR);
  const ticket = (a, b) => (a === b ? 0 : Math.round(90 + miles(a, b) * 0.12));
  function packCity(s) { const C = {}; for (const k of CITY_KEYS) C[k] = s[k]; C.leftAt = s.now; return C; }
  function freshCity(s) {
    const n = newState();
    const C = {}; for (const k of CITY_KEYS) C[k] = n[k];
    C.clients = []; C.walkIn = 30 * MIN; C.leftAt = s.now; C.heat = 0; C.case = 0; C.low = false;
    C.plug.name = ''; C.plug.msgs = []; C.plug.orders = []; // a new plug, introduced on arrival (newPlug)
    emptyStock(C);
    return C;
  }
  function emptyStock(C) { // nothing of yours there yet
    const n = newState();
    C.cash = 0; C.look = {}; C.brand = {}; C.pow = {}; C.bowl = null; C.kind = {}; C.shelf = {}; C.keep = {}; C.purity = n.purity; C.taint = n.taint;
    C.ing = Object.fromEntries(Object.keys(n.ing).map((k) => [k, 0])); C.prod = Object.fromEntries(Object.keys(n.prod).map((k) => [k, 0]));
    return C;
  }
  // Run fn with another city's cash and stock swapped in (a place there growing, billing, being evicted).
  function withStock(s, cid, fn) {
    cid = cid || 'columbus';
    if (cid === (s.cityId || 'columbus')) return fn();
    s.cities = s.cities || {};
    const C = s.cities[cid] || (s.cities[cid] = freshCity(s)), here = {};
    for (const k of STOCK_KEYS) { here[k] = s[k]; s[k] = C[k]; }
    try { return fn(); } finally { for (const k of STOCK_KEYS) { C[k] = s[k]; s[k] = here[k]; } }
  }
  // Your crew in a city, everyone everywhere, and everyone in jail (this city's first).
  const crewIn = (s, cid) => ((cid || 'columbus') === (s.cityId || 'columbus') ? s.workers : ((s.cities || {})[cid || 'columbus'] || {}).workers || []);
  const crewCities = (s) => [[s.cityId || 'columbus', s], ...Object.entries(s.cities || {}).filter(([id]) => id !== s.cityId)];
  const allCrew = (s) => crewCities(s).flatMap(([, C]) => C.workers || []);
  const allJail = (s) => crewCities(s).flatMap(([, C]) => C.jail || []);
  // Run fn as if you were in another city (its clients, police, market and stock), then come back. Nothing there ages.
  function withCity(s, cid, fn) {
    const home = s.cityId, C = s.cities[cid], left = C.leftAt;
    const swap = (from, to) => { s.cities[from] = packCity(s); for (const k of CITY_KEYS) s[k] = s.cities[to][k]; const L = s.cities[to].leftAt; delete s.cities[to]; s.cityId = to; return L; };
    swap(home, cid);
    try { return fn(); } finally { swap(cid, home); s.cities[cid].leftAt = left; }
  }
  // Runners who were out when you flew off finish their run back there.
  function awayRuns(s, ms) {
    for (const cid of Object.keys(s.cities || {})) for (const w of (s.cities[cid].workers || []).slice()) {
      if (!w.task || w.task.kind !== 'deliver') continue;
      w.task.remaining -= ms; if (w.task.remaining <= 0) withCity(s, cid, () => finishDelivery(s, w));
    }
  }
  // What's in another city: { cash, weed, units } (for the Cities list).
  function cityStock(s, cid) { return withStock(s, cid, () => ({ cash: s.cash, weed: s.prod.weed || 0, units: Object.keys(PLUG).reduce((a, r) => a + total(s, r), 0), goods: Object.keys(PLUG).filter((r) => total(s, r) >= 1).map((r) => amount(r, Math.floor(total(s, r)))).concat(PRESS.drugs.filter((r) => powG(s, r) > 0).map((r) => amount(rkOf(r, 'pow'), powG(s, r)))) })); }

  // ---- Bank ----
  // One account you can reach from any city: deposit or withdraw cash where you are. Bills, the lawyer,
  // property and plane tickets are paid from the bank first, then from cash on hand.
  const funds = (s) => c2(s.cash + (s.bank || 0));
  // How you pay (s.pay): bills = what automatic payments (bills, gas, repairs, the lawyer's month) come out of first;
  // buy = 'ask' (you pick cash or bank each time you buy), 'cash' or 'bank'. The other one covers what's missing.
  function split(s, amt, first) { const a = first === 'cash' ? s.cash : s.bank || 0, x = c2(Math.min(a, amt)), y = c2(Math.min(first === 'cash' ? s.bank || 0 : s.cash, amt - x)); return first === 'cash' ? { cash: x, bank: y } : { cash: y, bank: x }; }
  function payFrom(s, amt, first) { // returns what was paid (may be less)
    const p = split(s, amt, first || (s.pay || {}).bills);
    s.bank = c2((s.bank || 0) - p.bank); s.cash = c2(s.cash - p.cash);
    return c2(p.bank + p.cash);
  }
  let payHow = ''; // what you picked for the purchase being made right now: 'cash' or 'bank'
  const payWith = (how) => { payHow = how || ''; };
  const spend = (s, amt) => payFrom(s, amt, payHow || ((s.pay || {}).buy === 'cash' ? 'cash' : 'bank'));
  // The ways to pay for something: what covers it alone, following your setting; both together if neither does.
  // keep = cash you need to hold on to (packed in the flight bag).
  function payOptions(s, amt, keep = 0) {
    const ok = { cash: s.cash - keep >= amt - 1e-9, bank: (s.bank || 0) >= amt - 1e-9 }, both = ['cash', 'bank'].filter((k) => ok[k]), buy = (s.pay || {}).buy;
    if (!both.length) return ['both'];
    return buy === 'ask' || !buy || !ok[buy] ? both : [buy];
  }
  function setPay(s, k, v) { if ({ buy: ['ask', 'cash', 'bank'], bills: ['cash', 'bank'], restock: ['hand', 'auto'] }[k]?.includes(v)) s.pay = { ...s.pay, [k]: v }; }
  // Like real US banks: cash deposits over $10k in a day get a Currency Transaction Report (heat); a pattern
  // of many smaller cash deposits (structuring) or a lot of cash in a month gets a Suspicious Activity
  // Report (more heat, at most once a month; the bank never tells you, you just notice the attention).
  const BANK = { ctr: 10000, ctrHeat: 5, ctrPer: 10000, ctrMax: 25, sarHeat: 15, sarCount: 3, sarMonth: 50000, sarGap: 30 * 24 * HOUR };
  const DAY = 24 * HOUR;
  const deposited = (s, ms) => (s.bankLog || []).filter((d) => s.now - d.t < ms).reduce((a, d) => a + d.amt, 0);
  function depositRisk(s, n) { // what this deposit would trigger: { ctr, sar }
    const day = deposited(s, DAY), log = (s.bankLog || []).filter((d) => s.now - d.t < BANK.sarGap);
    const ctr = day + n > BANK.ctr && day <= BANK.ctr;
    const small = log.filter((d) => d.amt <= BANK.ctr).length + (n <= BANK.ctr ? 1 : 0), month = log.reduce((a, d) => a + d.amt, 0) + n;
    const sar = !(s.now - (s.sarAt || -Infinity) < BANK.sarGap) && ((small >= BANK.sarCount && month > BANK.ctr && !ctr) || month > BANK.sarMonth);
    return { ctr, sar, day: c2(day) };
  }
  function deposit(s, n) {
    n = c2(+n); if (!(n > 0) || n > s.cash + 1e-9) return false;
    const risk = depositRisk(s, n), day = risk.day + n;
    s.cash = c2(s.cash - n); s.bank = c2((s.bank || 0) + n);
    s.bankLog = (s.bankLog || []).filter((d) => s.now - d.t < BANK.sarGap); s.bankLog.push({ t: s.now, amt: n });
    if (risk.ctr) { s.heat = Math.min(100, s.heat + Math.min(BANK.ctrMax, BANK.ctrHeat + Math.floor((day - BANK.ctr) / BANK.ctrPer))); say(s, `The bank filed a Currency Transaction Report on your ${cash(day)} in cash today. The government now has your name on it.`, 'heat'); }
    if (risk.sar) { s.sarAt = s.now; s.heat = Math.min(100, s.heat + BANK.sarHeat); say(s, `The teller asked a lot of questions about where all this cash comes from. Your bank may have flagged the account.`, 'heat'); }
    return true;
  }
  function withdraw(s, n) { n = c2(+n); if (!(n > 0) || n > (s.bank || 0) + 1e-9) return false; s.bank = c2(s.bank - n); s.cash = c2(s.cash + n); return true; }

  // ---- Flight bag ----
  // Domestic flights have no cash limit, but a big wad gets flagged at security and can be seized on the
  // spot (civil forfeiture): up to $10k is safe, past that the risk climbs. You can also pack a little
  // product (an ounce of weed or 60 pills at most); if security finds it you're arrested at the airport.
  const CARRY = { safeCash: 10000, seizePer: 100000, seizeMax: 0.6, cap: { weed: 28, unit: 60 }, findBase: 0.03, findMax: 0.2 };
  const carryCap = (r) => (r === 'weed' ? CARRY.cap.weed : isPow(r) ? CARRY.cap.unit * PILL_G : PLUG[baseOf(r)] ? CARRY.cap.unit : 0);
  const seizeChance = (c) => (c > CARRY.safeCash ? Math.min(CARRY.seizeMax, (c - CARRY.safeCash) / CARRY.seizePer) : 0);
  const findChance = (r, n) => (n > 0 && carryCap(r) ? CARRY.findBase + (CARRY.findMax - CARRY.findBase) * Math.min(1, n / carryCap(r)) : 0);
  // Your bag lands with you (or comes back out if the flight is off).
  function unpackBag(s, bag) {
    if (!bag) return;
    if (bag.cash) s.cash = c2(s.cash + bag.cash);
    if (bag.r && bag.n > 0) putBack(s, rkOf(bag.r, bag.key || (bag.brand ? brandKey(bag.brand, bag.purity) : 'o')), bag.n, bag);
  }
  function enterCity(s, id) {
    if (id === s.cityId) return;
    (s.cities = s.cities || {})[s.cityId] = packCity(s);
    const C = s.cities[id] || freshCity(s), away = Math.max(0, s.now - (C.leftAt || s.now)), h = away / HOUR;
    delete s.cities[id];
    for (const k of CITY_KEYS) s[k] = C[k];
    s.cityId = id;
    // While you were gone: the police there cooled off, market swings ran their course.
    s.heat = Math.max(0, s.heat - 3 * h); s.case = Math.max(0, (s.case || 0) - CASE.decay * h);
    for (const r in s.market || {}) if ((s.market[r].left -= away) <= 0) delete s.market[r];
    if (!s.plug.name) newPlug(s);
  }
  // Fly to a place you have in another city (a task: you're in the air).
  // bag = { cash, r, n }: cash and (a little) product to take along. Everything else stays in this city.
  function travelBlock(s, placeId, bag) {
    const P = allPlaces(s).find((x) => x.placeId === placeId);
    if (!P) return 'Gone';
    const to = P.city || 'columbus', fare = ticket(s.cityId, to), b = bag || {};
    if (to === s.cityId) return 'Same city';
    if (s.task) return 'Busy';
    if (funds(s) < fare) return 'Need ' + cash(fare);
    if (+b.cash > 0 && +b.cash > c2(s.cash - split(s, fare, payHow || 'bank').cash) + 1e-9) return 'Not that much cash';
    if (+b.n > 0 && (!carryCap(b.r) || +b.n > carryCap(b.r) + 1e-9 || +b.n > onHand(s, b.r) + 1e-9)) return carryCap(b.r) && +b.n <= carryCap(b.r) ? 'Not that much' : 'Too much to pack';
    return '';
  }
  function travel(s, placeId, bag) {
    if (travelBlock(s, placeId, bag)) return false;
    const to = allPlaces(s).find((x) => x.placeId === placeId).city || 'columbus', ms = travelMs(s.cityId, to), fare = spend(s, ticket(s.cityId, to));
    const b = bag || {}, carry = { cash: 0 };
    if (+b.n > 0) { // security screening: a packed bag can get you arrested at the airport
      const r = baseOf(b.r), n = r === 'weed' ? g1(+b.n) : isPow(b.r) ? c2(+b.n) : Math.floor(+b.n), L = lotOf(s, b.r);
      if (n > 0) {
        Object.assign(carry, { ...L, r, n }); takeLot(s, b.r, n);
        if (Math.random() < findChance(b.r, n)) {
          s.stats.raids++; const fine = c2(Math.min(s.cash, BUST.fineBase)); s.cash = c2(s.cash - fine); s.heat = Math.min(100, s.heat + BUST.heat);
          say(s, `BUSTED at the airport! Security found ${amount(b.r, n)} in your bag. It's gone, you paid a ${cash(fine)} fine and missed your flight (ticket lost). The heat is on.`, 'heat');
          return true;
        }
      }
    }
    if (+b.cash > 0) {
      const c = c2(Math.min(+b.cash, s.cash)); s.cash = c2(s.cash - c);
      if (Math.random() < seizeChance(c)) say(s, `Airport police flagged the ${cash(c)} in your bag and seized it: no charges, but the money's gone (civil forfeiture).`, 'heat');
      else carry.cash = c;
    }
    s.task = { kind: 'travel', pot: placeId, remaining: ms, total: ms, at: null, to, fare, bag: carry };
    say(s, `Flying to ${CITIES[to].name} (${cash(fare)}).${carry.cash || carry.n ? ` You packed ${[carry.cash ? cash(carry.cash) : '', carry.n ? amount(b.r, carry.n) : ''].filter(Boolean).join(' and ')}.` : ''} Everything else stays here, ${s.workers.length ? 'so does your crew, ' : ''}and clients here won't hear from you until you're back.`, 'base');
    return true;
  }

  // ---- Property listings: a fixed set of buildings in each city you can open (Maps › Realtor) ----
  // The same buildings every time (seeded by city), always there until you rent or buy one; give one up and it's back on the market.
  const STREETS = ['Elm St', 'Harbor Rd', 'Maple Ave', '5th St', 'Mill Ln', 'Canal St', 'Oak Dr', 'Ridge Rd', 'Station Rd', 'Pine Ct', 'Union Ave', 'Quarry Rd'];
  const NEARBY = [1, 1, 2, 2, 3, 3, 4]; // building types per city: two apartments, two houses, two warehouse units, a farmhouse
  function seeded(str) { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
  function cityListings(cid) {
    const C = CITIES[cid];
    return NEARBY.map((type, n) => {
      const R = seeded(cid + ':' + n), B = BASES[type], v = () => 0.8 + R() * 0.45;
      return { id: cid + ':' + n, type, city: cid, name: `${B.name} · ${1 + Math.floor(R() * 400)} ${STREETS[Math.floor(R() * STREETS.length)]}`,
        cost: Math.round(B.cost * C.rent * v() / 50) * 50, price: Math.round(B.price * C.house * v() / 1000) * 1000, rentMonth: Math.round(B.rentMonth * C.rent * v() / 25) * 25,
        pots: Math.max(1, Math.round(B.pots * v())), crew: B.crew };
    });
  }
  // What's on the market now: every open city's buildings minus the ones you rent or own.
  function refreshListings(s) {
    const taken = new Set(allPlaces(s).map((P) => P.prop && P.prop.lid).filter(Boolean));
    s.listings = Object.keys(CITIES).filter((c) => cityOpen(s, c)).flatMap(cityListings).filter((L) => !taken.has(L.id));
  }
  // Renting: the move-in price (first month included) plus a month's rent as the deposit. You get it back when you move
  // out or buy the place, minus power and water; a raid or an eviction costs you the deposit.
  const moveIn = (L) => c2(L.cost + L.rentMonth);
  function moveBlock(s, k) {
    const L = (s.listings || [])[k];
    if (!L) return 'Gone';
    if (s.task && PLACE_JOBS.includes(s.task.kind)) return 'Finish your chore first';
    if (funds(s) < moveIn(L)) return 'Need ' + cash(moveIn(L));
    return '';
  }
  // Rent a listing: it's added to your places (you keep the ones you have) and you go there.
  function moveTo(s, k) {
    if (moveBlock(s, k) || (s.task && PLACE_JOBS.includes(s.task.kind))) return false;
    const L = s.listings.splice(k, 1)[0];
    spend(s, moveIn(L));
    const P = freshPlace(s, L.type, { name: L.name, rentMonth: L.rentMonth, pots: L.pots, crew: L.crew, price: L.price || BASES[L.type].price, city: L.city || s.cityId, lid: L.id }); // move-in cost covers the first month
    P.deposit = L.rentMonth;
    if (P.city !== s.cityId || (s.task && s.task.kind === 'travel')) { s.others.push(P); s.others.sort((a, b) => a.placeId - b.placeId); say(s, `Rented the ${L.name} in ${CITIES[P.city].name}: ${L.pots} pot spaces, rent ${cash(L.rentMonth)}/month (first month paid, ${cash(L.rentMonth)} deposit). ${P.city !== s.cityId ? 'Fly there' : 'Go there'} from Maps.`, 'base'); return true; }
    (s.others = s.others || []).push(packPlace(s)); unpackPlace(s, P);
    s.others.sort((a, b) => a.placeId - b.placeId);
    say(s, `Rented the ${L.name}: ${L.pots} pot spaces, rent ${cash(L.rentMonth)}/month (first month paid, ${cash(L.rentMonth)} deposit). Your other place${placeCount(s) > 2 ? 's are' : ' is'} still yours.`, 'base');
    return true;
  }
  // Buying outright: very expensive; no rent, but property tax, power and water are billed monthly.
  const placePrice = (P) => (P.prop && P.prop.price) || BASES[P.base || 0].price;
  // A place you own pays property tax instead of rent: about 1.5% of its price a year, billed monthly.
  const TAX_YEAR = 0.015;
  const propertyTax = (P) => c2(placePrice(P) * TAX_YEAR / 12);
  // Buying has closing costs on top (title, fees, inspection).
  const CLOSING = 0.03;
  const buyTotal = (price) => Math.round(price * (1 + CLOSING));
  function buyBlock(s, k) {
    const L = (s.listings || [])[k];
    if (!L) return 'Gone';
    if (s.task && PLACE_JOBS.includes(s.task.kind)) return 'Finish your chore first';
    const price = buyTotal(L.price || BASES[L.type].price);
    if (funds(s) < price) return 'Need ' + cash(price);
    return '';
  }
  function buyListing(s, k) {
    if (buyBlock(s, k)) return false;
    const L = s.listings.splice(k, 1)[0], price = L.price || BASES[L.type].price;
    spend(s, buyTotal(price));
    const P = freshPlace(s, L.type, { name: L.name, rentMonth: L.rentMonth, pots: L.pots, crew: L.crew, price, city: L.city || s.cityId, lid: L.id });
    P.owned = true;
    if (P.city !== s.cityId || (s.task && s.task.kind === 'travel')) { s.others.push(P); s.others.sort((a, b) => a.placeId - b.placeId); say(s, `Bought the ${L.name} in ${CITIES[P.city].name} for ${cash(price)} + ${cash(buyTotal(price) - price)} closing costs. ${P.city !== s.cityId ? 'Fly there' : 'Go there'} from Maps.`, 'base'); return true; }
    (s.others = s.others || []).push(packPlace(s)); unpackPlace(s, P);
    s.others.sort((a, b) => a.placeId - b.placeId);
    say(s, `Bought the ${L.name} for ${cash(price)} + ${cash(buyTotal(price) - price)} closing costs: ${L.pots} pot spaces, no rent. You pay ${cash(propertyTax(P))}/month property tax plus its power and water.`, 'base');
    return true;
  }
  // Buy a place you rent now (any of yours, by placeId).
  function buyPlaceBlock(s, id) {
    const P = allPlaces(s).find((x) => x.placeId === id);
    if (!P) return 'Gone';
    if (P.owned) return 'Owned';
    if (P.rent.owed > 0) return 'Pay what you owe first';
    if (funds(s) < buyTotal(placePrice(P))) return 'Need ' + cash(buyTotal(placePrice(P)));
    return '';
  }
  function buyPlace(s, id) {
    if (buyPlaceBlock(s, id)) return false;
    spend(s, buyTotal(placePrice(allPlaces(s).find((x) => x.placeId === id)))); // paid from where you are, not where the place is
    const go = () => { const price = placePrice(s), dep = s.deposit || 0; s.owned = true; s.deposit = 0; s.bank = c2((s.bank || 0) + dep); say(s, `Bought the ${placeLow(s)} for ${cash(price)} + ${cash(buyTotal(price) - price)} closing costs.${dep ? ` Your ${cash(dep)} deposit went back to your bank.` : ''} No more rent: you pay ${cash(propertyTax(s))}/month property tax plus its power and water.`, 'base'); };
    if (id === s.placeId) go(); else withPlace(s, s.others.find((x) => x.placeId === id), go);
    return true;
  }
  // Move out of a place you rent (not the one you're at): the deposit comes back to your bank, minus the power and
  // water you used. Gear, stash and crew come with you like after an eviction; plants and batches there are lost.
  function moveOutBlock(s, id) {
    const P = allPlaces(s).find((x) => x.placeId === id);
    if (!P) return 'Gone';
    if (P.owned) return 'Owned';
    if (id === s.placeId) return placeCount(s) > 1 ? 'Go to another place first' : 'Your only place';
    if (P.rent.owed > 0) return 'Pay what you owe first';
    return '';
  }
  function moveOutPlan(P) { const used = c2((P.rent.power || 0) + (P.rent.water || 0)), dep = P.deposit || 0; return { dep, used, back: c2(Math.max(0, dep - used)), due: c2(Math.max(0, used - dep)) }; }
  function moveOut(s, id) {
    if (moveOutBlock(s, id)) return false;
    const P = s.others.splice(s.others.findIndex((x) => x.placeId === id), 1)[0], M = moveOutPlan(P);
    s.bank = c2((s.bank || 0) + M.back); if (M.due) s.stats.bills = c2((s.stats.bills || 0) + payFrom(s, M.due));
    const pots = closePlace(s, P);
    say(s, `Moved out of the ${placeLow(P)}.${M.dep ? ` ${cash(M.back)} of your ${cash(M.dep)} deposit went back to your bank${M.used ? `, after ${cash(M.used)} power and water` : ''}.` : ''}${pots ? ` Its ${cnt(pots, 'pot')} ${pots === 1 ? 'was' : 'were'} sold off.` : ''} Gear and stash came with you.`, 'base');
    refreshListings(s); return true;
  }
  // ---- Secret stash ----
  // A hidden spot at your place, measured in liters: the place sets the size, each Hidden Stash upgrade
  // adds that much again. What's in it is safe from busts and raids, but you can't sell it
  // (or spend the cash) until you take it out, not even on bills.
  // Space per unit, roughly real: loose weed ~0.02 L/g, a pill or tab ~0.5 ml, cash in twenties ~0.055 L per $1,000.
  const STASH_L = { weed: 0.02, unit: 0.0005, cash: 0.000055 };
  const stashL = (r, n) => n * (r === 'cash' ? STASH_L.cash : r === 'weed' ? STASH_L.weed : isPow(r) ? STASH_L.unit / PILL_G : STASH_L.unit); // powder: the room its pills would take
  function stashCap(s) { return base(s).stash * (1 + (s.up.stash || 0)); }
  function stashUsed(s) { return Object.entries(s.stash || {}).reduce((a, [r, n]) => a + stashL(r, n), 0); }
  const onHand = (s, r) => (r === 'cash' ? s.cash : (lotOf(s, r) || { n: 0 }).n); // r can name one kind (see Kinds): 'xanax#r3'
  const stashOk = (r) => r === 'cash' || r === 'weed' || !!PLUG[baseOf(r)];
  // Most of r that fits in the free space.
  function stashRoom(s, r) { const free = Math.max(0, stashCap(s) - stashUsed(s)), n = free / stashL(r, 1); return r === 'cash' ? Math.floor(n * 100) / 100 : r === 'weed' || isPow(r) ? Math.floor(n * 10) / 10 : Math.floor(n); }
  function canStash(s, r, n) { return stashOk(r) && n > 0 && n <= onHand(s, r) + 1e-9 && n <= stashRoom(s, r) + 1e-9 && (r === 'weed' || r === 'cash' || isPow(r) || Number.isInteger(n)); }
  function stashPut(s, r, n) {
    if (!canStash(s, r, n)) return false;
    s.stash = s.stash || {};
    if (r !== 'cash') { // what goes in keeps its quality (strength, risk, look, design)
      const q = (s.stashQ = s.stashQ || {}), had = s.stash[r] || 0, old = q[r] || {}, mix = (a, b) => (had * (a == null ? b : a) + n * b) / (had + n), L = lotOf(s, r);
      q[r] = { purity: mix(old.purity, L.purity), taint: mix(old.taint, L.taint), look: mix(old.look, L.look), brand: L.brand || old.brand || null };
    }
    if (r === 'cash') s.cash = c2(s.cash - n); else takeLot(s, r, n);
    s.stash[r] = r === 'cash' || isPow(r) ? c2((s.stash[r] || 0) + n) : g1((s.stash[r] || 0) + n);
    return true;
  }
  function stashTake(s, r, n) {
    const have = (s.stash || {})[r] || 0;
    if (!(n > 0) || n > have + 1e-9) return false;
    s.stash[r] = r === 'cash' || isPow(r) ? c2(have - n) : g1(have - n);
    if (s.stash[r] <= 0) delete s.stash[r];
    if (r === 'cash') s.cash = c2(s.cash + n);
    else {
      const q = (s.stashQ || {})[r] || poolOf(s, baseOf(r));
      putBack(s, r, Math.min(n, have), q);
      if (!s.stash[r] && s.stashQ) delete s.stashQ[r];
    }
    return true;
  }
  // After a move (or eviction) to a smaller place: what doesn't fit comes back out, bulkiest first.
  function stashFit(s) {
    let over = stashUsed(s) - stashCap(s);
    const bulky = (r) => (r === 'weed' ? 0 : r === 'cash' ? 2 : 1);
    for (const r of Object.keys(s.stash || {}).sort((a, b) => bulky(a) - bulky(b))) {
      if (over <= 1e-9) break;
      const have = (s.stash || {})[r] || 0; if (!have) continue;
      const out = Math.min(have, Math.ceil(over / stashL(r, 1) * 100) / 100);
      stashTake(s, r, r === 'cash' ? c2(out) : r === 'weed' ? Math.min(have, g1(out + 0.05)) : Math.min(have, Math.ceil(out)));
      over = stashUsed(s) - stashCap(s);
    }
  }
  // Bills come from the bank, then cash on hand: stashed money stays hidden until you take it out yourself.
  const stashHint = (s) => ((s.stash || {}).cash ? ` (${cash(s.stash.cash)} is in your stash: take it out to pay.)` : '');

  // ---- Bills (real clock) ----
  // Rent and power are billed together every 30 real days, like real monthly bills. Power is metered
  // as you go. What you can't pay is owed and taken from your cash as soon as you have it. If you
  // still owe 30 days after the bill was due, the landlord evicts you.
  const MONTH_MS = 30 * 24 * 3600000, EVICT_MS = 30 * 24 * 3600000;
  const rentPerHour = (s) => base(s).rentMonth / 720; // average cost, for planning
  function rentClock(s, ms) {
    s.rent.power += powerPerDay(s) * ms / (24 * HOUR);
    s.rent.water = (s.rent.water || 0) + waterPerDay(s) * ms / (24 * HOUR);
    if (s.rent.owed > 0) { // pay down what you owe as soon as there's cash
      const pay = payFrom(s, s.rent.owed);
      if (pay > 0) { s.rent.owed = c2(s.rent.owed - pay); s.stats.bills = c2((s.stats.bills || 0) + pay); }
      if (s.rent.owed > 0) {
        const before = s.rent.late; s.rent.late += ms;
        if (s.owned) { // you own it: nobody can evict you, but the utility company shuts you off
          if (before < EVICT_MS - 7 * 24 * HOUR && s.rent.late >= EVICT_MS - 7 * 24 * HOUR) say(s, `Shut-off notice${atPlace(s)}: pay the ${cash(s.rent.owed)} you owe within 7 days or the power and water get cut.${stashHint(s)}`, 'base');
          if (s.rent.late >= EVICT_MS && !s.rent.off) { s.rent.off = true; say(s, `Power and water shut off${atPlace(s)}. Plants there stop growing until you pay the ${cash(s.rent.owed)} you owe.`, 'base'); }
        } else {
          if (before < EVICT_MS - 7 * 24 * HOUR && s.rent.late >= EVICT_MS - 7 * 24 * HOUR) say(s, `Eviction notice${atPlace(s)}: pay the ${cash(s.rent.owed)} you owe within 7 days or you're out.${stashHint(s)}`, 'base');
          if (s.rent.late >= EVICT_MS) { evict(s); return; }
        }
      } else {
        s.rent.late = 0;
        if (s.rent.off) { s.rent.off = false; say(s, `Bills paid${atPlace(s)}. Power and water are back on.`, 'base'); }
        else say(s, `Back ${s.owned ? 'bills' : 'rent'} paid off${atPlace(s)}.${s.owned ? '' : ' The landlord is off your back.'}`, 'base');
      }
    }
    s.rent.due -= ms;
    if (s.rent.due > 0) return;
    s.rent.due += MONTH_MS;
    const rent = s.owned ? propertyTax(s) : base(s).rentMonth, power = c2(s.rent.power), water = c2(s.rent.water || 0), bill = c2(rent + power + water);
    s.rent.power = 0; s.rent.water = 0;
    const paid = payFrom(s, bill);
    s.stats.bills = c2((s.stats.bills || 0) + paid);
    const parts = `${cash(rent)} ${s.owned ? 'property tax' : 'rent'} + ${cash(power)} power + ${cash(water)} water`;
    if (paid >= bill) { say(s, `Paid this month's bills${atPlace(s)}: ${parts}.`, 'base'); return; }
    if (!s.rent.owed) s.rent.late = 0;
    s.rent.owed = c2(s.rent.owed + bill - paid);
    say(s, `Couldn't cover this month's bills${atPlace(s)} (${parts}): you owe ${cash(s.rent.owed)}. Pay it within 30 days or ${s.owned ? 'the power and water get cut' : "you're evicted"}.${stashHint(s)}`, 'base');
  }
  // Evicted: you're out with what you can carry. You land back in a shack; extra pots
  // (and their plants) are sold off, crew you have no room for walk, base fixtures stay behind.
  // Gear that doesn't fit goes into storage. What you owe still follows you.
  function evict(s) {
    if (placeCount(s) > 1) { s._evicted = s.placeId; return; } // you have other places: you lose only this one (settleEvictions)
    const from = base(s).name, kept = s.deposit || 0;
    s.rent.owed = c2(Math.max(0, s.rent.owed - kept)); s.deposit = 0;
    s.base = 0; s.prop = null; s.rent.late = 0; s.rent.due = MONTH_MS; s.listings = [];
    const keep = maxPots(s), extra = Math.max(0, s.pots.length - keep);
    if (extra) { s.pots.length = keep; s.cash = c2(s.cash + extra * GROW.potCost * RESALE); }
    for (const w of [s, ...s.workers]) if (w.task && POT_JOBS.includes(w.task.kind) && w.task.pot >= keep && (w.task.at == null || w.task.at === s.placeId)) dropJob(s, w);
    const lab = s.lab && !labOk(s); if (lab) s.lab = null; // no room for a lab in a shack
    s.up.drip = 0; s.up.stash = 0;
    stashFit(s); // whatever doesn't fit the shack's hiding spot comes with you in a bag
    say(s, `EVICTED from the ${from.toLowerCase()} for unpaid rent. You're back in a shack at the edge of town.${extra ? ` Sold ${cnt(extra, 'pot')} you had no room for.` : ''}${lab ? ' The lab batch had to be dumped.' : ''}${kept ? ` The landlord kept your ${cash(kept)} deposit.` : ''}${s.rent.owed ? ` You still owe ${cash(s.rent.owed)}.` : ''}`, 'base');
  }

  // Lose a place for unpaid rent while you have others: its pots and plants are gone (sold for half),
  // you grab what's in its stash, its gear goes into storage at the place you're at, and its crew comes with you.
  function settleEvictions(s) {
    if (s._evicted == null) return;
    const gone = [];
    if (s._evicted === s.placeId) {
      if (s.task && s.task.at === s.placeId) cancelTask(s); // what you were working on comes with you // the place you're at: go to another one first
      const k = Math.max(0, s.others.findIndex((x) => (x.city || 'columbus') === (s.cityId || 'columbus'))); // another place in this city if you have one
      const P = packPlace(s), next = s.others.splice(k, 1)[0];
      if ((next.city || 'columbus') !== (s.cityId || 'columbus')) { enterCity(s, next.city); if (s.task && s.task.kind === 'travel' && s.task.to === next.city) { unpackBag(s, s.task.bag); s.task = null; } if (s.task && s.task.kind !== 'travel' && s.task.kind !== 'shift') s.task = null; say(s, `With nowhere left in town, you flew back to ${CITIES[next.city].name}.`, 'base'); }
      unpackPlace(s, next); gone.push(P);
    }
    for (let k = s.others.length - 1; k >= 0; k--) if (s.others[k].placeId === s._evicted) gone.push(s.others.splice(k, 1)[0]);
    delete s._evicted;
    for (const P of gone) {
      const pots = closePlace(s, P), kept = P.deposit || 0; // the landlord keeps the deposit: it goes toward what you owe
      P.rent.owed = c2(Math.max(0, P.rent.owed - kept)); s.rent.owed = c2(s.rent.owed + P.rent.owed); // the debt follows you
      say(s, `EVICTED from the ${placeLow(P)} for unpaid rent.${pots ? ` Its ${cnt(pots, 'pot')} ${pots === 1 ? 'was' : 'were'} sold off.` : ''} You grabbed your stash and gear on the way out.${kept ? ` The landlord kept your ${cash(kept)} deposit.` : ''}${P.rent.owed ? ` You still owe ${cash(P.rent.owed)}.` : ''}`, 'base');
    }
  }
  // Clear out a place you no longer have (already off your list): returns how many pots were sold.
  function closePlace(s, P) {
      const pots = P.pots.length;
      for (const id in P.tools) { addRefill(s, id, +P.tools[id] || 0, leftOf(P, id)); s.tools[id] = (+s.tools[id] || 0) + (+P.tools[id] || 0); }
      withStock(s, P.city, () => { // its pots' resale and its stash stay in that city
        s.cash = c2(s.cash + pots * GROW.potCost * RESALE);
        for (const r in P.stash) { if (r === 'cash') s.cash = c2(s.cash + P.stash.cash); else { const q = (P.stashQ || {})[r] || poolOf(s, baseOf(r)); putBack(s, r, P.stash[r], q); } }
      });
      const near = allPlaces(s).find((X) => X.placeId !== P.placeId && (X.city || 'columbus') === (P.city || 'columbus')); // its growers move to another place in that city, or go home if there's none
      for (const w of crewIn(s, P.city)) if (w.at === P.placeId) { if (near) w.at = near.placeId; else w.shift = 0; if (w.task && w.task.at === P.placeId) withStock(s, P.city, () => dropJob(s, w)); }
      if (s.task && s.task.at === P.placeId) dropJob(s, s);
      return pots;
  }

  // Crew: only trusted clients (bought from you a few times) can be hired. It's an illegal business.
  const CREW = {
    // Crew don't live at your place: you book them for paid shifts (paid up front) when you need help.
    max: 8, trustBuys: 3, maxShiftH: 12,
    roles: {
      grower: { name: 'Grower', wagePerHour: 15, desc: 'Does grow chores on their own' },
      runner: { name: 'Runner', cut: 0.15, desc: 'Delivers when you send them (same trip times as you) for a cut of each sale' },
    },
  };
  const ACTIONS = {
    fill:    { name: 'Fill pot with soil', ms: 45000 },
    plant:   { name: 'Plant seed',         ms: 15000 },
    water:   { name: 'Water',              ms: 30000 },
    harvest: { name: 'Harvest',            ms: 60000 },
    trim:    { name: 'Trim & bag',         ms: 90000 },
    clear:   { name: 'Clear dead plant',   ms: 10000 },
    drive:   { name: 'Heading over',       ms: 10 * 60000 }, // a grower going to another of your places in the city
    scout:   { name: 'Find a client',      ms: 5 * 60000 },
    travel:  { name: 'Flying',             ms: 4 * 3600000 }, // real time comes from the distance (travelMs)
    shift:   { name: 'Work a shift',       ms: 4 * 3600000, pay: 60 }, // a legit day job: 4 h at $15/h
    deliver: { name: 'Delivering',         ms: 15 * 60000 },
    crush:   { name: 'Crush pills',        ms: 10000 },    // + PRESS.crushMs each
    mix:     { name: 'Mix powder',         ms: 20000 },    // + PRESS.mixMs a gram; half with a mixer
    press:   { name: 'Press pills',        ms: 30000 },    // + PRESS.msPerPill each
  };

  // Clients: you can only sell to people you know. Each buys a set amount, then comes back later.
  const CLIENTS = {
    // No fixed cap (owner's call, build 113): how many clients you can have comes from the market (TURF):
    // each neighborhood has only so many buyers, rival dealers take their share, and your service decides how
    // much of it is yours.
    // What kind of buyer someone is never changes: a user stays a user. Bigger fish only show up as your
    // REP grows (and where they hang out). qty = grams per order (3.5 eighth, 28 ounce, 112 QP, 454 pound);
    // returnMs = how long until they text again; patienceMs = how long a request waits for you.
    // Real-clock buying habits (owner's 'halfway' pacing): a light user re-ups every 12 h to 2 days, a heavy user every 2-5 days,
    // dealers every 5-10 days, wholesale every 10-20. Patience = how long they wait for an answer to a text.
    // Habits grow (owner's request, build 132): every `every` full orders of something at decent quality, a light user,
    // heavy user or dealer steps their usual amount up (weed along LADDER, the rest about +25%), up to capMult x the
    // biggest normal order for their tier. Wholesale buyers stay put.
    growth: { every: 3, step: 1.25, capMult: 2, tiers: ['user', 'regular', 'dealer'], ladder: [1, 2, 3.5, 5, 7, 10, 14, 21, 28, 42, 56, 84, 112, 168, 224] },
    tiers: {
      user:      { name: 'Light user',      qty: [1, 2, 3.5],    returnMs: [12 * 3600000, 48 * 3600000],      patienceMs: 6 * 3600000, cop: 1 },
      regular:   { name: 'Heavy user',   qty: [3.5, 7, 14],   returnMs: [2 * 24 * 3600000, 5 * 24 * 3600000],   patienceMs: 9 * 3600000, cop: 1 },
      dealer:    { name: 'Dealer',    qty: [28, 56, 112],  returnMs: [5 * 24 * 3600000, 10 * 24 * 3600000],  patienceMs: 16 * 3600000, cop: 1.5 },
      wholesale: { name: 'Wholesale', qty: [227, 454],     returnMs: [10 * 24 * 3600000, 20 * 24 * 3600000], patienceMs: 24 * 3600000, cop: 2 },
    },
    // How likely each kind is, by district (multiplies the REP-based odds).
    tierBias: { docks: { user: 1.5, dealer: 0.5, wholesale: 0 }, downtown: {}, uptown: { regular: 1.5 }, darkweb: { user: 0.2, dealer: 2, wholesale: 2 } },
    maxMisses: 3,             // ignore this many requests in a row and they find another dealer
    fewClients: 8, fewWalkInMs: 2.5 * 3600000, // until you have this many (not counting big buyers), someone new shows up at least this often
    walkInMs: 6 * 3600000,    // a new client finds you about this often (sooner with high REP)
    referral: 0.2,            // chance a happy client (good product) brings a friend: word of mouth is how you grow
    nickChance: 0.35,         // share of people who go by a street nickname
    // Real people: a first and last name (unique for good: once someone is gone, that name never comes
    // back) plus the street nickname you know them by. Each person is a man or a woman (sex: 'm' / 'f') with a
    // first name to match; unisex names go to either.
    male: [
      'Aaron', 'Abdul', 'Adrian', 'Aiden', 'Alejandro', 'Ali', 'Amir', 'Andre', 'Anthony', 'Antonio', 'Arjun', 'Austin', 'Ben', 'Blake',
      'Bobby', 'Brandon', 'Bruno', 'Caleb', 'Carlos', 'Cedric', 'Chen', 'Chris', 'Cody', 'Colin', 'Connor', 'Curtis', 'Damian', 'Daniel',
      'Dante', 'Darius', 'Darnell', 'Dave', 'Dean', 'Deandre', 'Derek', 'Diego', 'Dmitri', 'Dominic', 'Dylan', 'Eddie', 'Eli', 'Elijah',
      'Emeka', 'Enrique', 'Eric', 'Ethan', 'Evan', 'Felix', 'Fernando', 'Gabe', 'Gavin', 'Giovanni', 'Grant', 'Greg', 'Gus', 'Hank',
      'Hassan', 'Hector', 'Hugo', 'Ian', 'Isaac', 'Ivan', 'Jack', 'Jake', 'Jalen', 'Jamal', 'James', 'Jason', 'Javier', 'Jay',
      'Jeremy', 'Joel', 'Johnny', 'Jorge', 'Jose', 'Josh', 'Juan', 'Julian', 'Justin', 'Karim', 'Ken', 'Kenji', 'Kevin', 'Kyle',
      'Lamar', 'Leo', 'Leon', 'Logan', 'Lorenzo', 'Luca', 'Luis', 'Luke', 'Malik', 'Manny', 'Marco', 'Marcus', 'Mario', 'Mark',
      'Mason', 'Mateo', 'Miguel', 'Mikey', 'Miles', 'Mo', 'Nate', 'Nathan', 'Nick', 'Nico', 'Noah', 'Omar', 'Oscar', 'Owen',
      'Pablo', 'Patrick', 'Paul', 'Pedro', 'Rafael', 'Raj', 'Ramon', 'Rashid', 'Ray', 'Reggie', 'Ricky', 'Rob', 'Rocco', 'Ryan',
      'Sal', 'Samir', 'Sean', 'Seth', 'Shane', 'Shawn', 'Stefan', 'Tariq', 'Terrence', 'Theo', 'Tom', 'Tony', 'Travis', 'Trey',
      'Troy', 'Tyler', 'Tyrone', 'Vic', 'Victor', 'Vince', 'Wes', 'Will', 'Xavier', 'Yusuf', 'Zach', 'Zeke',
    ],
    female: [
      'Aaliyah', 'Abby', 'Abigail', 'Aisha', 'Alana', 'Alexis', 'Alicia', 'Alyssa', 'Amara', 'Amber', 'Ana', 'Andrea', 'Angela', 'Anita',
      'Ariana', 'Ashley', 'Ava', 'Beatriz', 'Bianca', 'Brenda', 'Brianna', 'Brittany', 'Camila', 'Carla', 'Carmen', 'Chantal', 'Chloe', 'Ciara',
      'Crystal', 'Danielle', 'Dawn', 'Deja', 'Desiree', 'Diana', 'Donna', 'Elena', 'Ellie', 'Emily', 'Emma', 'Erin', 'Eva', 'Fatima',
      'Fiona', 'Gabriela', 'Gina', 'Grace', 'Hailey', 'Hana', 'Holly', 'Imani', 'Iris', 'Isabel', 'Izzy', 'Jada', 'Jasmine', 'Jenna',
      'Jessica', 'Julia', 'Kara', 'Karen', 'Kat', 'Kayla', 'Keisha', 'Kiara', 'Lana', 'Laura', 'Lauren', 'Leah', 'Lila', 'Lily',
      'Lucia', 'Lydia', 'Maria', 'Marisol', 'Maya', 'Megan', 'Mia', 'Mila', 'Mira', 'Monica', 'Nadia', 'Naomi', 'Nia', 'Nina',
      'Nora', 'Olivia', 'Paige', 'Pam', 'Priya', 'Rachel', 'Rena', 'Rita', 'Rosa', 'Ruby', 'Sabrina', 'Sara', 'Selena', 'Simone',
      'Sofia', 'Sophie', 'Steph', 'Talia', 'Tamara', 'Tanya', 'Tara', 'Tasha', 'Tessa', 'Tina', 'Uma', 'Valeria', 'Vanessa', 'Willa',
      'Yara', 'Yasmin', 'Zara', 'Zoe',
    ],
    unisex: [ // either: used for men and women alike, a bit less often
      'Alex', 'Angel', 'Ari', 'Bailey', 'Casey', 'Charlie', 'Dakota', 'Dana', 'Devon', 'Frankie', 'Jackie', 'Jesse', 'Jin', 'Jordan',
      'Kai', 'Kendall', 'Kim', 'Marley', 'Quinn', 'Riley', 'Sam', 'Sasha', 'Sunny', 'Taylor',
    ],
    last: [
      'Abbott', 'Acosta', 'Adams', 'Aguilar', 'Ahmed', 'Alexander', 'Ali', 'Allen', 'Alvarez', 'Anderson', 'Andrews', 'Armstrong', 'Arnold', 'Bailey',
      'Baker', 'Banks', 'Barnes', 'Bell', 'Bennett', 'Berry', 'Bishop', 'Black', 'Blake', 'Boyd', 'Bradley', 'Brooks', 'Brown', 'Bryant',
      'Burke', 'Burns', 'Butler', 'Byrne', 'Caldwell', 'Campbell', 'Carter', 'Castillo', 'Castro', 'Chambers', 'Chang', 'Chavez', 'Chen', 'Clark',
      'Cole', 'Coleman', 'Collins', 'Cooper', 'Cortez', 'Cox', 'Crawford', 'Cruz', 'Cunningham', 'Daniels', 'Davis', 'Dawson', 'Delgado', 'Diaz',
      'Dixon', 'Dominguez', 'Douglas', 'Doyle', 'Duncan', 'Dunn', 'Edwards', 'Ellis', 'Espinoza', 'Evans', 'Ferguson', 'Fernandez', 'Fields', 'Fisher',
      'Fleming', 'Flores', 'Ford', 'Foster', 'Fowler', 'Fox', 'Francis', 'Franklin', 'Freeman', 'Fuller', 'Garcia', 'Gardner', 'Garza', 'Gibson',
      'Gilbert', 'Gomez', 'Gonzalez', 'Gordon', 'Graham', 'Grant', 'Gray', 'Green', 'Griffin', 'Gupta', 'Guzman', 'Hall', 'Hamilton', 'Hansen',
      'Harper', 'Harris', 'Hart', 'Hawkins', 'Hayes', 'Henderson', 'Hernandez', 'Hill', 'Hoffman', 'Holland', 'Holmes', 'Hopkins', 'Howard', 'Hughes',
      'Hunt', 'Hunter', 'Ibrahim', 'Jackson', 'James', 'Jenkins', 'Jensen', 'Johnson', 'Jones', 'Jordan', 'Kaur', 'Keller', 'Kelly', 'Kennedy',
      'Khan', 'Kim', 'King', 'Klein', 'Knight', 'Kowalski', 'Kumar', 'Lane', 'Lawrence', 'Lawson', 'Lee', 'Lewis', 'Lin', 'Little',
      'Long', 'Lopez', 'Lynch', 'Marshall', 'Martin', 'Martinez', 'Mason', 'Matthews', 'McDonald', 'Medina', 'Mendoza', 'Meyer', 'Miller', 'Mills',
      'Mitchell', 'Molina', 'Montgomery', 'Moore', 'Morales', 'Moreno', 'Morgan', 'Morris', 'Murphy', 'Murray', 'Myers', 'Nguyen', 'Nichols', 'Novak',
      "O'Brien", 'Okafor', 'Oliver', 'Olson', 'Ortega', 'Ortiz', 'Owens', 'Palmer', 'Park', 'Parker', 'Patel', 'Patterson', 'Pena', 'Perez',
      'Perry', 'Peters', 'Peterson', 'Phillips', 'Pierce', 'Porter', 'Powell', 'Price', 'Quinn', 'Ramirez', 'Ramos', 'Reed', 'Reid', 'Reyes',
      'Reynolds', 'Rice', 'Richards', 'Rivera', 'Roberts', 'Robinson', 'Rodriguez', 'Rogers', 'Romero', 'Rose', 'Ross', 'Ruiz', 'Russell', 'Ryan',
      'Salazar', 'Sanchez', 'Sanders', 'Santos', 'Schmidt', 'Scott', 'Shaw', 'Silva', 'Simmons', 'Singh', 'Smith', 'Snyder', 'Soto', 'Spencer',
      'Stanley', 'Stevens', 'Stewart', 'Stone', 'Sullivan', 'Taylor', 'Thomas', 'Thompson', 'Torres', 'Tran', 'Tucker', 'Turner', 'Valdez', 'Vargas',
      'Vasquez', 'Wagner', 'Walker', 'Wallace', 'Walsh', 'Ward', 'Warren', 'Washington', 'Watson', 'Weaver', 'Webb', 'Wells', 'West', 'White',
      'Williams', 'Wilson', 'Wong', 'Woods', 'Wright', 'Young', 'Zhang',
    ],
    nick: [ // street names anyone might go by
      'Ace', 'Angel', 'Ash', 'Babyface', 'Bandit', 'Biscuit', 'Blaze', 'Blue', 'Boots', 'Bones', 'Breeze', 'Brick', 'Buddha', 'Bugsy',
      'Bullet', 'Butters', 'Buzz', 'Cash', 'Chip', 'Cookie', 'Dice', 'Diesel', 'Doc', 'Dollar', 'Domino', 'Dreads', 'Dusty', 'Echo',
      'Fingers', 'Flaco', 'Flash', 'Freckles', 'Frosty', 'Fuzz', 'Ghost', 'Ginger', 'Goose', 'Half-Pint', 'Hawk', 'Hollywood', 'Hoops', 'Ice',
      'Indigo', 'Jazz', 'Jinx', 'Joker', 'Juice', 'Junebug', 'Kid', 'Lefty', 'Legs', 'Lucky', 'Mac', 'Magic', 'Mamba', 'Mango',
      'Maverick', 'Meatball', 'Midnight', 'Mojo', 'Monk', 'Mouse', 'Munchie', 'Nacho', 'Nitro', 'Noodle', 'Nugget', 'Ozzy', 'Pancake', 'Peanut',
      'Pepper', 'Pickles', 'Pistol', 'Popcorn', 'Professor', 'Pockets', 'Rabbit', 'Razor', 'Red', 'Rebel', 'Loco', 'Rocket', 'Rusty', 'Scooter',
      'Shadow', 'Shorty', 'Skinny', 'Skip', 'Slick', 'Slim', 'Smokey', 'Snake', 'Sneakers', 'Smoke', 'Socks', 'Sparky', 'Spider', 'Spike',
      'Scrap', 'Squirrel', 'Stretch', 'Sunshine', 'Taz', 'Tex', 'Thumbs', 'Tiger', 'Tiny', 'Toast', 'Tooth', 'Turbo', 'Twitch', 'Vegas',
      'Viper', 'Waffles', 'Whisper', 'Sauce', 'Wolf', 'Static', 'Yoyo', 'Ziggy', 'Zippy',
    ],
    nickM: [
      'Bear', 'Boss', 'Bull', 'Buster', 'Champ', 'Chief', 'Duke', 'Grizzly', 'Hammer', 'Hustle', 'Junior', 'K-Dog', 'Knuckles', 'Moose',
      'Papi', 'Pops', 'Preacher', 'Rooster', 'Sarge', 'Tank',
    ],
    nickF: [
      'Bunny', 'Candy', 'Cinnamon', 'Coco', 'Diamond', 'Dimples', 'Duchess', 'Honey', 'Kiki', 'Kitty', 'Lady', 'Lil Mama', 'Lola', 'Mami',
      'Peaches', 'Precious', 'Queenie', 'Roxy', 'Starr', 'Sugar', 'Velvet',
    ],
    // Undercover cops pose as clients. Tells (things you notice) only come after you've dealt with someone, never at first contact:
    // cops often slip up, and now and then an honest client just seems off.
    tells: ['Asks a lot of questions', 'Nobody you know vouches for them', 'Pushes for a bigger deal', 'Too eager to meet', 'Never seems high',
      'Asks who your supplier is', 'Same car parked down the street', 'Story doesn\'t add up', 'Wants to meet somewhere new every time'],
    copTellGrow: 0.3,  // each sale to a cop: chance you notice a tell (after the deal)
    honestTell: 0.08,  // each sale to an honest client: chance they seem off anyway (nervous people twice as often)
    honestMax: 2,      // an honest client never shows more than this many: 1-2 flags could be anyone, 3+ is a cop
    copBust: 0.15,     // a cop builds a case: 15% on the first sale, 30% on the second, ... (max 90%)
  };

  const RECIPES = {
    weed:    { name: 'Weed',    grown: true, noCut: true, grams: true,             base: 10,  unlock: 0 }, // $/gram; nobody cuts weed
  };

  // ---- The plug: products you buy and resell (nothing to grow or make) ----
  // Your supplier is a contact on your phone: text an order, pay up front, it's dropped off a few hours
  // later (real clock). cost = plug price per unit at the small (10-unit) price; price = base street price per
  // unit (x district demand; real US street prices: about $8–12 an Adderall, $5–7 a Xanax bar, $15–22 a molly, $8–11 a tab, $10–15 a gram of weed; richer areas pay 20–50% more, not double). qty = units per order by kind of buyer. bias = how popular it is per district. cop = how much
  // police attention its buyers draw (multiplies the undercover share).
  const PACKS = [[10, 1], [50, 0.9], [100, 0.8], [500, 0.7]]; // [units, price multiplier]: bulk is cheaper
  const PLUG_MS = [2 * 3600000, 4 * 3600000];                  // delivery time
  const PLUG = {
    adderall: { name: 'Adderall', rep: 60, unit: 'pill', cost: 4, price: 8, cop: 0.8, desc: 'Prescription stimulant. Students call it a study drug.',
      qty: { user: [2, 5, 10], regular: [10, 20, 30], dealer: [100, 200], wholesale: [500, 1000] }, bias: { docks: 0.6, downtown: 1.6, uptown: 1, darkweb: 1.2 } },
    xanax:    { name: 'Xanax',    rep: 0,  unit: 'bar',  cost: 2.25, price: 4.5, cop: 1,   desc: 'Prescription sedative, sold as bars.',
      qty: { user: [2, 5, 10], regular: [10, 20, 30], dealer: [100, 200], wholesale: [500, 1000] }, bias: { docks: 1.4, downtown: 1.1, uptown: 0.8, darkweb: 1.2 } },
    mdma:     { name: 'MDMA',     rep: 65, unit: 'pill', cost: 6, price: 14, cop: 1.3, desc: 'Molly / ecstasy. Big on weekends and in clubs.',
      qty: { user: [1, 2, 3], regular: [5, 10], dealer: [50, 100], wholesale: [500] }, bias: { docks: 0.4, downtown: 1, uptown: 2.5, darkweb: 1.3 } },
    lsd:      { name: 'LSD',      rep: 55, unit: 'tab',  cost: 3, price: 7, cop: 1.2, desc: 'Acid, on blotter tabs.',
      qty: { user: [1, 2, 5], regular: [5, 10, 20], dealer: [50, 100], wholesale: [500, 1000] }, bias: { docks: 0.5, downtown: 0.8, uptown: 1.5, darkweb: 1.5 } },
    // Sold by the gram (unit 'gram'): about $80-100 a gram of coke and $40-60 of meth on US streets; a plug sells 10 g for less.
    meth:     { name: 'Meth',     rep: 68, unit: 'gram', cost: 22, price: 40, cop: 1.2, desc: 'Crystal meth, ice. Cheap high that lasts all day; rough neighborhoods buy the most.',
      qty: { user: [1, 2], regular: [3, 7], dealer: [28, 56], wholesale: [250, 500] }, bias: { docks: 1.8, downtown: 0.8, uptown: 0.3, darkweb: 1 } },
    cocaine:  { name: 'Cocaine',  rep: 72, unit: 'gram', cost: 55, price: 80, cop: 1.4, desc: 'Coke, blow. Expensive, and big with people who have money.',
      qty: { user: [1, 2], regular: [3, 7], dealer: [28, 56], wholesale: [250, 500] }, bias: { docks: 0.6, downtown: 1.2, uptown: 2, darkweb: 1.1 } },
  };
  const byGram = (r) => !!PLUG[r] && PLUG[r].unit === 'gram';
  const itemOf = (c) => c.item || 'weed';
  const isWeed = (r) => r === 'weed';
  // "3.5 g" for weed, "10 Adderall pills" for the rest.
  // Seeds come from the plug too (illegal). gen = genetics: the best quality a plant from them can reach.
  const SEEDS = {
    seeds:  { name: 'Weed seeds',    slang: 'seeds',     cost: 8,  gen: 0.8,  rep: 0,  max: 50, desc: 'Regular bag seeds. Decent weed at best.' },
    pseeds: { name: 'Premium seeds', slang: 'fem seeds', cost: 15, gen: 0.95, rep: 58, max: 50, desc: 'Feminized, known genetics. Top-shelf potential.' },
    // Rare pressing fillers only the plug can get (see FILLERS). Not seeds, but bought and stored the same way.
    booster: { name: 'Sorvane',      slang: 'sorv', cost: 60, rep: 57, max: 4, filler: true, desc: 'A little makes pills hit much harder. Nobody knows what is really in it.' },
    pbase:   { name: 'Velorin Base', slang: 'velorin', cost: 6, rep: 62, max: 30, filler: true, desc: 'Clean, hard to find and pricey. More pills, as strong as the real thing.' },
  };
  // What the plug will sell you, cheapest on the street first: Xanax and seeds from the start, then LSD, Adderall, MDMA as your REP grows.
  const plugHas = (s, r) => (!!PLUG[r] || !!SEEDS[r]) && !!(s.unlocked || {})[r];
  const unlockAt = (r) => (PLUG[r] || SEEDS[r]).rep;
  function unlockClock(s) {
    s.unlocked = s.unlocked || {};
    for (const r of [...Object.keys(PLUG), ...Object.keys(SEEDS)]) {
      if (s.unlocked[r] || s.rep < unlockAt(r)) continue;
      s.unlocked[r] = true;
      if (unlockAt(r) === 0) continue;
      plugSays(s, pick([`word is you're moving. I can get you ${SLANG[r]} now`, `people know your name now. I got ${SLANG[r]} for you if you want`]));
      say(s, `Your plug can get you ${(PLUG[r] || SEEDS[r]).name} now (REP ${unlockAt(r)}).`, 'sale');
    }
  }
  // Weed quality grades (street terms).
  function grade(q) { return q >= 0.88 ? 'Top shelf' : q >= 0.76 ? 'Good' : q >= 0.66 ? 'Mids' : 'Schwag'; }
  // ---- Pressing pills (Grow › Press) ----
  // Powder by weight: crush pills into a jar of powder (s.pow), pour drug powder and fillers into the bowl (s.bowl),
  // mix, then press pills out of what's in it. Fillers are game categories, not real substances (see the content
  // rule in CLAUDE.md), and PILL_G is one made-up pill weight for everything.
  // Per gram: str = strength it adds, in real pills' worth; look = how it changes the finish (by its share of the
  // bowl); tox = how likely it is to make someone sick.
  const PILL_G = 0.5; // every pill you press weighs this much (and every pill you crush gives this much powder)
  const FILLERS = {
    bulk:    { str: 0,   look: -0.2, tox: 0,   tag: 'weaker', note: 'bulks it up, weaker' },
    binder:  { str: 0,   look: 0.15, tox: 0,   tag: 'weaker, neater', note: 'bulks it up, cleaner pills, weaker' },
    pbase:   { str: 2.2, look: 0.15, tox: 0,   tag: 'keeps strength', note: 'bulks it up without losing strength' },
    booster: { str: 40,  look: 0,    tox: 0.6, tag: 'strong, risky', note: 'a pinch hits hard, but can make people sick' },
    coat:    { str: 0,   look: 5,    tox: 0,   tag: 'shiny finish', note: 'a pinch makes pills shiny' },
  };
  const fillerName = (f) => (INGREDIENTS[f] || SEEDS[f]).name;
  const PILL_LOOK = 0.85; // pills straight from the plug: the real thing
  const PRESS = {
    msPerPill: 1000, max: 500, crushMs: 400, mixMs: 200, bowl: 500, // max pills per run; the bowl holds this many grams
    poured: 0.1, hand: [0.7, 0.8, 0.85], mixer: 0.97, // how even the bowl is: just poured, after each stir by hand, with a mixer
    stamps: { plain: 'No logo', copy: 'Real imprint (copy)', star: '★ Star', crown: '♛ Crown', bolt: '⚡ Bolt', heart: '♥ Heart', skull: '☠ Skull', clover: '♣ Clover', diamond: '♦ Diamond' },
    colors: ['white', 'blue', 'pink', 'green', 'yellow', 'orange', 'purple'],
    shapes: { round: 'Round', oval: 'Oval', bar: 'Bar' },
    real: { adderall: { color: 'orange', shape: 'round' }, xanax: { color: 'white', shape: 'bar' } }, // what the genuine pill looks like
    drugs: ['adderall', 'xanax'],
    sickBack: 3,     // a client who got sick waits this many times longer before texting again
    sickRep: 1,      // REP lost when someone gets sick
    deathShare: 1 / 12, // of the people who get sick, this many die (heat +35, REP -10)
    provenSold: 50,  // pills sold from a recipe with nobody getting sick: it's proven
  };
  // ---- Kinds ----
  // Pills you press (and what your lab makes) stay apart from the plug's originals. One kind of each drug sits in the
  // usual fields (s.prod, purity, taint, look, brand; s.kind[r] = which) and the rest wait in s.shelf[r]:
  // { key, n, purity, taint, look, brand }. key: 'o' original, 'lab' lab-made, 'r3' recipe 3, else the design and its
  // strength. 'xanax#r3' names one kind (just 'xanax' = the originals). s.keep[r][key] = kept back: clients don't get
  // it unless you pick it for them (c.kind). Pressed goes out before lab-made, and originals last.
  const baseOf = (rk) => String(rk).split('#')[0], kindKey = (rk) => String(rk).split('#')[1] || 'o', rkOf = (r, key) => (key === 'o' ? r : `${r}#${key}`);
  const kindNow = (s, r) => (s.kind || {})[r] || 'o';
  const brandKey = (b, purity) => (b.recipe != null ? 'r' + b.recipe : [b.color || 'white', b.shape || 'round', b.stamp || 'plain', Math.round(purity * 20) * 5].join('-'));
  const poolOf = (s, r) => ({ key: kindNow(s, r), n: s.prod[r] || 0, purity: s.purity[r] == null ? 1 : s.purity[r], taint: s.taint[r] || 0, look: Number.isFinite((s.look || {})[r]) ? s.look[r] : PILL_LOOK, brand: (s.brand || {})[r] || null });
  const kindRank = (key) => (key === 'o' ? 2 : key === 'lab' ? 1 : 0);
  function kinds(s, r) {
    const all = [...(s.prod[r] > 0 ? [poolOf(s, r)] : []), ...((s.shelf || {})[r] || [])];
    return all.map((L) => ({ ...L, on: !((s.keep || {})[r] || {})[L.key] })).sort((a, b) => kindRank(a.key) - kindRank(b.key) || a.key.localeCompare(b.key, 'en', { numeric: true }));
  }
  const total = (s, r) => kinds(s, r).reduce((a, L) => a + L.n, 0);
  // Powder (s.pow) goes by 'xanax#pow' and is counted in grams: you can hide it or pack it like any kind, but not sell it.
  const isPow = (rk) => kindKey(rk) === 'pow' && PRESS.drugs.includes(baseOf(rk));
  const powLot = (s, r) => { const g = powG(s, r); return g > 0 ? { key: 'pow', n: g, purity: s.pow[r].purity, taint: s.pow[r].taint || 0, look: PILL_LOOK, brand: null } : undefined; };
  const lotOf = (s, rk) => { const r = baseOf(rk); return isPow(rk) ? powLot(s, r) : r === 'weed' ? poolOf(s, r) : kinds(s, r).find((L) => L.key === kindKey(rk)); };
  function kindName(s, L) {
    if (L.key === 'o') return 'Original'; if (L.key === 'lab') return 'Lab-made';
    const b = L.brand || {}, rec = (s.recipes || []).find((x) => 'r' + x.id === L.key), up = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    return rec ? rec.name : `${up(b.color || 'white')} ${b.shape || 'round'}`;
  }
  // Put this kind in the usual fields (the one that was there goes on the shelf).
  function useKind(s, r, key) {
    if (key === kindNow(s, r)) return s.prod[r] > 0;
    const shelf = ((s.shelf = s.shelf || {})[r] = s.shelf[r] || []), i = shelf.findIndex((L) => L.key === key); if (i < 0) return false;
    const L = shelf.splice(i, 1)[0]; if (s.prod[r] > 0) shelf.push(poolOf(s, r));
    s.prod[r] = L.n; s.purity[r] = L.purity; s.taint[r] = L.taint; (s.look = s.look || {})[r] = L.look; (s.kind = s.kind || {})[r] = key;
    s.brand = s.brand || {}; if (L.brand) s.brand[r] = L.brand; else delete s.brand[r];
    return true;
  }
  // Run fn as if this kind were the only one (a sale, a price), then put things back.
  function withKind(s, r, key, fn) {
    const was = kindNow(s, r); if (key === was) return fn();
    if (!useKind(s, r, key)) return 0;
    try { return fn(); } finally { if (!useKind(s, r, was)) cleanPool(s, r); }
  }
  // Product coming back to you (out of the secret stash, a flight bag or a place you left): each kind to its own pile.
  function putBack(s, rk, n, q) { const r = baseOf(rk); if (isPow(rk)) addPow(s, r, n / PILL_G, q.purity, q.taint || 0); else addStock(s, r, n, q.purity, q.taint, q.look, kindKey(rk), q.brand); }
  function takeLot(s, rk, n) {
    const r = baseOf(rk), key = kindKey(rk);
    if (isPow(rk)) { const P = s.pow[r], left = P.n - n / PILL_G; P.n = left < 0.01 ? 0 : left; return; }
    if (r === 'weed' || key === kindNow(s, r)) { s.prod[r] = r === 'weed' ? g1(s.prod[r] - n) : Math.max(0, s.prod[r] - n); cleanPool(s, r); return; }
    const L = s.shelf[r].find((x) => x.key === key); L.n -= n; s.shelf[r] = s.shelf[r].filter((x) => x.n > 0);
  }
  function setKeep(s, r, key, keep) { if (!PLUG[r]) return false; const K = ((s.keep = s.keep || {})[r] = s.keep[r] || {}); if (keep) K[key] = true; else delete K[key]; return true; }
  // Which kind a client gets: the one you picked for them, else the first one you're selling that covers the order,
  // else the biggest one you're selling. left = what's left of each kind while planning a run.
  function kindFor(s, c, left = {}) {
    const r = itemOf(c); if (isWeed(r)) return null;
    const ks = kinds(s, r).map((L) => ({ ...L, n: left[rkOf(r, L.key)] ?? L.n })).filter((L) => L.n >= 1);
    const mine = c.kind && c.kind.r === r && ks.find((L) => L.key === c.kind.key); if (mine) return mine;
    const on = ks.filter((L) => L.on); return on.find((L) => L.n >= c.qty) || on.sort((a, b) => b.n - a.n)[0] || null;
  }
  const haveFor = (s, c) => (isWeed(itemOf(c)) ? s.prod.weed || 0 : (kindFor(s, c) || { n: 0 }).n);
  const mostOf = (s, r) => (isWeed(r) ? s.prod.weed || 0 : Math.max(0, ...kinds(s, r).filter((L) => L.on).map((L) => L.n))); // the most one client could get
  function pickKind(s, k, key) {
    const c = s.clients[k]; if (!c || !(c.want > 0) || enRoute(s, c) || !kinds(s, itemOf(c)).some((L) => L.key === key)) return false;
    c.kind = { r: itemOf(c), key }; return true;
  }
  // You're on your way with it: what each of them gets is settled now, whatever you switch later.
  function packKinds(s, cs) { const left = {}; for (const c of cs) { const L = kindFor(s, c, left), r = itemOf(c); if (!L) continue; c.kind = { r, key: L.key }; left[rkOf(r, L.key)] = L.n - Math.min(L.n, c.qty); } }
  // What this client would pay for qty, with the kind they'd get.
  function clientPrice(s, c, qty) { const r = itemOf(c), L = kindFor(s, c), go = () => orderPrice(s, c.d, qty, r); return L ? withKind(s, r, L.key, go) : go(); }
  // Add units to one kind of a product: strength (purity), risk per unit (taint) and look are averaged within it.
  function addStock(s, r, n, purity, taint, look, key = 'o', brand = null) {
    if (!(s.prod[r] > 0)) cleanPool(s, r);
    if (PLUG[r] && n > 0) {
      if (s.prod[r] > 0 && kindNow(s, r) !== key) {
        const shelf = ((s.shelf = s.shelf || {})[r] = s.shelf[r] || []); let L = shelf.find((x) => x.key === key);
        if (!L) shelf.push(L = { key, n: 0, purity: 1, taint: 0, look: PILL_LOOK, brand: null });
        const mix = (a, b) => (L.n * a + n * b) / (L.n + n);
        L.purity = mix(L.purity, purity); L.taint = mix(L.taint, taint); L.look = mix(L.look, Number.isFinite(look) ? look : PILL_LOOK); L.n += n; if (brand) L.brand = brand;
        return;
      }
      (s.kind = s.kind || {})[r] = key; if (brand) (s.brand = s.brand || {})[r] = brand;
    }
    const have = Math.max(0, s.prod[r] || 0), tot = have + n;
    if (tot <= 0) return;
    s.look = s.look || {}; if (!Number.isFinite(look)) look = PILL_LOOK; // grams have no "look"
    if (!Number.isFinite(s.look[r])) s.look[r] = PILL_LOOK;
    s.purity[r] = (have * (s.purity[r] == null ? 1 : s.purity[r]) + n * purity) / tot;
    s.taint[r] = (have * (s.taint[r] || 0) + n * taint) / tot;
    s.look[r] = (have * (s.look[r] == null ? PILL_LOOK : s.look[r]) + n * look) / tot;
    s.prod[r] = r === 'weed' ? g1(tot) : tot;
  }
  // A product you've run out of: forget the last batch's design, so new stock starts as what it really is.
  function cleanPool(s, r) {
    if (s.prod[r] > 0) return;
    if (s.brand) delete s.brand[r];
    if (PLUG[r]) { s.taint[r] = 0; (s.look = s.look || {})[r] = PILL_LOOK; s.kind = s.kind || {}; delete s.kind[r]; const next = kinds(s, r)[0]; if (next) { s.prod[r] = 0; if (next.key === 'o') s.kind[r] = '-'; useKind(s, r, next.key); } }
  }
  // Powder weights, to 0.01 g.
  const cnt = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`; // "1 day", "3 days"
  const w2 = (x) => Math.round(x * 100) / 100;
  const powG = (s, r) => w2(powN(s, r) * PILL_G); // grams of drug powder in the jar (stored as pills' worth)
  const bowlG = (B) => (B ? w2(Object.values(B.parts).reduce((a, x) => a + x, 0)) : 0);
  const pillsIn = (B) => Math.floor(bowlG(B) / PILL_G + 1e-6);
  // What the bowl would press into. d = { stamp, color, shape }.
  function pressPlan(s, d = {}, B = s.bowl) {
    const g = bowlG(B), out = pillsIn(B);
    if (!B || !out) return { out: 0, g, strength: 0, look: 0, risk: 0, even: B ? B.even : 0 };
    const units = g / PILL_G, even = B.even;
    let str = B.act, look = 0, tox = B.tnt || 0;
    for (const f in FILLERS) { const n = B.parts[f] || 0, F = FILLERS[f]; str += n * F.str; look += n * F.look; tox += n * F.tox * (2 - even); }
    const avg = str / units, strength = avg * (1 - (1 - even) * 0.15); // uneven: some pills are duds
    const real = PRESS.real[B.r] || {};
    const stampLook = !has(s, 'stamps') || !d.stamp || d.stamp === 'plain' ? 0 : d.stamp === 'copy' ? 0.12 : 0.08;
    const finish = has(s, 'dyes') ? 0.08 : 0, color = has(s, 'dyes') ? d.color || 'white' : 'white';
    const matches = d.stamp === 'copy' && color === real.color && d.shape === real.shape ? 0.08 : 0; // a convincing fake
    const pillLook = Math.max(0, Math.min(1, 0.55 + look / g + stampLook + finish + matches + (even - 0.7) * 0.4));
    // Risk per pill: anything toxic (worse in an uneven bowl) plus pills that are simply too strong: in an uneven
    // bowl the strongest ones are well over the average.
    const risk = Math.min(0.5, tox / units + Math.max(0, avg * (1 + (1 - even) * 0.6) - 1.3) * 0.12);
    return { out, g, strength, look: pillLook, risk, even, color };
  }
  // How risky in words, from the chance a 3-pill sale makes someone sick.
  function riskWord(risk) {
    const p = 1 - Math.pow(1 - risk, 3);
    return p <= 0 ? 'Safe' : p < 0.01 ? 'Low' : p < 0.04 ? 'Some risk' : p < 0.12 ? 'Risky' : 'Dangerous';
  }
  // 1. Crush: pills go in, powder goes in the jar (with whatever strength and risk they had).
  function crushBlock(s, r, n) {
    if (!has(s, 'press')) return 'Need a pill press';
    if (s.task) return 'Busy';
    if (!PRESS.drugs.includes(baseOf(r)) || isPow(r)) return 'Pick a drug';
    if (!Number.isInteger(n) || n < 1) return 'How many?';
    return n > Math.floor(onHand(s, r)) ? `Only ${Math.floor(onHand(s, r))}` : '';
  }
  function crush(s, rk, n) { // rk = which kind
    if (crushBlock(s, rk, n)) return false;
    const r = baseOf(rk), { key, purity, taint, look, brand } = lotOf(s, rk), was = { key, purity, taint, look, brand };
    takeLot(s, rk, n);
    const ms = ACTIONS.crush.ms + n * PRESS.crushMs;
    s.task = { kind: 'crush', pot: 0, remaining: ms, total: ms, at: s.placeId, batch: { r, n, was } };
    return true;
  }
  function finishCrush(s, t) { const B = t.batch; addPow(s, B.r, B.n, B.was.purity, B.was.taint); say(s, `Crushed ${amount(B.r, B.n)} into ${grams(B.n * PILL_G)} of powder.`, 'grow'); }
  function cancelCrush(s, t) {
    const B = t.batch, w = B.was;
    addStock(s, B.r, B.n, w.purity, w.taint, w.look, w.key || (w.brand ? brandKey(w.brand, w.purity) : 'o'), w.brand); // the same pills back
  }
  // 2. Pour g grams of k (a drug's powder or a filler) into the bowl. It can't come back out.
  const pourHave = (s, k) => (PRESS.drugs.includes(k) ? powG(s, k) : w2(s.ing[k] || 0));
  function pourBlock(s, k, g) {
    if (!has(s, 'press')) return 'Need a pill press';
    if (s.task) return 'Busy';
    const drug = PRESS.drugs.includes(k), B = s.bowl; g = w2(+g || 0);
    if (!drug && !FILLERS[k]) return 'Pick a powder';
    if (!(g > 0)) return 'How much?';
    if (!(pourHave(s, k) > 0)) return 'Not enough';
    if (g > pourHave(s, k) + 0.05 + 1e-9) return 'Not enough'; // the jar shows 0.1 g steps: asking for what it shows is fine
    if (drug && B && B.r && B.r !== k) return `${PLUG[B.r].name} in the bowl`;
    return bowlG(B) + g > PRESS.bowl + 1e-9 ? 'Bowl is full' : '';
  }
  // Pouring something new on top (or onto a blend) leaves the bowl in layers until you mix it.
  function tip(B, k, g) {
    const kinds = Object.keys(B.parts);
    if (kinds.length && !(kinds.length === 1 && kinds[0] === k)) { B.even = PRESS.poured; B.stirs = 0; }
    B.parts[k] = w2((B.parts[k] || 0) + g);
  }
  function pour(s, k, g) {
    if (pourBlock(s, k, g)) return false;
    g = Math.min(w2(+g), pourHave(s, k));
    const B = s.bowl || (s.bowl = { r: null, parts: {}, act: 0, tnt: 0, even: 1, stirs: 0, recipe: null });
    if (FILLERS[k]) s.ing[k] = w2(s.ing[k] - g);
    else {
      const P = s.pow[k], n = Math.min(P.n, g / PILL_G);
      B.r = k; B.act += n * Math.min(1.2, P.purity); B.tnt += n * (P.taint || 0);
      P.n = P.n - n < 0.01 ? 0 : P.n - n;
    }
    tip(B, k, g); B.recipe = null;
    return true;
  }
  // 3. Mix. By hand each stir helps a bit; a mixer blends it properly in one go.
  function mixBlock(s) {
    if (!has(s, 'press')) return 'Need a pill press';
    if (s.task) return 'Busy';
    if (!s.bowl) return 'Empty bowl';
    return s.bowl.even >= (has(s, 'mixer') ? PRESS.mixer : PRESS.hand[PRESS.hand.length - 1]) ? 'Mixed' : '';
  }
  function stir(s) {
    if (mixBlock(s)) return false;
    const ms = (ACTIONS.mix.ms + bowlG(s.bowl) * PRESS.mixMs) * (has(s, 'mixer') ? 0.5 : 1);
    s.task = { kind: 'mix', pot: 0, remaining: ms, total: ms, at: s.placeId };
    return true;
  }
  function finishMix(s) {
    const B = s.bowl; if (!B) return;
    B.even = Math.max(B.even, has(s, 'mixer') ? PRESS.mixer : PRESS.hand[Math.min(B.stirs || 0, PRESS.hand.length - 1)]); B.stirs = (B.stirs || 0) + 1;
  }
  function dumpBowl(s) { if (!s.bowl || s.task) return false; say(s, `Threw out ${grams(bowlG(s.bowl))} of powder.`, 'grow'); s.bowl = null; return true; }
  // 4. Press n pills out of the bowl. d = { n, stamp, color, shape }.
  function pressBlock(s, d = {}) {
    if (!has(s, 'press')) return 'Need a pill press';
    if (s.task) return 'Busy';
    const B = s.bowl, n = +d.n;
    if (!B) return 'Empty bowl';
    if (!B.r) return 'No drug powder in it';
    if (!pillsIn(B)) return 'Not enough powder';
    if (!Number.isInteger(n) || n < 1) return 'How many?';
    if (n > pillsIn(B)) return `Only makes ${pillsIn(B)}`;
    return n > PRESS.max ? `Max ${PRESS.max} at a time` : '';
  }
  // Take a share of the bowl out (the same blend), or put it back.
  function scoopOut(B, share) {
    const out = { ...B, parts: {}, act: B.act * share, tnt: B.tnt * share };
    for (const k in B.parts) { out.parts[k] = w2(B.parts[k] * share); B.parts[k] = w2(B.parts[k] - out.parts[k]); if (B.parts[k] <= 0) delete B.parts[k]; }
    B.act -= out.act; B.tnt -= out.tnt;
    if (!B.parts[B.r]) B.r = null; // the last speck of drug powder went into the press: what's left is only filler
    return out;
  }
  function startPress(s, d, saveAs) {
    if (pressBlock(s, d)) return false;
    const n = +d.n, plan = pressPlan(s, d), B = s.bowl;
    const design = { stamp: has(s, 'stamps') ? d.stamp || 'plain' : 'plain', color: plan.color, shape: d.shape || 'round' };
    let rec = B.recipe != null ? (s.recipes || []).find((x) => x.id === B.recipe) : null;
    if (saveAs) { // save it as a recipe: grams of filler per 10 g of drug powder, plus the look (name shown as HTML, so no markup)
      s.recipes = s.recipes || [];
      const mix = {}; for (const f in FILLERS) if (B.parts[f]) mix[f] = w2((B.parts[f] / Math.max(0.01, B.parts[B.r] || 0)) * 10);
      rec = { id: (s.recipeId = (s.recipeId || 0) + 1), name: String(saveAs).replace(/[<>&"'`]/g, '').trim().slice(0, 24) || `Recipe ${s.recipeId}`, r: B.r, mix, ...design, batches: 0, pills: 0, sold: 0, sick: 0 };
      s.recipes.push(rec); B.recipe = rec.id;
    }
    const took = scoopOut(B, Math.min(1, (n * PILL_G) / plan.g)), ms = ACTIONS.press.ms + n * PRESS.msPerPill;
    if (bowlG(B) < 0.05) s.bowl = null;
    s.task = { kind: 'press', pot: 0, remaining: ms, total: ms, at: s.placeId, batch: { r: took.r, took, ...design, out: n, strength: plan.strength, look: plan.look, risk: plan.risk, recipe: rec ? rec.id : null } };
    return true;
  }
  // A saved recipe, measured out into an empty bowl from g grams of drug powder.
  function recipeParts(rec, g) { const out = { [rec.r]: w2(g) }; for (const f in rec.mix) { const n = w2((rec.mix[f] * g) / 10); if (n > 0) out[f] = n; } return out; }
  function measureBlock(s, rec, g) {
    if (!has(s, 'press')) return 'Need a pill press';
    if (s.task) return 'Busy';
    if (bowlG(s.bowl)) return 'Bowl in use';
    if (!(powG(s, rec.r) > 0)) return 'No powder';
    if (!(g > 0)) return 'How much?';
    const parts = recipeParts(rec, g);
    if (parts[rec.r] > powG(s, rec.r) + 0.05 + 1e-9) return `Only ${grams(powG(s, rec.r))}`;
    for (const f in rec.mix) if ((parts[f] || 0) > w2(s.ing[f] || 0) + 0.05 + 1e-9 || (parts[f] && !(s.ing[f] > 0))) return `Need ${fillerName(f)}`;
    return Object.values(parts).reduce((a, x) => a + x, 0) > PRESS.bowl ? 'Bowl is full' : '';
  }
  function measure(s, id, g) {
    const rec = (s.recipes || []).find((x) => x.id === id); g = w2(+g || 0);
    if (!rec || measureBlock(s, rec, g)) return false;
    s.bowl = null; const parts = recipeParts(rec, g);
    for (const k in parts) pour(s, k, parts[k]);
    s.bowl.recipe = rec.id;
    return true;
  }
  const proven = (rec) => rec.sold >= PRESS.provenSold && !rec.sick;
  function finishPress(s, t) {
    const B = t.batch;
    const design = { stamp: B.stamp, color: B.color, shape: B.shape, recipe: B.recipe }, str = Math.min(1.25, B.strength), others = total(s, B.r) > 0;
    addStock(s, B.r, B.out, str, B.risk, B.look, brandKey(design, str), design);
    const rec = B.recipe != null ? (s.recipes || []).find((x) => x.id === B.recipe) : null;
    if (rec) { rec.batches++; rec.pills += B.out; }
    s.stats.pressed = (s.stats.pressed || 0) + B.out;
    say(s, `Pressed ${B.out} ${PLUG[B.r].name} ${PLUG[B.r].unit}s${rec ? ` (${rec.name})` : ''}: strength ${Math.round(B.strength * 100)}%.${others ? ' Kept apart from your others: pick what to sell in Stash.' : ''}`, 'grow');
  }
  // Stopped: the powder that was in the press goes back in the bowl (you can't touch the bowl meanwhile).
  function cancelPress(s, t) {
    const T = t.batch.took, B = s.bowl;
    if (!B) { s.bowl = T; return; }
    for (const k in T.parts) B.parts[k] = w2((B.parts[k] || 0) + T.parts[k]);
    B.act += T.act; B.tnt += T.tnt; B.r = B.r || T.r;
  }
  // A sale of pills that are risky: someone may get sick (or, rarely, die). Tracked on the recipe
  // the pills were pressed from, so you learn which recipes are safe.
  function sickness(s, r, qty, buyer) {
    const risk = s.taint[r] || 0;
    const rec = s.brand && s.brand[r] && s.brand[r].recipe != null ? (s.recipes || []).find((x) => x.id === s.brand[r].recipe) : null;
    if (rec) rec.sold += qty;
    if (risk <= 0 || Math.random() >= 1 - Math.pow(1 - risk, Math.min(qty, 10))) return;
    if (rec) rec.sick++;
    s.stats.sick = (s.stats.sick || 0) + 1;
    const nm = buyer ? who(buyer) : 'A customer';
    if (Math.random() < PRESS.deathShare) {
      s.rep = Math.max(0, s.rep - 10); s.heat = Math.min(100, s.heat + 35); s.stats.deaths = (s.stats.deaths || 0) + 1;
      if (buyer) { const i = s.clients.indexOf(buyer); if (i >= 0) s.clients.splice(i, 1); }
      say(s, `${nm} died after taking your ${PLUG[r] ? PLUG[r].name : r}. It made the news and the heat is on.`, 'heat');
      return;
    }
    s.rep = Math.max(0, s.rep - PRESS.sickRep);
    if (buyer) { buyer.sickHold = true; buyer.sick = (buyer.sick || 0) + 1; msg(buyer, false, pick(['yo I got really sick off those. what was in them??', 'bro I was throwing up all night. those were bad', 'something was off with that batch. not ok', 'my friend ended up in the ER after those. wtf']), s.now); }
    say(s, `${nm} got sick from your ${PLUG[r] ? PLUG[r].name : r}.${rec ? ` (${rec.name})` : ''}`, 'client');
  }

  // Plug goods in words: "20 Adderall pills", "10 weed seeds".
  function goods(r, n) { return SEEDS[r] ? (SEEDS[r].filler ? `${n} g of ${SEEDS[r].name}` : cnt(n, SEEDS[r].name.toLowerCase().replace(/s$/, ''))) : amount(r, n); }

  // ---- Market: droughts and floods ----
  // Now and then a product dries up in town (street price up, the plug charges more and has less) or
  // floods in (cheap everywhere). Each lasts 2-5 real days.
  const MARKET = { chance: 1 / 120, minMs: 2 * 24 * HOUR, maxMs: 5 * 24 * HOUR,
    street: { drought: 1.35, flood: 0.75 }, plug: { drought: 1.6, flood: 0.8 }, droughtCut: 0.5 }; // a drought halves what the plug has left of it this month
  const mkt = (s, r) => (s.market || {})[r];
  const streetMult = (s, r) => mkt(s, r) ? MARKET.street[mkt(s, r).kind] : 1;
  const plugMkt = (s, r) => PLUG[r] && mkt(s, r) ? MARKET.plug[mkt(s, r).kind] : 1;
  const plugMaxFor = (s, r) => SEEDS[r] ? SEEDS[r].max : Math.min(supTier(s).max, stockLeft(s, r));
  function marketClock(s, ms) {
    s.market = s.market || {};
    for (const r in s.market) {
      if ((s.market[r].left -= ms) > 0) continue;
      const was = s.market[r].kind; delete s.market[r];
      if (r === 'weed') say(s, was === 'drought' ? 'Weed is easy to find again. Prices back to normal.' : 'The cheap weed dried up. Prices back to normal.', 'news');
      else if (plugHas(s, r)) plugSays(s, was === 'drought' ? `${SLANG[r]} ${/s$/.test(SLANG[r]) ? 'are' : 'is'} back. normal prices` : `${SLANG[r]} glut is over. prices back up`);
    }
  }
  function marketEvent(s) {
    // Only drugs you deal right now (weed, and what your plug sells you): about one every 20 hours of play.
    const free = ['weed', ...Object.keys(PLUG).filter((r) => plugHas(s, r))].filter((r) => !mkt(s, r));
    if (!free.length || Math.random() >= MARKET.chance) return;
    const r = pick(free), kind = Math.random() < 0.5 ? 'drought' : 'flood';
    s.market[r] = { kind, left: rnd(MARKET.minMs, MARKET.maxMs) };
    if (r === 'weed') say(s, kind === 'drought' ? 'Weed is dry all over town. Street prices are up.' : 'Town is flooded with cheap weed. Street prices are down.', 'news');
    else if (plugHas(s, r)) {
      // A drought: the plug pays more and gets less, so half of what's left this month is gone (no per-order cap).
      const lost = kind === 'drought' && STOCK[r] ? Math.floor(stockLeft(s, r) * MARKET.droughtCut) : 0;
      if (lost) { s.plug.stock = s.plug.stock || {}; s.plug.stock[r] = (s.plug.stock[r] || 0) + lost; }
      plugSays(s, kind === 'drought' ? `heads up. ${SLANG[r]} dried up. costing me more and I only got ${stockLeft(s, r).toLocaleString('en-US')} left this month` : `${SLANG[r]} everywhere right now. cheap. everybody's got em`);
      say(s, `${PLUG[r].name} ${kind === 'drought' ? 'drought: hard to get, street price up' : 'flood: cheap everywhere, street price down'}.`, 'news');
    }
  }

  function amount(r, q) { if (isPow(r)) return `${grams(q)} of ${PLUG[baseOf(r)].name} powder`; r = baseOf(r); if (isWeed(r)) return grams(q); const P = PLUG[r], n = q >= 1000 ? q.toLocaleString('en-US') : q; return byGram(r) ? `${n} g of ${P.name.toLowerCase()}` : `${n} ${P.name} ${P.unit}${q === 1 ? '' : 's'}`; }
  // Bulk discount for pills and tabs (weed uses bulk()).
  function bulkUnits(n) { return n <= 5 ? 1 : n <= 20 ? 0.9 : n <= 100 ? 0.75 : 0.6; }
  const packMult = (n) => (PACKS.slice().reverse().find(([u]) => n >= u) || PACKS[0])[1];
  // How the plug feels about you (trust 0-100). Steady orders and paying back on time build it; wasting their
  // time, going quiet for weeks and owing money late wear it down. It sets your price and whether they'll front.
  // Suppliers: your plug only gets so much a month (STOCK, units per product, times the tier and your trust).
  // Buy it out and you wait for the refill. At REP milestones they put you on with bigger people (TIERS):
  // more stock and cheaper, but a minimum order. Seeds and supplies aren't limited.
  const STOCK = { xanax: 600, lsd: 400, adderall: 500, mdma: 300, meth: 400, cocaine: 250 }, RESTOCK_MS = 30 * 24 * HOUR;
  const TIERS = [
    { name: 'Street plug', rep: 0, stock: 1, price: 1, min: 1, max: 1000 },
    { name: 'Connect', rep: 70, stock: 3, price: 0.85, min: 100, max: 3000 },
    { name: 'Source', rep: 85, stock: 8, price: 0.7, min: 500, max: 8000 },
  ];
  const supTier = (s) => TIERS[s.plug.tier || 0];
  // Set when they restock (P.capTrust = how much they trusted you then): trust you earn mid-month counts from the next
  // refill, so buying them out really empties them.
  const stockCap = (s, r) => (STOCK[r] ? Math.round(STOCK[r] * supTier(s).stock * (0.6 + (s.plug.capTrust == null ? plugTrust(s) : s.plug.capTrust) / 100) / 10) * 10 : Infinity);
  const lockCap = (s) => { if (s.plug.capTrust == null) s.plug.capTrust = plugTrust(s); };
  const stockLeft = (s, r) => (STOCK[r] ? Math.max(0, stockCap(s, r) - ((s.plug.stock || {})[r] || 0)) : Infinity);
  function restockClock(s) {
    const P = s.plug; if (!P.restockAt) P.restockAt = (s.now || Date.now()) + RESTOCK_MS;
    lockCap(s);
    if ((s.now || Date.now()) < P.restockAt) return;
    const was = Object.keys(P.stock || {}).filter((r) => STOCK[r] && stockLeft(s, r) <= 0 && plugHas(s, r));
    P.stock = {}; P.restockAt = (s.now || Date.now()) + RESTOCK_MS; P.capTrust = plugTrust(s);
    if (was.length) plugSays(s, `re-upped. got ${was.map((r) => SLANG[r]).join(' and ')} again`);
  }
  // Moving up: at the next tier's REP, the plug offers to put you on with their people.
  function tierClock(s) {
    const P = s.plug, nx = TIERS[(P.tier || 0) + 1];
    if (!nx || s.rep < nx.rep || P.intro || !P.name) return;
    P.intro = (P.tier || 0) + 1;
    plugSays(s, P.intro === 1 ? "you're moving more than I can keep up with. I can put you on with my people. bigger orders only" : "my people say you're ready for the real source. big numbers only. want the intro?");
    say(s, `Your plug offered to introduce you to a bigger supplier (${nx.name}). Answer in their chat.`, 'sale');
  }
  // yes: a new contact takes over (more stock, better prices, a minimum order); your old plug is gone. no: they ask again in a week.
  function takeIntro(s, yes) {
    const P = s.plug, k = P.intro;
    if (!k) return false;
    if (!yes) { P.intro = 0; plugMsg(s, true, "not yet. I'm good with you"); plugSays(s, 'aight. offer stands'); P.introAt = (s.now || Date.now()) + 7 * 24 * HOUR; return true; }
    if (P.debt) { plugSays(s, `pay me my ${cash(P.debt.amount)} first`); return false; }
    plugMsg(s, true, 'yeah. put me on');
    const old = P.name, orders = P.orders;
    newPlug(s); Object.assign(P, { tier: k, intro: 0, orders, stock: {}, restockAt: (s.now || Date.now()) + RESTOCK_MS });
    plugSays(s, `${old.split(' ')[0]} said you're solid. I move weight: ${TIERS[k].min}+ a drop, better prices`);
    say(s, `${old} put you on with ${P.name}, a ${TIERS[k].name.toLowerCase()}: about ${TIERS[k].stock}× the stock, ${Math.round((1 - TIERS[k].price) * 100)}% cheaper, ${TIERS[k].min}+ per order.`, 'sale');
    return true;
  }
  const PLUG_REL = { start: 25, frontAt: 50, frontPerTrust: 20, dueMs: 3 * 24 * HOUR, idleMs: 14 * 24 * HOUR, cutDays: 7 };
  const plugTrust = (s) => s.plug.trust == null ? PLUG_REL.start : s.plug.trust;
  function trustBy(s, d) { s.plug.trust = Math.max(0, Math.min(100, plugTrust(s) + d)); }
  function plugMood(s) { const t = plugTrust(s); return t < 15 ? 'Cold' : t < 40 ? 'New' : t < 70 ? 'Solid' : 'Tight'; }
  // Cold: they charge you more. Solid and up: a little off, up to 10% at full trust.
  function plugMult(s) { const t = plugTrust(s); return t < 15 ? 1.15 : 1 - 0.1 * Math.max(0, (t - 40) / 60); }
  const plugUnit = (s, r) => c2(s.plug.prices[r] * plugMult(s) * plugMkt(s, r) * (PLUG[r] ? supTier(s).price : 1));
  function plugCost(s, r, n) { return c2(s.plug.prices[r] * plugMult(s) * plugMkt(s, r) * (PLUG[r] ? supTier(s).price : 1) * n * packMult(n)); }
  const frontMax = (s) => plugTrust(s) >= PLUG_REL.frontAt ? plugTrust(s) * PLUG_REL.frontPerTrust : 0;
  function canFront(s, cost) { return !s.plug.debt && !s.plug.cut && cost <= frontMax(s); }
  // Your plug is a contact you text. One plug at a time; if this one ever gets burned, you'd need a new
  // one (newPlug), with a new name and number.
  const SLANG = { adderall: 'addy', xanax: 'bars', mdma: 'molly', lsd: 'tabs', meth: 'ice', cocaine: 'coke', seeds: 'seeds', pseeds: 'fem seeds', booster: 'sorv', pbase: 'velorin' };
  const slangN = (r, n) => (n === 1 ? SLANG[r].replace(/(bar|tab|seed)s$/, '$1') : SLANG[r]);
  function newPlug(s) {
    const id = clientName(s);
    Object.assign(s.plug, { name: id.name, nick: id.nick, sex: id.sex, phone: id.phone, msgs: [], unread: true, since: s.now || Date.now(), trust: PLUG_REL.start, capTrust: null, idle: 0, debt: null, cut: false, front: null });
    plugSays(s, `yo it's ${id.nick || id.name.split(' ')[0]}. heard you need a plug. ask what I got`);
  }
  function plugMsg(s, me, text) { msg(s.plug, me, text, s.now || Date.now()); if (!me) s.plug.unread = true; }
  const plugSays = (s, text) => plugMsg(s, false, text);
  // Ask the plug something: 'menu' (what they have, per-unit prices) or 'deals' (bulk discounts).
  function plugAsk(s, what) {
    if (what === 'menu') {
      plugMsg(s, true, pick(['what you got?', 'what you working with', "what's on the menu", 'what you holding these days?', 'menu?', 'anything new?', 'what can you get me']));
      const has = [...Object.keys(PLUG), ...Object.keys(SEEDS)].filter((r) => plugHas(s, r));
      plugSays(s, 'got ' + has.map((r) => `${SLANG[r]} ${cash(plugUnit(s, r))}${byGram(r) ? ' a g' : ''}`).join(', ') + (has.some((r) => !byGram(r)) ? ' each' : '') + (plugMult(s) > 1 ? '. prices went up for you' : ''));
      const next = Object.keys(PLUG).filter((r) => !plugHas(s, r)).sort((a, b) => PLUG[a].rep - PLUG[b].rep)[0];
      if (next) plugSays(s, `can't get you ${SLANG[next]} yet. need to know you're legit first`);
    } else if (what === 'deals') {
      plugMsg(s, true, pick(['any deals?', 'better price if I get more?', 'what if I buy bulk', 'can you do better on price?', 'what about a discount for volume', 'got a deal for a regular?']));
      const off = PACKS.slice(1).map(([n, m]) => `${n}+ ${Math.round((1 - m) * 100)}% off`).join(', ');
      const t = plugTrust(s);
      plugSays(s, `${off}. ${supTier(s).max.toLocaleString('en-US')} max a drop${supTier(s).min > 1 ? `, ${supTier(s).min} minimum` : ''}`);
      plugSays(s, t < 15 ? "honestly you ain't been good to me. prices are what they are" : t < 40 ? 'keep it steady and I look after you' : t < PLUG_REL.frontAt ? "you're good people. keep it up and I'll front you sometimes" : `you're good with me. I can front you up to ${cash(frontMax(s))} if you're ever short`);
    } else return false;
    return true;
  }
  function plugOrder(s, r, n) {
    if (!(PLUG[r] || SEEDS[r]) || !Number.isInteger(n) || n < 1 || n > TIERS[TIERS.length - 1].max) return false;
    lockCap(s);
    const cost = plugCost(s, r, n);
    const q = byGram(r) ? `${n} g of ${SLANG[r]}` : `${n} ${slangN(r, n)}`;
    plugMsg(s, true, pick([`need ${q}`, `can you do ${q}?`, `${q}`, `${q} when you can`, `looking for ${q}`, `put me down for ${q}`]));
    if (!plugHas(s, r)) { plugSays(s, `can't get you ${SLANG[r]}. not yet`); return false; }
    if (PLUG[r] && stockLeft(s, r) <= 0) { plugSays(s, `I'm tapped on ${SLANG[r]}. re-up in ${cnt(Math.max(1, Math.ceil((s.plug.restockAt - (s.now || Date.now())) / (24 * HOUR))), 'day')}`); return false; }
    if (PLUG[r] && n < supTier(s).min && stockLeft(s, r) >= supTier(s).min) { plugSays(s, `I don't do small. ${supTier(s).min} minimum`); return false; }
    if (n > plugMaxFor(s, r)) { plugSays(s, n > stockLeft(s, r) ? `can only get you ${plugMaxFor(s, r)} more ${slangN(r, plugMaxFor(s, r))} this month` : `can't do that many. ${plugMaxFor(s, r)} max${mkt(s, r) ? ' right now' : ''}`); return false; }
    if (s.plug.cut) { plugSays(s, `nah. not till I get my ${cash(s.plug.debt.amount)}`); return false; }
    s.plug.front = null;
    if (s.cash < cost) {
      if (canFront(s, cost)) { s.plug.front = { item: r, qty: n, cost }; plugSays(s, `that's ${cash(cost)}. you're short but you're good with me. I can front it, ${cash(cost)} back in 3 days`); return false; }
      plugSays(s, pick([`that's ${cash(cost)}. you're short. don't hit me till you got it`, `you're short. ${cash(cost)}, no less`, `${cash(cost)}. you're short. come back when the money's right`, `${cash(cost)}. you're short. stop wasting my time`]));
      trustBy(s, -2); return false;
    }
    s.cash = c2(s.cash - cost);
    plugSays(s, `${cash(cost)}, sent. ${pick(['dropping it off', 'be there', 'pulling up', 'my guy will drop it', 'got you, coming', 'on it. there'])} in ~${Math.round(dispatch(s, r, n, cost) / HOUR)}h`);
    say(s, `Texted ${s.plug.name} for ${goods(r, n)} (${cash(cost)}). Drop-off in a few hours.`, 'sale');
    return true;
  }
  function dispatch(s, r, n, cost) {
    const eta = rnd(...PLUG_MS);
    s.plug.orders.push({ item: r, qty: n, eta });
    if (STOCK[r]) { s.plug.stock = s.plug.stock || {}; s.plug.stock[r] = (s.plug.stock[r] || 0) + n; }
    if (PLUG[r] && !s.plug.seen[r] && !selling(s, r)) { s.menu[r] = true; say(s, `You're now selling ${PLUG[r].name} (turn it off in Stash).`, 'client'); } // first order: let people know
    s.plug.seen[r] = Math.max(s.plug.seen[r] || 0, n); // your biggest order of it (unlocks bulk)
    trustBy(s, 2 + Math.min(6, cost / 250)); s.plug.idle = 0;
    return eta;
  }
  // Answer a front offer: take it (you owe the full price in 3 days) or pass.
  function takeFront(s, yes) {
    const f = s.plug.front;
    if (!f) return false;
    s.plug.front = null;
    if (!yes) { plugMsg(s, true, pick(["nah I'm good", "I'll wait till I got it"])); plugSays(s, 'bet'); return true; }
    if (!canFront(s, f.cost)) return false;
    plugMsg(s, true, pick(['bet, appreciate you', "say less. I'll have it back"]));
    s.plug.debt = { amount: f.cost, due: PLUG_REL.dueMs, nags: 0 };
    plugSays(s, `sent. ${cash(f.cost)}, 3 days. pulling up in ~${Math.round(dispatch(s, f.item, f.qty, f.cost) / HOUR)}h`);
    say(s, `${s.plug.name} fronted you ${goods(f.item, f.qty)}. You owe ${cash(f.cost)} in 3 days.`, 'sale');
    return true;
  }
  // Pay back what you owe (all of it, or what you have).
  function payPlug(s) {
    const d = s.plug.debt;
    if (!d || s.cash <= 0) return false;
    const pay = c2(Math.min(s.cash, d.amount));
    s.cash = c2(s.cash - pay); d.amount = c2(d.amount - pay);
    plugMsg(s, true, `sent you ${cash(pay)}`);
    say(s, `Paid ${s.plug.name} ${cash(pay)}.`, 'sale');
    if (d.amount > 0) { plugSays(s, `got it. still ${cash(d.amount)}`); return true; }
    s.plug.debt = null;
    if (s.plug.cut) { s.plug.cut = false; trustBy(s, Math.max(0, 10 - plugTrust(s))); plugSays(s, "we good. don't do that to me again"); }
    else if (d.due > 0) { trustBy(s, 5); plugSays(s, pick(['appreciate you. good doing business', 'on time. that\'s what I like'])); }
    else { trustBy(s, 1); plugSays(s, 'about time'); }
    return true;
  }
  function plugClock(s, ms) {
    const P = s.plug;
    // Going quiet for weeks: they move on a little (not below "New").
    P.idle = (P.idle || 0) + ms;
    if (P.idle > PLUG_REL.idleMs && plugTrust(s) > 20) P.trust = Math.max(20, plugTrust(s) - ms / (24 * HOUR));
    const d = P.debt;
    if (d) {
      d.due -= ms;
      // Late: a text a day, trust drops, and after a week they stop serving you until you pay.
      while (d.due <= 0 && d.nags < Math.floor(-d.due / (24 * HOUR)) + 1 && !P.cut) {
        d.nags++;
        if (d.nags > PLUG_REL.cutDays) { P.cut = true; P.trust = 0; plugSays(s, `you're cut off till I get my ${cash(d.amount)}`); say(s, `${P.name} cut you off over the ${cash(d.amount)} you owe.`, 'sale'); }
        else { trustBy(s, d.nags === 1 ? -10 : -5); plugSays(s, d.nags === 1 ? `it's been 3 days. where's my ${cash(d.amount)}?` : pick([`${cash(d.amount)}. today.`, "you ignoring me?", `I'm not playing. ${cash(d.amount)}`])); say(s, `${P.name} wants the ${cash(d.amount)} you owe.`, 'sale'); }
      }
    }
    for (const o of s.plug.orders.slice()) {
      o.eta -= ms;
      if (o.eta > 0) continue;
      s.plug.orders.splice(s.plug.orders.indexOf(o), 1);
      if (SEEDS[o.item]) s.ing[o.item] = (s.ing[o.item] || 0) + o.qty; else addStock(s, o.item, o.qty, 1, 0, PILL_LOOK);
      plugSays(s, pick(['outside', 'left it where we said', 'dropped. check the spot']) + ` (${o.qty} ${slangN(o.item, o.qty)})`);
      say(s, `${s.plug.name || 'Your plug'} dropped off ${goods(o.item, o.qty)}.`, 'sale');
    }
  }

  // ---- Phone notifications ----
  // What will happen while the app is closed, and when: the app schedules these with the phone when
  // you leave and cancels them when you come back. kind: grow | delivery | job. ms = time from now.
  // Pots and drying at the place you're at (or swapped in): ids 1000/2000/3000 + off (10 per place), text ends with where.
  function growAlerts(s, out, off, where) {
    const waterMs = GROW.waterMs * Math.pow(1.5, s.up.drip || 0);
    // A grower on shift harvests, waters and trims for you: no need to ping you about those.
    const shift = Math.max(0, ...s.workers.filter((w) => w.role === 'grower').map((w) => w.shift || 0)), until = (id) => (kit[s.city || s.cityId || 'columbus'] || s.tools)[id] ? shift : 0;
    const ready = [], dry = [], dried = [];
    s.pots.forEach((p, i) => {
      if (p.state !== 'growing' || p.growth >= 1) return;
      const wet = p.water * waterMs, rate = growAt(s, i) / GROW.growMs;
      if (!(rate > 0)) return;
      const toReady = (1 - p.growth) / rate;
      if (s.rent.off) { if (wet > until('can')) dry.push({ ms: wet, n: i + 1 }); return; } // power cut: nothing ripens
      if (covered(s, 'timer', i) && toReady <= wet) { if (toReady > until('scissors')) ready.push({ ms: toReady, n: i + 1 }); }
      else if (wet > until('can')) dry.push({ ms: wet, n: i + 1 });
    });
    s.drying.forEach((d) => { if (d.remaining > until('scissors')) dried.push({ ms: d.remaining, n: 1 }); });
    // Things due within half an hour of each other go in one notification (no 40 buzzes for 40 pots).
    const group = (list, id, text) => {
      list.sort((a, b) => a.ms - b.ms);
      for (let k = 0, top = id + 10; k < list.length && id < top;) {
        const first = list[k], g = [];
        while (k < list.length && list[k].ms - first.ms <= 30 * MIN) g.push(list[k++]);
        out.push({ kind: 'grow', id: id++, ms: g[g.length - 1].ms, title: 'Grow', text: text(g) });
      }
    };
    const pots = (g) => (g.length === 1 ? `Pot ${g[0].n}${where} is` : g.length <= 4 ? `Pots ${g.map((x) => x.n).join(', ')}${where} are` : `${g.length} pots${where} are`);
    group(ready, 1000 + off, (g) => `${pots(g)} ready to harvest.`);
    group(dry, 2000 + off, (g) => `${pots(g)} dry. Water ${g.length === 1 ? 'it' : 'them'} to keep growing.`);
    group(dried, 3000 + off, (g) => g.length === 1 ? `A batch${where} is done drying. Trim and bag it.` : `${g.length} batches${where} are done drying. Trim and bag them.`);
    const L = s.lab; // the lab's stage finishing (how it went isn't decided until then)
    if (L && L.running) out.push({ kind: 'grow', id: 7000 + off, ms: L.remaining, title: 'Lab', text: `The ${LAB.drugs[L.r].stages[L.stage].name.toLowerCase()} stage on the ${PLUG[L.r].name} batch${where} is finished. Check the lab.` });
  }
  function upcoming(s) {
    packKit(s);
    const out = [], many = placeCount(s) > 1;
    growAlerts(s, out, 0, many ? ` at the ${placeLow(s)}` : '');
    (s.others || []).forEach((P, k) => k < 98 && withPlace(s, P, () => growAlerts(s, out, 10 * (k + 1), ` at the ${placeLow(s)}`)));
    // People and plugs here only reach you while you're in this city; a dead line or "no new numbers" means no texts.
    const here = s.task && s.task.kind === 'travel' ? s.task.remaining : Infinity, city0 = out.length, line = !s.phone.off;
    s.plug.orders.forEach((o, i) => out.push({ kind: 'delivery', id: 4000 + i, ms: o.eta, title: s.plug.name || 'Your plug',
      text: `${pick(['outside', 'dropped. check the spot', 'left it where we said'])} (${o.qty} ${slangN(o.item, o.qty)})` }));
    const chem = !s.chem ? [] : s.chem.orders.slice(0, 50).map((o, i) => ({ kind: 'delivery', id: 4200 + i, ms: o.eta, title: s.chem.name, text: `delivered. check the porch (${o.qty} ${INGREDIENTS[o.item].name})` })); // wherever you are, you hear about it
    const P = s.plug;
    if (P.debt && !P.cut && P.debt.nags === 0) out.push({ kind: 'delivery', id: 4100, ms: P.debt.due, title: P.name || 'Your plug', text: `it's been 3 days. where's my ${cash(P.debt.amount)}?` });
    // Clients who'll text you (their next request), soonest first.
    if (line) s.clients.filter((c) => !(c.want > 0) && c.wait > 0 && nextText(s, c)).sort((a, b) => a.wait - b.wait).slice(0, 12)
      .forEach((c, i) => out.push({ kind: 'client', id: 6000 + i, ms: textIn(s, c), title: who(c), text: c.next.text }));
    // Someone new reaching out (word of mouth): who it'll be isn't decided yet, so the alert is generic.
    if (line && !s.closed && s.walkIn > 0 && Object.keys(DISTRICTS).some((d) => districtOpen(s, d) && turfFree(s, d) > 0 && openItems(s, d).length)) {
      const t = (s.now || Date.now()) + s.walkIn, at = awake(t) ? t : morning(t) + HOUR;
      out.push({ kind: 'client', id: 6100, ms: at - (s.now || Date.now()), title: 'New message', text: pick(['hey, got your number from a friend', 'is this the plug?', 'hey. heard you can help me out', 'yo is this still the number?']) });
    }
    for (let i = out.length - 1; i >= city0; i--) if (out[i].ms >= here) out.splice(i, 1);
    out.push(...chem);
    allJail(s).slice(0, 8).forEach((J, i) => out.push({ kind: 'job', id: 5100 + i, ms: J.left - 24 * HOUR, title: 'Jail', text: `${J.name} has a day left before ${pro(J).he} takes a plea. Bail is ${cash(J.bail)}.` }));
    if (s.task && s.task.kind === 'shift') out.push({ kind: 'job', id: 5000, ms: s.task.remaining, title: 'Day job', text: `Shift's over. +${cash(ACTIONS.shift.pay)}.` });
    return out.filter((e) => e.ms > 0 && e.ms <= MAX_OFFLINE_MS);
  }


  const DISTRICTS = {
    // risk = share of new clients here who are undercover cops (before heat)
    // tripMs = a hand delivery there and back (you or a runner); dark web orders ship, so no trip.
    docks:    { name: 'The Docks',        demand: 1.0, risk: 0.06, unlock: 0, tripMs: 20 * 60000 },
    downtown: { name: 'Downtown',         demand: 1.2, risk: 0.12, unlock: 0, tripMs: 30 * 60000 },
    uptown:   { name: 'Uptown Club',      demand: 1.5, risk: 0.20, unlock: 0, tripMs: 40 * 60000 },
    darkweb:  { name: 'Dark Web Market',  demand: 1.3, risk: 0.10, unlock: 5000, laptop: true, tripMs: 0 }, // needs a laptop
  };

  // Story events loosely inspired by real cases. Each returns a log line.
  const EVENTS = [
    { id: 'informant', can: (s) => s.clients.some((c) => !c.rumor), // each person is named once text: 'Word is someone on the street is talking to the cops.',
      // Names a client: a coin flip whether it's the cop among them (if there is one), otherwise just a rumor.
      run: (s) => {
        const fresh = s.clients.filter((c) => !c.rumor), cops = fresh.filter((c) => c.cop), pool = cops.length && Math.random() < 0.5 ? cops : fresh;
        if (!pool.length) return '';
        const c = pool[Math.floor(Math.random() * pool.length)]; c.rumor = true;
        return `Word on the street: ${who(c)} has been talking to the cops.`;
      } },
    // No robbery event for now: there's no way to see the risk or defend against it yet.
    { id: 'boom', text: 'A celebrity scandal puts your product in demand. Prices jump.',
      run: (s) => { for (const k in s.demand) s.demand[k] = Math.min(1.8, s.demand[k] + 0.3); } },
    // No free money: a shutdown brings buyers (2-3 new clients over the next hour or so, daytime only); you still have to sell.
    { id: 'shutdown', can: (s) => !(s.surge > 0) && Object.keys(TURF.pool).some((d) => districtOpen(s, d) && turfFree(s, d) > 0), text: 'The feds shut down a big dark-web market. Its buyers are looking for a new connect: expect a few new numbers soon.',
      run: (s) => { s.surge = (s.surge || 0) + 2 + Math.floor(Math.random() * 2); s.walkIn = Math.min(s.walkIn, rnd(5, 20) * MIN); } },
    { id: 'bribe', can: (s) => s.heat >= 15, text: 'A cop offers to look away, for a price. You pay $100 and heat cools.',
      run: (s) => { if (s.cash >= 100) { s.cash -= 100; s.heat = Math.max(0, s.heat - 20); } else return 'A cop offers to look away for $100. You don\'t have it on you, so nothing changes.'; } },
  ];

  const UPGRADES = {
    stash:  { name: 'Hidden Stash',   desc: 'A bigger secret hiding spot: adds your place\'s stash space again',      cost: (l) => Math.round(250 * Math.pow(2.0, l)), max: 5 },
    drip:   { name: 'Drip Irrigation', desc: 'Plants stay watered 50% longer', cost: (l) => Math.round(180 * Math.pow(2.2, l)), max: 4 },
  };

  function newState() {
    const st = {
      v: VERSION, mapSeed: 1 + (Date.now() * 7919) % 999999937, placeId: 1, placeSeq: 1, others: [], cityId: 'columbus', city: 'columbus', cities: {}, cash: 200, bank: 0, bankLog: [], pay: { buy: 'ask', bills: 'bank', restock: 'hand' }, left: {}, deposit: 0, phone: { due: 30 * 24 * 3600000, off: false, newAt: 0 }, jail: [], cars: [], carSeq: 0, heat: 0, marketClock: 0, lastSeen: Date.now(), now: Date.now(),
      walkIn: 30 * MIN, // until the next client finds you on their own
      ing: { seeds: 0, pseeds: 0, soil: 0, baggie: 25, bulk: 0, binder: 0, coat: 0, booster: 0, pbase: 0, solv: 0, wash: 0, cat: 0, paper: 0, caps: 0, prex: 0, prea: 0, prem: 0, prel: 0, prec: 0, prmt: 0 },
      rival: { docks: 0.5, downtown: 0.5, uptown: 0.5, darkweb: 0.5 }, service: 0.6, // turf: rival dealers per neighborhood, how well you serve (see TURF)
      look: {}, brand: {}, kind: {}, shelf: {}, keep: {}, recipes: [], recipeId: 0, pow: {}, bowl: null, lab: null, chem: null, // drug powder (pills' worth), the mixing bowl, the lab batch here, chem contact // pressed pills: pool look, current design per drug, saved recipes
      unlocked: { xanax: true, seeds: true }, market: {}, stash: {}, case: 0, low: false,
      prod: { weed: 5, cocaine: 0, meth: 0, adderall: 0, xanax: 0, mdma: 0, lsd: 0 }, // a little starter stash to sell while your first plants grow
      purity: { weed: 0.875, cocaine: 1, meth: 1, adderall: 1, xanax: 1, mdma: 1, lsd: 1 },
      taint: { weed: 0, cocaine: 0, meth: 0, adderall: 0, xanax: 0, mdma: 0, lsd: 0 },
      rep: 50,
      prices: { seeds: 12, soil: 18, baggie: INGREDIENTS.baggie.base, bulk: INGREDIENTS.bulk.base, binder: INGREDIENTS.binder.base, coat: INGREDIENTS.coat.base, solv: INGREDIENTS.solv.base, wash: INGREDIENTS.wash.base, cat: INGREDIENTS.cat.base, paper: INGREDIENTS.paper.base, caps: INGREDIENTS.caps.base },
      demand: { weed: 1, cocaine: 1, meth: 1, adderall: 1, xanax: 1, mdma: 1, lsd: 1 },
      menu: { weed: true, adderall: false, xanax: false, mdma: false, lsd: false, meth: false, cocaine: false }, // what you're selling (clients only ask for these)
      buzz: 0, // recent sales: word of mouth (fades over a few days)
      plug: { tier: 0, stock: {}, restockAt: 0, intro: 0, trust: PLUG_REL.start, idle: 0, debt: null, cut: false, front: null, orders: [], seen: {}, prices: { adderall: PLUG.adderall.cost, xanax: PLUG.xanax.cost, mdma: PLUG.mdma.cost, lsd: PLUG.lsd.cost, meth: PLUG.meth.cost, cocaine: PLUG.cocaine.cost, seeds: SEEDS.seeds.cost, pseeds: SEEDS.pseeds.cost, booster: SEEDS.booster.cost, pbase: SEEDS.pbase.cost } }, // orders: [{ item, qty, eta }]; seen = biggest order per item
      up: { lawyer: 0, stash: 0, drip: 0 }, lawyerDue: 0,
      pots: [], tools: Object.fromEntries(Object.keys(TOOLS).map((k) => [k, 0])),
      workers: [], // [{ name, d, role, task }]
      base: 0,     // index into BASES (the type of place)
      prop: null,  // the listing you moved into: { name, rentMonth, pots, crew } (null = the starting shack)
      listings: [], // property listings from browsing on your phone
      rent: { due: 30 * 24 * 3600000, owed: 0, late: 0, power: 0, water: 0 }, owned: false, // bills every 30 real days; first month's rent is paid (late = ms overdue)
      task: null,   // { kind, pot, remaining, total }: what you're doing with your hands
      drying: [],   // [{ wet, remaining }]: wet = fresh-cut grams
      clients: [],  // [{ name, d, qty, want, wait, missed }]: want = ms left on their request (0 = no request), wait = ms until they text again
      log: [{ t: Date.now(), cat: 'base', msg: 'You moved into a run-down shack. $200, room for 2 pots and 5 g to sell: every empire starts somewhere.' }],
      stats: { earned: 0, raids: 0 },
    };
    newPlug(st);
    return st;
  }

  // Bring an older save up to date instead of wiping it.
  function migrate(s) {
    if (!s) return s;
    const n = newState();
    if (s.v === 3) {
      for (const k of ['ing', 'prices', 'up']) s[k] = Object.assign({}, n[k], s[k]);
      s.pots = []; s.tools = n.tools; s.task = null; s.drying = [];
      if (s.job && s.job.recipe === 'weed') s.job = null;
      s.v = 4;
    }
    if (s.v === 4) {
      s.clients = [];
      s.job = null; // the old cooking is gone
      s.v = 5;
    }
    if (s.v === 5) { // real clock replaces in-game days; clients get request timers
      delete s.day; delete s.dayClock; s.marketClock = 0; s.walkIn = 30 * MIN;
      s.clients = s.clients.map((c) => ({ name: c.name, d: c.d, qty: c.qty, want: c.wait > 0 ? 0 : 3 * HOUR, wait: c.wait > 0 ? 30 * MIN : 0, missed: 0 }));
      s.v = 6;
    }
    if (s.v === 6) { // weed moves from abstract units to grams (1 old unit ~ an eighth)
      s.prod.weed = g1(s.prod.weed * 3.5);
      s.drying = s.drying.map((d) => ({ wet: g1((d.units || 0) * 3.5 * GROW.wetRatio), remaining: d.remaining }));
      s.clients.forEach((c) => { const o = { docks: [1, 2, 3.5], downtown: [3.5, 7], uptown: [3.5, 7, 14], darkweb: [14, 28, 56] }[c.d]; c.qty = o[Math.floor(Math.random() * o.length)]; });
      s.v = 7;
    }
    if (s.v === 7) { // fixed real prices; soil is now counted in 50 L bags (2 pots each)
      s.prices.seeds = INGREDIENTS.seeds.base; s.prices.soil = INGREDIENTS.soil.base;
      s.ing.soil = s.ing.soil * GROW.soilPerPot;
      s.v = 8;
    }
    if (s.v === 8) { // equipment + crew; clients count purchases
      s.tools = Object.assign(newState().tools, s.tools); s.workers = [];
      s.clients.forEach((c) => { c.bought = c.bought || 0; });
      s.v = 9;
    }
    if (s.v === 9) { // bases + timestamped log. Put existing players in the smallest base that fits what they have.
      const old = BASES.filter((b) => b.id !== 'apartment'); // v10 base list (index shifts in the v10 step)
      s.base = old.findIndex((b) => b.pots + (b.tools === null || b.tools.includes('tent') ? 4 : 0) >= s.pots.length && b.crew >= s.workers.length);
      if (s.base < 0) s.base = old.length - 1;
      s.now = s.lastSeen || Date.now();
      s.log = s.log.map((m) => (typeof m === 'string' ? { t: s.now, cat: 'news', msg: m } : m));
      s.v = 10;
    }
    if (s.v === 10) { // new starter step (apartment) between closet and house; more equipment
      if (s.base >= 1) s.base++;
      s.tools = Object.assign(newState().tools, s.tools);
      s.v = 11;
    }
    if (s.v === 11) { // properties come from listings now; keep your current place as it was
      s.prop = null; s.listings = [];
      s.tools = Object.assign(newState().tools, s.tools);
      s.v = 12;
    }
    if (s.v === 12) { // gear is counted in units now
      s.tools = Object.assign(newState().tools, s.tools);
      for (const k in s.tools) s.tools[k] = +s.tools[k] || 0;
      s.v = 13;
    }
    if (s.v === 13) { // undercover cops among clients replace per-sale bust rolls
      s.clients.forEach((c) => { c.cop = false; c.flags = c.flags || []; c.vouch = c.vouch || ''; });
      delete s.tipped;
      s.v = 14;
    }
    if (s.v === 14) { // clients are a kind of buyer for life
      s.clients.forEach((c) => { c.tier = c.qty <= 3.5 ? 'user' : c.qty <= 14 ? 'regular' : c.qty <= 112 ? 'dealer' : 'wholesale'; });
      s.v = 15;
    }
    if (s.v === 15) { s.tools = Object.assign(newState().tools, s.tools); s.v = 16; } // laptop
    if (s.v === 16) { // weekly rent bills; listings are browsed on your own phone (smartphone refunded)
      s.rent = { due: 24 * 3600000, owed: 0, late: 0 };
      if (s.tools.phone) { s.cash = c2(s.cash + 200); say(s, 'You browse listings on your own phone now: your smartphone was sold back for $200.00.', 'system'); }
      delete s.tools.phone; s.v = 17;
    }
    if (s.v === 17) { s.rent = { due: 30 * 24 * 3600000, owed: s.rent.owed || 0, late: 0, power: 0 }; s.v = 18; } // monthly bills on the real clock
    if (s.v === 18) { // the plug: pills and tabs to resell
      const n = newState();
      for (const k of ['prod', 'purity', 'taint', 'demand']) s[k] = Object.assign({}, n[k], s[k]);
      for (const k in PLUG) if (!s.prod[k]) s.prod[k] = 0;
      s.plug = n.plug;
      // clients become phone contacts: people you already deal with are saved; everyone gets a number
      s.names = [...s.clients, ...s.workers].map((c) => c.name);
      for (const c of s.clients) Object.assign(c, { nick: c.nick || pick(CLIENTS.nick), phone: phoneNumber(s), saved: true, met: true, item: itemOf(c), items: [itemOf(c)], usual: { [itemOf(c)]: c.qty },
        since: s.now || Date.now(), spent: 0, got: {}, last: 0, refs: 0, msgs: [] });
      s.v = 19;
    }
    if (s.v === 19) { // you pick what you sell; new clients come from REP and how much you sell; not everyone has a nickname
      s.menu = { weed: true };
      for (const r in PLUG) s.menu[r] = (s.prod[r] || 0) > 0 || (s.plug.seen[r] || 0) > 0 || s.plug.orders.some((o) => o.item === r) || s.clients.some((c) => (c.items || []).includes(r));
      s.buzz = Math.min(12, s.clients.reduce((a, c) => a + (c.last && s.now - c.last < 3 * 24 * HOUR ? 1 : 0), 0));
      for (const c of s.clients) if (Math.random() > CLIENTS.nickChance) c.nick = '';
      s.v = 20;
    }
    if (s.v === 20) { // the plug is a named contact you text
      if (!s.plug.name) newPlug(s);
      for (const w of s.workers) w.shift = 0; // crew now work booked, paid shifts
      s.v = 21;
    }
    if (s.v === 21) { // the plug relationship: trust, fronts and debts
      const P = s.plug, big = Object.values(P.seen || {}).reduce((a, n) => a + n, 0);
      Object.assign(P, { trust: Math.min(45, PLUG_REL.start + 5 * Object.keys(P.seen || {}).length + Math.min(10, big / 100)), idle: 0, debt: null, cut: false, front: null });
      s.v = 22;
    }
    if (s.v === 22) { // REP unlocks what the plug sells; seeds come from the plug; weed quality; market events
      s.unlocked = { adderall: true, seeds: true };
      for (const r in PLUG) if (s.rep >= PLUG[r].rep || (s.plug.seen[r] || 0) > 0 || (s.prod[r] || 0) > 0 || s.plug.orders.some((o) => o.item === r) || s.menu[r]) s.unlocked[r] = true; // keep what you already deal
      if (s.rep >= SEEDS.pseeds.rep) s.unlocked.pseeds = true;
      s.plug.prices.seeds = SEEDS.seeds.cost; s.plug.prices.pseeds = SEEDS.pseeds.cost;
      s.ing.pseeds = s.ing.pseeds || 0; s.market = {};
      for (const p of s.pots) if (p.state === 'growing' && !p.gen) p.gen = 0.9; // planted before genetics mattered
      s.v = 23;
    }
    if (s.v === 23) { // secret stash: a hiding spot measured in liters (the old Hidden Stash upgrade levels now add space)
      s.stash = {};
      s.v = 24;
    }
    if (s.v === 24) { // busts only cost the deal and a fine; raids come from a police case built while heat is high
      s.case = 0; s.low = false;
      s.v = 25;
    }
    if (s.v === 25) { // everyone is a man or a woman, worked out from their first name (unisex names: a coin flip)
      for (const c of [...(s.clients || []), ...(s.workers || []), s.plug]) if (c && c.name && !c.sex) c.sex = sexFor(c.name);
      s.v = 26;
    }
    if (s.v === 26) { // pressing pills: fillers, recipes, the look of your pills
      Object.assign(s.ing, { bulk: 0, binder: 0, booster: 0, pbase: 0 }, s.ing);
      s.prices.bulk = INGREDIENTS.bulk.base; s.prices.binder = INGREDIENTS.binder.base;
      s.look = s.look || {}; s.brand = s.brand || {}; s.recipes = s.recipes || []; s.recipeId = s.recipeId || 0;
      for (const r of ['booster', 'pbase']) { if (s.rep >= SEEDS[r].rep) s.unlocked[r] = true; s.plug.prices[r] = SEEDS[r].cost; }
      s.v = 27;
    }
    if (s.v === 27) { // fillers renamed (same ids) and a new coating, Quellex Coat
      s.ing.coat = s.ing.coat || 0; s.prices.coat = INGREDIENTS.coat.base;
      s.v = 28;
    }
    if (s.v === 28) { // several places at once: the one you have becomes place 1
      s.placeId = 1; s.placeSeq = 1; s.others = []; s.stashQ = s.stashQ || {};
      for (const w of s.workers) w.at = 1;
      if (s.task) s.task.at = 1;
      s.v = 29;
    }
    if (s.v === 29) { s.lawyerDue = s.up.lawyer > 0 ? MONTH_MS : 0; s.v = 30; } // the lawyer is a monthly retainer now: the one you paid for covers the next month
    if (s.v === 30) { // buying places: everything you have is rented; water is metered too
      for (const P of [s, ...(s.others || [])]) { P.owned = false; P.rent.water = 0; }
      s.v = 31;
    }
    if (s.v === 31) { // cities: everything so far was in Columbus
      s.cityId = 'columbus'; s.city = 'columbus'; s.cities = {};
      for (const P of s.others || []) P.city = 'columbus';
      for (const L of s.listings || []) L.city = 'columbus';
      s.v = 32;
    }
    if (s.v === 32) { // cash and stock stay in each city; a bank account. What you had is where you are now.
      s.bank = 0;
      for (const id in s.cities || {}) if (!s.cities[id].prod) emptyStock(s.cities[id]);
      if (s.task && s.task.kind === 'travel' && !s.task.bag) s.task.bag = { cash: 0 };
      s.v = 33;
    }
    if (s.v === 33) { s.bankLog = []; s.v = 34; } // deposits are tracked for bank reports
    if (s.v === 34) { s.ride = 'foot'; s.v = 35; } // how you get around (vehicles later)
    if (s.v === 35) { s.cars = []; s.carSeq = 0; delete s.ride; s.v = 36; } // vehicles
    if (s.v === 36) { // chats remember when you last read them: everything so far counts as read
      const now = s.now || Date.now();
      for (const c of [...(s.clients || []), ...Object.values(s.cities || {}).flatMap((C) => C.clients || [])]) c.readAt = now;
      s.v = 37;
    }
    if (s.v === 37) { // runners work for a cut of each sale now, not paid shifts: unused paid hours come back to the bank
      for (const w of s.workers || []) if (w.role === 'runner') {
        if (w.shift > 0) s.bank = Math.round(((s.bank || 0) + (w.shift / 3600000) * 12) * 100) / 100;
        w.shift = 0; w.runs = w.runs || 0; w.earned = w.earned || 0;
      }
      s.v = 38;
    }
    if (s.v === 38) { // listings are a fixed set of nearby buildings now: no browsing, no expiry
      if (s.task && s.task.kind === 'browse') s.task = null;
      s.v = 39;
    }
    if (s.v === 39) { // the plug's menu opens cheapest first now: Xanax from the start (anything you'd unlocked stays unlocked)
      s.unlocked = Object.assign(s.unlocked || {}, { xanax: true });
      s.v = 40;
    }
    if (s.v === 40) { // suppliers: monthly stock and tiers (every city's plug starts as a street plug with a fresh month)
      const fix = (P) => { if (P) { P.tier = P.tier || 0; P.stock = P.stock || {}; P.restockAt = P.restockAt || (s.now || Date.now()) + RESTOCK_MS; P.intro = P.intro || 0; } };
      fix(s.plug); for (const c in s.cities || {}) fix(s.cities[c].plug);
      s.v = 41;
    }
    if (s.v === 41) { // the lab: lab powder per city, a lab per place, the chem contact (new ing/prices/tools come from the repair below)
      s.pow = s.pow || {}; s.lab = s.lab || null; s.chem = s.chem || null;
      for (const c in s.cities || {}) { const C = s.cities[c]; C.pow = C.pow || {}; for (const k of ['solv', 'wash', 'cat', 'paper', 'caps', 'prex', 'prea', 'prem', 'prel']) if (C.ing && C.ing[k] == null) C.ing[k] = 0; }
      for (const P of s.others || []) { if (P.lab === undefined) P.lab = null; for (const k of ['reactor', 'mantle', 'vacfilter', 'hood', 'rotovap', 'oven', 'analyzer', 'capper', 'blotter']) if (P.tools && P.tools[k] == null) P.tools[k] = 0; }
      s.v = 42;
    }
    if (s.v === 42) { // no client cap: turf (rival dealers per neighborhood, your service), per city
      for (const C of [s, ...Object.values(s.cities || {})]) { C.rival = C.rival || { docks: 0.5, downtown: 0.5, uptown: 0.5, darkweb: 0.5 }; if (C.service == null) C.service = 0.6; }
      s.v = 43;
    }
    if (s.v === 43) { // cocaine and meth come back through the plug and the lab (sold by the gram); the old cooking and cutting are gone
      for (const C of [s, ...Object.values(s.cities || {})]) {
        delete C.agents; delete C.job;
        if (C.ing) { for (const k of ['crop', 'supplies', 'precursors']) delete C.ing[k]; C.ing.prec = C.ing.prec || 0; C.ing.prmt = C.ing.prmt || 0; }
        if (C.prices) for (const k of ['crop', 'supplies', 'precursors']) delete C.prices[k];
        if (C.plug && C.plug.prices) for (const r of ['meth', 'cocaine']) if (C.plug.prices[r] == null) C.plug.prices[r] = PLUG[r].cost;
        if (C.menu) for (const r of ['meth', 'cocaine']) C.menu[r] = !!C.menu[r];
        for (const k of ['prod', 'purity', 'taint', 'demand']) if (C[k]) for (const r of ['meth', 'cocaine']) if (C[k][r] == null) C[k][r] = k === 'prod' || k === 'taint' ? 0 : 1;
      }
      if (s.up) { delete s.up.speed; delete s.up.batch; }
      s.v = 44;
    }
    if (s.v === 44) { // pressing by weight: fillers go from scoops to grams, recipes to grams per 10 g, and there's a mixing bowl
      const G1 = { bulk: 0.5, binder: 0.5, pbase: 0.5, booster: 0.1, coat: 0.05 }; // what a scoop weighed
      if (s.task && s.task.kind === 'press') { // a batch in the press: everything back where it came from
        const B = s.task.batch || {}, w = B.was || { purity: 1, taint: 0, look: PILL_LOOK }; s.task = null;
        if (B.r) { if (B.src === 'pow') addPow(s, B.r, B.base, B.pw.purity, B.pw.taint); else addStock(s, B.r, B.base, w.purity, w.taint, w.look); for (const f in B.fill) s.ing[f] = (s.ing[f] || 0) + B.fill[f]; }
      }
      for (const C of [s, ...Object.values(s.cities || {})]) {
        C.bowl = null;
        for (const f in G1) {
          if (C.ing && C.ing[f]) C.ing[f] = Math.ceil(C.ing[f] * G1[f] * 10 - 1e-9) / 10;
          if (C.prices && C.prices[f] != null && INGREDIENTS[f]) C.prices[f] = INGREDIENTS[f].base;
          if (C.plug && C.plug.prices && SEEDS[f]) C.plug.prices[f] = SEEDS[f].cost;
        }
        for (const o of (C.plug && C.plug.orders) || []) if (G1[o.item]) o.qty = Math.max(1, Math.round(o.qty * G1[o.item]));
      }
      for (const rec of s.recipes || []) { rec.mix = {}; for (const f in rec.per10 || {}) if (G1[f]) rec.mix[f] = Math.round(rec.per10[f] * G1[f] * 200) / 100; delete rec.per10; delete rec.src; }
      s.v = 45;
    }
    if (s.v === 45) { s.jail = []; s.v = 46; } // arrested runners can be bailed out
    if (s.v === 46) { // crew stay in a city: everyone goes back to where they were hired (growers: last booked)
      const cityOf = (id) => { const P = allPlaces(s).find((X) => X.placeId === id); return P ? P.city || 'columbus' : s.cityId; }, moved = {};
      for (const C of Object.values(s.cities || {})) { C.workers = C.workers || []; C.jail = C.jail || []; }
      s.workers = (s.workers || []).filter((w) => {
        const cid = w.task && w.task.kind === 'deliver' ? s.cityId : cityOf(w.at == null ? s.placeId : w.at); if (cid === s.cityId) return true;
        const C = (s.cities = s.cities || {})[cid] || (s.cities[cid] = freshCity(s)); C.workers.push(w); (moved[cid] = moved[cid] || []).push(w.name); return false;
      });
      for (const cid in moved) say(s, `Crew stay in their own city now. Back in ${CITIES[cid].name}: ${moved[cid].join(', ')}.`, 'crew');
      s.v = 47;
    }
    if (s.v === 47) { s.pay = { buy: 'ask', bills: 'bank' }; s.v = 48; } // pick cash or bank when you buy
    if (s.v === 48) { // running costs: refills, baggies, a phone plan, deposits (places you already rent have none)
      s.ing.baggie = 100; s.prices.baggie = INGREDIENTS.baggie.base; s.pay.restock = 'hand';
      s.phone = { due: MONTH_MS, off: false, newAt: 0 };
      for (const P of [s, ...(s.others || [])]) { P.left = {}; P.deposit = 0; }
      for (const C of Object.values(s.cities || {})) if (C.ing) C.ing.baggie = 100;
      s.v = 49;
    }
    if (s.v === 49) { // pressed pills stay apart from the plug's (what was already mixed stays mixed, as your pressed kind)
      for (const C of [s, ...Object.values(s.cities || {})]) { C.kind = {}; C.shelf = {}; C.keep = {}; for (const r in C.brand || {}) if (C.brand[r] && (C.prod || {})[r] > 0) C.kind[r] = brandKey(C.brand[r], C.purity[r] == null ? 1 : C.purity[r]); }
      for (const P of [s, ...(s.others || [])]) for (const r in P.stashQ || {}) { const q = P.stashQ[r]; if (!PLUG[r] || !q.brand || !(P.stash || {})[r]) continue; const id = `${r}#${brandKey(q.brand, q.purity)}`; P.stash[id] = P.stash[r]; P.stashQ[id] = q; delete P.stash[r]; delete P.stashQ[r]; }
      s.v = 50;
    }
    if (s.v === 50) { s.mapSeed = 1 + (Date.now() * 7919) % 999999937; 
      for (const P of [s, ...(s.others || [])]) if (P.tools) { if (P.tools.bags) s.bank = c2((s.bank || 0) + 15 * P.tools.bags); delete P.tools.bags; } // smell-proof bags are gone: money back
      s.v = 51; } // your city's own street grid
    // Repair: anything a save is missing (a crash mid-write, a field we forgot to migrate) comes from a fresh game.
    if (s.v === VERSION) {
      for (const C of Object.values(s.cities || {})) { C.workers = C.workers || []; C.jail = C.jail || []; C.kind = C.kind || {}; C.shelf = C.shelf || {}; C.keep = C.keep || {}; }
      for (const rec of s.recipes || []) for (const f in rec.mix || (rec.mix = {})) if (!Number.isFinite(rec.mix[f])) delete rec.mix[f]; // saved from a bowl with only a speck of drug powder
      for (const k in n) {
        if (s[k] === undefined || s[k] === null && n[k] !== null) s[k] = n[k];
        else if (n[k] && typeof n[k] === 'object' && !Array.isArray(n[k]) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) for (const q in n[k]) if (s[k][q] === undefined) s[k][q] = n[k][q];
      }
    }
    return s;
  }

  const g1 = (x) => Math.round(x * 10) / 10; // grams, to 0.1 g
  // 3.5 g, 350.0 g, 1.25 kg
  function grams(x) {
    x = g1(x);
    if (x >= 1000) return (x / 1000).toFixed(2) + ' kg';
    return x.toFixed(1) + ' g';
  }
  const c2 = (x) => Math.round(x * 100) / 100; // money, to the cent
  // $1,234.56
  function cash(n) { return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // Street pricing: bigger bags cost less per gram (eighth ~$35, quarter ~$60, half ~$110, ounce ~$200 at $10/g).
  function bulk(g) { return g <= 3.5 ? 1 : g <= 7 ? 0.86 : g <= 14 ? 0.79 : g <= 28 ? 0.71 : g <= 56 ? 0.66 : g <= 112 ? 0.6 : g <= 227 ? 0.55 : 0.5; }

  // 45s, 12m 05s, 2h 05m 30s
  function dur(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    const two = (n) => String(n).padStart(2, '0');
    if (h >= 48) return `${Math.floor(h / 24)}d ${two(h % 24)}h ${two(m)}m`;
    if (h) return `${h}h ${two(m)}m ${two(sec)}s`;
    if (m) return `${m}m ${two(sec)}s`;
    return sec + 's';
  }

  // Log entry with game-clock time and a category: sale, grow, client, crew, heat, news, base, system.
  function say(s, msg, cat = 'news') { s.log.unshift({ t: s.now || Date.now(), cat, msg }); if (s.log.length > 100) s.log.pop(); if (s._away) s._away.push({ cat, msg }); }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function districtOpen(s, d) { return s.stats.earned >= DISTRICTS[d].unlock && (!DISTRICTS[d].laptop || townHas(s, 'laptop')); }

  function buy(s, id, qty) {
    if (!(id in s.ing) || !Number.isInteger(qty) || qty < 1 || (INGREDIENTS[id] || {}).plug || !INGREDIENTS[id] || INGREDIENTS[id].lab === 'chem') return false; // seeds: from the plug; precursors: from the chem contact
    const cost = c2(s.prices[id] * qty);
    if (cost > funds(s)) return false;
    spend(s, cost); s.ing[id] += qty; return true;
  }

  // ---- Lab (Grow › Lab) ----
  // Making your own drugs as a game system: invented reagents (INGREDIENTS with lab:), real kinds of lab gear
  // (TOOLS cat 'lab'), stages that take real time, and risk. Nothing here is a real process: the stage names are
  // generic and the inputs are made up (see the content rule in CLAUDE.md).
  // To add a drug: give it a PLUG entry (so it sells), a precursor in INGREDIENTS (lab: 'chem', for: its id) and
  // an entry in LAB.drugs. out: 'powder' = goes to s.pow and gets pressed into pills (Grow › Press); 'prod' =
  // ready to sell. yield = units per reactor; you start each stage yourself (its inputs go in then) and it runs
  // on the clock; risk = chance a stage goes wrong; heat = heat each stage adds (halved by a fume hood).
  const LAB = {
    gear: ['reactor'],  // every batch needs these
    maxReactors: 3,
    xp: 0.05, xpMax: 12, // each finished batch: 5% fewer failures and toxic batches (up to 12 batches)
    toxic: 0.18, toxicHood: 0.06, tox: [0.02, 0.06], // chance a batch is toxic, and how risky each unit is if so
    drugs: {
      xanax: { out: 'powder', yield: 3000, risk: 0.05, heat: 5, stages: [
        { name: 'Prep', ms: 1 * HOUR, use: { prex: 2, solv: 2 } },
        { name: 'React', ms: 6 * HOUR, use: { cat: 1, solv: 2 }, gear: ['mantle'] },
        { name: 'Wash', ms: 2 * HOUR, use: { wash: 2 }, gear: ['vacfilter'] },
        { name: 'Dry', ms: 4 * HOUR, use: {}, dry: true },
      ] },
      adderall: { out: 'powder', yield: 2000, risk: 0.06, heat: 5, stages: [
        { name: 'Prep', ms: 1 * HOUR, use: { prea: 2, solv: 3 } },
        { name: 'React', ms: 5 * HOUR, use: { cat: 1, solv: 1 }, gear: ['mantle'] },
        { name: 'Wash', ms: 2 * HOUR, use: { wash: 2 }, gear: ['vacfilter'] },
        { name: 'Dry', ms: 4 * HOUR, use: {}, dry: true },
      ] },
      mdma: { out: 'prod', look: 0.75, yield: 1500, risk: 0.08, heat: 7, stages: [
        { name: 'Prep', ms: 1 * HOUR, use: { prem: 3, solv: 2 } },
        { name: 'React', ms: 8 * HOUR, use: { cat: 2, solv: 3 }, gear: ['mantle'] },
        { name: 'Wash', ms: 3 * HOUR, use: { wash: 3 }, gear: ['vacfilter'] },
        { name: 'Dry', ms: 6 * HOUR, use: {}, dry: true },
        { name: 'Fill capsules', ms: 1 * HOUR, use: { caps: 15 }, gear: ['capper'] },
      ] },
      lsd: { out: 'prod', look: 0.8, yield: 5000, risk: 0.12, heat: 4, stages: [
        { name: 'Prep', ms: 2 * HOUR, use: { prel: 1, solv: 1 } },
        { name: 'React', ms: 10 * HOUR, use: { cat: 1, solv: 1 }, gear: ['mantle'] },
        { name: 'Wash', ms: 3 * HOUR, use: { wash: 1 }, gear: ['vacfilter'] },
        { name: 'Dose blotter', ms: 2 * HOUR, use: { paper: 50 }, gear: ['blotter'] },
      ] },
      meth: { out: 'prod', yield: 450, risk: 0.12, heat: 10, stages: [ // volatile and it smells: the riskiest cook
        { name: 'Prep', ms: 1 * HOUR, use: { prmt: 3, solv: 3 } },
        { name: 'React', ms: 8 * HOUR, use: { cat: 2, solv: 3 }, gear: ['mantle'] },
        { name: 'Wash', ms: 2 * HOUR, use: { wash: 2 }, gear: ['vacfilter'] },
        { name: 'Crystallize', ms: 6 * HOUR, use: {}, dry: true },
      ] },
      cocaine: { out: 'prod', yield: 300, risk: 0.07, heat: 7, stages: [
        { name: 'Prep', ms: 2 * HOUR, use: { prec: 2, solv: 3 } },
        { name: 'React', ms: 6 * HOUR, use: { cat: 1, solv: 2 }, gear: ['mantle'] },
        { name: 'Wash', ms: 3 * HOUR, use: { wash: 3 }, gear: ['vacfilter'] },
        { name: 'Dry', ms: 5 * HOUR, use: {}, dry: true },
      ] },
    },
  };
  const labOk = (s) => !!base(s).lab;
  const labXp = (s) => Math.min(LAB.xpMax, (s.stats && s.stats.labs) || 0);
  const labSkill = (s) => Math.max(0.4, 1 - LAB.xp * labXp(s));
  const labScale = (s) => Math.max(1, Math.min(LAB.maxReactors, units(s, 'reactor')));
  const labOut = (L) => LAB.drugs[L.r].yield * L.scale;
  const powN = (s, r) => (s.pow && s.pow[r] ? s.pow[r].n : 0);
  // Gear a drug needs that isn't here.
  function labGear(s, r) {
    const need = new Set(LAB.gear);
    for (const st of LAB.drugs[r].stages) for (const g of st.gear || []) need.add(g);
    return [...need].filter((g) => !has(s, g));
  }
  function stageUse(r, i, scale) { const u = {}, use = LAB.drugs[r].stages[i].use; for (const k in use) u[k] = use[k] * scale; return u; }
  function labNeeds(r, scale) { const u = {}; LAB.drugs[r].stages.forEach((st, i) => { const x = stageUse(r, i, scale); for (const k in x) u[k] = (u[k] || 0) + x[k]; }); return u; }
  function stageBlock(s, r, i, scale) {
    if (s.task && s.task.kind === 'travel') return 'In the air'; // you have to be there
    for (const g of LAB.drugs[r].stages[i].gear || []) if (!has(s, g)) return `Need a ${toolLow(g)}`;
    const u = stageUse(r, i, scale);
    for (const k in u) if ((s.ing[k] || 0) < u[k]) return `Need ${u[k]} ${INGREDIENTS[k].name}`;
    return '';
  }
  // Why you can't start a batch of r here ('' = you can).
  const toolLow = (id) => TOOLS[id].name.replace(/\s*\(.*\)/, '').replace(/\b[A-Z][a-z]+\b/g, (w) => w.toLowerCase()); // mid-sentence: "glass reactor", "portable AC"
  function labBlock(s, r, scale) {
    if (!labOk(s)) return 'Needs lab space';
    if (s.lab) return 'Lab busy';
    if (s.task && s.task.kind === 'travel') return 'In the air';
    if (!LAB.drugs[r]) return 'Pick a drug';
    if (!s.unlocked[r]) return `${PLUG[r].name} is locked`;
    const g = labGear(s, r); if (g.length) return `Need a ${toolLow(g[0])}`;
    const n = labNeeds(r, scale || labScale(s));
    for (const k in n) if ((s.ing[k] || 0) < n[k]) return `Need ${n[k]} ${INGREDIENTS[k].name}`;
    return '';
  }
  // Start a batch (needs every input for the whole batch on hand; each stage takes its share when it starts).
  function startLab(s, r, scale) {
    scale = Math.max(1, Math.min(labScale(s), Math.floor(+scale || labScale(s))));
    if (labBlock(s, r, scale)) return false;
    const hood = has(s, 'hood');
    const purity = Math.min(1, 0.72 + (has(s, 'rotovap') ? 0.1 : 0) + (has(s, 'oven') ? 0.05 : 0) + 0.007 * labXp(s) + rnd(-0.05, 0.05));
    s.lab = { r, scale, stage: 0, remaining: 0, total: 0, running: false, done: false, failed: false, purity: Math.round(purity * 1000) / 1000,
      toxic: Math.random() < (hood ? LAB.toxicHood : LAB.toxic) * labSkill(s), tox: Math.round(rnd(...LAB.tox) * 1000) / 1000 };
    return labNext(s);
  }
  // Start the next stage: its inputs go in now, it adds heat, then it runs on the clock.
  function labNext(s) {
    const L = s.lab; if (!L || L.running || L.done || L.failed || !labOk(s)) return false;
    const D = LAB.drugs[L.r], st = D.stages[L.stage];
    if (stageBlock(s, L.r, L.stage, L.scale)) return false;
    const u = stageUse(L.r, L.stage, L.scale); for (const k in u) s.ing[k] -= u[k];
    L.running = true; L.total = L.remaining = Math.round(st.ms * (has(s, 'rotovap') ? 0.8 : 1));
    s.heat = Math.min(100, s.heat + D.heat * (has(s, 'hood') ? 0.5 : 1)); // fumes and foot traffic (heat rules in CLAUDE.md)
    return true;
  }
  function labClock(s, ms, elsewhere) {
    const L = s.lab; if (!L || !L.running) return;
    L.remaining -= ms; if (L.remaining > 0) return;
    L.running = false; L.remaining = 0;
    const D = LAB.drugs[L.r], st = D.stages[L.stage], where = elsewhere || placeCount(s) > 1 ? ` at the ${placeLow(s)}` : '';
    const fail = D.risk * (has(s, 'hood') ? 0.8 : 1) * (st.dry && has(s, 'oven') ? 0.3 : 1) * labSkill(s);
    if (Math.random() < fail) { L.failed = true; say(s, `The ${PLUG[L.r].name} batch${where} went wrong at the ${st.name.toLowerCase()} stage. It's ruined.`, 'grow'); return; }
    L.stage++;
    if (L.stage >= D.stages.length) { L.done = true; say(s, `The ${PLUG[L.r].name} batch${where} is done: ${D.out === 'powder' ? `${grams(labOut(L) * PILL_G)} of powder` : `${labOut(L).toLocaleString('en-US')} ${PLUG[L.r].unit}s`}. Collect it in Grow › Lab.`, 'grow'); }
    else say(s, `${st.name} done on the ${PLUG[L.r].name} batch${where}. Start the ${D.stages[L.stage].name.toLowerCase()} stage in Grow › Lab.`, 'grow');
  }
  // Mix powder into your jar (in pills' worth, PILL_G each; strength and risk are averaged).
  function addPow(s, r, n, purity, taint) {
    s.pow = s.pow || {};
    const P = s.pow[r] || (s.pow[r] = { n: 0, purity: 1, taint: 0 }), tot = P.n + n;
    if (tot <= 0) return;
    P.purity = (P.n * P.purity + n * purity) / tot; P.taint = (P.n * P.taint + n * taint) / tot; P.n = tot;
  }
  // Take a finished batch into your stock (or clear away a ruined one).
  function collectLab(s) {
    const L = s.lab; if (!L || !(L.done || L.failed)) return false;
    s.lab = null;
    if (L.failed) { say(s, 'Cleaned out the ruined batch.', 'grow'); return true; }
    const D = LAB.drugs[L.r], n = labOut(L), taint = L.toxic ? L.tox : 0;
    if (D.out === 'powder') addPow(s, L.r, n, L.purity, taint); else addStock(s, L.r, n, L.purity, taint, D.look, 'lab');
    s.stats.labs = (s.stats.labs || 0) + 1;
    say(s, `Collected ${D.out === 'powder' ? `${grams(n * PILL_G)} of ${PLUG[L.r].name} powder (it's in your Stash; press it in Grow › Press)` : `${n.toLocaleString('en-US')} ${byGram(L.r) ? `g of ${PLUG[L.r].name.toLowerCase()}` : `${PLUG[L.r].name} ${PLUG[L.r].unit}s`}`}.`, 'grow');
    return true;
  }
  // Throw a batch away (a toxic one the analyzer caught, or one you want to stop). Inputs already used are gone.
  function dumpLab(s) { if (!s.lab) return false; say(s, `Dumped the ${PLUG[s.lab.r].name} batch.`, 'grow'); s.lab = null; return true; }

  // ---- Chem contact: controlled reagents ----
  // Precursors (INGREDIENTS lab: 'chem') only come from them: a monthly amount that grows with trust, paid up
  // front, shipped in a plain box. They reach out (through your plug) once you have lab space and REP 60.
  const CHEM = {
    rep: 60, start: 20,
    stock: { prex: 12, prea: 12, prem: 10, prel: 3, prmt: 10, prec: 4 }, // a month, × (0.6 + trust/100)
    ms: [10 * HOUR, 20 * HOUR],
  };
  const chemCap = (s, k) => Math.max(1, Math.round(CHEM.stock[k] * (0.6 + (s.chem.capTrust == null ? s.chem.trust : s.chem.capTrust) / 100))); // set at each restock, like the plug's
  const chemLeft = (s, k) => Math.max(0, chemCap(s, k) - ((s.chem.stock || {})[k] || 0));
  const chemUnit = (s, k) => c2(INGREDIENTS[k].base * (1.15 - s.chem.trust / 400)); // 15% over list when new, 10% under when tight
  const chemHas = (s, k) => !!s.chem && !!INGREDIENTS[k] && INGREDIENTS[k].lab === 'chem' && !!s.unlocked[INGREDIENTS[k].for];
  const chemItems = (s) => Object.keys(CHEM.stock).filter((k) => chemHas(s, k));
  function chemMsg(s, me, text) { msg(s.chem, me, text, s.now || Date.now()); if (!me) s.chem.unread = true; }
  function newChem(s) {
    const id = clientName(s);
    s.chem = { name: id.name, nick: id.nick, sex: id.sex, phone: id.phone, msgs: [], unread: true, trust: CHEM.start, stock: {}, restockAt: (s.now || Date.now()) + RESTOCK_MS, orders: [] };
    chemMsg(s, false, `${s.plug.name ? s.plug.name.split(' ')[0] + ' gave me your number. ' : ''}I supply labs. no names, no questions. tell me what you need and I ship it`);
  }
  function chemOrder(s, k, n) {
    if (!chemHas(s, k) || !Number.isInteger(n) || n < 1 || n > 99) return false;
    if (s.chem.capTrust == null) s.chem.capTrust = s.chem.trust;
    const I = INGREDIENTS[k];
    chemMsg(s, true, `need ${n} ${n === 1 ? I.unit : I.unit + 's'} of ${I.name}`);
    if (chemLeft(s, k) <= 0) { chemMsg(s, false, `out of ${I.name} till next month. ${cnt(Math.max(1, Math.ceil((s.chem.restockAt - (s.now || Date.now())) / (24 * HOUR))), 'day')}`); return false; }
    if (n > chemLeft(s, k)) { chemMsg(s, false, `can only do ${chemLeft(s, k)} more this month`); return false; }
    const cost = c2(chemUnit(s, k) * n);
    if (s.cash < cost) { chemMsg(s, false, `that's ${cash(cost)}. money first, always`); return false; }
    s.cash = c2(s.cash - cost);
    const eta = rnd(...CHEM.ms);
    s.chem.orders.push({ item: k, qty: n, eta, city: s.cityId || 'columbus' }); // it goes to the city you ordered it in
    s.chem.stock = s.chem.stock || {}; s.chem.stock[k] = (s.chem.stock[k] || 0) + n;
    s.chem.trust = Math.min(100, s.chem.trust + 2 + Math.min(6, cost / 1000));
    chemMsg(s, false, `${cash(cost)} received. ships in a plain box, ~${Math.round(eta / HOUR)}h`);
    say(s, `Ordered ${n} ${I.name} from ${s.chem.name} (${cash(cost)}).`, 'sale');
    return true;
  }
  function chemClock(s, ms) {
    if (!s.chem) {
      if (s.rep >= CHEM.rep && allPlaces(s).some((P) => BASES[P.base || 0].lab)) {
        if (s.plug.name) plugSays(s, 'heard you got real space now. I know somebody who sells lab stuff. passing them your number');
        newChem(s);
      }
      return;
    }
    const C = s.chem;
    if ((s.now || 0) >= C.restockAt) { C.stock = {}; C.restockAt = (s.now || Date.now()) + RESTOCK_MS; C.capTrust = C.trust; }
    if (C.capTrust == null) C.capTrust = C.trust;
    for (const o of C.orders.slice()) {
      o.eta -= ms; if (o.eta > 0) continue;
      C.orders.splice(C.orders.indexOf(o), 1);
      const far = o.city && o.city !== s.cityId ? ` in ${CITIES[o.city].name.split(',')[0]}` : '';
      withStock(s, o.city || s.cityId, () => { s.ing[o.item] = (s.ing[o.item] || 0) + o.qty; });
      chemMsg(s, false, pick(['delivered. check the porch', 'box dropped', 'tracking says delivered']) + ` (${o.qty} ${INGREDIENTS[o.item].name})${far}`);
      say(s, `A plain box arrived${far}: ${o.qty} ${INGREDIENTS[o.item].name}.`, 'sale');
    }
  }

  // ---- Grow room ----
  function toolFits(s, id) { const b = base(s); return !b.tools || b.tools.includes(id); }
  const units = (s, id) => (toolFits(s, id) ? +s.tools[id] || 0 : 0); // gear that doesn't fit this base sits in storage
  const has = (s, id) => units(s, id) > 0;
  function tentsMax(s) { return toolFits(s, 'tent') ? base(s).tents || 0 : 0; }
  function maxPots(s) { return base(s).pots + 4 * Math.min(units(s, 'tent'), tentsMax(s)); }
  // Is pot (or drying batch) i covered by this gear? Units cover pots in order.
  function covered(s, id, i) { const T = TOOLS[id]; return leftOf(s, id) <= 0 ? false : T.covers ? i < units(s, id) * T.covers : has(s, id); }
  // Share of your pots covered (0..1).
  function coverage(s, id) { const T = TOOLS[id]; return leftOf(s, id) <= 0 ? 0 : T.covers ? Math.min(1, units(s, id) * T.covers / Math.max(1, s.pots.length)) : +has(s, id); }
  // Gear for selling and storing (scale, laptop, jars, sealer) works all over town, like the product itself: any place there counts.
  const inTown = (s) => [s, ...(s.others || [])].filter((P) => (P.city || 'columbus') === (s.cityId || 'columbus'));
  const townHas = (s, id) => inTown(s).some((P) => P.tools[id] > 0);
  const jarShare = (s) => { const T = inTown(s), n = (f) => T.reduce((a, P) => a + f(P), 0); return Math.min(1, n((P) => +P.tools.jars || 0) * TOOLS.jars.covers / Math.max(1, n((P) => P.pots.length))); };
  // How many units are worth buying here.
  function toolMax(s, id) { const T = TOOLS[id]; return id === 'tent' ? tentsMax(s) : id === 'reactor' ? LAB.maxReactors : T.covers ? Math.max(1, Math.ceil(maxPots(s) / T.covers)) : 1; }
  // Equipment effects, per pot
  // Nutrients and CO2 only count for the part of the growth they were there for (p.fed / p.gas, in growth).
  const fedShare = (s, id, i) => { const p = s.pots[i], k = id === 'nutes' ? 'fed' : 'gas'; return p && p[k] != null && p.growth > 0 ? Math.min(1, p[k] / p.growth) : +covered(s, id, i); };
  const yieldAt = (s, i) => (covered(s, 'light', i) ? 1.25 : 1) * (covered(s, 'fan', i) ? 1.05 : 1) * (has(s, 'ph') ? 1.1 : 1)
    * (1 + 0.15 * fedShare(s, 'nutes', i)) * (1 + 0.2 * fedShare(s, 'co2', i));
  const growAt = (s, i) => (covered(s, 'ac', i) ? 1.1 : 1);
  const FLOWER_AT = 0.45; // growth where flowering starts (needs a 12/12 light timer)
  // Drying quality: hung on a rack and dried at controlled humidity = top quality.
  const dryQuality = (s, k) => Math.round((0.85 + (covered(s, 'rack', k) ? 0.075 : 0) + (covered(s, 'dehum', k) ? 0.075 : 0)) * 1000) / 1000;
  function crewMax() { return CREW.max; } // how many people you can have on call
  // How many regulars word of mouth can bring: set by REP (3 at 0 REP, 13 at 50, 23 at 100).
  // ---- Turf: what limits your client list (no fixed cap) ----
  // Each neighborhood has a set number of buyers (`pool`, × the city's size). Rival dealers work every one of them
  // (s.rival[d], 0 weak to 1 strong) and you get a share: from REP, your service (s.service, 0-1: answering in time
  // vs leaving people hanging) and how strong the rivals are there. pool × share = how many clients you can hold
  // there (`turfRoom`); new people only find you while there's room, slower as you fill it. If your share drops
  // below what you have (bad service, a rival moves in), rivals poach clients, loyal ones last. Rivals grow where
  // you let people down and fade where you serve them well; they drift back toward the middle over a few weeks.
  const TURF = {
    pool: { docks: 20, downtown: 30, uptown: 24, darkweb: 30 }, // buyers per neighborhood (× city size)
    share: { base: 0.15, rep: 0.35, service: 0.3, rival: 0.3 }, // share = base + rep×REP/100 + service×service − rival×rival
    min: 0.08, max: 0.85,
    bigShare: 0.15,          // of your room there, at most this much can be dealers and wholesale buyers
    serviceStart: 0.6, rivalStart: 0.5,
    serviceUp: 0.04, serviceDown: 0.08, // how fast service moves on a sale / a client giving up
    rivalUp: 0.04, rivalDown: 0.006, rivalDrift: 0.08, // per gave-up / per sale / pulled back to the start per day
    poachPerHour: 0.08,      // while you have more clients than room: chance per hour a rival takes one
  };
  const BIG = ['dealer', 'wholesale'];
  const isBig = (c) => BIG.includes(c.tier);
  const citySize = (s) => city(s).rent || 1; // bigger, pricier cities have more buyers
  const rivalAt = (s, d) => ((s.rival || {})[d] == null ? TURF.rivalStart : s.rival[d]);
  const serviceOf = (s) => (s.service == null ? TURF.serviceStart : s.service);
  function turfShare(s, d) {
    const S = TURF.share;
    return Math.max(TURF.min, Math.min(TURF.max, S.base + S.rep * s.rep / 100 + S.service * serviceOf(s) - S.rival * rivalAt(s, d)));
  }
  const turfPool = (s, d) => Math.round(TURF.pool[d] * citySize(s));
  const turfRoom = (s, d) => Math.max(1, Math.round(turfPool(s, d) * turfShare(s, d)));
  const turfHave = (s, d) => s.clients.filter((c) => c.d === d).length;
  const turfFree = (s, d) => Math.max(0, turfRoom(s, d) - turfHave(s, d));
  const rivalWord = (x) => (x < 0.3 ? 'Weak' : x < 0.6 ? 'Steady' : x < 0.8 ? 'Strong' : 'Dominant');
  function serviceBy(s, target, rate) { s.service = serviceOf(s) + (target - serviceOf(s)) * rate; }
  function rivalBy(s, d, dx) { s.rival = s.rival || {}; s.rival[d] = Math.max(0, Math.min(1, rivalAt(s, d) + dx)); }
  function turfClock(s, ms) {
    const days = ms / (24 * HOUR);
    for (const d in TURF.pool) rivalBy(s, d, (TURF.rivalStart - rivalAt(s, d)) * Math.min(1, TURF.rivalDrift * days));
    if (s._away) return; // nobody gets poached while the game is closed
    // Over capacity somewhere: rivals pick off a client (newest and least loyal first).
    for (const d in TURF.pool) {
      const over = turfHave(s, d) - turfRoom(s, d);
      if (over <= 0 || !awake(s.now) || Math.random() >= 1 - Math.pow(1 - TURF.poachPerHour, ms / HOUR)) continue;
      const c = s.clients.filter((x) => x.d === d && !(x.want > 0) && !enRoute(s, x)).sort((a, b) => (a.bought || 0) - (b.bought || 0))[0];
      if (!c || ((c.bought || 0) >= 10 && Math.random() < 0.7)) continue; // regulars are hard to steal
      s.clients.splice(s.clients.indexOf(c), 1);
      say(s, `${who(c)} switched to another dealer in ${districtName(s, d)}.`, 'client');
    }
  }
  // ---- The city grid (Maps) ----
  // Every city is a grid of blocks, laid out from the save's own seed (s.mapSeed), so each new game gets its own
  // streets and nothing but the seed is saved. A band of blocks per neighborhood (docks by the water, downtown in the
  // middle, uptown on the far side), then the shops, the bank, the police, one hideout per rival gang, your shack and
  // the buildings on the market each get a block. What's left is ordinary city (FILL), free for later.
  const MAP = { cols: 6, rows: 7, maxRows: 8 };
  const FILL = { homes: 'Row houses', flats: 'Apartment block', office: 'Offices', lot: 'Parking lot', vacant: 'Vacant lot', yard: 'Container yard', works: 'Old factory', park: 'City park', church: 'Church', school: 'School', diner: 'Diner', shops: 'Strip mall', gas: 'Gas station' };
  const FILL_IN = { docks: ['yard', 'yard', 'works', 'lot', 'vacant', 'homes', 'homes', 'gas'], downtown: ['office', 'office', 'office', 'flats', 'flats', 'lot', 'church', 'diner', 'shops'], uptown: ['homes', 'homes', 'flats', 'school', 'park', 'shops', 'diner', 'vacant'] };
  const GANGS = ['The Lanterns', 'The Vipers', 'Night Shift Crew', 'The Magpies', 'Low Tide Crew', 'Dead End Boys', 'The Undertow', 'Red Door Crew', 'The Strays', 'Cinder Boys', 'The Rooks', 'Alley Crew']; // made up
  const MAP_SHOPS = { corner: 'docks', pawn: 'docks', garden: 'uptown', med: 'downtown', lab: 'downtown', cars: 'uptown' }; // where each shop likes to be
  const MAPS = {}; // laid out once
  function cityMap(s, cid = s.cityId || 'columbus') {
    const seed = `map:${s.mapSeed || 1}:${cid}`; if (MAPS[seed]) return MAPS[seed];
    const R = seeded(seed), W = MAP.cols, H = Math.min(MAP.maxRows, MAP.rows + Math.floor(CITIES[cid].rent - 0.7 + 1e-9)), pick = (a) => a[Math.floor(R() * a.length)];
    const M = { seed, cols: W, rows: H, vert: R() < 0.4, flip: R() < 0.5, river: R() < 0.55, cells: [] }; // bands side by side or stacked; water at the edge or a river through town
    const n = M.vert ? W : H, order = M.flip ? ['uptown', 'downtown', 'docks'] : ['docks', 'downtown', 'uptown'], hoodAt = (x, y) => { const i = M.vert ? x : y; return order[i < 2 ? 0 : i < n - 2 ? 1 : 2]; };
    const free = new Map(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) free.set(x + y * W, { id: x + y * W, x, y, w: 1, d: hoodAt(x, y) });
    const edge = (c) => c.x === 0 || c.y === 0 || c.x === W - 1 || c.y === H - 1, corner = (c) => (c.x === 0 || c.x === W - 1) && (c.y === 0 || c.y === H - 1);
    const put = (kind, ref, name, ...likes) => { // the first wish that still has room
      const all = [...free.values()]; let c; for (const f of likes) { const a = all.filter(f); if (a.length) { c = pick(a); break; } } c = c || pick(all);
      free.delete(c.id); Object.assign(c, { kind, ref, name }); M.cells.push(c); return c;
    };
    const inn = (d) => (c) => c.d === d, wide = (c) => c.d !== 'downtown' && c.x + 1 < W && free.has(c.id + 1) && free.get(c.id + 1).d === c.d;
    const air = put('shop', 'airport', 'Airport', (c) => wide(c) && edge(c), wide); air.w = 2; free.delete(air.id + 1);
    const types = NEARBY.map((t, i) => [t, i]);
    for (const [t, i] of types.filter(([t]) => t === 4)) put('bld', i, '', (c) => corner(c) && c.d !== 'downtown', edge);
    put('home', 'shack', 'Shack', (c) => edge(c) && c.d === 'docks', edge);
    put('police', '', 'Police station', inn('downtown')); put('bank', '', 'Bank', inn('downtown'));
    const names = GANGS.slice(); for (const d of ['docks', 'downtown', 'uptown']) put('gang', d, names.splice(Math.floor(R() * names.length), 1)[0], inn(d));
    for (const id in MAP_SHOPS) put('shop', id, '', inn(MAP_SHOPS[id]));
    for (const [t, i] of types.filter(([t]) => t !== 4)) put('bld', i, '', inn({ 1: 'downtown', 2: 'uptown', 3: 'docks' }[t]), (c) => c.d !== 'downtown');
    put('fill', 'park', FILL.park, (c) => c.d !== 'docks');
    const used = { park: 1 }, most = { church: 1, school: 1, gas: 1, works: 1, park: 3, diner: 2, vacant: 3, lot: 4 };
    while (free.size) { const c = [...free.values()][0], f = pick(FILL_IN[c.d].filter((x) => !((used[x] || 0) >= (most[x] || 99)))); used[f] = (used[f] || 0) + 1; free.delete(c.id); M.cells.push(Object.assign(c, { kind: 'fill', ref: f, name: FILL[f] })); }
    M.cells.sort((a, b) => a.id - b.id);
    return (MAPS[seed] = M);
  }
  // The blocks as they stand now, in the city you're in: yours (owner 'you' = bought, part of your territory;
  // 'rent' = a hideout you rent), a gang's, the police's or nobody's (''). place = your place there, lid = a building on the market.
  function cityBlocks(s) {
    const cid = s.cityId || 'columbus', M = cityMap(s, cid), mine = allPlaces(s).filter((P) => (P.city || 'columbus') === cid).sort((a, b) => a.placeId - b.placeId), at = {};
    const spots = M.cells.filter((c) => c.kind === 'fill').sort((a, b) => (a.ref === 'park') - (b.ref === 'park')), shack = M.cells.find((c) => c.kind === 'home');
    for (const P of mine) {
      const lid = P.prop && P.prop.lid && String(P.prop.lid).startsWith(cid + ':') ? +P.prop.lid.split(':')[1] : -1;
      let c = lid >= 0 ? M.cells.find((x) => x.kind === 'bld' && x.ref === lid) : P.prop ? null : shack;
      if (!c || at[c.id]) for (let i = 0; i < spots.length; i++) { const x = spots[(P.placeId * 7 + i) % spots.length]; if (!at[x.id]) { c = x; break; } } // places from before the market had fixed buildings
      if (c && !at[c.id]) at[c.id] = P;
    }
    return M.cells.map((c) => { const P = at[c.id]; return { ...c, place: P || null, owner: P ? (P.owned ? 'you' : 'rent') : c.kind === 'gang' ? 'gang' : c.kind === 'police' ? 'police' : '', lid: c.kind === 'bld' && !P ? cid + ':' + c.ref : '' }; });
  }
  const territory = (s) => cityBlocks(s).filter((c) => c.owner === 'you').length; // blocks you own in this city
  const spotHood = (s, id) => (cityMap(s).cells.find((c) => c.kind === 'shop' && c.ref === id) || { d: '' }).d;
  const lidHood = (s, lid) => { const [cid, i] = String(lid).split(':'); return CITIES[cid] ? (cityMap(s, cid).cells.find((c) => c.kind === 'bld' && c.ref === +i) || { d: '' }).d : ''; };

  const tierOf = (c) => CLIENTS.tiers[c.tier || 'user'];
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const ordersPerDay = (T) => 24 * HOUR / avg(T.returnMs);
  // Odds of each kind of buyer for a new client in district d: users always; regulars more with REP;
  // dealers from 40 REP; wholesale from 70 REP.
  function tierWeights(s, d) {
    const r = s.rep, b = CLIENTS.tierBias[d] || {};
    const w = { user: 1, regular: 0.4 + r / 100, dealer: Math.max(0, (r - 40) / 40), wholesale: Math.max(0, (r - 70) / 30) * 1.2 };
    for (const k in w) w[k] *= b[k] ?? 1;
    return w;
  }
  // What you're selling right now (your "menu"): clients only ask for these, new ones only come for these.
  const selling = (s, r) => !!(s.menu && s.menu[r]);
  function setMenu(s, r, on) {
    if (!(r in PLUG) && r !== 'weed') return false;
    if (on && r !== 'weed' && !plugHas(s, r) && !(total(s, r) > 0)) return false; // can't advertise what you can't get
    s.menu[r] = !!on; return true;
  }
  // Word of mouth: every sale adds buzz, which fades by half every 3 real days. More buzz (and more REP)
  // brings new clients faster: about every 12 h when you're not selling, every 2-3 h when you're busy.
  const BUZZ_HALF = 3 * 24 * HOUR;
  const buzzMult = (s) => 0.5 + Math.min(2.5, (s.buzz || 0) / 6);
  function walkInMs(s) {
    // Slower as you fill the room the market gives you (half as often at half full, never below a fifth).
    const ds = Object.keys(TURF.pool).filter((d) => districtOpen(s, d)), room = ds.reduce((a, d) => a + turfRoom(s, d), 0), free = ds.reduce((a, d) => a + turfFree(s, d), 0);
    const ms = CLIENTS.walkInMs * (1.5 - s.rep / 100) / buzzMult(s) / Math.max(0.2, room ? free / room : 1);
    return s.clients.filter((c) => !isBig(c)).length < CLIENTS.fewClients ? Math.min(ms, CLIENTS.fewWalkInMs) : ms;
  }
  // People keep normal hours: they text from 10:00 to midnight (your phone's clock). A text that would come
  // overnight waits until the morning, and nobody's patience runs out while they (and you) sleep.
  const HOURS = { from: 10, to: 24 };
  const awake = (t) => { const h = new Date(t).getHours(); return h >= HOURS.from && h < HOURS.to; };
  function morning(t) { if (awake(t)) return t; const d = new Date(t); if (d.getHours() >= HOURS.from) d.setDate(d.getDate() + 1); d.setHours(HOURS.from, 0, 0, 0); return d.getTime(); }
  const lateBy = (c) => ([...String(c.name)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7) % 120) * MIN; // everyone wakes up a bit differently
  // When a client's next text would arrive (ms from now): their own clock, moved out of the night.
  function textIn(s, c) { const t = (s.now || Date.now()) + c.wait; return awake(t) ? c.wait : morning(t) + lateBy(c) - (s.now || Date.now()); }
  function upgradeCap(s, id) {
    return Math.min(UPGRADES[id].max, base(s).caps[id] ?? UPGRADES[id].max);
  }
  function actionMs(s, kind) { return kind === 'trim' && has(s, 'trimmer') ? ACTIONS.trim.ms / 3 : ACTIONS[kind].ms; }

  function buyPot(s) {
    if (s.pots.length >= maxPots(s) || funds(s) < GROW.potCost) return false;
    spend(s, GROW.potCost); s.pots.push({ state: 'empty', growth: 0, water: 0, health: 1 }); return true;
  }

  // More units join the ones here: what's left evens out across all of them (call it before adding the units).
  function addRefill(s, id, n, left) { const have = +s.tools[id] || 0; if (REFILL[id] && n > 0) (s.left = s.left || {})[id] = (have * leftOf(s, id) + n * left) / (have + n); }
  function buyTool(s, id) {
    if ((+s.tools[id] || 0) >= toolMax(s, id) || !toolFits(s, id) || funds(s) < TOOLS[id].cost) return false;
    spend(s, TOOLS[id].cost); addRefill(s, id, 1, 1); s.tools[id] = (+s.tools[id] || 0) + 1; return true;
  }

  // Selling gear back (used, half price) so you can always climb out of a hole.
  const RESALE = 0.5;
  // Why you can't sell one right now ('' = you can): a tent with pots in it, a reactor with a batch in it.
  function sellToolBlock(s, id) {
    const n = +s.tools[id] || 0; if (!(n > 0)) return 'None';
    if (id === 'tent' && toolFits(s, id) && s.pots.length > base(s).pots + 4 * Math.min(n - 1, tentsMax(s)) && Math.min(n - 1, tentsMax(s)) < Math.min(n, tentsMax(s))) return 'Has pots in it';
    if (id === 'reactor' && s.lab && !s.lab.done && !s.lab.failed && n - 1 < s.lab.scale) return 'In use';
    return '';
  }
  function sellTool(s, id) {
    if (sellToolBlock(s, id)) return false;
    s.tools[id]--; s.cash = c2(s.cash + TOOLS[id].cost * RESALE); say(s, `Sold a used ${toolLow(id)} for ${cash(TOOLS[id].cost * RESALE)}.`, 'system'); return true;
  }
  // Only your last pot, and only if it's empty and nobody's working it (pot numbers stay put).
  function canSellPot(s) { const i = s.pots.length - 1; return i >= 0 && s.pots[i].state === 'empty' && !allTasks(s).some((t) => POT_JOBS.includes(t.kind) && t.pot === i); }
  function sellPot(s) { if (!canSellPot(s)) return false; s.pots.pop(); s.cash = c2(s.cash + GROW.potCost * RESALE); return true; }

  function plantStage(p) {
    if (p.state !== 'growing') return p.state;
    if (p.growth >= 1) return 'ready';
    return p.growth < 0.15 ? 'seedling' : p.growth < FLOWER_AT ? 'vegetative' : 'flowering';
  }

  // Why an action can't be done right now ('' means it can).
  // Every chore in progress: yours and your crew's.
  function allTasks(s) { return [s.task, ...s.workers.map((w) => w.task)].filter((t) => t && (t.at == null || t.at === s.placeId)); } // chores at this place
  const POT_JOBS = ['fill', 'plant', 'water', 'harvest', 'clear'];

  // Growers carry the hand tools between your places in a city, so one watering can and one pair of scissors there is
  // enough for them (you still need one where you're working). kit = { city: { can, scissors } }, refreshed by advance().
  let kit = {};
  const cityTool = (s, cid, id) => allPlaces(s).some((P) => (P.city || 'columbus') === (cid || 'columbus') && P.tools[id] > 0);
  function packKit(s) { kit = {}; for (const P of allPlaces(s)) for (const id of ['can', 'scissors']) if (P.tools[id] > 0) (kit[P.city || 'columbus'] = kit[P.city || 'columbus'] || {})[id] = true; }
  const handTool = (s, id, worker) => !!s.tools[id] || !!(worker && (kit[s.city || s.cityId || 'columbus'] || {})[id]);

  // Why a chore can't be done right now ('' means it can). worker = a crew member doing it instead of you.
  function taskBlock(s, kind, i, worker) {
    if (!worker && s.task) return 'Busy';
    if (POT_JOBS.includes(kind) && allTasks(s).some((t) => t.pot === i && POT_JOBS.includes(t.kind))) return 'Taken';
    if (kind === 'trim' && s.drying.filter((d) => d.remaining <= 0).length <= allTasks(s).filter((t) => t.kind === 'trim').length) return !handTool(s, 'scissors', worker) ? 'Need scissors' : 'Nothing dry';
    const p = s.pots[i];
    if (POT_JOBS.includes(kind) && !p) return 'No pot';
    switch (kind) {
      case 'fill': return p.state !== 'empty' ? 'Not empty' : s.ing.soil < GROW.soilPerPot - 1e-9 ? 'Need soil' : '';
      case 'plant': return p.state !== 'soil' ? 'No soil' : s.ing.seeds < 1 && !(s.ing.pseeds >= 1) ? 'Need seeds' : '';
      case 'water': return p.state !== 'growing' || p.growth >= 1 ? 'Nothing to water' : !handTool(s, 'can', worker) ? 'Need can' : p.water > 0.9 ? 'Not thirsty' : '';
      case 'harvest': return plantStage(p) !== 'ready' ? 'Not ready' : !handTool(s, 'scissors', worker) ? 'Need scissors' : '';
      case 'clear': return p.state !== 'dead' ? 'Nothing to clear' : '';
      case 'shift': return '';
      case 'scout': return !districtOpen(s, i) ? 'Locked' : openItems(s, i).length ? '' : !Object.keys(s.menu || {}).some((r) => selling(s, r)) ? 'Sell something first' : 'Need more REP';
      case 'trim': return !handTool(s, 'scissors', worker) ? 'Need scissors' : !s.drying.some((d) => d.remaining <= 0) ? 'Nothing dry' : '';
    }
    return 'Unknown';
  }

  function startTask(s, kind, i, worker) {
    if (taskBlock(s, kind, i, worker)) return false;
    if (kind === 'fill') s.ing.soil = Math.max(0, Math.round((s.ing.soil - GROW.soilPerPot) * 100) / 100);
    const ms = actionMs(s, kind), t = { kind, pot: i, remaining: ms, total: ms, at: PLACE_JOBS.includes(kind) ? s.placeId : null }; // only chores at a place are tied to it
    if (kind === 'plant') { const pr = s.ing.pseeds >= 1; s.ing[pr ? 'pseeds' : 'seeds']--; t.gen = SEEDS[pr ? 'pseeds' : 'seeds'].gen; } // best seeds first
    if (worker) worker.task = t; else s.task = t;
    return true;
  }

  // Stop what you're doing to do something else. Nothing done yet is lost: soil or a seed not yet used
  // goes back, and leaving your day job early pays for the full hours you worked ($15/h).
  function shiftPaySoFar(t) { return Math.floor((t.total - t.remaining) / HOUR) * (ACTIONS.shift.pay / (ACTIONS.shift.ms / HOUR)); }
  // Someone (you or a grower) drops a chore half way: soil or a seed that isn't in the ground yet goes back.
  function dropJob(s, w) {
    const t = w.task; w.task = null; if (!t) return;
    if (t.kind === 'fill') s.ing.soil = Math.round((s.ing.soil + GROW.soilPerPot) * 100) / 100;
    if (t.kind === 'plant') { const k = t.gen >= SEEDS.pseeds.gen ? 'pseeds' : 'seeds'; s.ing[k] = (s.ing[k] || 0) + 1; }
  }
  function cancelTask(s) {
    const t = s.task;
    if (!t) return false;
    dropJob(s, s);
    if (t.kind === 'press' && t.batch) cancelPress(s, t);
    if (t.kind === 'crush') cancelCrush(s, t);
    if (t.kind === 'travel') unpackBag(s, t.bag);
    if (t.kind === 'shift') { const pay = c2(shiftPaySoFar(t)); s.cash = c2(s.cash + pay); say(s, `Left your shift early${pay ? `: +${cash(pay)} for the hours you worked` : ''}.`, 'system'); }
    else say(s, `Stopped: ${ACTIONS[t.kind].name.toLowerCase()}.`, 'system');
    return true;
  }
  function finishTask(s, t) {
    const { kind, pot } = t, p = s.pots[pot];
    if (kind === 'scout') { addClient(s, pot); return; }
    if (kind === 'deliver') { // you got there: each handoff (and its bust roll) happens now, stop by stop
      const names = stopsOf(t), busts = s.stats.raids;
      for (const [i, name] of names.entries()) {
        const k = s.clients.findIndex((c) => c.name === name);
        if (k < 0 || s.clients[k].want <= 0) { say(s, k < 0 ? 'Got to a stop, but nobody was there anymore.' : `Got to ${who(s.clients[k])}, but they weren't waiting anymore.`, 'client'); continue; }
        const c = s.clients[k], sold = sellToClient(s, k);
        if (s.stats.raids > busts) { if (i < names.length - 1) say(s, `The rest of your run is off: ${cnt(names.length - 1 - i, 'stop')} you never got to.`, 'client'); return; } // busted: nobody keeps driving around with product after that
        if (!sold && c.want > 0) say(s, `Got to ${who(c)}, but you couldn't make the sale (out of stock or baggies, or lying low).`, 'client');
      }
      return;
    }
    if (kind === 'shift') { s.cash = c2(s.cash + ACTIONS.shift.pay); say(s, `Worked a shift: +${cash(ACTIONS.shift.pay)}.`, 'system'); return; }
    if (kind === 'press') { if (t.batch) finishPress(s, t); return; }
    if (kind === 'crush') { finishCrush(s, t); return; }
    if (kind === 'mix') { finishMix(s); return; }
    if (kind === 'travel') {
      const P = allPlaces(s).find((x) => x.placeId === pot) || allPlaces(s).find((x) => (x.city || 'columbus') === t.to);
      if (!P) { unpackBag(s, t.bag); s.bank = c2((s.bank || 0) + (t.fare || 0)); say(s, `You lost your place in ${CITIES[t.to].name} before you got there, so you changed your ticket and stayed (refunded).`, 'base'); return; }
      enterCity(s, t.to); unpackBag(s, t.bag); if (P && P.placeId !== s.placeId) goPlace(s, P.placeId); say(s, `Landed in ${city(s).name}.`, 'base'); return; }
    if (!p) return; // the pot is gone (seized in a raid)
    if (kind === 'fill') p.state = 'soil';
    else if (kind === 'plant') Object.assign(p, { state: 'growing', growth: 0, water: 0, health: 1, gen: t.gen || SEEDS.seeds.gen, fed: 0, gas: 0 });
    else if (kind === 'water') { if (p.state === 'growing') { p.water = 1; p.warned = false; } }
    else if (kind === 'harvest') {
      const wet = g1(GROW.yieldG * yieldAt(s, pot) * GROW.wetRatio * (0.4 + 0.6 * p.health));
      // Quality: the seeds' genetics, how healthy the plant stayed, and how it's dried.
      const q = Math.round((p.gen || 0.85) * (0.75 + 0.25 * p.health) * dryQuality(s, s.drying.length) * 1000) / 1000;
      s.drying.push({ wet, remaining: GROW.dryMs, q });
      Object.assign(p, { state: 'empty', growth: 0, water: 0, health: 1 });
      say(s, `Harvested ${grams(wet)} wet. Hung up to dry (about ${grams(wet / GROW.wetRatio)} once dry).`, 'grow');
    } else if (kind === 'clear') Object.assign(p, { state: 'empty', growth: 0, water: 0, health: 1 });
    else if (kind === 'trim') {
      const k = s.drying.findIndex((d) => d.remaining <= 0);
      if (k < 0) return;
      const d = s.drying.splice(k, 1)[0], n = g1(d.wet / GROW.wetRatio), tot = s.prod.weed + n;
      s.purity.weed = (s.prod.weed * s.purity.weed + n * (d.q || 1)) / tot;
      s.taint.weed = (s.prod.weed * s.taint.weed) / tot;
      s.prod.weed = g1(tot);
      s.stats.grown = g1((s.stats.grown || 0) + n);
      say(s, `Trimmed and bagged ${grams(n)} of weed.`, 'grow');
    }
  }

  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  // Man or woman from a first name (old saves). Unisex or unknown names: either.
  function sexFor(name) {
    const f = String(name).split(' ')[0];
    return CLIENTS.female.includes(f) ? 'f' : CLIENTS.male.includes(f) ? 'm' : Math.random() < 0.5 ? 'm' : 'f';
  }
  // Pronouns for a person: he/him/his or she/her/her.
  const pro = (c) => (c && c.sex === 'f' ? { he: 'she', him: 'her', his: 'her', He: 'She', His: 'Her', man: 'woman' } : { he: 'he', him: 'him', his: 'his', He: 'He', His: 'His', man: 'man' });
  // A brand-new person: full name never used before in this game (names are retired for good), a
  // street nickname nobody you deal with has right now, and a phone number of their own.
  function clientName(s, sex) {
    sex = sex || (Math.random() < 0.5 ? 'm' : 'f');
    const own = sex === 'f' ? CLIENTS.female : CLIENTS.male, pool = [...own, ...CLIENTS.unisex];
    const first = () => pick(own); // a name that clearly fits them (unisex names only read old saves)
    const used = new Set(s.names || []);
    let name = '';
    for (let tries = 0; tries < 200 && (!name || used.has(name)); tries++) { const f = first(); let l = pick(CLIENTS.last); while (l === f) l = pick(CLIENTS.last); name = f + ' ' + l; }
    // Practically never (35,000+ combinations each): walk the lists for one that's free.
    for (let k = 0; used.has(name); k++) name = pool[k % pool.length] + ' ' + CLIENTS.last[Math.floor(k / pool.length) % CLIENTS.last.length] + (k >= pool.length * CLIENTS.last.length ? ' ' + (2 + Math.floor(k / (pool.length * CLIENTS.last.length))) : '');
    const nicks = new Set([...s.clients, ...s.workers, ...s.jail].map((c) => c.nick));
    const nickPool = [...CLIENTS.nick, ...(sex === 'f' ? CLIENTS.nickF : CLIENTS.nickM)];
    let nick = '';
    if (Math.random() < CLIENTS.nickChance) { // not everyone has a street name
      nick = pick(nickPool);
      for (let tries = 0; tries < 50 && nicks.has(nick); tries++) nick = pick(nickPool);
      if (nicks.has(nick)) nick = '';
    }
    (s.names = s.names || []).push(name);
    return { name, nick, sex, phone: phoneNumber(s) };
  }
  // Fictional numbers only: the 555-0100 to 555-0199 block is reserved for fiction in North America.
  function phoneNumber(s) {
    const used = new Set(s.phones || []);
    const fmt = (k) => `(${200 + Math.floor(k / 100) % 800}) 555-01${String(k % 100).padStart(2, '0')}`;
    let k = Math.floor(Math.random() * 80000);
    while (used.has(fmt(k))) k = (k + 7919) % 80000; // 80,000 numbers: step through until a free one
    const n = fmt(k);
    (s.phones = s.phones || []).push(n);
    return n;
  }
  // How a client shows up on your phone: their name once you've saved the contact, otherwise the number.
  const who = (c) => (c.saved ? c.name : c.phone || c.name);
  // Their side of the conversation (and yours). Kept short: the last 25 messages.
  function msg(c, me, text, t) { (c.msgs = c.msgs || []).push({ t, me: !!me, text }); if (c.msgs.length > 25) c.msgs.shift(); }
  // Read or not: a chat is unread when their last text came after you last opened it.
  const unread = (c) => { const m = (c.msgs || [])[(c.msgs || []).length - 1]; return !!m && !m.me && m.t > (c.readAt || 0); };
  function markRead(s, name) { const c = s.clients.find((x) => x.name === name); if (!c) return false; c.readAt = s.now || Date.now(); return true; }
  function markAllRead(s) { for (const c of s.clients) c.readAt = s.now || Date.now(); s.plug.unread = false; if (s.chem) s.chem.unread = false; return true; }
  const unreadCount = (s) => s.clients.filter(unread).length + (s.plug.unread ? 1 : 0) + (s.chem && s.chem.unread ? 1 : 0);
  const ASK = ['you around? need {a}', 'can I grab {a} today?', 'yo. {a}?', 'need {a} if you got it', 'you good for {a}?', 'hey, {a} when you get a sec', 'same as usual? {a}', 'u up? looking for {a}',
    'you holding? {a}', 'any chance I can get {a}?', 'hey stranger. {a}?', 'running low. {a}', 'got time today? {a}', 'need to re-up. {a}', 'can you do {a} later?', '{a}. same spot?',
    'hey it\'s me again. {a}', 'you busy? {a} if not', 'tryna link today? {a}', 'weekend plans need {a} lol', 'quick one: {a}', 'you still doing {a}?', 'need a favor. {a}', 'what\'s good. {a}?'];
  const FIRST = ['hey, is this the plug? looking for {a}', 'got your number from a friend. need {a}', 'hey. heard you can help me out. {a}?', 'is this still the number? need {a}',
    'hi, someone at a party gave me this number. {a}?', 'hey sorry to text out of nowhere. looking for {a}', 'yo, new here. you sell {a}?', 'heard you\'re the person to ask. {a}?',
    'not sure if this is the right number but need {a}', 'hey. a coworker said you could help. {a}?', 'got this number off a guy at the bar. {a}?', 'hey, you the one with {a}?'];
  const VOUCHED = ['{v} gave me your number. need {a}', 'hey, friend of {v}. can I get {a}?', '{v} said you\'re good people. {a}?', '{v} sent me. looking for {a}', 'hey, {v}\'s cousin. you got {a}?', '{v} vouched for me. {a} if that\'s cool', 'this is {v}\'s friend from work. {a}?'];
  const OMW = ['omw', 'on my way', 'be there soon', 'coming now', 'leaving now', 'heading out now', 'give me a bit', 'on the way 🚶', 'pulling up soon', 'leaving in 5', 'be there in a few'];
  const GAVEUP = ['nvm', 'forget it, found someone', '??', 'ok never mind', 'guess not', 'took too long, I\'m good', 'nvm got it elsewhere', 'hello??', 'k forget it', 'guess you\'re busy. nvm', 'you dead? lol nvm'];
  const THANKS = ['ty', 'appreciate it', 'good looking out', 'thanks 🙏', 'you\'re the best', 'ty ty', 'perfect, thanks', 'got it, thanks', '🙏', 'always reliable', 'good doing business'];
  const FIRE = ['yo this is fire 🔥', 'that was some good shit', 'telling my people about you', 'best I\'ve had in a while', 'damn. this hits', 'where you getting this?? 🔥', 'ok this is the real deal', 'smooth af. ty'];
  const SCHWAG = ['this is schwag bro', 'kinda dry and seedy ngl', 'not paying that for this again', 'bro this is mostly stems', 'smells like hay', 'did you find this in a ditch', 'barely did anything'];
  const MID = ['mid but it works', "it's alright. had better", 'decent enough', 'not bad, not great', 'it does the job'];
  const PILL_GOOD = ['these are legit', 'yep, the real deal', 'worked like it should', 'good stuff, ty', 'exactly what I needed'];
  const PILL_BAD = ['these feel weak', 'barely felt it tbh', 'are these real?', 'not like last time', 'kinda sketchy ngl'];

  // Personalities: every client texts in one voice, from the first message to the last. Picked once from
  // their name (so old saves get one too); cops get a voice the same way, so how someone texts is no tell.
  // Lines: {a} = the order, {v} = who sent them. nudge = halfway through waiting and you haven't answered.
  const VIBES = {
    chill: { name: 'Laid-back',
      ask: ['yo, whenever you get a sec. {a}', 'no rush but {a}?', 'you around later? {a} 🌿', 'chillin, could use {a}', 'hey man, {a} when you can', 'same as always, {a}. whenever', 'yo. {a}?', 'what\'s good. {a} if you\'re free', 'lazy day vibes. {a}?', 'need to re-up. {a}, no stress'],
      first: ['hey, got your number from a buddy. {a}? no rush', 'yo, heard you\'re cool. {a}?', 'sup, friend said hit you up. {a}', 'hey hey. looking for {a}, whenever works'],
      vouch: ['{v} said you\'re chill. {a}?', 'yo, {v}\'s friend. {a} whenever', '{v} gave me your number. {a}, no rush'],
      nudge: ['still good for later?', 'no stress, just checking', 'you still on? 🌿', 'whenever you\'re ready man'],
      gaveup: ['all good, found some. next time', 'no worries, got it handled', 'eh it\'s cool, next time', 'np, someone came through'],
      thanks: ['appreciate you 🙏', 'good looking out', 'you\'re a real one', 'ty man', 'smooth as always', 'perfect. enjoy your day'],
      fire: ['dude. this is the one 🔥', 'ok this hits different', 'zero complaints, this is fire', 'yo where\'d you find this 🔥'],
      bad: ['kinda harsh ngl', 'bit dry this time man', 'not your best batch lol', 'eh, it\'s rough'],
      mid: ['it does the job', 'decent enough', 'mid but I\'m not mad'],
      pgood: ['these are legit, ty', 'exactly what I needed', 'all good on my end'],
      pbad: ['these felt kinda weak', 'not like last time tbh', 'eh, barely did much'],
      more: ['gonna need a bit more next time 🌿', 'might double up next time, it\'s been a week'],
      ok: ['all good, lmk', 'no worries man', 'np, hit me when you\'re back', 'cool cool'],
      yes: ['sure, why not', 'yeah that works', 'bet, I\'ll try it'],
      nah: ['nah I\'m good, I\'ll wait', 'eh, not really my thing', 'I\'ll hold out, no stress'] },
    polite: { name: 'Polite',
      ask: ['Hi! Hope your week is going well. Could I get {a}?', 'Hello, would {a} be possible today?', 'Hi there, are you available? I\'d like {a}.', 'Hello again. Could I trouble you for {a}?', 'Hi, sorry to bother you. {a} if possible?', 'Hello! Whenever is convenient: {a}.', 'Hi, it\'s me again. Could I get {a}, please?', 'Hey! Any chance of {a} today?'],
      first: ['Hi, sorry for the random text. A friend gave me this number. Could I get {a}?', 'Hello, I was told you might be able to help. Looking for {a}.', 'Hi there. Is this the right number for {a}? Apologies if not.'],
      vouch: ['Hi, {v} passed along your number. Could I get {a}?', 'Hello! I\'m a friend of {v}. Would {a} be possible?', 'Hi, {v} spoke highly of you. Could I get {a}, please?'],
      nudge: ['Hi, just checking you got my message?', 'Sorry to follow up. Still possible today?', 'No pressure, just let me know either way.'],
      gaveup: ['No worries, I managed to sort it. Thank you anyway.', 'All good, I found another option. Have a nice day.', 'I\'ll try again another time. Thanks!'],
      thanks: ['Thank you so much!', 'Much appreciated, have a lovely day.', 'Thanks again, always a pleasure.', 'Got it, thank you!', 'Perfect, thank you kindly.'],
      fire: ['Honestly the best I\'ve had. Thank you!', 'Wow, that was excellent quality.', 'Really impressed this time. I\'ll tell a friend or two.'],
      bad: ['Sorry to say, this one wasn\'t great.', 'I don\'t want to complain, but the quality was a bit off.', 'Hmm, not quite what I was expecting, to be honest.'],
      mid: ['It was fine, thank you.', 'Perfectly okay, thanks.', 'Decent, thank you.'],
      pgood: ['These worked perfectly, thank you.', 'Exactly as described, thanks!', 'All good, thank you so much.'],
      pbad: ['These seemed a little weak, I\'m afraid.', 'Not quite as strong as before, sorry to say.'],
      more: ['Just a heads up, I may need a little more next time.', 'Would it be alright if I ordered a bit more going forward?'],
      ok: ['No problem at all, let me know!', 'Totally fine, thanks for telling me.', 'Okay, I\'ll check back later. Thanks!'],
      yes: ['Sure, I\'d be happy to try that.', 'That works, thank you!', 'Okay, why not. Thanks!'],
      nah: ['Thanks, but I\'ll wait for the usual.', 'That\'s kind, but no thank you.', 'I\'ll pass this time, thanks.'] },
    hyper: { name: 'Hyper',
      ask: ['YOOO {a}??', 'yo yo yo!! {a} pleaseee 🙏🙏', 'BRO. {a}. today?? 🔥', 'hiii!! {a}?? 😁', 'ok ok ok {a}?? lmk!!', 'u up?? need {a}!!', 'quick quick, {a}? 🏃', 'it\'s meeee. {a}!!'],
      first: ['YO is this the plug?? need {a}!!', 'heyyy my friend said ur the best!! {a}??', 'omg hi!! got ur number at a party lol. {a}?'],
      vouch: ['{v} said ur the GOAT!! {a}??', 'yooo {v}\'s friend here!! {a}?', '{v} gave me ur number!!! {a} pls 🙏'],
      nudge: ['hellooo?? 👀', 'u there?? 😩', 'yo yo yo still on??', 'waiting on u!! 🙏'],
      gaveup: ['ugh ok nvm 😩', 'forget it lol found someone!!', 'bro u took forever 😭 nvm', 'okkk nvm!!'],
      thanks: ['UR THE BEST 🙏🙏', 'tyyyy!!', 'ayyyy perfect!! 🔥', 'LEGEND. ty!!', 'love u for this lol 🙏'],
      fire: ['BROOOO 🔥🔥🔥', 'THIS IS INSANE omg', 'telling EVERYONE about u!!', 'yo yo this is crazy good 🔥🔥'],
      bad: ['bro wtf was this 😭', 'nahhh this one was trash', 'ewww not this again pls'],
      mid: ['it\'s ok i guess!!', 'mehhh not ur best lol', 'it\'s fine!!'],
      pgood: ['THESE ARE LEGIT 🔥', 'yesss worked perfect!!', 'omg exactly what i needed!!'],
      pbad: ['bro these were weak 😭', 'r these even real??', 'nahh barely felt it'],
      more: ['next time MORE lol 🔥', 'ok i\'m def getting more next time!!'],
      ok: ['noooo ok 😩 lmk!!', 'damn okkk text me!!', 'ugh fine lol soon??'],
      yes: ['YES omg', 'bet bet bet!!', 'say less!! 🔥'],
      nah: ['nahh i want my usual!!', 'ew no lol', 'pass!! 😂'] },
    nervous: { name: 'Nervous',
      ask: ['hey... you around? need {a}', 'is this still a good number? {a}', 'hi. {a}? sorry, delete this after', 'you\'re not busy right? {a}', 'um. {a} if that\'s ok', 'can we keep it quick? {a}', 'hey sorry, {a}? just lmk', 'is it safe today? {a}'],
      first: ['hi... sorry, a friend gave me this number. {a}? please delete this', 'hey, I\'ve never done this before. {a}?', 'um hi. is this the right number? {a}?'],
      vouch: ['{v} gave me your number, I promise I\'m ok. {a}?', 'hi, I know {v}. {a}? sorry', '{v} said you\'re careful. {a}?'],
      nudge: ['sorry, did you see my text?', 'is everything ok?', 'should I come another day? sorry'],
      gaveup: ['ok sorry, never mind', 'it\'s fine, forget I asked', 'sorry to bother you. nvm'],
      thanks: ['thank you. deleting this now', 'ty. sorry for being weird', 'thanks, that was easy', 'ty, really'],
      fire: ['wow, ok that was really good', 'that was great. thank you', 'really good, honestly'],
      bad: ['sorry, it wasn\'t great?', 'I don\'t want to be rude but it was kinda bad', 'is it supposed to be like that?'],
      mid: ['it was ok I think', 'fine, ty', 'it was alright'],
      pgood: ['they worked, thank you', 'ok good, they were real. ty'],
      pbad: ['are these ok? they felt weak', 'sorry but these didn\'t feel right'],
      more: ['um, is it ok if I get a bit more next time?', 'I might need more next time, if that\'s ok'],
      ok: ['oh ok sorry', 'it\'s fine, no worries', 'ok, text me? sorry'],
      yes: ['um ok, sure', 'if you think it\'s ok then yes', 'ok I\'ll try it'],
      nah: ['sorry, no, I\'ll wait', 'I\'d rather not, sorry', 'no thank you, sorry'] },
    blunt: { name: 'Blunt',
      ask: ['{a}', '{a}?', 'need {a}', '{a}. same spot', 'usual. {a}', '{a} today', 'you holding? {a}', '{a}. now if you can'],
      first: ['you sell? {a}', 'got your number. {a}', 'need {a}'],
      vouch: ['{v} sent me. {a}', '{v}\'s guy. {a}', 'from {v}. {a}'],
      nudge: ['?', 'well?', 'yes or no'],
      gaveup: ['nvm', 'forget it', 'too slow', 'got it elsewhere'],
      thanks: ['ty', 'k', 'good', '👍', 'ty. later'],
      fire: ['solid', 'good shit', 'this is good'],
      bad: ['trash', 'not paying for this again', 'weak'],
      mid: ['fine', 'ok', 'it works'],
      pgood: ['legit', 'good'],
      pbad: ['weak', 'fake?'],
      more: ['more next time', 'bigger order next time'],
      ok: ['k', 'lmk', 'when'],
      yes: ['fine', 'ok', 'sure'],
      nah: ['no', 'pass', 'just the usual'] },
    party: { name: 'Party',
      ask: ['big night tonight!! {a} 🎉', 'pregame later, {a}?', 'weekend mode. {a} 🥳', 'got a party later, {a}?', 'birthday this weekend!! {a}', 'club tonight 🎶 {a}?', 'friends coming over, {a}?', 'festival szn baby. {a}'],
      first: ['heyy got ur number at a party 🎉 {a}?', 'hii someone at the club said ur the one. {a}?', 'heyyy! throwing a party, {a}?'],
      vouch: ['{v} said ur the move for parties 🎉 {a}?', 'heyy {v}\'s friend! {a} for this weekend?', '{v} told me to hit u up. {a}?'],
      nudge: ['party starts soon 👀', 'still coming?? everyone\'s here', 'hellooo we\'re waiting 🎶'],
      gaveup: ['party\'s over lol nvm', 'someone brought some, nvm 🎉', 'ugh ok we\'re good'],
      thanks: ['ur a lifesaver 🥳', 'party saved!! ty', 'tyy see u next time 🎉', 'perfect timing 🎉'],
      fire: ['everyone LOVED it 🎉', 'best night ever ty!!', 'the whole party wants ur number lol'],
      bad: ['ngl people were complaining', 'this kinda killed the vibe', 'that was a letdown'],
      mid: ['it was fine for the party', 'did the job', 'alright!'],
      pgood: ['these made the night 🥳', 'legit!! ty'],
      pbad: ['these were weak, nobody felt anything', 'kinda flat tbh'],
      more: ['parties keep getting bigger 🎉 need more next time', 'next time more, the group chat grew lol'],
      ok: ['noo ok, lmk before the weekend', 'damn ok, soon?', 'ok we\'ll figure it out'],
      yes: ['sure!! anything for tonight', 'ok bet 🎉', 'yes let\'s try it'],
      nah: ['nah, gotta be the usual', 'no thanks, not for tonight', 'pass lol'] },
    talker: { name: 'Chatty',
      ask: ['ok so my landlord is being a nightmare again lol. anyway {a}?', 'ugh work was SO long today. could really use {a}', 'you will not believe the week I\'ve had. {a}?', 'my cat knocked my phone in the sink lol. new phone who dis. {a}?', 'just got back from my sister\'s, she\'s a lot. {a} please', 'traffic was insane today. anyway, {a}?', 'my roommate ate my leftovers AGAIN. need {a}', 'finally payday!! treating myself to {a}'],
      first: ['hi! ok so my friend from work gave me your number, she said you\'re super nice. {a}?', 'hey, long story but a guy at my gym said to text you. {a}?', 'hi hi, sorry, I talk a lot lol. looking for {a}'],
      vouch: ['{v} and I go way back, they said you\'re the best. {a}?', 'hi! {v} would not stop talking about you lol. {a}?', 'so {v} gave me your number at brunch. {a}?'],
      nudge: ['sorry I know I talk a lot lol, still on?', 'did my text go through? my phone\'s been weird', 'no rush! just making sure 😅'],
      gaveup: ['ok I ended up asking someone else, sorry!! next time', 'never mind, my friend had some. talk soon!', 'all good, long story but I\'m sorted'],
      thanks: ['you\'re honestly the best, have a good night!', 'thank you!! ok I\'ll stop texting now lol', 'lifesaver. seriously.', 'thanks!! say hi to your dog for me (do you have a dog?)'],
      fire: ['ok I told literally everyone about this', 'this was SO good, I have notes and they\'re all positive', 'best one yet, no notes'],
      bad: ['ok I don\'t want to be mean but this one was kinda rough', 'hmm so I have some feedback lol. not great', 'was it a different batch? it wasn\'t the same'],
      mid: ['it was fine! not the best not the worst', 'decent! I\'d say a 6/10', 'it was ok, I\'m picky though'],
      pgood: ['these worked great, thank you!!', 'perfect, exactly what I needed for this week'],
      pbad: ['these didn\'t do much for me tbh', 'were these different? felt weaker'],
      more: ['ok so my friends keep asking me to grab extra so next time it\'ll be more lol', 'heads up, I\'m gonna start getting more, long story'],
      ok: ['aw ok! let me know when you\'re back!', 'no worries, I\'ll survive lol', 'ok! text me, I\'ll be up'],
      yes: ['sure, I\'m always up for trying new things!', 'ooh ok yeah', 'why not, live a little lol'],
      nah: ['hmm I\'ll stick with my usual, I\'m a creature of habit', 'no thanks! I know what I like', 'ehh I\'ll wait'] },
    grumpy: { name: 'Impatient',
      ask: ['need {a}. don\'t take forever', '{a}. how long?', 'you around or what? {a}', 'need {a} today, not tomorrow', '{a}. hurry if you can', 'running out. {a}, fast', 'can you actually do {a} today?', '{a}. and be on time'],
      first: ['got your number. {a}. how fast can you do it?', 'need {a}. heard you\'re quick, hope so', 'you sell {a}? need it soon'],
      vouch: ['{v} said you\'re fast. {a}', '{v} sent me. {a}, today', 'from {v}. {a}. how long?'],
      nudge: ['hello??', 'how long is this gonna take', 'still waiting', 'you coming or not'],
      gaveup: ['too slow. found someone else', 'forget it, I\'m done waiting', 'nvm. took way too long', 'unbelievable. nvm'],
      thanks: ['finally. ty', 'about time. ty', 'ok. good', 'fine. thanks'],
      fire: ['ok that was actually good', 'fine, I\'ll admit it, that was great', 'worth the wait. barely'],
      bad: ['this was garbage', 'paid too much for this', 'don\'t sell me this again'],
      mid: ['whatever, it works', 'meh', 'it\'s fine I guess'],
      pgood: ['they work. good', 'fine, legit'],
      pbad: ['these are weak', 'not paying for weak stuff again'],
      more: ['next time I need more. have it ready', 'gonna need more. don\'t run out'],
      ok: ['seriously? ok', 'ugh. when then', 'fine. text me'],
      yes: ['fine, whatever', 'ok, just hurry', 'sure, if it\'s faster'],
      nah: ['no, I want what I asked for', 'nope', 'not interested'] },
  };
  const VIBE_KEYS = Object.keys(VIBES);
  const vibeOf = (c) => { if (c.vibe && VIBES[c.vibe]) return c.vibe; let h = 0; for (const ch of (c.name || '') + (c.phone || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return VIBE_KEYS[h % VIBE_KEYS.length]; };
  // Their line for a moment: mostly in their own voice, now and then a plain one so it doesn't feel scripted.
  const say4 = (c, k, plain) => pick(plain && Math.random() < 0.15 ? plain : VIBES[vibeOf(c)][k]);
  const callName = (c) => c.nick || c.name.split(' ')[0]; // what friends call them
  const fill = (t, o) => t.replace('{a}', o.a).replace('{v}', o.v || 'a friend');
  // A client's usual order for each thing they buy.
  // Decide now what a client's next text will say, so a phone notification can show it ahead of time.
  function nextText(s, c) {
    const on = (c.items || [itemOf(c)]).filter((r) => selling(s, r));
    if (!on.length) return null;
    if (!c.next || !on.includes(c.next.item)) { const item = pick(on); c.next = { item, text: fill(say4(c, 'ask', ASK), { a: amount(item, (c.usual && c.usual[item]) || c.qty) }) }; }
    return c.next.text;
  }
  function texts(s, c, first) {
    const a = amount(c.item, c.qty);
    msg(c, false, fill(first ? (c.vouch ? say4(c, 'vouch', VOUCHED) : say4(c, 'first', FIRST)) : say4(c, 'ask', ASK), { a, v: c.vouch && callName(s.clients.find((x) => x.name === c.vouch) || { name: c.vouch }) }), s.now);
  }
  // Share of new clients in district d who are undercover. Heat draws more of them; a referral
  // from an honest client is much safer (a cop's "friend" is usually another cop).
  // Big buyers are a favorite police cover, so dealers and wholesale buyers are cops more often.
  function copChance(s, d, by, tier = 'user', item = 'weed') {
    const v = by ? (by.cop ? 3 : 0.25) : 1;
    return Math.min(0.6, DISTRICTS[d].risk * city(s).risk * (1 + s.heat / 50) * v * CLIENTS.tiers[tier].cop * (PLUG[item] ? PLUG[item].cop : 1));
  }
  // Kinds of buyer that could show up in district d right now for something you're selling:
  // some chance there (REP and district) and a free slot (REP).
  function openTiers(s, d, item = 'weed') {
    if (!selling(s, item)) return [];
    const w = tierWeights(s, d);
    if (!turfFree(s, d)) return [];
    const bigRoom = Math.floor(turfRoom(s, d) * TURF.bigShare), bigHave = s.clients.filter((c) => c.d === d && isBig(c)).length;
    return Object.keys(CLIENTS.tiers).filter((k) => w[k] > 0 && (!BIG.includes(k) || bigHave < bigRoom));
  }
  // What new clients in district d could be after (with how popular it is there).
  function openItems(s, d) {
    const out = [];
    if (openTiers(s, d, 'weed').length) out.push(['weed', 1]);
    for (const r in PLUG) if (openTiers(s, d, r).length) out.push([r, 0.6 * (PLUG[r].bias[d] ?? 1)]);
    return out;
  }
  function addClient(s, d, by) {
    // What kind of buyer: rolled from REP and district among the kinds you have room for and can supply
    // (a referral is usually the same kind as their friend).
    const items = openItems(s, d);
    if (!items.length) return null;
    let item = items[0][0];
    if (by && items.some(([r]) => r === itemOf(by)) && Math.random() < 0.7) item = itemOf(by); // friends use the same stuff
    else { let r = Math.random() * items.reduce((a, [, x]) => a + x, 0); for (const [k, x] of items) { r -= x; item = k; if (r <= 0) break; } }
    const open = openTiers(s, d, item), w = tierWeights(s, d);
    let tier = open[0];
    if (by && by.tier && open.includes(by.tier) && Math.random() < 0.6) tier = by.tier;
    else { let r = Math.random() * open.reduce((a, k) => a + w[k], 0); for (const k of open) { r -= w[k]; tier = k; if (r <= 0) break; } }
    const id = clientName(s), name = id.name, qtyFor = (r) => { const o = isWeed(r) ? CLIENTS.tiers[tier].qty : PLUG[r].qty[tier]; return o[Math.floor(Math.random() * o.length)]; };
    // Most people only want one thing; about 1 in 4 also buys something else you carry.
    const its = [item], other = items.filter(([r]) => r !== item && openTiers(s, d, r).includes(tier));
    if (other.length && Math.random() < 0.25) its.push(pick(other)[0]);
    const usual = Object.fromEntries(its.map((r) => [r, qtyFor(r)]));
    const cop = Math.random() < copChance(s, d, by, tier, item);
    const flags = []; // nothing to go on yet: you only notice things after dealing with them
    const c = { name, nick: id.nick, sex: id.sex, phone: id.phone, saved: false, met: false, d, tier, items: its, usual, item, qty: usual[item], want: CLIENTS.tiers[tier].patienceMs, wait: 0, missed: 0, bought: 0, cop, flags, vouch: by ? by.name : '', vibe: pick(VIBE_KEYS),
      since: s.now, spent: 0, got: {}, last: 0, refs: 0, msgs: [] };
    if (by) by.refs = (by.refs || 0) + 1;
    if (s._away) c.unseen = true; // reached out while you were away: see clientClock
    s.clients.push(c); texts(s, c, true);
    say(s, `New number: ${c.phone} (${districtName(s, d)}) wants ${amount(item, c.qty)}.${by ? ` ${who(by)} sent them your way.` : ''}`, 'client');
    return c;
  }

  // Run each client's own real-time clock: quiet -> texts you -> waits -> buys or gives up.
  // A text that comes in while the game is closed (s._away) is `unseen`: it waits, and their patience only starts
  // once you've opened the game. Orders you had already seen keep counting while you're away.
  function clientClock(s, ms) {
    if (s.phone.off) return; // no line: nobody texts, nobody's patience runs out
    for (const c of s.clients.slice()) {
      let left = ms;
      while (left > 0) {
        if (c.want > 0) {
          if (c.unseen || !awake(s.now) || enRoute(s, c)) break; // you haven't seen it yet, they're asleep, or someone's on the way: their patience doesn't run out
          if (c.want > left) { const half = tierOf(c).patienceMs / 2; if (c.want > half && c.want - left <= half && Math.random() < 0.5) msg(c, false, say4(c, 'nudge'), s.now); c.want -= left; break; }
          left -= c.want; c.want = 0; c.missed++;
          c.wait = rnd(...tierOf(c).returnMs);
          serviceBy(s, 0, TURF.serviceDown); rivalBy(s, c.d, TURF.rivalUp); // they went to someone else this time
          if (c.missed >= CLIENTS.maxMisses) {
            s.clients.splice(s.clients.indexOf(c), 1);
            say(s, `${who(c)} got tired of waiting and found another dealer.`, 'client'); break;
          }
          msg(c, false, say4(c, 'gaveup', GAVEUP), s.now);
          say(s, `${who(c)} gave up waiting.`, 'client');
        } else {
          if (c.wait > left) { c.wait -= left; break; }
          left -= c.wait; c.wait = 0;
          if (!awake(s.now)) { c.wait = morning(s.now) + lateBy(c) - s.now; continue; } // they'll text in the morning
          // What they're after this time: only things you're selling. Nothing they use? They stay quiet,
          // and after a few rounds of that they find someone else.
          const on = (c.items || [itemOf(c)]).filter((r) => selling(s, r));
          if (!on.length) {
            c.wait = rnd(...tierOf(c).returnMs);
            if (!s._away && ++c.missed >= CLIENTS.maxMisses) { s.clients.splice(s.clients.indexOf(c), 1); say(s, `${who(c)} stopped hitting you up: you don't sell what ${pro(c).he} uses.`, 'client'); break; }
            continue;
          }
          c.want = tierOf(c).patienceMs; delete c.kind; c.offered = false; if (s._away) c.unseen = true; else delete c.unseen;
          const nx = c.next && on.includes(c.next.item) ? c.next : null; delete c.next; // what the phone notification already said
          c.item = nx ? nx.item : pick(on); c.qty = (c.usual && c.usual[c.item]) || c.qty;
          if (nx) msg(c, false, nx.text, s.now); else texts(s, c);
          say(s, `${who(c)} texted: wants ${amount(itemOf(c), c.qty)}.`, 'client');
        }
      }
    }
    // New clients find you on their own; a bigger name (REP) brings them faster.
    s.buzz = (s.buzz || 0) * Math.pow(0.5, ms / BUZZ_HALF);
    s.walkIn -= ms;
    while (s.walkIn <= 0) {
      if (!awake(s.now)) { s.walkIn = morning(s.now) - s.now + rnd(0, 2) * HOUR; break; } // word gets around in the daytime
      if (s.surge > 0) { s.surge--; s.walkIn += rnd(10, 40) * MIN; } // buyers from a shut-down market, one after another
      else s.walkIn += walkInMs(s) * rnd(0.7, 1.3);
      // Where they come from: neighborhoods with room, more likely where there's more of it.
      const open = Object.keys(DISTRICTS).filter((d) => districtOpen(s, d) && turfFree(s, d) > 0);
      let r = Math.random() * open.reduce((a, d) => a + turfFree(s, d), 0), pickD = open[0];
      for (const d of open) { r -= turfFree(s, d); pickD = d; if (r <= 0) break; }
      if (!s.closed && pickD) addClient(s, pickD); // closed: you don't pick up new numbers
    }
  }

  // How far someone's usual order of r can grow (see CLIENTS.growth); 0 = it doesn't.
  function orderCap(c, r) {
    const G = CLIENTS.growth; if (!G.tiers.includes(c.tier || 'user')) return 0;
    const list = isWeed(r) ? CLIENTS.tiers[c.tier || 'user'].qty : PLUG[r] && PLUG[r].qty[c.tier || 'user'];
    return list ? Math.max(...list) * G.capMult : 0;
  }
  // The next size up from q (never past the cap).
  function orderUp(r, q, cap) {
    const G = CLIENTS.growth;
    const n = isWeed(r) ? (G.ladder.find((x) => x > q + 1e-9) || cap) : Math.max(q + 1, Math.round(q * G.step));
    return Math.min(cap, n);
  }
  // After a full order at decent quality: count it, and every few orders their habit grows.
  function growHabit(s, c, r) {
    const cap = orderCap(c, r), u = (c.usual = c.usual || {}), now = u[r] || c.qty;
    if (!cap || now >= cap) return false;
    c.grown = c.grown || {}; c.grown[r] = (c.grown[r] || 0) + 1;
    if (c.grown[r] % CLIENTS.growth.every) return false;
    u[r] = orderUp(r, now, cap); delete c.next; // the next text asks for the new amount
    if (Math.random() < 0.6) msg(c, false, say4(c, 'more'), s.now);
    return true;
  }
  // Sell a client their usual order (or whatever you have). One bust roll per sale.
  const fullOnly = (c) => c.tier === 'dealer' || c.tier === 'wholesale';
  function sellToClient(s, k, byRunner) {
    const c = s.clients[k], r = c ? itemOf(c) : 'weed'; if (!c) return 0;
    if (isWeed(r)) return sellOrder(s, k, byRunner);
    const L = kindFor(s, c); if (!L) return 0;
    const earn = withKind(s, r, L.key, () => sellOrder(s, k, byRunner));
    cleanPool(s, r); if (!(c.want > 0)) delete c.kind;
    return earn;
  }
  function sellOrder(s, k, byRunner) {
    const c = s.clients[k], r = c ? itemOf(c) : 'weed';
    if (!c || c.want <= 0 || !s.prod[r] || s.low) return 0;
    // Weed without a scale: you eyeball it and over-pour about 10%: the client pays for qty, your stock loses more.
    const pour = isWeed(r) && !townHas(s, 'scale') ? 1.1 : 1;
    if (DISTRICTS[c.d].laptop && !townHas(s, 'laptop')) return 0; // dark web orders need your laptop
    if (fullOnly(c) && s.prod[r] < g1(c.qty * pour)) return 0; // dealers and wholesale buyers want the whole order
    const qty = isWeed(r) ? g1(Math.min(c.qty, s.prod.weed / pour)) : Math.min(c.qty, Math.floor(s.prod[r])), good = s.purity[r] >= 0.8;
    if (qty <= 0 || (s.ing.baggie || 0) < packsFor(r, qty)) return 0;
    const extra = g1(qty * (pour - 1));
    const earn = sell(s, r, c.d, qty, isWeed(r) ? bulk(qty) : bulkUnits(qty), c, Object.assign((e) => { if (extra) s.prod.weed = Math.max(0, g1(s.prod.weed - extra)); c.spent = c2((c.spent || 0) + e); (c.got = c.got || {})[r] = g1((c.got[r] || 0) + qty); c.last = s.now; c.met = true;
      msg(c, true, `${byRunner ? 'Runner dropped off' : 'Sold'} ${amount(r, qty)} · ${cash(e)}`, s.now);
      if (!byRunner) say(s, `Sold ${amount(r, qty)} to ${who(c)} for ${cash(e)}.`, 'sale'); }, { byRunner }));
    if (!s.clients.includes(c)) { c.want = 0; return earn; } // busted (no money) or they died from it (they'd paid): either way they're gone
    serviceBy(s, 0.5 + 0.5 * Math.min(1, c.want / tierOf(c).patienceMs), TURF.serviceUp); rivalBy(s, c.d, -TURF.rivalDown); // quick answers count most
    c.want = 0; c.missed = 0; c.bought = (c.bought || 0) + 1; c.wait = rnd(...tierOf(c).returnMs);
    if (qty >= c.qty - 1e-9 && s.purity[r] >= 0.6) growHabit(s, c, r); // they got it all and it was decent: they'll want more over time
    if (c.sickHold) { c.wait = c.wait * PRESS.sickBack + 24 * HOUR; delete c.sickHold; } // got sick: stays away much longer
    s.buzz = (s.buzz || 0) + 1; // word gets around
    // People notice what they smoke: fire gets talked about and they come back sooner; mids, not so much.
    if (isWeed(r) && s.clients.includes(c)) {
      const q = s.purity.weed;
      if (q >= 0.88 && Math.random() < 0.3) { s.buzz += 1; c.wait *= 0.8; msg(c, false, say4(c, 'fire', FIRE), s.now); }
      else if (q < 0.66 && Math.random() < 0.5) { c.wait *= 1.6; msg(c, false, say4(c, 'bad', SCHWAG), s.now); }
      else if (q < 0.76 && Math.random() < 0.25) { c.wait *= 1.2; msg(c, false, say4(c, 'mid', MID), s.now); }
      else if (Math.random() < 0.3) msg(c, false, say4(c, 'thanks', THANKS), s.now);
    } else if (s.clients.includes(c) && Math.random() < 0.35) msg(c, false, s.purity[r] >= 0.85 ? say4(c, Math.random() < 0.5 ? 'pgood' : 'thanks', PILL_GOOD) : s.purity[r] < 0.6 ? say4(c, 'pbad', PILL_BAD) : say4(c, 'thanks', THANKS), s.now); // just words: how pills hit is handled by sickness
    // After the deal you think it over: a cop slips up now and then; an honest client sometimes seems off too (up to honestMax).
    if (s.clients.includes(c) && Math.random() < (c.cop ? CLIENTS.copTellGrow : c.flags.length >= CLIENTS.honestMax ? 0 : CLIENTS.honestTell * (vibeOf(c) === 'nervous' ? 2 : 1))) {
      const left = CLIENTS.tells.filter((x) => !c.flags.includes(x) && !(c.vouch && x === CLIENTS.tells[1])), f = left[Math.floor(Math.random() * left.length)];
      if (f) { c.flags.push(f); say(s, `Something seems off about ${who(c)}: ${f.toLowerCase()}.`, 'client'); }
    }
    if (good && !s.closed && s.clients.includes(c) && Math.random() < CLIENTS.referral * serviceOf(s) / TURF.serviceStart) addClient(s, c.d, c);
    return earn;
  }

  // Answer a request without selling: you're out. They're fine with it (it's not ignoring them) and
  // check back sooner than usual, sometimes much sooner.
  const OUT = ['out right now, sorry', "don't have any rn", 'dry at the moment. soon', 'all out. restocking soon', "can't today, sorry", 'nothing on me rn', 'empty till later this week', 'sold out, hit me later'];
  const OK = ['ok lmk', 'damn ok', 'all good', 'k hit me up when you do', 'np, lmk', 'ah ok. soon?', 'cool cool', 'dang. ok', 'ok text me when you\'re back', 'no worries'];
  const NAH = ["nah I'm good", 'not really my thing', "nah, I'll wait", 'pass', "I'll wait for the usual", 'nah only want what I asked for', 'not today', 'hmm no thanks'];
  const YES = ['sure why not', 'ok yeah', "bet, I'll take that", 'yeah ok', 'works for me', "fine, I'll try it", 'say less', 'ok bet'];
  function backOff(s, c) { c.want = 0; c.wait = rnd(...tierOf(c).returnMs) * rnd(0.25, 1); c.turned = (c.turned || 0) + 1; }
  function decline(s, k) {
    const c = s.clients[k];
    if (!c || c.want <= 0 || enRoute(s, c)) return false; // someone's already on the way
    msg(c, true, pick(OUT), s.now); msg(c, false, say4(c, 'ok', OK), s.now);
    backOff(s, c); say(s, `Told ${who(c)} you're out.`, 'client');
    return true;
  }
  // Offer something else you have instead. They might take it (likely if it's something they use,
  // better odds if it's close to it); if not, they back off like you were out. One offer per request.
  const GROUP = { adderall: 'pills', xanax: 'pills', mdma: 'party', lsd: 'party', cocaine: 'party', meth: 'stim' };
  function offerAmount(c, r) {
    if (c.usual && c.usual[r]) return c.usual[r];
    return (isWeed(r) ? CLIENTS.tiers[c.tier || 'user'].qty : PLUG[r].qty[c.tier || 'user'])[0];
  }
  // n = how much you offer (defaults to what they'd usually take): grams of weed (0.5 g steps) or whole pills/tabs.
  const okAmount = (r, n) => n > 0 && (isWeed(r) ? Math.abs(n * 2 - Math.round(n * 2)) < 1e-9 : Number.isInteger(n));
  function canOffer(s, k, r, n) {
    const c = s.clients[k];
    if (!c || c.want <= 0 || c.offered || r === itemOf(c) || !(r in PLUG || isWeed(r))) return false;
    if (n === undefined) return mostOf(s, r) >= (fullOnly(c) ? offerAmount(c, r) : isWeed(r) ? 0.5 : 1);
    return okAmount(r, n) && mostOf(s, r) >= n;
  }
  function offer(s, k, r, n) {
    if (!canOffer(s, k, r, n)) return null;
    const c = s.clients[k], q = n === undefined ? offerAmount(c, r) : n, uses = (c.items || []).includes(r);
    msg(c, true, `out of that. got ${amount(r, q)} if you want`, s.now);
    c.offered = true;
    const base = { user: 0.35, regular: 0.3, dealer: 0.2, wholesale: 0.1 }[c.tier || 'user'];
    // Way more than they'd usually take? Less likely (they only have so much cash).
    const p = (uses ? 0.9 : c.cop ? 0.7 : base + (GROUP[r] && GROUP[r] === GROUP[itemOf(c)] ? 0.2 : 0)) * Math.min(1, 2 * offerAmount(c, r) / q);
    if (Math.random() < p) {
      msg(c, false, say4(c, 'yes', YES), s.now);
      c.item = r; c.qty = q;
      if (!uses && Math.random() < 0.35) { c.items = [...(c.items || [itemOf(c)]), r]; (c.usual = c.usual || {})[r] = q; } // might become a regular thing
      say(s, `${who(c)} will take ${amount(r, q)} instead.`, 'client');
      return true;
    }
    msg(c, false, say4(c, 'nah', NAH), s.now); backOff(s, c);
    say(s, `${who(c)} passed on ${PLUG[r] ? PLUG[r].name : 'weed'}.`, 'client');
    return false;
  }

  // Plants grow only while watered. Dry plants lose health and can die (not while you're away).
  function growPots(s, ms, offline, elsewhere) {
    const waterMs = GROW.waterMs * Math.pow(1.5, s.up.drip || 0), used = { nutes: 0, co2: 0, filter: 0 };
    s.pots.forEach((p, i) => {
      if (p.state === 'growing' && covered(s, 'filter', i)) used.filter += ms; // smells whether it's growing or waiting to be cut
      if (p.state !== 'growing' || p.growth >= 1) return;
      const wet = Math.min(ms, p.water * waterMs), was = p.growth;
      const sprouted = p.growth > 0; // a seed in dry soil just waits; it can't wither yet
      p.water = Math.max(0, p.water - ms / waterMs);
      const cap = covered(s, 'timer', i) ? 1 : FLOWER_AT - 0.001; // stuck in veg without a 12/12 timer
      if (!s.rent.off) p.growth = Math.max(p.growth, Math.min(cap, p.growth + wet * growAt(s, i) / GROW.growMs)); // no power: no lights, no growth
      const grew = p.growth - was;
      if (grew > 0) for (const [id, k] of [['nutes', 'fed'], ['co2', 'gas']]) {
        const on = covered(s, id, i); if (p[k] == null) p[k] = on ? was : 0;
        if (on) { p[k] += grew; used[id] += wet; }
      }
      if (!offline && has(s, 'hygro') && p.water > 0 && p.water < 0.15 && !p.warned) { p.warned = true; say(s, `Pot ${i + 1}${elsewhere ? ` at the ${placeLow(s)}` : ''} is getting dry.`, 'grow'); }
      const beingWatered = allTasks(s).some((t) => t.kind === 'water' && t.pot === i);
      if (!offline && sprouted && !beingWatered && ms > wet) {
        p.health -= (ms - wet) / GROW.witherMs;
        if (p.health <= 0) { p.state = 'dead'; p.health = 0; say(s, `A plant${elsewhere ? ` at the ${placeLow(s)}` : ''} dried out and died. Keep them watered.`, 'grow'); }
      }
    });
    for (const id in used) useUp(s, id, used[id]);
    for (const d of s.drying) d.remaining = Math.max(0, d.remaining - ms);
    // Stored weed slowly goes stale (dries out, loses smell and potency) unless vacuum sealed.
    if (!elsewhere && s.prod.weed > 0 && !townHas(s, 'sealer') && s.purity.weed > 0.7) s.purity.weed = Math.max(0.7, s.purity.weed - 0.03 * ms / (24 * HOUR));
  }

  // ---- Bases ----
  // ---- Crew ----
  function canHire(s, k) {
    const c = s.clients[k];
    return !!c && c.saved && !enRoute(s, c) && (c.bought || 0) >= CREW.trustBuys && s.workers.length + s.jail.length < crewMax(s); // someone in jail keeps their spot
  }
  // Save a number as a contact once you've dealt with them (you know their name by then).
  function saveContact(s, k) {
    const c = s.clients[k];
    if (!c || c.saved || !c.met) return false;
    c.saved = true; say(s, `Saved ${c.phone} as ${c.name}${c.nick ? ` ("${c.nick}")` : ''}.`, 'client'); return true;
  }
  function hire(s, k, role) {
    if (!canHire(s, k) || !CREW.roles[role]) return false;
    const c = s.clients.splice(k, 1)[0];
    if (c.cop) { s.heat = Math.min(100, s.heat + BUST.heat); s.case = Math.max(s.case || 0, 60); s.stats.raids++; say(s, `${c.name} was an undercover cop, and you just showed ${pro(c).him} everything. They know where you work: expect a raid unless you cool off fast.`, 'heat'); return false; }
    s.workers.push({ name: c.name, nick: c.nick, sex: c.sex, d: c.d, role, task: null, shift: 0, at: s.placeId, ...(role === 'runner' ? { runs: 0, earned: 0 } : {}) });
    say(s, role === 'runner' ? `${c.name} now runs for you, for ${Math.round(CREW.roles.runner.cut * 100)}% of each sale ${pro(c).he} delivers.` : `${c.name} now works for you as a ${CREW.roles[role].name.toLowerCase()}. Book ${pro(c).him} for a shift when you need help.`, 'crew');
    return true;
  }
  // Book someone for h hours (paid up front). Adds to a shift already running, up to 12 h at a time.
  function shiftCost(s, k, h) { const w = s.workers[k]; return w && CREW.roles[w.role].wagePerHour ? c2(CREW.roles[w.role].wagePerHour * h) : 0; }
  // A runner's share of each sale they deliver. Flat for now; later it can grow with their runs and what they bring.
  function runnerCut(s, w) { return CREW.roles.runner.cut; }
  function canBook(s, k, h) {
    const w = s.workers[k];
    return !!w && w.role !== 'runner' && Number.isInteger(h) && h >= 1 && (w.shift || 0) + h * HOUR <= CREW.maxShiftH * HOUR + 1 && s.cash >= shiftCost(s, k, h);
  }
  // Book every grower who is off shift, here, for h hours (all or nothing).
  const offShift = (s) => s.workers.map((w, k) => k).filter((k) => s.workers[k].role === 'grower' && !(s.workers[k].shift > 0));
  const shiftAllCost = (s, h) => c2(offShift(s).reduce((a, k) => a + shiftCost(s, k, h), 0));
  const canBookAll = (s, h) => offShift(s).length > 0 && offShift(s).every((k) => canBook(s, k, h)) && s.cash >= shiftAllCost(s, h);
  function bookAll(s, h) { if (!canBookAll(s, h)) return false; for (const k of offShift(s)) bookShift(s, k, h); return true; }
  function bookShift(s, k, h) {
    if (!canBook(s, k, h)) return false;
    const w = s.workers[k], cost = shiftCost(s, k, h);
    if (!w.task) w.at = s.placeId; // they start where you are (still finishing something elsewhere? That first, there)
    s.cash = c2(s.cash - cost); w.shift = (w.shift || 0) + h * HOUR;
    say(s, `Booked ${w.name} for ${h} h (${cash(cost)}).`, 'crew');
    return true;
  }
  function fire(s, k) {
    const w = s.workers[k];
    if (!w) return false;
    if (w.role === 'grower') dropJob(s, w);
    s.workers.splice(k, 1); dropKeys(s, w.name); say(s, `You let ${w.name} go.`, 'crew'); return true;
  }

  // A grower picks the most urgent chore nobody is doing yet.
  // A booked grower works through the chores: urgent ones first, then tops up any pot that isn't full (driest first),
  // the same pots you could water yourself, so a paid shift isn't spent standing around.
  function growerPick(s, w) {
    // Urgent work at another place with nobody on it comes before the small jobs here; with two or more here, one goes right away.
    const go = () => { const to = callFor(s, w, s.workers, s.city); if (to) headTo(w, to); return !!to; };
    if (s.workers.some((x) => x !== w && x.role === 'grower' && x.shift > 0 && (x.at || s.placeId) === s.placeId) && go()) return true;
    const order = s.pots.map((p, i) => i).sort((a, b) => (s.pots[a].water || 0) - (s.pots[b].water || 0)); // driest first
    const tryAll = (kind, ok) => order.some((i) => ok(s.pots[i]) && startTask(s, kind, i, w));
    const growing = (p) => p.state === 'growing' && p.growth < 1;
    return tryAll('harvest', (p) => plantStage(p) === 'ready')
      || tryAll('water', (p) => growing(p) && p.water < 0.35)
      || startTask(s, 'trim', 0, w)
      || (urgent[s.city || 'columbus'] || []).some(([id]) => id !== s.placeId) && (tryAll('water', (p) => growing(p) && p.water < 0.6) || go()) // about to leave: what would be thirsty soon gets water first
      || tryAll('clear', (p) => p.state === 'dead')
      || tryAll('plant', (p) => p.state === 'soil')
      || tryAll('fill', (p) => p.state === 'empty')
      || tryAll('water', (p) => growing(p) && p.water <= 0.9);
  }

  // Plants to cut, thirsty ones and batches to trim at each place: urgent = { city: [[placeId, jobs]] }, refreshed by advance().
  let urgent = {}, setOffNow = new Set(); // setOffNow = growers who set off during this step (their clock already ran)
  function findUrgent(s) {
    urgent = {};
    for (const [cid] of crewCities(s)) {
      const crew = crewIn(s, cid); if (!crew.some((w) => w.role === 'grower' && w.shift > 0)) continue;
      const K = kit[cid] || {}, mine = s.task ? s.task : {};
      urgent[cid] = allPlaces(s).filter((P) => (P.city || 'columbus') === cid).map((P) => [P.placeId, P.pots.filter((p, i) => !(mine.at === P.placeId && mine.pot === i && POT_JOBS.includes(mine.kind))
        && (plantStage(p) === 'ready' ? K.scissors : p.state === 'growing' && p.growth < 1 && p.water < 0.35 && K.can)).length + (K.scissors ? P.drying.filter((d) => d.remaining <= 0).length : 0)]).filter(([, n]) => n > 0);
    }
  }
  // The place that needs this grower most urgently (0 = none): more there than the growers on it can do in the time it takes to drive.
  function callFor(s, w, crew, cid) {
    if (!(w.shift > ACTIONS.drive.ms)) return 0; // they'd get there after the shift
    let to = 0, most = 0;
    for (const [id, jobs] of urgent[cid || 'columbus'] || []) {
      if (id === (w.at || s.placeId)) continue;
      const n = jobs - crew.filter((x) => x !== w && x.role === 'grower' && x.shift > 0 && x.at === id).length * (ACTIONS.drive.ms / ACTIONS.water.ms);
      if (n > most) { most = n; to = id; }
    }
    return to;
  }
  function headTo(w, to) { w.at = to; w.task = { kind: 'drive', pot: null, remaining: ACTIONS.drive.ms, total: ACTIONS.drive.ms, at: to }; }
  // A booked grower with nothing left to do where they are heads to another of your places in that city that has work
  // (the one with the most, not counting growers already there), so a paid shift covers all of them.
  function growerJobs(s, w) {
    const can = (kind, i) => !taskBlock(s, kind, i, w);
    return s.pots.filter((p, i) => ['harvest', 'water', 'clear', 'plant', 'fill'].some((k) => can(k, i))).length + (can('trim', 0) ? 1 : 0);
  }
  // What's still to do in a city, over all your places there: pots and batches nobody is working on.
  function cityTodo(s, cid = s.cityId || 'columbus') {
    const T = { harvest: 0, water: 0, trim: 0, clear: 0, fill: 0, plant: 0 }, jobs = [s.task, ...crewIn(s, cid).map((w) => w.task)].filter(Boolean);
    for (const P of allPlaces(s)) {
      if ((P.city || 'columbus') !== cid) continue;
      P.pots.forEach((p, i) => {
        if (jobs.some((t) => t.at === P.placeId && t.pot === i && POT_JOBS.includes(t.kind))) return;
        const k = plantStage(p) === 'ready' ? 'harvest' : p.state === 'growing' ? (p.water < 0.35 ? 'water' : '') : { dead: 'clear', empty: 'fill', soil: 'plant' }[p.state];
        if (k) T[k]++;
      });
      T.trim += Math.max(0, P.drying.filter((d) => d.remaining <= 0).length - jobs.filter((t) => t.kind === 'trim' && t.at === P.placeId).length);
    }
    return T;
  }
  // Why a booked grower is standing around ('' = everything's done).
  function growerNeeds(s, cid = s.cityId || 'columbus') {
    const T = cityTodo(s, cid), ing = withStock(s, cid, () => s.ing);
    return T.water && !cityTool(s, cid, 'can') ? 'a watering can' : (T.harvest || T.trim) && !cityTool(s, cid, 'scissors') ? 'scissors'
      : T.plant && !(ing.seeds >= 1 || ing.pseeds >= 1) ? 'seeds' : T.fill && ing.soil < GROW.soilPerPot - 1e-9 ? 'soil'
      : allPlaces(s).every((P) => (P.city || 'columbus') !== cid || (!P.pots.length && !P.drying.length)) ? 'pots' : '';
  }
  // Every tick: a grower always works at a place you have, and a job is finished where it was started.
  function crewCheck(s) {
    for (const [cid] of crewCities(s)) {
      const ids = allPlaces(s).filter((P) => (P.city || 'columbus') === cid).map((P) => P.placeId); if (!ids.length) continue;
      for (const w of crewIn(s, cid)) {
        if (w.role !== 'grower') continue;
        if (w.task && w.task.at != null && !ids.includes(w.task.at)) withStock(s, cid, () => dropJob(s, w));
        if (w.task && w.task.at != null) w.at = w.task.at;
        else if (!ids.includes(w.at)) w.at = ids.includes(s.placeId) ? s.placeId : ids[0];
      }
    }
  }
  // End of a shift: what's left to do, unless another grower is still on it.
  function shiftsOver(s) {
    for (const [cid] of crewCities(s)) for (const w of crewIn(s, cid)) {
      if (!w.ended) continue;
      delete w.ended; const T = cityTodo(s, cid), more = crewIn(s, cid).some((x) => x.role === 'grower' && x.shift > 0);
      const left = more ? [] : [T.harvest && `${cnt(T.harvest, 'plant')} to harvest`, T.water && `${cnt(T.water, 'pot')} to water`, T.trim && `${T.trim} ${T.trim === 1 ? 'batch' : 'batches'} to trim`].filter(Boolean);
      say(s, `${w.name}'s shift is over.${left.length ? ` Still to do: ${left.join(', ')}.` : ''}`, 'crew');
    }
  }
  function growerMoves(s) {
    for (const [cid] of crewCities(s)) {
      const idle = crewIn(s, cid).filter((w) => w.role === 'grower' && w.shift > 0 && !w.task); if (!idle.length) continue;
      const ps = allPlaces(s).filter((P) => (P.city || 'columbus') === cid); if (ps.length < 2) continue;
      for (const w of idle) {
        if (!(w.shift > ACTIONS.drive.ms)) continue; // no time left to get there
        const call = callFor(s, w, crewIn(s, cid), cid); if (call) { headTo(w, call); continue; }
        let to = 0, most = 0;
        for (const { placeId } of ps) {
          if (placeId === (w.at || s.placeId)) continue;
          const there = crewIn(s, cid).filter((x) => x !== w && x.role === 'grower' && x.shift > 0 && x.at === placeId).length;
          const n = (placeId === s.placeId ? growerJobs(s, w) : withPlace(s, s.others.find((P) => P.placeId === placeId), () => growerJobs(s, w))) - there;
          if (n > most) { most = n; to = placeId; }
        }
        if (to) headTo(w, to);
      }
    }
  }

  // Hand delivery: you go there yourself, like a chore (one at a time). Dark web orders ship instead: instant.
  // ---- Getting around ----
  // DISTRICTS[].tripMs is the drive there and back; on foot (walking plus the odd bus) takes twice as long.
  // Vehicles (real models, roughly real 2026 US prices) cut that. Each one is parked in the city you bought it
  // in and has a driver: you, a runner you hand the keys to, or nobody. Owning one costs like a real one:
  // gas per trip (by distance), and a monthly bill for insurance, registration and maintenance. Unpaid bills
  // keep it off the road (uninsured) until paid. Older, high-mileage vehicles break down more: a repair bill,
  // a few days in the shop, and you walk the rest of that trip. In city traffic every car is about as fast.
  const FOOT = { name: 'On foot', icon: '🚶', mult: 2 };
  const RIDES = { foot: FOOT }; // kept for old callers
  const GAS = 3.2, CITY_MPH = 20; // $ a gallon; average city driving speed (trip miles = drive time × this)
  const VEHICLES = {
    bike:    { name: 'Used Schwinn mountain bike', icon: '🚲', price: 250,   mult: 1.4,  mpg: 0,  ins: 0,   reg: 0,  maint: 10,  fix: [15, 60],    fail: 0.01,  miles: 0,      desc: 'Flat tires and a loose chain. No gas, no insurance.' },
    ebike:   { name: 'Rad Power Bikes RadCity 5', icon: '🚲', price: 1700,  mult: 1.2,  mpg: 0,  ins: 0,   reg: 0,  maint: 15,  fix: [40, 250],   fail: 0.005, miles: 0,      desc: 'Pedal-assist e-bike. Charging costs pennies.' },
    scooter: { name: 'Honda Metropolitan (50cc)', icon: '🛵', price: 2900,  mult: 1.1,  mpg: 100, ins: 20, reg: 5,  maint: 20,  fix: [80, 400],   fail: 0.005, miles: 0,      desc: 'A new 50cc scooter. Cheap to run, slow on big roads.' },
    rebel:   { name: 'Honda Rebel 500',           icon: '🏍️', price: 6800,  mult: 0.95, mpg: 60, ins: 45,  reg: 10, maint: 40,  fix: [150, 900],  fail: 0.004, miles: 0,      desc: 'A new motorcycle. Slips through traffic.' },
    civic:   { name: '2012 Honda Civic',          icon: '🚗', price: 9500,  mult: 1,    mpg: 32, ins: 150, reg: 15, maint: 80,  fix: [200, 1500], fail: 0.008, miles: 110000, desc: 'Used, 110k miles. Runs fine, until it doesn\'t.' },
    f150:    { name: '2015 Ford F-150',           icon: '🛻', price: 21000, mult: 1,    mpg: 20, ins: 170, reg: 20, maint: 95,  fix: [250, 2500], fail: 0.006, miles: 90000,  desc: 'Used pickup, 90k miles. Thirsty.' },
    camry:   { name: '2026 Toyota Camry Hybrid',  icon: '🚗', price: 30000, mult: 1,    mpg: 50, ins: 200, reg: 20, maint: 35,  fix: [150, 800],  fail: 0.002, miles: 0,      desc: 'New, under warranty. Barely sips gas.' },
    rav4:    { name: '2026 Toyota RAV4 Hybrid',   icon: '🚙', price: 34000, mult: 1,    mpg: 40, ins: 205, reg: 25, maint: 40,  fix: [150, 900],  fail: 0.002, miles: 0,      desc: 'New compact SUV, under warranty.' },
    bmw:     { name: '2026 BMW 5 Series',         icon: '🚘', price: 60000, mult: 1,    mpg: 28, ins: 300, reg: 40, maint: 130, fix: [400, 3000], fail: 0.003, miles: 0,      desc: 'New luxury sedan. Premium gas, pricey parts.', premium: true },
  };
  const carMonth = (V) => V.ins + V.reg + V.maint;
  const carResale = (car) => Math.round(VEHICLES[car.model].price * (VEHICLES[car.model].miles ? 0.8 : 0.75) * Math.max(0.3, 1 - (car.driven || 0) / 150000) / 50) * 50;
  const carOk = (s, car) => car && !(car.owed > 0) && !(car.shop > 0) && car.city === (s.cityId || 'columbus');
  const carFor = (s, who) => (s && s.cars || []).find((x) => x.driver === who && carOk(s, x)); // who = 'me' or a runner's name
  const tripMiles = (c) => (DISTRICTS[c.d].tripMs || 0) / HOUR * CITY_MPH;
  const gasCost = (V, mi) => (V.mpg ? c2(mi / V.mpg * GAS * (V.premium ? 1.2 : 1)) : 0);
  // How a trip would go: on foot, or in the driver's vehicle if they have one and gas money.
  function tripPlan(s, c, who) {
    const base = DISTRICTS[c.d].tripMs || 0, car = base && s ? carFor(s, who || 'me') : null, V = car && VEHICLES[car.model], gas = V ? gasCost(V, tripMiles(c)) : 0;
    if (!V || funds(s) < gas) return { ms: Math.round(base * FOOT.mult), ride: FOOT, car: null, gas: 0 };
    return { ms: Math.round(base * V.mult), ride: V, car, gas };
  }
  const ride = (s, who) => { const car = s && carFor(s, who || 'me'); return car ? VEHICLES[car.model] : FOOT; };
  const tripMs = (c, s, who) => tripPlan(s, c, who).ms;
  // Set off: pay for gas, put the miles on, and maybe break down (then you walk the rest).
  function setOff(s, c, who) {
    const P = tripPlan(s, c, who);
    if (!P.car) return P.ms;
    const V = P.ride, car = P.car, mi = tripMiles(c);
    payFrom(s, P.gas); car.driven = (car.driven || 0) + mi; s.stats.gas = c2((s.stats.gas || 0) + P.gas);
    if (Math.random() < V.fail * (1 + (V.miles + (car.driven || 0)) / 100000)) {
      const fix = Math.round(V.fix[0] + Math.random() * (V.fix[1] - V.fix[0])), days = 1 + Math.floor(Math.random() * 3);
      car.shop = days * 24 * HOUR; car.owed = c2((car.owed || 0) + fix); const paid = payFrom(s, car.owed); car.owed = c2(car.owed - paid);
      say(s, `${who === 'me' || !who ? 'Your' : who + '\'s'} ${V.name} broke down on the way: ${cash(fix)} repair${car.owed > 0 ? ` (${cash(car.owed)} still owed)` : ''}, ${days} day${days > 1 ? 's' : ''} in the shop. ${who === 'me' || !who ? 'You walk' : 'They walk'} the rest.`, 'system');
      return Math.round((DISTRICTS[c.d].tripMs || 0) * (V.mult + FOOT.mult) / 2);
    }
    return P.ms;
  }
  function dropKeys(s, name) { for (const x of s.cars || []) if (x.driver === name) x.driver = ''; } // they're gone: the vehicle is parked
  function buyCarBlock(s, id) {
    const V = VEHICLES[id]; if (!V) return 'No such vehicle';
    if (funds(s) < V.price) return 'Need ' + cash(V.price);
    return '';
  }
  // Buy one: paid from the bank, then cash. It's parked in this city; you drive it unless you already have a ride here.
  function buyCar(s, id) {
    if (buyCarBlock(s, id)) return false;
    const V = VEHICLES[id]; spend(s, V.price);
    s.carSeq = (s.carSeq || 0) + 1;
    const mine = !(s.cars || []).some((x) => x.driver === 'me' && x.city === s.cityId);
    (s.cars = s.cars || []).push({ id: s.carSeq, model: id, city: s.cityId || 'columbus', driver: mine ? 'me' : '', driven: 0, due: MONTH_MS, owed: 0, shop: 0 });
    say(s, `Bought a ${V.name} for ${cash(V.price)}.${carMonth(V) ? ` Insurance, registration and upkeep: ${cash(carMonth(V))}/month${V.mpg ? ', plus gas' : ''}.` : ''}${mine ? ' You\'re driving it.' : ''}`, 'system');
    return true;
  }
  // Hand the keys to someone: 'me', a runner's name, or '' (parked). One vehicle per driver.
  function assignCar(s, carId, who) {
    const car = (s.cars || []).find((x) => x.id === carId); if (!car) return false;
    if (who && who !== 'me' && !crewIn(s, car.city).some((w) => w.name === who && w.role === 'runner')) return false; // the ride and the runner have to be in the same city
    for (const x of s.cars) if (x !== car && who && x.driver === who && x.city === car.city) x.driver = '';
    car.driver = who || ''; return true;
  }
  function sellCar(s, carId) {
    const k = (s.cars || []).findIndex((x) => x.id === carId); if (k < 0) return false;
    const car = s.cars[k], V = VEHICLES[car.model], got = c2(carResale(car) - (car.owed || 0));
    if (car.city !== s.cityId || [s.task, ...s.workers.map((w) => w.task)].some((t) => t && t.car === car.id)) return false; // be there, and not while it's out
    s.cars.splice(k, 1); s.cash = c2(s.cash + Math.max(0, got));
    say(s, `Sold the ${V.name} for ${cash(carResale(car))}${car.owed > 0 ? ` (${cash(car.owed)} went to what it owed)` : ''}.`, 'system');
    return true;
  }
  // Monthly insurance + registration + maintenance, from the bank and that city's cash. Unpaid: off the road.
  function carClock(s, ms) {
    for (const car of s.cars || []) {
      if (car.shop > 0) car.shop = Math.max(0, car.shop - ms);
      if (car.driver && car.driver !== 'me' && !crewIn(s, car.city).some((w) => w.name === car.driver && w.role === 'runner')) car.driver = '';
      const V = VEHICLES[car.model];
      withStock(s, car.city, () => {
        if (car.owed > 0) { const p = payFrom(s, car.owed); if (p > 0) { car.owed = c2(car.owed - p); s.stats.bills = c2((s.stats.bills || 0) + p); if (!car.owed) say(s, `Paid off what the ${V.name} owed. It's back on the road.`, 'system'); } }
        car.due -= ms;
        if (car.due > 0 || !carMonth(V)) { if (car.due <= 0) car.due += MONTH_MS; return; }
        car.due += MONTH_MS;
        const bill = carMonth(V), paid = payFrom(s, bill); s.stats.bills = c2((s.stats.bills || 0) + paid);
        if (paid < bill) { car.owed = c2((car.owed || 0) + bill - paid); say(s, `Couldn't cover the ${V.name}'s ${cash(bill)} insurance, registration and upkeep: it's off the road until you pay ${cash(car.owed)}.`, 'system'); }
      });
    }
  }
  // A delivery trip can have several stops (a run): t.stops lists the clients in order; t.client is the first.
  const stopsOf = (t) => (t.stops && t.stops.length ? t.stops : [t.client]);
  const enRoute = (s, c) => [s.task, ...s.workers.map((w) => w.task)].some((t) => t && t.kind === 'deliver' && stopsOf(t).includes(c.name));
  // Runs: one trip to a neighborhood covers everyone waiting there; each extra stop adds a few minutes, not a round trip.
  const RUN = { stopMs: 10 * 60000, max: 5 };
  // Who a run to district d would cover (by least time left), as long as your stock stretches. first = a client index to put first.
  // only = the names you picked (the run planner); without it, everyone waiting there.
  function runStops(s, d, first, runner, only) {
    const busy = new Set([...s.workers.map((x) => x.task), s.task].filter((t) => t && t.kind === 'deliver').flatMap(stopsOf));
    const left = {}, out = []; let packs = packsFree(s);
    const need = (c) => (fullOnly(c) ? c.qty * (isWeed(itemOf(c)) && !townHas(s, 'scale') ? 1.1 : 1) : isWeed(itemOf(c)) ? 0.1 : 1);
    const cand = s.clients.map((c, k) => [c, k]).filter(([c]) => c.d === d && c.want > 0 && !busy.has(c.name) && !(runner && (c.rumor || (c.flags || []).length)) && (!only || only.includes(c.name)))
      .sort(([a, i], [b, j]) => (i === first ? -1 : j === first ? 1 : a.want - b.want));
    for (const [c, k] of cand) {
      if (out.length >= RUN.max) break;
      const r = itemOf(c), L = kindFor(s, c, left), id = L ? rkOf(r, L.key) : r, have = L ? L.n : isWeed(r) ? left[r] ?? (s.prod[r] || 0) : 0;
      const bags = packsFor(r, Math.min(have, c.qty));
      if (have < need(c) || packs < bags) continue;
      packs -= bags;
      left[id] = have - Math.min(have, c.qty); out.push(k);
    }
    return out;
  }
  // Closed to new clients: word of mouth and referrals stop reaching you (scouting still works: that's you going out).
  function setClosed(s, on) { s.closed = !!on; say(s, on ? "You stopped picking up new numbers. Your clients can still reach you." : "You're taking new clients again.", 'client'); }
  const runMs = (s, d, n, who) => { const c = { d }; return tripPlan(s, c, who).ms + Math.max(0, n - 1) * RUN.stopMs; };
  const noStops = (s, d) => (!packsFree(s) && runCands(s, d).length ? 'Need baggies' : 'Nobody to deliver to');
  function runBlock(s, d) {
    if (s.low) return 'Lying low';
    if (DISTRICTS[d].laptop) return 'Ships';
    if (s.task) return 'Busy';
    return runStops(s, d).length ? '' : noStops(s, d);
  }
  // Go on a run to district d (first = the client you opened, who goes first).
  // Who's waiting in d that you could pick for a run (stock is checked when you go).
  function runCands(s, d) {
    const busy = new Set([...s.workers.map((x) => x.task), s.task].filter((t) => t && t.kind === 'deliver').flatMap(stopsOf));
    return s.clients.map((c, k) => [c, k]).filter(([c]) => c.d === d && c.want > 0 && !busy.has(c.name)).sort(([a], [b]) => a.want - b.want).map(([, k]) => k);
  }
  function startRun(s, d, first, only) {
    if (runBlock(s, d)) return false;
    const ks = runStops(s, d, first, false, only), cs = ks.map((k) => s.clients[k]);
    if (!cs.length) return false;
    const car = tripPlan(s, cs[0], 'me').car, ms = setOff(s, cs[0], 'me') + (cs.length - 1) * RUN.stopMs;
    packKinds(s, cs);
    s.task = { kind: 'deliver', client: cs[0].name, stops: cs.map((c) => c.name), remaining: ms, total: ms, at: null, car: car && !(car.shop > 0) ? car.id : null };
    for (const c of cs) msg(c, true, pick(OMW), s.now);
    return true;
  }
  function deliverBlock(s, k) {
    const c = s.clients[k], r = c ? itemOf(c) : 'weed';
    if (!c || c.want <= 0) return 'Not waiting';
    if (s.low) return 'Lying low';
    const have = c.want > 0 ? haveFor(s, c) : 0;
    if (!(have > 0)) return !isWeed(r) && total(s, r) > 0 ? 'Kept back' : 'Out of stock';
    if (DISTRICTS[c.d].laptop && !townHas(s, 'laptop')) return 'Needs a laptop';
    if (enRoute(s, c)) return 'On the way';
    if (packsFree(s) < packsFor(r, Math.min(c.qty, have))) return 'Need baggies';
    if (tripMs(c, s) && s.task) return 'Busy';
    return '';
  }
  function deliver(s, k) {
    if (deliverBlock(s, k)) return false;
    const c = s.clients[k];
    if (!tripMs(c, s)) return sellToClient(s, k) > 0; // ships
    const car = tripPlan(s, c, 'me').car, ms = setOff(s, c, 'me');
    packKinds(s, [c]);
    s.task = { kind: 'deliver', client: c.name, remaining: ms, total: ms, at: null, car: car && !(car.shop > 0) ? car.id : null };
    msg(c, true, pick(OMW), s.now);
    return true;
  }
  // Runners only go when you send them: you pick who goes and who they drop off to (a run in one neighborhood).
  const runnerNamed = (s, name) => s.workers.find((w) => w.name === name && w.role === 'runner');
  const freeRunners = (s) => s.workers.filter((w) => w.role === 'runner' && !w.task);
  function sendBlock(s, name, d) {
    const w = runnerNamed(s, name);
    if (!w) return 'No runner';
    if (s.low) return 'Lying low';
    if (DISTRICTS[d].laptop) return 'Ships';
    if (w.task) return 'Out on a run';
    return runStops(s, d).length ? '' : noStops(s, d);
  }
  // first = a client index to drop off first; only = the names you picked (defaults to everyone waiting there).
  function sendRunner(s, name, d, first, only) {
    if (sendBlock(s, name, d)) return false;
    const w = runnerNamed(s, name), ks = runStops(s, d, first, false, only), cs = ks.map((k) => s.clients[k]);
    if (!cs.length) return false;
    const car = tripPlan(s, cs[0], w.name).car, ms = setOff(s, cs[0], w.name) + (cs.length - 1) * RUN.stopMs; // they walk unless you gave them a ride
    packKinds(s, cs);
    w.task = { kind: 'deliver', client: cs[0].name, stops: cs.map((c) => c.name), remaining: ms, total: ms, car: car && !(car.shop > 0) ? car.id : null };
    for (const c of cs) msg(c, true, pick(OMW), s.now);
    say(s, `Sent ${w.name} to ${cs.length > 1 ? `${cs.length} people in ${districtName(s, d)}` : who(cs[0])}.`, 'crew');
    return true;
  }

  function finishDelivery(s, w) {
    const names = stopsOf(w.task);
    w.task = null;
    for (const name of names) {
    const k = s.clients.findIndex((c) => c.name === name);
    if (k < 0 || s.clients[k].want <= 0) { say(s, `${w.name} got to ${k < 0 ? 'a stop, but nobody was there anymore' : `${who(s.clients[k])}, but they weren't waiting anymore`}.`, 'crew'); continue; }
    const c = s.clients[k], raids = s.stats.raids, earn = sellToClient(s, k, w); // c: the list can change under k
    if (s.stats.raids > raids) return; // busted: they're in jail now (bust), and the rest of the run is off
    else if (earn) {
      const cut = c2(earn * runnerCut(s, w)); s.cash = c2(s.cash - cut); w.runs = (w.runs || 0) + 1; w.earned = c2((w.earned || 0) + cut); s.stats.cuts = c2((s.stats.cuts || 0) + cut); // what runners kept (the cash pop shows your share)
      say(s, `${w.name} delivered to ${who(c)}: ${cash(earn)} (${pro(w).his} cut ${cash(cut)}, you keep ${cash(earn - cut)}).`, 'sale');
    } else if (c.want > 0) say(s, `${w.name} got to ${who(c)}, but couldn't make the sale (out of stock or baggies, or lying low).`, 'crew');
    }
  }

  // here = this pass is for the place you're at (runners work from wherever you are); growers work at
  // their own place (w.at), which advance() visits.
  function crewClock(s, ms, here) {
    for (const w of s.workers.slice()) {
      if (!s.workers.includes(w)) continue; // arrested earlier in this loop (a runner's bust can raid the base)
      if (w.role === 'grower' ? (w.at || s.placeId) !== s.placeId || setOffNow.has(w) : !here) continue;
      const had = w.shift || 0;
      // Shift clock: they finish the job in hand, then head home.
      if (w.role === 'runner') w.shift = 0; // runners are paid by the sale and go when you send them
      else if (w.shift > 0) { w.shift -= ms; if (w.shift <= 0) { w.shift = 0; w.ended = true; } } // shiftsOver() says so
      if (w.role !== 'grower') { // runners never go on their own
        if (w.task && (w.task.remaining -= ms) <= 0) { if (w.task.kind === 'deliver') finishDelivery(s, w); else { const t = w.task; w.task = null; finishTask(s, t); } }
        continue;
      }
      // One chore after another for the whole step (while you're away a step is a minute: room for more than one).
      for (let left = ms; s.workers.includes(w);) {
        if (!w.task && !(had > ms - left && growerPick(s, w))) break;
        if ((w.at || s.placeId) !== s.placeId) { w.task.remaining -= left; setOffNow.add(w); break; } // off to another place
        const use = Math.min(left, w.task.remaining); left -= use; w.task.remaining -= use;
        if (w.task.remaining > 0) break;
        const t = w.task; w.task = null; finishTask(s, t);
      }
    }
  }

  // Packaging: every order needs baggies (one per `g` grams or `n` pills): none left, no sale. Orders on their way have
  // theirs set aside (packsFree is what's left for new ones).
  const PACK = { g: 28, n: 50, low: 20, box: 100 };
  const packsFor = (r, qty) => Math.max(1, Math.ceil(qty / (isWeed(r) || byGram(r) ? PACK.g : PACK.n) - 1e-9));
  const packsFree = (s) => Math.max(0, (s.ing.baggie || 0) - s.clients.reduce((a, c) => a + (c.want > 0 && enRoute(s, c) ? packsFor(itemOf(c), c.qty) : 0), 0));
  function usePacks(s, r, qty) {
    const had = s.ing.baggie || 0; s.ing.baggie = Math.max(0, had - packsFor(r, qty));
    if (had > 0 && !s.ing.baggie && !autoRestock(s)) say(s, "That was your last baggie. You can't sell until you get more (Corner Mart).", 'sale');
  }
  // Set to restock on its own: keep enough for the biggest order waiting, and at least PACK.low.
  function packClock(s) {
    if (!autoRestock(s)) return;
    const need = Math.max(PACK.low, ...s.clients.map((c) => (c.want > 0 && !enRoute(s, c) ? packsFor(itemOf(c), c.qty) : 0))), n = Math.ceil((need - packsFree(s)) / PACK.box) * PACK.box, c = c2(n * INGREDIENTS.baggie.base);
    if (n <= 0 || funds(s) < c) return;
    payFrom(s, c); s.ing.baggie = (s.ing.baggie || 0) + n; s.stats.bills = c2((s.stats.bills || 0) + c); say(s, `Restocked ${n} baggies: ${cash(c)}.`, 'system');
  }
  // Price per unit (per gram for weed), before bulk discount.
  function productPrice(s, r, d) {
    const quality = r === 'weed' ? 0.3 + 0.8 * s.purity.weed : (0.4 + 0.6 * s.purity[r]) * (PLUG[r] && !byGram(r) ? 1 + 0.25 * (((s.look || {})[r] == null ? PILL_LOOK : s.look[r]) - PILL_LOOK) : 1); // weed: top shelf ~1.05x, mids ~0.85x; pills: strength and looks
    const repMult = 0.7 + 0.6 * (s.rep / 100);
    const p = (RECIPES[r] ? RECIPES[r].base : PLUG[r].price) * s.demand[r] * DISTRICTS[d].demand * (r === 'weed' ? city(s).weed : city(s).pills) * quality * repMult * (r === 'weed' ? 1 + 0.1 * jarShare(s) : 1) * streetMult(s, r);
    return c2(p);
  }
  // What a client pays for qty grams of weed in district d.
  function orderPrice(s, d, qty, r = 'weed') { return c2(productPrice(s, r, d) * qty * (isWeed(r) ? bulk(qty) : bulkUnits(qty))); }

  // Selling to a cop: they build a case, so each sale is riskier than the last.
  function bustChance(s, c) { return c && c.cop ? Math.min(0.9, CLIENTS.copBust * ((c.bought || 0) + 1)) : 0; }
  // Cut a client off: they're gone (a good way to drop someone who looks like a cop).
  function cutOff(s, k) {
    const c = s.clients[k]; if (!c) return false;
    s.clients.splice(k, 1); say(s, `You blocked ${who(c)}.${c.cop ? ' Good call.' : ''}`, 'client');
    if (c.cop) s.stats.copsDodged = (s.stats.copsDodged || 0) + 1;
    return true;
  }

  // qty is grams for weed, units for cooked drugs. mult = bulk discount.
  const REP_K = 0.008; // REP per sale scale (the game is meant to take many months)
  function sell(s, r, d, qty, mult = 1, buyer, onSold) {
    qty = Math.min(qty, s.prod[r]);
    if (qty <= 0) return 0;
    const earn = c2(productPrice(s, r, d) * qty * mult);
    // Selling to an undercover cop can end in a bust: you lose this deal (product and payment), nothing else.
    if (buyer && buyer.cop && Math.random() < bustChance(s, buyer)) { s.prod[r] = g1(s.prod[r] - qty); bust(s, buyer, r, qty, earn, onSold && onSold.byRunner); return 0; }
    s.prod[r] = g1(s.prod[r] - qty); s.cash += earn; s.stats.earned += earn; s.stats.sales = (s.stats.sales || 0) + 1;
    if (onSold) onSold(earn); // logged before anything the sale leads to
    usePacks(s, r, qty);
    // Saturating the market; reputation moves per sale. Pure product earns REP, cut product costs it.
    s.demand[r] = Math.max(0.5, s.demand[r] - (PLUG[r] ? 0.003 : RECIPES[r].grams ? 0.002 : 0.02) * qty);
    // Good product builds REP, slowly, and slower the bigger your name already is: a busy seller (~25 sales a
    // day) is about 55 after a month, 60 after two, 70 in ~5 months, 80 in ~a year, 90 in ~2 years.
    const dRep = (Math.min(1, s.purity[r]) - (r === 'weed' ? 0.5 : 0.6)) * 2 * REP_K;
    s.rep = Math.max(0, Math.min(100, s.rep + (dRep > 0 && s.rep > 50 ? dRep * Math.pow((100 - s.rep) / 50, 1.5) : dRep)));
    sickness(s, r, qty, buyer);
    return earn;
  }

  // A bust: an undercover cop arrests you mid-deal. You lose that deal's product and payment and pay a
  // fine ($200 + the deal's value, from the cash you have on you). Nothing at home is touched: that would
  // take a raid (see caseClock). A runner who gets caught is arrested instead; you lose the deal only.
  const BUST = { fineBase: 200, heat: 20, runnerHeat: 10 };
  function bust(s, cop, r, qty, value, byRunner) {
    const i = s.clients.indexOf(cop); if (i >= 0) s.clients.splice(i, 1);
    s.stats.raids++; // busts (the name is historical)
    if (byRunner) { s.heat = Math.min(100, s.heat + BUST.runnerHeat); const J = s.workers.includes(byRunner) && jailRunner(s, byRunner, value); say(s, `${cop.name} was an undercover cop. ${J ? J.name : 'Your runner'} got arrested with ${amount(r, qty)}.${J ? ` Bail costs ${cash(J.bail)} (Crew).` : ''}`, 'heat'); return; }
    const fine = c2(Math.min(s.cash, BUST.fineBase + value));
    s.cash = c2(s.cash - fine); s.heat = Math.min(100, s.heat + BUST.heat);
    say(s, `BUSTED! ${cop.name} was an undercover cop. They took the ${amount(r, qty)} and you paid a ${cash(fine)} fine. Nothing at home was touched, but the heat is on.`, 'heat');
  }
  // ---- Jail ----
  // A runner caught by a cop takes the fall for you: they sit in jail until you pay the bondsman (a cut of the deal,
  // more each time they've been arrested before). After JAIL.ms they take a plea and are gone for good.
  const JAIL = { ms: 7 * 24 * HOUR, share: 0.5, min: 500, max: 10000, prior: 0.5 };
  const bailFor = (value, priors = 0) => Math.round(Math.min(JAIL.max, Math.max(JAIL.min, value * JAIL.share)) * (1 + JAIL.prior * priors) / 50) * 50;
  function jailRunner(s, w, value) {
    s.workers.splice(s.workers.indexOf(w), 1); dropKeys(s, w.name);
    const J = { ...w, task: null, shift: 0, bail: bailFor(value, w.arrests || 0), arrests: (w.arrests || 0) + 1, left: JAIL.ms };
    s.jail.push(J); s.stats.arrests = (s.stats.arrests || 0) + 1;
    return J;
  }
  function bailBlock(s, name) {
    const J = allJail(s).find((x) => x.name === name);
    return !J ? 'Not in jail' : funds(s) < J.bail ? 'Need ' + cash(J.bail) : '';
  }
  function bailOut(s, name) {
    if (bailBlock(s, name)) return false;
    const [cid, C] = crewCities(s).find(([, C]) => (C.jail || []).some((x) => x.name === name)); // you can wire it from another city
    const i = C.jail.findIndex((x) => x.name === name), { bail, left, ...w } = C.jail[i];
    spend(s, bail); C.jail.splice(i, 1); C.workers.push(cid === s.cityId ? { ...w, at: s.placeId } : w); s.stats.bail = c2((s.stats.bail || 0) + bail);
    say(s, `You bailed ${w.name} out for ${cash(bail)}. ${pro(w).He}'s free to run again.`, 'crew');
    return true;
  }
  function leaveInJail(s, name) {
    const at = crewCities(s).find(([, C]) => (C.jail || []).some((x) => x.name === name)); if (!at) return false;
    at[1].jail.splice(at[1].jail.findIndex((x) => x.name === name), 1); say(s, `You left ${name} in jail. Someone else can take that spot.`, 'crew'); return true;
  }
  function jailClock(s, ms) {
    for (const [, C] of crewCities(s)) for (const J of (C.jail || []).slice()) {
      const was = J.left; J.left -= ms;
      if (J.left <= 0) { C.jail.splice(C.jail.indexOf(J), 1); say(s, `Nobody posted bail for ${J.name}. ${pro(J).He} took a plea deal and won't be back.`, 'crew'); }
      else if (was > 24 * HOUR && J.left <= 24 * HOUR) say(s, `${J.name} has a day left in jail before ${pro(J).he} takes a plea. Bail is ${cash(J.bail)}.`, 'crew');
    }
  }

  // Kept for old callers: a bust with nothing in hand.
  function raid(s) { s.stats.raids++; const fine = c2(Math.min(s.cash, BUST.fineBase)); s.cash = c2(s.cash - fine); s.heat = Math.min(100, s.heat + BUST.heat); say(s, `BUSTED! Paid a ${cash(fine)} fine. The heat is on.`, 'heat'); }

  // ---- Police case on your place (how raids happen) ----
  // While heat is over 50, police build a case on where you work: faster the hotter you are, slower with
  // carbon filters. You notice signs along the way. At 100 they raid. Under 50 the case goes cold.
  // Never reaches a raid while you're away (you get raided when you're back, if it's still building).
  const CASE = { grow: 0.085, decay: 1.5, signs: [
    [25, 'An unmarked car sat across the street for an hour. Might be nothing.'],
    [50, 'A neighbor says someone was asking about you. You\'re being watched.'],
    [75, 'Same faces, same cars. They\'re building a case. Cool it down or expect a raid.']] };
  function caseClock(s, ms, offline) {
    const h = ms / HOUR, before = s.case || 0;
    // Police watch your biggest grow: its carbon filters slow them down, and that's the place they raid.
    const target = (s.others || []).filter((P) => (P.city || 'columbus') === (s.cityId || 'columbus')).reduce((best, P) => (P.pots.length > best.pots.length ? P : best), { pots: s.pots, here: true });
    const filter = target.here ? coverage(s, 'filter') : withPlace(s, target, () => coverage(s, 'filter'));
    if (s.heat > 50) s.case = before + (s.heat - 50) * CASE.grow * h * (1 - 0.3 * filter);
    else s.case = Math.max(0, before - CASE.decay * h);
    for (const [at, text] of CASE.signs) if (before < at && s.case >= at) say(s, text, 'heat');
    if (before >= 25 && s.case < 25 && s.heat <= 50) say(s, 'The cars outside are gone. Things have cooled off.', 'heat');
    if (s.case >= 100) { if (offline) s.case = 99.9; else { s.case = 0; if (target.here) baseRaid(s); else withPlace(s, target, () => baseRaid(s, true)); } }
  }
  function caseLevel(s) { const c = s.case || 0; return c < 25 ? 0 : c < 50 ? 1 : c < 75 ? 2 : 3; }
  // Lie low: no deals at all (you, or runners) while it's on, and heat cools three times as fast.
  function lieLow(s, on) { s.low = !!on; say(s, on ? 'Lying low: no deals until you say so. Heat cools off faster.' : 'Back in business.', 'heat'); return true; }

  // Base raid: everything at the base is seized. You keep your cash, your clients, your runners and the lease.
  // With several places only the raided one loses its pots, gear and upgrades, and they find about half
  // of your product and supplies (the rest is at your other places).
  function baseRaid(s, elsewhere) { // elsewhere = not the place you're at
    const keep = allPlaces(s).filter((P) => (P.city || 'columbus') === (s.city || 'columbus')).length > 1 ? 0.5 : 0; // the rest is at your other places in town
    s.prod = Object.fromEntries(Object.keys(s.prod).map((k) => [k, PLUG[k] ? Math.floor(s.prod[k] * keep) : g1(s.prod[k] * keep)]));
    for (const k in s.shelf || {}) s.shelf[k] = s.shelf[k].map((L) => ({ ...L, n: Math.floor(L.n * keep) })).filter((L) => L.n > 0);
    for (const k in s.prod) cleanPool(s, k);
    s.drying = []; s.pots = [];
    if (s.task && !['scout', 'shift', 'deliver', 'travel'].includes(s.task.kind) && (s.task.at == null || s.task.at === s.placeId)) s.task = null;
    for (const k in s.ing) s.ing[k] = Math.floor(s.ing[k] * keep);
    for (const k in s.pow || {}) s.pow[k].n = Math.floor(s.pow[k].n * keep); // powder is product too
    if (!elsewhere) s.bowl = null; // the bowl is where you are
    s.lab = null; // whatever was cooking goes with the equipment
    for (const k in s.tools) s.tools[k] = 0;
    s.left = {}; const dep = s.deposit || 0; s.deposit = 0; // no landlord gives a deposit back after a raid
    for (const k in s.up) if (k !== 'lawyer' && k !== 'stash') s.up[k] = 0; // your lawyer isn't at the base; the hiding spot wasn't found
    const here = (w) => w.role === 'grower' && (w.shift > 0 || w.task) && !(w.task && w.task.kind === 'drive') && (w.at || s.placeId) === s.placeId; // still on the road, or off shift they're at home (once the job in hand is done)
    const caught = s.workers.filter(here);
    s.workers = s.workers.filter((w) => !here(w));
    s.heat = Math.max(s.heat, 80); s.case = 0; s.stats.baseRaids = (s.stats.baseRaids || 0) + 1;
    say(s, `RAID! Police searched your ${placeLow(s)} and seized ${keep ? 'half your product and supplies, and every plant, pot, piece of equipment and upgrade there' : 'everything: all product, plants, pots, supplies, equipment and base upgrades'}.${Object.keys(s.stash || {}).length ? ' They never found your secret stash.' : ''}${caught.length ? ' ' + caught.map((w) => w.name).join(', ') + ' got arrested.' : ''}${dep ? ` The landlord kept your ${cash(dep)} deposit.` : ''}`, 'heat');
  }

  function buyUpgrade(s, id) {
    const u = UPGRADES[id], lvl = s.up[id];
    if (!u) return false;
    if (lvl >= upgradeCap(s, id)) return false;
    const c = u.cost(lvl);
    if (funds(s) < c) return false;
    spend(s, c); s.up[id]++; say(s, `Upgraded ${u.name} to level ${s.up[id]}.`, 'system'); return true;
  }

  // Every MARKET_MS of real time: prices and demand move, and maybe a story event.
  function marketUpdate(s, quiet) {
    for (const k in INGREDIENTS) s.prices[k] = INGREDIENTS[k].fixed ? INGREDIENTS[k].base : Math.max(2, Math.round(INGREDIENTS[k].base * rnd(0.6, 1.6)));
    for (const k in s.demand) s.demand[k] = Math.min(1.8, Math.max(0.5, s.demand[k] + rnd(-0.1, 0.18)));
    if (s.plug && Math.random() < 1 / 36) for (const k in PLUG) s.plug.prices[k] = c2(PLUG[k].cost * rnd(0.85, 1.2)); // the plug's prices move every few hours
    marketEvent(s);
    if (!quiet && Math.random() < 0.25) { // a story event that makes sense right now (a cop only bothers when there's heat on you)
      const ok = EVENTS.filter((e) => !e.can || e.can(s));
      if (ok.length) { const e = ok[Math.floor(Math.random() * ok.length)]; say(s, e.run(s) || e.text, 'news'); }
    }
  }

  // Heat per real hour. Sources: busts, deaths, and a big name on the street (REP over 80).
  // A big name keeps heat at a floor of up to 60 (REP 100); the Lawyer lowers it 5 per level.
  // Below the floor heat creeps up; above it, time and the Lawyer cool it down to the floor.
  // Over 50, police build a case on your place (caseClock): a big name at REP ~97+ needs a Lawyer to stay
  // under it. Lying low triples the cool-down.
  // Lawyers: a monthly retainer, tiered. Each tier cools heat 2/h faster and lowers the big-name floor by 5.
  // Billed every 30 real days from cash on hand; can't pay and they drop you (no debt).
  const LAWYERS = [null,
    { name: 'Strip-mall lawyer', desc: 'Takes your calls. Sometimes.', month: 500 },
    { name: 'Defense attorney', desc: 'Knows the judges by name.', month: 1500 },
    { name: 'Criminal defense firm', desc: 'A whole team on your file.', month: 3500 },
    { name: 'Ex-prosecutor', desc: 'Knows how the other side builds a case.', month: 7500 },
    { name: 'Top-firm partner', desc: 'Cops think twice before they knock.', month: 15000 },
    { name: 'Connected fixer', desc: 'Makes problems go away.', month: 30000 }];
  function lawyerBlock(s, tier) {
    if (!(tier >= 0 && tier < LAWYERS.length)) return 'No such lawyer';
    if (tier === (s.up.lawyer || 0)) return tier ? 'Your lawyer' : 'No lawyer';
    if (tier && funds(s) < LAWYERS[tier].month) return 'Need ' + cash(LAWYERS[tier].month);
    return '';
  }
  // Hire (or switch to) a tier: the first month is paid now. Tier 0 drops your lawyer (no refund).
  function hireLawyer(s, tier) {
    if (lawyerBlock(s, tier)) return false;
    const was = s.up.lawyer || 0;
    s.up.lawyer = tier;
    if (!tier) { s.lawyerDue = 0; say(s, `You let your ${LAWYERS[was].name.toLowerCase()} go.`, 'heat'); return true; }
    const L = LAWYERS[tier]; spend(s, L.month); s.stats.bills = c2((s.stats.bills || 0) + L.month); s.lawyerDue = MONTH_MS;
    say(s, `${was ? 'Switched to' : 'Hired'} a ${L.name.toLowerCase()}: ${cash(L.month)} a month, first month paid. Heat cools faster.`, 'heat');
    return true;
  }
  function lawyerClock(s, ms) {
    if (!(s.up.lawyer > 0)) return;
    s.lawyerDue = (s.lawyerDue || MONTH_MS) - ms;
    if (s.lawyerDue > 0) return;
    const L = LAWYERS[s.up.lawyer];
    if (funds(s) >= L.month) { payFrom(s, L.month); s.stats.bills = c2((s.stats.bills || 0) + L.month); s.lawyerDue += MONTH_MS; say(s, `Paid your ${L.name.toLowerCase()}: ${cash(L.month)}.`, 'heat'); return; }
    s.up.lawyer = 0; s.lawyerDue = 0;
    say(s, `Your ${L.name.toLowerCase()} dropped you: you couldn't cover the ${cash(L.month)} retainer.${stashHint(s)}`, 'heat');
  }
  // ---- Your phone ----
  // The burner's plan: billed every 30 real days. Unpaid, the line is dead: nobody new texts and orders wait, until
  // there's money for it. A new number (once a month) halves the police case on you in this city, but clients who
  // hardly know you lose touch.
  const PHONE = { month: 30, change: 45, gap: 30 * 24 * HOUR, keep: 3 };
  function phoneClock(s, ms) {
    const P = s.phone; if (!P.off) P.due -= ms;
    if (P.due > 0) return;
    if (funds(s) >= PHONE.month) { payFrom(s, PHONE.month); s.stats.bills = c2((s.stats.bills || 0) + PHONE.month); P.due = (P.off ? 0 : P.due) + MONTH_MS; say(s, `Paid your phone plan: ${cash(PHONE.month)}.${P.off ? ' Your line is back on.' : ''}`, 'base'); P.off = false; return; }
    if (!P.off) { P.off = true; P.due = 0; say(s, `Your phone got cut off: you couldn't cover the ${cash(PHONE.month)} plan. Nobody can text you until it's paid.${stashHint(s)}`, 'base'); }
  }
  const lostByNumber = (s) => s.clients.filter((c) => (c.bought || 0) < PHONE.keep && !(c.want > 0) && !enRoute(s, c));
  function newNumberBlock(s) {
    if (s.phone.off) return 'Phone is off';
    if (s.phone.newAt && s.now - s.phone.newAt < PHONE.gap) return `Again in ${Math.ceil((PHONE.gap - (s.now - s.phone.newAt)) / (24 * HOUR))}d`;
    return funds(s) < PHONE.change ? 'Need ' + cash(PHONE.change) : '';
  }
  function newNumber(s) {
    if (newNumberBlock(s)) return false;
    const gone = lostByNumber(s); spend(s, PHONE.change); s.phone.newAt = s.now;
    s.clients = s.clients.filter((c) => !gone.includes(c)); s.case = (s.case || 0) / 2;
    say(s, `You got a new number.${gone.length ? ` ${cnt(gone.length, 'client')} who barely knew you lost touch.` : ''} Half of what the police had on you was tied to the old one.`, 'heat'); return true;
  }
  function heatFloor(s) { return s.rep > 80 ? Math.max(0, Math.min(60, (s.rep - 80) * 3) - 5 * s.up.lawyer) : 0; }
  function heatClock(s, ms) {
    const floor = heatFloor(s), h = ms / HOUR;
    if (s.heat < floor) s.heat = Math.min(floor, s.heat + (s.rep - 80) * 0.6 * h);
    else s.heat = Math.max(floor, s.heat - (3 + 2 * s.up.lawyer) * h * (s.low ? 3 : 1));
    s.heat = Math.min(100, s.heat);
  }

  // Everything that runs on the real clock except market updates.
  function advance(s, ms, offline) {
    refreshListings(s); // fixed buildings: the ones you don't have
    s.now = (s.now || Date.now()) + ms;
    for (const r in PLUG) if (!(s.prod[r] > 0) && ((s.brand && s.brand[r]) || (s.kind && s.kind[r]) || ((s.shelf || {})[r] || []).length)) cleanPool(s, r); // sold out: the next kind, or a fresh start
    rentClock(s, ms); lawyerClock(s, ms); phoneClock(s, ms); packClock(s); carClock(s, ms); jailClock(s, ms);
    packKit(s); crewCheck(s); setOffNow.clear(); findUrgent(s);
    for (const P of (s.others || []).slice()) withPlace(s, P, () => { rentClock(s, ms); crewClock(s, ms, false); growPots(s, ms, offline, true); labClock(s, ms, true); });
    settleEvictions(s);
    plugClock(s, ms); chemClock(s, ms);
    marketClock(s, ms);
    unlockClock(s); restockClock(s); if (!(s.plug.introAt > (s.now || 0))) tierClock(s);
    for (const r in PLUG) if (s.prod[r] % 1) s.prod[r] = Math.floor(s.prod[r] + 1e-6); // pills and tabs come whole
    heatClock(s, ms);
    caseClock(s, ms, offline);
    clientClock(s, ms); turfClock(s, ms);
    if (s.task) { s.task.remaining -= ms; if (s.task.remaining <= 0) { const t = s.task; s.task = null; finishTask(s, t); } }
    crewClock(s, ms, true); awayRuns(s, ms); growerMoves(s); shiftsOver(s);
    growPots(s, ms, offline); labClock(s, ms, false);
  }

  function tick(s, ms) {
    s.marketClock += ms;
    while (s.marketClock >= MARKET_MS) { s.marketClock -= MARKET_MS; marketUpdate(s); }
    advance(s, ms, false);
  }

  // "While you were away": what happened, and what's waiting for you now.
  function awaySummary(s, gap, was, got) {
    const flew = s.cityId !== was.city; // you landed somewhere else meanwhile: that city's cash and clients aren't a change
    const L = [], n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`, has = (re) => got.filter((e) => re.test(e.msg));
    const sales = (s.stats.sales || 0) - was.sales, earned = c2(s.stats.earned - was.earned);
    if (sales > 0) L.push(['💵', `Sold ${n(sales, 'order')} for ${cash(earned)}`]);
    const job = has(/^Worked a shift/).length; if (job) L.push(['🧾', `Day job: ${n(job, 'shift')} done, +${cash(job * ACTIONS.shift.pay)}`]);
    const bills = c2((s.stats.bills || 0) - was.bills); if (bills > 0) L.push(['🏠', `Paid ${cash(bills)} in rent and bills`]);
    for (const e of has(/dropped off/)) L.push(['📦', e.msg]);
    for (const e of has(/fronted|wants the|cut you off/)) L.push(['🤝', e.msg]);
    if (flew) L.push(['🏠', `Landed in ${city(s).name}`]);
    const fresh = flew ? 0 : s.clients.filter((c) => !was.clients.has(c.name)).length; if (fresh) L.push(['📱', `${n(fresh, 'new client')} reached out`]);
    const lost = has(/found another dealer|stopped hitting you up/).length; if (lost) L.push(['👋', `Lost ${n(lost, 'client')}`]);
    const waiting = s.clients.filter((c) => c.want > 0 && !enRoute(s, c)).length, fresh2 = s.clients.filter((c) => c.want > 0 && c.unseen && !enRoute(s, c)).length;
    if (waiting) L.push(['💬', `${n(waiting, 'text')} waiting on an answer${fresh2 ? ` (${fresh2 === waiting ? '' : `${fresh2} new, `}the clock starts now)` : ''}`]);
    // Over all your places in this city; says where unless it's only where you are.
    const T = inTown(s), over = (f) => { const at = T.map((P) => [P, f(P)]).filter(([, k]) => k > 0), k = at.reduce((a, [, x]) => a + x, 0); return [k, at.length === 1 && at[0][0] !== s ? ` at the ${placeLow(at[0][0])}` : at.length > 1 ? ` at ${at.length} places` : '']; };
    const [ready, rAt] = over((P) => P.pots.filter((p) => plantStage(p) === 'ready').length); if (ready) L.push(['🌿', `${n(ready, 'plant')} ready to harvest${rAt}`]);
    const [dryPots, wAt] = over((P) => P.pots.filter((p) => p.state === 'growing' && p.growth < 1 && p.water <= 0 && p.growth > 0).length); if (dryPots) L.push(['💧', `${n(dryPots, 'pot')} dried out and stopped growing${wAt}`]);
    const [dried, tAt] = over((P) => P.drying.filter((d) => d.remaining <= 0).length); if (dried) L.push(['✂️', `${dried === 1 ? 'A batch is' : dried + ' batches are'} done drying${tAt}, ready to trim`]);
    for (const e of got.filter((x) => x.cat === 'crew' || x.cat === 'heat')) L.push([e.cat === 'heat' ? '🚨' : '👥', e.msg]);
    const net = flew ? null : c2(s.cash - was.cash);
    return { gap, net, lines: L.slice(0, 14) };
  }
  function catchUp(s, now) {
    const gap = Math.min(MAX_OFFLINE_MS, Math.max(0, now - s.lastSeen));
    if (gap > 5000) {
      // Offline progress: chores and cooks finish, plants grow while they have water, clients keep
      // their own clocks, prices move. No raids, story events or plant deaths while away.
      s.now = s.lastSeen;
      const was = { city: s.cityId, cash: s.cash, earned: s.stats.earned, sales: s.stats.sales || 0, bills: s.stats.bills || 0, clients: new Set(s.clients.map((c) => c.name)) };
      s._away = [];
      // In 1-minute steps so your crew keeps working while you're away.
      for (let left = gap; left > 0; left -= MIN) advance(s, Math.min(MIN, left), true);
      s.marketClock += gap;
      let n = 0;
      while (s.marketClock >= MARKET_MS) { s.marketClock -= MARKET_MS; if (n++ < 50) marketUpdate(s, true); }
      const got = s._away; delete s._away;
      if (gap >= 15 * MIN) s.away = awaySummary(s, gap, was, got);
      say(s, `Welcome back. You were away ${dur(gap)}.`, 'system');
    }
    for (const C of [s, ...Object.values(s.cities || {})]) for (const c of C.clients || []) delete c.unseen; // you're here: their patience starts
    s.lastSeen = now; s.now = now;
  }

  const api = { districtName2, MAP, FILL, GANGS, cityMap, cityBlocks, territory, spotHood, lidHood, seeded, isPow, brandKey, baseOf, kindKey, rkOf, kinds, total, lotOf, kindName, withKind, kindFor, haveFor, mostOf, pickKind, setKeep, clientPrice, REFILL, leftOf, refillCost, refillBlock, refill, PACK, packsFor, packsFree, PHONE, phoneClock, lostByNumber, newNumberBlock, newNumber, moveIn, CLOSING, buyTotal, moveOutBlock, moveOutPlan, moveOut, payWith, payOptions, setPay, crewIn, crewCities, allCrew, allJail, withCity, enRoute, JAIL, bailFor, bailBlock, bailOut, leaveInJail, shiftAllCost, canBookAll, bookAll, VIBES, vibeOf, orderCap, orderUp, growHabit, TURF, turfShare, turfPool, turfRoom, turfHave, turfFree, rivalAt, serviceOf, rivalWord, LAB, CHEM, labOk, labXp, labScale, labOut, labGear, labNeeds, stageUse, stageBlock, labBlock, startLab, labNext, collectLab, dumpLab, powN, addPow, chemCap, chemLeft, chemUnit, chemHas, chemItems, chemOrder, TIERS, STOCK, stockCap, stockLeft, takeIntro, supTier, runnerCut, setClosed, RUN, runStops, runCands, runMs, runBlock, startRun, sendRunner, sendBlock, freeRunners, stopsOf, unread, markRead, markAllRead, unreadCount, THANKS, RIDES, FOOT, VEHICLES, GAS, CITY_MPH, carMonth, carResale, carOk, carFor, tripMiles, gasCost, tripPlan, setOff, buyCarBlock, buyCar, assignCar, sellCar, carClock, ride, BANK, depositRisk, deposited, STOCK_KEYS, withStock, cityStock, funds, payFrom, deposit, withdraw, CARRY, carryCap, seizeChance, findChance, CITIES, CITY_KEYS, city, cityOpen, districtName, miles, travelMs, ticket, enterCity, travelBlock, travel, tripMs, enRoute, deliverBlock, deliver, TAX_YEAR, propertyTax, WATER_DAY, waterPerDay, placePrice, buyBlock, buyListing, buyPlaceBlock, buyPlace, LAWYERS, lawyerBlock, hireLawyer, lawyerClock, packPlace, withPlace, allPlaces, placeCount, placeName, goBlock, goPlace, settleEvictions, PLACE_JOBS, awake, morning, textIn, HOURS, FILLERS, PRESS, PILL_LOOK, addStock, PILL_G, powG, bowlG, pillsIn, pressPlan, riskWord, crushBlock, crush, pourBlock, pour, mixBlock, stir, dumpBowl, pressBlock, startPress, recipeParts, measureBlock, measure, proven, sickness, fillerName, pro, sexFor, cancelTask, shiftPaySoFar, STASH_L, stashL, stashCap, stashUsed, stashRoom, canStash, stashPut, stashTake, stashFit, SEEDS, MARKET, plugHas, unlockAt, unlockClock, grade, goods, streetMult, plugMkt, plugMaxFor, marketEvent, marketClock, plugClock, PLUG_REL, plugTrust, plugMood, plugMult, plugUnit, canFront, frontMax, takeFront, payPlug, nextText, awaySummary, upcoming, shiftCost, canBook, bookShift, SLANG, newPlug, plugAsk, setMenu, selling, decline, offer, canOffer, offerAmount, walkInMs, buzzMult, who, saveContact, phoneNumber, PLUG, PACKS, PLUG_MS, itemOf, amount, bulkUnits, plugCost, plugOrder, openItems, rentClock, evict, MONTH_MS, EVICT_MS, powerPerDay, heatFloor, openTiers, fullOnly, tierWeights, NEARBY, ordersPerDay, sellTool, sellPot, canSellPot, sellToolBlock, cityTool, townHas, jarShare, cityTodo, growerNeeds, raid, bust, BUST, CASE, caseClock, caseLevel, lieLow, copChance, cutOff, clientName, refreshListings, cityListings, moveBlock, moveTo, baseRaid, has, units, covered, coverage, toolMax, tentsMax, yieldAt, growAt, FLOWER_AT, TOOL_CATS, cash, BASES, base, rentPerHour, toolFits, crewMax, upgradeCap, CREW, maxPots, actionMs, canHire, hire, fire, allTasks, grams, bulk, orderPrice, GROW, TOOLS, ACTIONS, CLIENTS, addClient, sellToClient, migrate, buyPot, buyTool, plantStage, taskBlock, startTask, VERSION, MIN, HOUR, MARKET_MS, dur, INGREDIENTS, RECIPES, DISTRICTS, UPGRADES, EVENTS, districtOpen, newState, buy, byGram,
    sell, bustChance, productPrice, buyUpgrade, tick, catchUp };
  if (typeof module !== 'undefined') module.exports = api; else root.Game = api;
})(typeof window !== 'undefined' ? window : globalThis);
