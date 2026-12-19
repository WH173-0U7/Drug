// Game logic (no DOM here, so it can be tested in Node).
(function (root) {
  const VERSION = 9; // older saves are migrated, not wiped (see migrate)
  // Everything runs on the real clock (no in-game days).
  const MIN = 60000, HOUR = 60 * MIN;
  const MARKET_MS = 10 * MIN;            // prices, demand and story events refresh this often
  const MAX_OFFLINE_MS = 7 * 24 * HOUR;  // time away that still counts

  // Real drug names for flavor, but production is abstract: generic inputs, no real chemistry.
  const INGREDIENTS = {
    crop:       { name: 'Raw Crop',     base: 8 },
    supplies:   { name: 'Lab Supplies', base: 14 },
    precursors: { name: 'Precursors',   base: 25 },
    // Grow supplies: real retail prices, fixed (store prices don't swing).
    seeds:      { name: 'Seed',             base: 12, grow: true, fixed: true }, // ~$10-15 per seed
    soil:       { name: 'Potting soil bag', base: 18, grow: true, fixed: true }, // 50 L bag, fills 2 pots
  };

  // Grow room (weed). Hands-on actions take real time and you can only do one at a time.
  // Short chores use roughly real durations; the long biology (growing, drying) is compressed.
  const GROW = {
    potCost: 12, maxPots: 6, // 5-gallon fabric pot
    soilPerPot: 0.5,         // bags of soil to fill one pot
    yieldG: 100,      // grams of dried bud from a healthy indoor potted plant (real range ~50-150 g)
    wetRatio: 4,      // fresh-cut weight is ~4x dry: buds lose ~75% of their weight drying
    growMs: 60 * 60000,   // seed to harvest while watered: 1 hour (real life: months)
    waterMs: 20 * 60000,  // a full watering lasts 20 minutes (about 3 waterings per plant)
    witherMs: 20 * 60000, // a dry plant goes from full health to dead in 20 minutes
    dryMs: 15 * 60000,    // drying harvested buds: 15 minutes (real life: 1-2 weeks)
  };
  // Gear: one-time buys at real retail prices. The first two are required; the rest boost production.
  const TOOLS = {
    can:      { name: 'Watering Can',      cost: 15,  desc: 'Needed to water' },
    scissors: { name: 'Trimming Scissors', cost: 15,  desc: 'Needed to harvest and trim' },
    fan:      { name: 'Clip Fan',          cost: 25,  desc: 'Airflow: dry plants wither half as fast' },
    tent:     { name: 'Grow Tent',         cost: 120, desc: 'Room for 4 more pots' },
    light:    { name: 'LED Grow Light',    cost: 150, desc: 'Plants grow 25% faster' },
    dehum:    { name: 'Dehumidifier',      cost: 180, desc: 'Buds dry 40% faster' },
    trimmer:  { name: 'Trimming Machine',  cost: 250, desc: 'Trimming is 3x faster' },
  };

  // Crew: only trusted clients (bought from you a few times) can be hired. It's an illegal business.
  const CREW = {
    max: 3, trustBuys: 3,
    roles: {
      grower: { name: 'Grower', wagePerHour: 15, desc: 'Does grow chores on their own' },
      runner: { name: 'Runner', cut: 0.15, deliverMs: 15 * 60000, desc: 'Delivers to waiting clients' },
    },
  };
  const ACTIONS = {
    fill:    { name: 'Fill pot with soil', ms: 45000 },
    plant:   { name: 'Plant seed',         ms: 15000 },
    water:   { name: 'Water',              ms: 30000 },
    harvest: { name: 'Harvest',            ms: 60000 },
    trim:    { name: 'Trim & bag',         ms: 90000 },
    clear:   { name: 'Clear dead plant',   ms: 10000 },
    scout:   { name: 'Find a client',      ms: 5 * 60000 },
    deliver: { name: 'Delivering',         ms: 15 * 60000 },
  };

  // Clients: you can only sell to people you know. Each buys a set amount, then comes back later.
  const CLIENTS = {
    max: 10,
    order: { docks: [1, 2, 3.5], downtown: [3.5, 7], uptown: [3.5, 7, 14], darkweb: [14, 28, 56] }, // grams per visit (3.5 = eighth, 28 = ounce)
    returnMs: [2 * 3600000, 6 * 3600000], // after buying, they text again 2 to 6 real hours later
    patienceMs: 3 * 3600000,  // how long a request waits for you before they give up
    maxMisses: 3,             // ignore this many requests in a row and they find another dealer
    walkInMs: 90 * 60000,     // a new client finds you about this often (sooner with high REP)
    referral: 0.15,           // chance a happy (good weed) client brings a friend
    names: ['Mikey', 'Jen', 'Big Lou', 'Tasha', 'Rico', 'Dee', 'Skater Kyle', 'Nurse Pam', 'Frat Brad', 'Old Sal', 'DJ Nova', 'Marco',
      'Lena', 'Tony Two', 'Chef Ray', 'Priya', 'Gus', 'Bea', 'Coach T', 'Moose', 'Ivy', 'Dante', 'Rosa', 'Teddy'],
  };

  const RECIPES = {
    weed:    { name: 'Weed',    grown: true, noCut: true, grams: true,             base: 10,  unlock: 0 }, // $/gram; nobody cuts weed
    // locked: true = not in the game yet (we're focusing on weed). Flip it to bring a drug back.
    cocaine: { name: 'Cocaine', needs: { crop: 3, precursors: 1 },     time: 14000, base: 140, unlock: 500, locked: true },
    meth:    { name: 'Meth',    needs: { supplies: 2, precursors: 2 }, time: 22000, base: 300, unlock: 3000, locked: true },
  };

  // Cutting agents: arbitrary game balance. danger = chance weight of an "incident" per sale.
  const AGENTS = {
    babypowder: { name: 'Baby Powder',  cost: 3, danger: 0.00, blurb: 'Cheap and harmless filler' },
    bakingsoda: { name: 'Baking Soda',  cost: 4, danger: 0.02, blurb: 'Common household filler' },
    creatine:   { name: 'Creatine',     cost: 9, danger: 0.01, blurb: 'Pricier, customers rarely notice' },
    sketchy:    { name: 'Sketchy Filler', cost: 1, danger: 0.35, blurb: 'Dirt cheap. Dangerous. Bad idea.' },
  };

  const DISTRICTS = {
    docks:    { name: 'The Docks',        demand: 1.0, risk: 0.04, unlock: 0 },
    downtown: { name: 'Downtown',         demand: 1.4, risk: 0.10, unlock: 0 },
    uptown:   { name: 'Uptown Club',      demand: 2.0, risk: 0.18, unlock: 0 },
    darkweb:  { name: 'Dark Web Market',  demand: 1.7, risk: 0.07, unlock: 5000 },
  };

  // Story events loosely inspired by real cases. Each returns a log line.
  const EVENTS = [
    { id: 'informant', text: 'Word is an informant is talking to the cops. Your next sale is twice as risky.',
      run: (s) => { s.tipped = true; } },
    { id: 'rival', text: 'A rival crew hits your stash, like cartel turf wars. You lose some product.',
      run: (s) => { for (const r in s.prod) s.prod[r] = g1(s.prod[r] * 0.7); } },
    { id: 'seizure', text: 'Supplies get seized at the border. You lose some ingredients.',
      run: (s) => { for (const k in s.ing) s.ing[k] = Math.floor(s.ing[k] * 0.6); } },
    { id: 'boom', text: 'A celebrity scandal puts your product in demand. Prices jump.',
      run: (s) => { for (const k in s.demand) s.demand[k] = Math.min(1.8, s.demand[k] + 0.3); } },
    { id: 'shutdown', text: 'A major marketplace gets shut down by the feds. Buyers flood to you.',
      run: (s) => { s.cash += 150; } },
    { id: 'bribe', text: 'A cop offers to look away, for a price. You pay $100 and heat cools.',
      run: (s) => { if (s.cash >= 100) { s.cash -= 100; s.heat = Math.max(0, s.heat - 20); } } },
  ];

  const UPGRADES = {
    speed:  { cook: true, name: 'Faster Gear',   desc: 'Cooking finishes 15% faster', cost: (l) => Math.round(150 * Math.pow(1.8, l)), max: 8 },
    batch:  { cook: true, name: 'Bigger Batches', desc: '+2 units per cook',         cost: (l) => Math.round(200 * Math.pow(2.0, l)), max: 8 },
    lawyer: { name: 'Lawyer',         desc: 'Heat cools off faster',      cost: (l) => Math.round(300 * Math.pow(2.2, l)), max: 6 },
    stash:  { name: 'Hidden Stash',   desc: 'Raids take less stock',      cost: (l) => Math.round(250 * Math.pow(2.0, l)), max: 5 },
    drip:   { name: 'Drip Irrigation', desc: 'Plants stay watered 50% longer', cost: (l) => Math.round(180 * Math.pow(2.2, l)), max: 4 },
  };

  function newState() {
    return {
      v: VERSION, cash: 200, heat: 0, marketClock: 0, lastSeen: Date.now(),
      walkIn: 30 * MIN, // until the next client finds you on their own
      ing: { crop: 0, supplies: 0, precursors: 0, seeds: 0, soil: 0 },
      prod: { weed: 0, cocaine: 0, meth: 0 },
      purity: { weed: 1, cocaine: 1, meth: 1 },
      taint: { weed: 0, cocaine: 0, meth: 0 },
      agents: { babypowder: 0, bakingsoda: 0, creatine: 0, sketchy: 0 },
      rep: 50,
      prices: { crop: 8, supplies: 14, precursors: 25, seeds: 12, soil: 18 },
      demand: { weed: 1, cocaine: 1, meth: 1 },
      job: null, // { recipe, remaining }
      up: { speed: 0, batch: 0, lawyer: 0, stash: 0, drip: 0 },
      pots: [], tools: { can: false, scissors: false, fan: false, tent: false, light: false, dehum: false, trimmer: false },
      workers: [], // [{ name, d, role, task }]
      task: null,   // { kind, pot, remaining, total }: what you're doing with your hands
      drying: [],   // [{ wet, remaining }]: wet = fresh-cut grams
      clients: [],  // [{ name, d, qty, want, wait, missed }]: want = ms left on their request (0 = no request), wait = ms until they text again
      log: ['You rent a cramped back room. Every empire starts somewhere.'],
      stats: { earned: 0, raids: 0 },
    };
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
      if (s.job && !unlocked(s, s.job.recipe)) s.job = null; // cooking is locked for now
      s.v = 5;
    }
    if (s.v === 5) { // real clock replaces in-game days; clients get request timers
      delete s.day; delete s.dayClock; s.marketClock = 0; s.walkIn = 30 * MIN;
      s.clients = s.clients.map((c) => ({ name: c.name, d: c.d, qty: c.qty, want: c.wait > 0 ? 0 : CLIENTS.patienceMs, wait: c.wait > 0 ? 30 * MIN : 0, missed: 0 }));
      s.v = 6;
    }
    if (s.v === 6) { // weed moves from abstract units to grams (1 old unit ~ an eighth)
      s.prod.weed = g1(s.prod.weed * 3.5);
      s.drying = s.drying.map((d) => ({ wet: g1((d.units || 0) * 3.5 * GROW.wetRatio), remaining: d.remaining }));
      s.clients.forEach((c) => { const o = CLIENTS.order[c.d]; c.qty = o[Math.floor(Math.random() * o.length)]; });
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
    return s;
  }

  const g1 = (x) => Math.round(x * 10) / 10; // grams, to 0.1 g
  // 3.5 g, 350 g, 1.25 kg
  function grams(x) {
    x = g1(x);
    if (x >= 1000) return (Math.round(x / 10) / 100) + ' kg';
    return x + ' g';
  }
  // Street pricing: bigger bags cost less per gram (eighth ~$35, quarter ~$60, half ~$110, ounce ~$200 at $10/g).
  function bulk(g) { return g <= 3.5 ? 1 : g <= 7 ? 0.86 : g <= 14 ? 0.79 : g <= 28 ? 0.71 : 0.66; }

  // 45s, 12m 05s, 2h 05m 30s
  function dur(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    const two = (n) => String(n).padStart(2, '0');
    if (h) return `${h}h ${two(m)}m ${two(sec)}s`;
    if (m) return `${m}m ${two(sec)}s`;
    return sec + 's';
  }

  function say(s, msg) { s.log.unshift(msg); if (s.log.length > 30) s.log.pop(); }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function batchSize(s) { return 4 + 2 * s.up.batch; }
  function jobTime(s, r) { return RECIPES[r].time * Math.pow(0.85, s.up.speed); }
  function unlocked(s, r) { return !RECIPES[r].locked && s.stats.earned >= RECIPES[r].unlock; }
  function districtOpen(s, d) { return s.stats.earned >= DISTRICTS[d].unlock; }

  function buy(s, id, qty) {
    const cost = s.prices[id] * qty;
    if (cost > s.cash) return false;
    s.cash -= cost; s.ing[id] += qty; return true;
  }

  function buyAgent(s, id, qty) {
    const cost = AGENTS[id].cost * qty;
    if (cost > s.cash) return false;
    s.cash -= cost; s.agents[id] += qty; return true;
  }

  // Add `qty` units of filler to existing product: more units, lower purity.
  function cut(s, r, id, qty) {
    if (RECIPES[r].noCut) return 0;
    qty = Math.min(qty, s.prod[r], s.agents[id]);
    if (qty <= 0) return 0;
    const total = s.prod[r] + qty;
    s.purity[r] = (s.prod[r] * s.purity[r]) / total;
    s.taint[r] = (s.prod[r] * s.taint[r] + qty * AGENTS[id].danger) / total;
    s.prod[r] = total; s.agents[id] -= qty;
    return qty;
  }

  function canBrew(s, r) {
    if (s.job || !unlocked(s, r) || RECIPES[r].grown) return false;
    const need = RECIPES[r].needs;
    return Object.keys(need).every((k) => s.ing[k] >= need[k]);
  }

  function brew(s, r) {
    if (!canBrew(s, r)) return false;
    const need = RECIPES[r].needs;
    for (const k in need) s.ing[k] -= need[k];
    s.job = { recipe: r, remaining: jobTime(s, r) };
    return true;
  }

  // ---- Grow room ----
  function maxPots(s) { return GROW.maxPots + (s.tools.tent ? 4 : 0); }
  function actionMs(s, kind) { return kind === 'trim' && s.tools.trimmer ? ACTIONS.trim.ms / 3 : kind === 'deliver' ? CREW.roles.runner.deliverMs : ACTIONS[kind].ms; }

  function buyPot(s) {
    if (s.pots.length >= maxPots(s) || s.cash < GROW.potCost) return false;
    s.cash -= GROW.potCost; s.pots.push({ state: 'empty', growth: 0, water: 0, health: 1 }); return true;
  }

  function buyTool(s, id) {
    if (s.tools[id] || s.cash < TOOLS[id].cost) return false;
    s.cash -= TOOLS[id].cost; s.tools[id] = true; return true;
  }

  function plantStage(p) {
    if (p.state !== 'growing') return p.state;
    if (p.growth >= 1) return 'ready';
    return p.growth < 0.25 ? 'seedling' : p.growth < 0.6 ? 'vegetative' : 'flowering';
  }

  // Why an action can't be done right now ('' means it can).
  // Every chore in progress: yours and your crew's.
  function allTasks(s) { return [s.task, ...s.workers.map((w) => w.task)].filter(Boolean); }
  const POT_JOBS = ['fill', 'plant', 'water', 'harvest', 'clear'];

  // Why a chore can't be done right now ('' means it can). worker = a crew member doing it instead of you.
  function taskBlock(s, kind, i, worker) {
    if (!worker && s.task) return 'Busy';
    if (POT_JOBS.includes(kind) && allTasks(s).some((t) => t.pot === i && POT_JOBS.includes(t.kind))) return 'Taken';
    if (kind === 'trim' && s.drying.filter((d) => d.remaining <= 0).length <= allTasks(s).filter((t) => t.kind === 'trim').length) return !s.tools.scissors ? 'Need scissors' : 'Nothing dry';
    const p = s.pots[i];
    switch (kind) {
      case 'fill': return p.state !== 'empty' ? 'Not empty' : s.ing.soil < GROW.soilPerPot - 1e-9 ? 'Need soil' : '';
      case 'plant': return p.state !== 'soil' ? 'No soil' : s.ing.seeds < 1 ? 'Need seeds' : '';
      case 'water': return p.state !== 'growing' || p.growth >= 1 ? 'Nothing to water' : !s.tools.can ? 'Need can' : p.water > 0.9 ? 'Not thirsty' : '';
      case 'harvest': return plantStage(p) !== 'ready' ? 'Not ready' : !s.tools.scissors ? 'Need scissors' : '';
      case 'clear': return p.state !== 'dead' ? 'Nothing to clear' : '';
      case 'scout': return !districtOpen(s, i) ? 'Locked' : s.clients.length >= CLIENTS.max ? 'Too many clients' : '';
      case 'trim': return !s.tools.scissors ? 'Need scissors' : !s.drying.some((d) => d.remaining <= 0) ? 'Nothing dry' : '';
    }
    return 'Unknown';
  }

  function startTask(s, kind, i, worker) {
    if (taskBlock(s, kind, i, worker)) return false;
    if (kind === 'fill') s.ing.soil = Math.max(0, Math.round((s.ing.soil - GROW.soilPerPot) * 100) / 100);
    if (kind === 'plant') s.ing.seeds--;
    const ms = actionMs(s, kind), t = { kind, pot: i, remaining: ms, total: ms };
    if (worker) worker.task = t; else s.task = t;
    return true;
  }

  function finishTask(s, t) {
    const { kind, pot } = t, p = s.pots[pot];
    if (kind === 'scout') { addClient(s, pot); return; }
    if (kind === 'fill') p.state = 'soil';
    else if (kind === 'plant') Object.assign(p, { state: 'growing', growth: 0, water: 0, health: 1 });
    else if (kind === 'water') { if (p.state === 'growing') p.water = 1; }
    else if (kind === 'harvest') {
      const wet = g1(GROW.yieldG * GROW.wetRatio * (0.4 + 0.6 * p.health));
      s.drying.push({ wet, remaining: GROW.dryMs });
      Object.assign(p, { state: 'empty', growth: 0, water: 0, health: 1 });
      say(s, `Harvested ${grams(wet)} wet. Hung up to dry (about ${grams(wet / GROW.wetRatio)} once dry).`);
    } else if (kind === 'clear') Object.assign(p, { state: 'empty', growth: 0, water: 0, health: 1 });
    else if (kind === 'trim') {
      const k = s.drying.findIndex((d) => d.remaining <= 0);
      if (k < 0) return;
      const n = g1(s.drying.splice(k, 1)[0].wet / GROW.wetRatio), tot = s.prod.weed + n;
      s.purity.weed = (s.prod.weed * s.purity.weed + n) / tot;
      s.taint.weed = (s.prod.weed * s.taint.weed) / tot;
      s.prod.weed = g1(tot);
      say(s, `Trimmed and bagged ${grams(n)} of weed.`);
    }
  }

  function addClient(s, d) {
    if (s.clients.length >= CLIENTS.max) return null;
    const used = new Set([...s.clients, ...s.workers].map((c) => c.name));
    const free = CLIENTS.names.filter((n) => !used.has(n));
    const name = free[Math.floor(Math.random() * free.length)] || 'Someone';
    const o = CLIENTS.order[d];
    const c = { name, d, qty: o[Math.floor(Math.random() * o.length)], want: CLIENTS.patienceMs, wait: 0, missed: 0, bought: 0 };
    s.clients.push(c);
    say(s, `New client: ${name} (${DISTRICTS[d].name}) wants ${grams(c.qty)}.`);
    return c;
  }

  // Run each client's own real-time clock: quiet -> texts you -> waits -> buys or gives up.
  function clientClock(s, ms) {
    for (const c of s.clients.slice()) {
      let left = ms;
      while (left > 0) {
        if (c.want > 0) {
          if (c.want > left) { c.want -= left; break; }
          left -= c.want; c.want = 0; c.missed++;
          c.wait = rnd(CLIENTS.returnMs[0], CLIENTS.returnMs[1]);
          if (c.missed >= CLIENTS.maxMisses) {
            s.clients.splice(s.clients.indexOf(c), 1);
            say(s, `${c.name} got tired of waiting and found another dealer.`); break;
          }
          say(s, `${c.name} gave up waiting.`);
        } else {
          if (c.wait > left) { c.wait -= left; break; }
          left -= c.wait; c.wait = 0; c.want = CLIENTS.patienceMs;
          say(s, `${c.name} texted: wants ${grams(c.qty)}.`);
        }
      }
    }
    // New clients find you on their own; a bigger name (REP) brings them faster.
    s.walkIn -= ms;
    while (s.walkIn <= 0) {
      s.walkIn += CLIENTS.walkInMs * (1.5 - s.rep / 100) * rnd(0.7, 1.3);
      const open = Object.keys(DISTRICTS).filter((d) => districtOpen(s, d));
      if (addClient(s, open[Math.floor(Math.random() * open.length)])) say(s, 'Word got around. Someone new reached out.');
    }
  }

  // Sell a client their usual order (or whatever you have). One bust roll per sale.
  function sellToClient(s, k) {
    const c = s.clients[k];
    if (!c || c.want <= 0 || !s.prod.weed) return 0;
    const qty = g1(Math.min(c.qty, s.prod.weed)), good = s.purity.weed >= 0.8;
    const earn = sell(s, 'weed', c.d, qty, bulk(qty));
    c.want = 0; c.missed = 0; c.bought = (c.bought || 0) + 1; c.wait = rnd(CLIENTS.returnMs[0], CLIENTS.returnMs[1]);
    if (good && Math.random() < CLIENTS.referral) addClient(s, c.d) && say(s, `${c.name} liked the stuff and sent a friend your way.`);
    return earn;
  }

  // Plants grow only while watered. Dry plants lose health and can die (not while you're away).
  function growPots(s, ms, offline) {
    const waterMs = GROW.waterMs * Math.pow(1.5, s.up.drip || 0);
    s.pots.forEach((p, i) => {
      if (p.state !== 'growing' || p.growth >= 1) return;
      const wet = Math.min(ms, p.water * waterMs);
      const sprouted = p.growth > 0; // a seed in dry soil just waits; it can't wither yet
      p.water = Math.max(0, p.water - ms / waterMs);
      p.growth = Math.min(1, p.growth + wet * (s.tools.light ? 1.25 : 1) / GROW.growMs);
      const beingWatered = allTasks(s).some((t) => t.kind === 'water' && t.pot === i);
      if (!offline && sprouted && !beingWatered && ms > wet) {
        p.health -= (ms - wet) / GROW.witherMs / (s.tools.fan ? 2 : 1);
        if (p.health <= 0) { p.state = 'dead'; p.health = 0; say(s, 'A plant dried out and died. Keep them watered.'); }
      }
    });
    for (const d of s.drying) d.remaining = Math.max(0, d.remaining - ms * (s.tools.dehum ? 1 / 0.6 : 1));
  }

  // ---- Crew ----
  function canHire(s, k) {
    const c = s.clients[k];
    return !!c && (c.bought || 0) >= CREW.trustBuys && s.workers.length < CREW.max;
  }
  function hire(s, k, role) {
    if (!canHire(s, k) || !CREW.roles[role]) return false;
    const c = s.clients.splice(k, 1)[0];
    s.workers.push({ name: c.name, d: c.d, role, task: null });
    say(s, `${c.name} now works for you as a ${CREW.roles[role].name.toLowerCase()}.`);
    return true;
  }
  function fire(s, k) {
    const w = s.workers[k];
    if (!w) return false;
    s.workers.splice(k, 1); say(s, `You let ${w.name} go.`); return true;
  }

  // A grower picks the most urgent chore nobody is doing yet.
  function growerPick(s, w) {
    const tryAll = (kind, ok) => s.pots.some((p, i) => ok(p) && startTask(s, kind, i, w));
    return tryAll('harvest', (p) => plantStage(p) === 'ready')
      || tryAll('water', (p) => p.state === 'growing' && p.growth < 1 && p.water < 0.35)
      || startTask(s, 'trim', 0, w)
      || tryAll('clear', (p) => p.state === 'dead')
      || tryAll('plant', (p) => p.state === 'soil')
      || tryAll('fill', (p) => p.state === 'empty');
  }

  // A runner takes the client who's been waiting longest (least time left), if you have weed.
  function runnerPick(s, w) {
    if (s.prod.weed <= 0) return false;
    const busy = new Set(s.workers.filter((x) => x.task && x.task.kind === 'deliver').map((x) => x.task.client));
    const c = s.clients.filter((c) => c.want > 0 && !busy.has(c.name)).sort((a, b) => a.want - b.want)[0];
    if (!c) return false;
    const ms = actionMs(s, 'deliver');
    w.task = { kind: 'deliver', client: c.name, remaining: ms, total: ms };
    return true;
  }

  function finishDelivery(s, w) {
    const k = s.clients.findIndex((c) => c.name === w.task.client);
    w.task = null;
    if (k < 0 || s.clients[k].want <= 0) return;
    const raids = s.stats.raids, earn = sellToClient(s, k), cut = Math.round(earn * CREW.roles.runner.cut);
    s.cash -= cut;
    if (s.stats.raids > raids) { s.workers.splice(s.workers.indexOf(w), 1); say(s, `${w.name} got arrested on a delivery.`); }
    else if (earn) say(s, `${w.name} delivered to ${s.clients[k] ? s.clients[k].name : 'a client'}: $${earn - cut} after their cut.`);
  }

  function crewClock(s, ms) {
    for (const w of s.workers.slice()) {
      if (w.role === 'grower') {
        s.cash -= CREW.roles.grower.wagePerHour * ms / HOUR;
        if (s.cash < 0) { s.cash = 0; s.workers.splice(s.workers.indexOf(w), 1); say(s, `${w.name} quit: you couldn't pay them.`); continue; }
      }
      if (w.task) {
        w.task.remaining -= ms;
        if (w.task.remaining <= 0) { if (w.task.kind === 'deliver') finishDelivery(s, w); else { const t = w.task; w.task = null; finishTask(s, t); } }
      }
      if (!w.task && s.workers.includes(w)) (w.role === 'grower' ? growerPick : runnerPick)(s, w);
    }
  }

  // Price per unit (per gram for weed), before bulk discount.
  function productPrice(s, r, d) {
    const quality = 0.4 + 0.6 * s.purity[r];
    const repMult = 0.7 + 0.6 * (s.rep / 100);
    const p = RECIPES[r].base * s.demand[r] * DISTRICTS[d].demand * quality * repMult;
    return RECIPES[r].grams ? Math.round(p * 10) / 10 : Math.round(p);
  }
  // What a client pays for qty grams of weed in district d.
  function orderPrice(s, d, qty) { return Math.round(productPrice(s, 'weed', d) * qty * bulk(qty)); }

  // Busts only ever happen on a sale. Heat raises the odds; an informant tip doubles the next sale's.
  function bustChance(s, d) { return Math.min(1, DISTRICTS[d].risk * (1 + s.heat / 50) * (s.tipped ? 2 : 1)); }

  // qty is grams for weed, units for cooked drugs. mult = bulk discount.
  function sell(s, r, d, qty, mult = 1) {
    qty = Math.min(qty, s.prod[r]);
    if (qty <= 0) return 0;
    const earn = Math.round(productPrice(s, r, d) * qty * mult);
    s.prod[r] = g1(s.prod[r] - qty); s.cash += earn; s.stats.earned += earn;
    // Saturating the market; reputation moves per sale. Pure product earns REP, cut product costs it.
    s.demand[r] = Math.max(0.5, s.demand[r] - (RECIPES[r].grams ? 0.002 : 0.02) * qty);
    s.rep = Math.max(0, Math.min(100, s.rep + (s.purity[r] - 0.6) * 2));
    if (Math.random() < s.taint[r] * Math.min(qty, 5) * 0.15) {
      s.rep = Math.max(0, s.rep - 25); s.heat = Math.min(100, s.heat + 35); s.stats.deaths = (s.stats.deaths || 0) + 1;
      say(s, 'A customer died from bad product. It made the news and the heat is on.');
    }
    const busted = Math.random() < bustChance(s, d);
    s.tipped = false;
    if (busted) raid(s);
    return earn;
  }

  function raid(s) {
    const keep = Math.min(0.8, 0.2 + 0.12 * s.up.stash);
    let lost = 0;
    const lostBy = {};
    for (const r in s.prod) { const l = g1(s.prod[r] * (1 - keep)); s.prod[r] = g1(s.prod[r] - l); lostBy[r] = l; lost += l; }
    const fine = Math.floor(s.cash * 0.15);
    s.cash -= fine; s.heat = Math.min(100, s.heat + 20); s.stats.raids++;
    say(s, `BUSTED! Lost ${lostBy.weed ? grams(lostBy.weed) + ' of weed' : g1(lost) + ' product'}, paid $${fine} in fines, and the heat is on.`);
  }

  function buyUpgrade(s, id) {
    const u = UPGRADES[id], lvl = s.up[id];
    if (lvl >= u.max) return false;
    const c = u.cost(lvl);
    if (s.cash < c) return false;
    s.cash -= c; s.up[id]++; say(s, `Upgraded ${u.name} to level ${s.up[id]}.`); return true;
  }

  // Every MARKET_MS of real time: prices and demand move, and maybe a story event.
  function marketUpdate(s, quiet) {
    for (const k in INGREDIENTS) s.prices[k] = INGREDIENTS[k].fixed ? INGREDIENTS[k].base : Math.max(2, Math.round(INGREDIENTS[k].base * rnd(0.6, 1.6)));
    for (const k in s.demand) s.demand[k] = Math.min(1.8, Math.max(0.5, s.demand[k] + rnd(-0.1, 0.18)));
    if (!quiet && Math.random() < 0.25) { const e = EVENTS[Math.floor(Math.random() * EVENTS.length)]; e.run(s); say(s, e.text); }
  }

  // Heat per real hour. Sources: busts, deaths, and a big name on the street (REP over 60).
  // Time and the Lawyer cool it down.
  function heatClock(s, ms) {
    const perHour = (s.rep > 60 ? (s.rep - 60) * 0.3 : 0) - (6 + 4 * s.up.lawyer);
    s.heat = Math.max(0, Math.min(100, s.heat + perHour * ms / HOUR));
  }

  // Everything that runs on the real clock except market updates.
  function advance(s, ms, offline) {
    heatClock(s, ms);
    clientClock(s, ms);
    if (s.task) { s.task.remaining -= ms; if (s.task.remaining <= 0) { const t = s.task; s.task = null; finishTask(s, t); } }
    crewClock(s, ms);
    growPots(s, ms, offline);
    if (s.job) {
      s.job.remaining -= ms;
      if (s.job.remaining <= 0) {
        const n = batchSize(s), r = s.job.recipe;
        const tot = s.prod[r] + n;
        s.purity[r] = (s.prod[r] * s.purity[r] + n) / tot;
        s.taint[r] = (s.prod[r] * s.taint[r]) / tot;
        s.prod[r] = tot; s.job = null;
        say(s, `Batch done: ${n} ${RECIPES[r].name}.`);
      }
    }
  }

  function tick(s, ms) {
    s.marketClock += ms;
    while (s.marketClock >= MARKET_MS) { s.marketClock -= MARKET_MS; marketUpdate(s); }
    advance(s, ms, false);
  }

  function catchUp(s, now) {
    const gap = Math.min(MAX_OFFLINE_MS, Math.max(0, now - s.lastSeen));
    if (gap > 5000) {
      // Offline progress: chores and cooks finish, plants grow while they have water, clients keep
      // their own clocks, prices move. No raids, story events or plant deaths while away.
      // In 1-minute steps so your crew keeps working while you're away.
      for (let left = gap; left > 0; left -= MIN) advance(s, Math.min(MIN, left), true);
      s.marketClock += gap;
      let n = 0;
      while (s.marketClock >= MARKET_MS) { s.marketClock -= MARKET_MS; if (n++ < 50) marketUpdate(s, true); }
      say(s, `Welcome back. You were away ${dur(gap)}.`);
    }
    s.lastSeen = now;
  }

  const api = { CREW, maxPots, actionMs, canHire, hire, fire, allTasks, grams, bulk, orderPrice, GROW, TOOLS, ACTIONS, CLIENTS, addClient, sellToClient, migrate, buyPot, buyTool, plantStage, taskBlock, startTask, VERSION, MIN, HOUR, MARKET_MS, dur, INGREDIENTS, RECIPES, DISTRICTS, UPGRADES, EVENTS, AGENTS, buyAgent, cut, districtOpen, newState, buy, brew, canBrew,
    sell, bustChance, productPrice, buyUpgrade, tick, catchUp, batchSize, jobTime, unlocked };
  if (typeof module !== 'undefined') module.exports = api; else root.Game = api;
})(typeof window !== 'undefined' ? window : globalThis);
