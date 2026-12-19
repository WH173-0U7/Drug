// Game logic (no DOM here, so it can be tested in Node).
(function (root) {
  const VERSION = 6; // older saves are migrated, not wiped (see migrate)
  // Everything runs on the real clock (no in-game days).
  const MIN = 60000, HOUR = 60 * MIN;
  const MARKET_MS = 10 * MIN;            // prices, demand and story events refresh this often
  const MAX_OFFLINE_MS = 7 * 24 * HOUR;  // time away that still counts

  // Real drug names for flavor, but production is abstract: generic inputs, no real chemistry.
  const INGREDIENTS = {
    crop:       { name: 'Raw Crop',     base: 8 },
    supplies:   { name: 'Lab Supplies', base: 14 },
    precursors: { name: 'Precursors',   base: 25 },
    seeds:      { name: 'Seeds',        base: 10, grow: true },
    soil:       { name: 'Potting Soil', base: 6,  grow: true },
  };

  // Grow room (weed). Hands-on actions take real time and you can only do one at a time.
  // Short chores use roughly real durations; the long biology (growing, drying) is compressed.
  const GROW = {
    potCost: 25, maxPots: 6, yield: 8,
    growMs: 60 * 60000,   // seed to harvest while watered: 1 hour (real life: months)
    waterMs: 20 * 60000,  // a full watering lasts 20 minutes (about 3 waterings per plant)
    witherMs: 20 * 60000, // a dry plant goes from full health to dead in 20 minutes
    dryMs: 15 * 60000,    // drying harvested buds: 15 minutes (real life: 1-2 weeks)
  };
  const TOOLS = {
    can:      { name: 'Watering Can',      cost: 15 },
    scissors: { name: 'Trimming Scissors', cost: 12 },
  };
  const ACTIONS = {
    fill:    { name: 'Fill pot with soil', ms: 45000 },
    plant:   { name: 'Plant seed',         ms: 15000 },
    water:   { name: 'Water',              ms: 30000 },
    harvest: { name: 'Harvest',            ms: 60000 },
    trim:    { name: 'Trim & bag',         ms: 90000 },
    clear:   { name: 'Clear dead plant',   ms: 10000 },
    scout:   { name: 'Find a client',      ms: 5 * 60000 },
  };

  // Clients: you can only sell to people you know. Each buys a set amount, then comes back later.
  const CLIENTS = {
    max: 10,
    order: { docks: [1, 2], downtown: [1, 3], uptown: [2, 4], darkweb: [3, 6] }, // units per visit
    returnMs: [2 * 3600000, 6 * 3600000], // after buying, they text again 2 to 6 real hours later
    patienceMs: 3 * 3600000,  // how long a request waits for you before they give up
    maxMisses: 3,             // ignore this many requests in a row and they find another dealer
    walkInMs: 90 * 60000,     // a new client finds you about this often (sooner with high REP)
    referral: 0.15,           // chance a happy (good weed) client brings a friend
    names: ['Mikey', 'Jen', 'Big Lou', 'Tasha', 'Rico', 'Dee', 'Skater Kyle', 'Nurse Pam', 'Frat Brad', 'Old Sal', 'DJ Nova', 'Marco',
      'Lena', 'Tony Two', 'Chef Ray', 'Priya', 'Gus', 'Bea', 'Coach T', 'Moose', 'Ivy', 'Dante', 'Rosa', 'Teddy'],
  };

  const RECIPES = {
    weed:    { name: 'Weed',    grown: true, noCut: true,                          base: 45,  unlock: 0 }, // nobody cuts weed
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
      run: (s) => { for (const r in s.prod) s.prod[r] = Math.floor(s.prod[r] * 0.7); } },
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
      prices: { crop: 8, supplies: 14, precursors: 25, seeds: 10, soil: 6 },
      demand: { weed: 1, cocaine: 1, meth: 1 },
      job: null, // { recipe, remaining }
      up: { speed: 0, batch: 0, lawyer: 0, stash: 0, drip: 0 },
      pots: [], tools: { can: false, scissors: false },
      task: null,   // { kind, pot, remaining, total }: what you're doing with your hands
      drying: [],   // [{ units, remaining }]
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
    return s;
  }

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
  function buyPot(s) {
    if (s.pots.length >= GROW.maxPots || s.cash < GROW.potCost) return false;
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
  function taskBlock(s, kind, i) {
    if (s.task) return 'Busy';
    const p = s.pots[i];
    switch (kind) {
      case 'fill': return p.state !== 'empty' ? 'Not empty' : s.ing.soil < 1 ? 'Need soil' : '';
      case 'plant': return p.state !== 'soil' ? 'No soil' : s.ing.seeds < 1 ? 'Need seeds' : '';
      case 'water': return p.state !== 'growing' || p.growth >= 1 ? 'Nothing to water' : !s.tools.can ? 'Need can' : p.water > 0.9 ? 'Not thirsty' : '';
      case 'harvest': return plantStage(p) !== 'ready' ? 'Not ready' : !s.tools.scissors ? 'Need scissors' : '';
      case 'clear': return p.state !== 'dead' ? 'Nothing to clear' : '';
      case 'scout': return !districtOpen(s, i) ? 'Locked' : s.clients.length >= CLIENTS.max ? 'Too many clients' : '';
      case 'trim': return !s.tools.scissors ? 'Need scissors' : !s.drying.some((d) => d.remaining <= 0) ? 'Nothing dry' : '';
    }
    return 'Unknown';
  }

  function startTask(s, kind, i) {
    if (taskBlock(s, kind, i)) return false;
    if (kind === 'fill') s.ing.soil--;
    if (kind === 'plant') s.ing.seeds--;
    const ms = ACTIONS[kind].ms;
    s.task = { kind, pot: i, remaining: ms, total: ms };
    return true;
  }

  function finishTask(s) {
    const { kind, pot } = s.task, p = s.pots[pot];
    s.task = null;
    if (kind === 'scout') { addClient(s, pot); return; }
    if (kind === 'fill') p.state = 'soil';
    else if (kind === 'plant') Object.assign(p, { state: 'growing', growth: 0, water: 0, health: 1 });
    else if (kind === 'water') { if (p.state === 'growing') p.water = 1; }
    else if (kind === 'harvest') {
      const units = Math.max(1, Math.round(GROW.yield * (0.4 + 0.6 * p.health)));
      s.drying.push({ units, remaining: GROW.dryMs });
      Object.assign(p, { state: 'empty', growth: 0, water: 0, health: 1 });
      say(s, `Harvested ${units} units of weed. Hung up to dry.`);
    } else if (kind === 'clear') Object.assign(p, { state: 'empty', growth: 0, water: 0, health: 1 });
    else if (kind === 'trim') {
      const k = s.drying.findIndex((d) => d.remaining <= 0);
      if (k < 0) return;
      const n = s.drying.splice(k, 1)[0].units, tot = s.prod.weed + n;
      s.purity.weed = (s.prod.weed * s.purity.weed + n) / tot;
      s.taint.weed = (s.prod.weed * s.taint.weed) / tot;
      s.prod.weed = tot;
      say(s, `Trimmed and bagged ${n} Weed.`);
    }
  }

  function addClient(s, d) {
    if (s.clients.length >= CLIENTS.max) return null;
    const used = new Set(s.clients.map((c) => c.name));
    const free = CLIENTS.names.filter((n) => !used.has(n));
    const name = free[Math.floor(Math.random() * free.length)] || 'Someone';
    const [lo, hi] = CLIENTS.order[d];
    const c = { name, d, qty: lo + Math.floor(Math.random() * (hi - lo + 1)), want: CLIENTS.patienceMs, wait: 0, missed: 0 };
    s.clients.push(c);
    say(s, `New client: ${name} (${DISTRICTS[d].name}) wants ${c.qty}.`);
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
          say(s, `${c.name} texted: wants ${c.qty}.`);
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
    const qty = Math.min(c.qty, s.prod.weed), good = s.purity.weed >= 0.8;
    const earn = sell(s, 'weed', c.d, qty);
    c.want = 0; c.missed = 0; c.wait = rnd(CLIENTS.returnMs[0], CLIENTS.returnMs[1]);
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
      p.growth = Math.min(1, p.growth + wet / GROW.growMs);
      const beingWatered = s.task && s.task.kind === 'water' && s.task.pot === i;
      if (!offline && sprouted && !beingWatered && ms > wet) {
        p.health -= (ms - wet) / GROW.witherMs;
        if (p.health <= 0) { p.state = 'dead'; p.health = 0; say(s, 'A plant dried out and died. Keep them watered.'); }
      }
    });
    for (const d of s.drying) d.remaining = Math.max(0, d.remaining - ms);
  }

  function productPrice(s, r, d) {
    const quality = 0.4 + 0.6 * s.purity[r];
    const repMult = 0.7 + 0.6 * (s.rep / 100);
    return Math.round(RECIPES[r].base * s.demand[r] * DISTRICTS[d].demand * quality * repMult);
  }

  // Busts only ever happen on a sale. Heat raises the odds; an informant tip doubles the next sale's.
  function bustChance(s, d) { return Math.min(1, DISTRICTS[d].risk * (1 + s.heat / 50) * (s.tipped ? 2 : 1)); }

  function sell(s, r, d, qty) {
    qty = Math.min(qty, s.prod[r]);
    if (qty <= 0) return 0;
    const earn = productPrice(s, r, d) * qty;
    s.prod[r] -= qty; s.cash += earn; s.stats.earned += earn;
    s.demand[r] = Math.max(0.5, s.demand[r] - 0.02 * qty); // saturating the market
    // Customers notice quality: watered-down product costs reputation, pure product earns it.
    s.rep = Math.max(0, Math.min(100, s.rep + (s.purity[r] - 0.6) * qty * 0.5));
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
    for (const r in s.prod) { const l = Math.floor(s.prod[r] * (1 - keep)); s.prod[r] -= l; lost += l; }
    const fine = Math.floor(s.cash * 0.15);
    s.cash -= fine; s.heat = Math.min(100, s.heat + 20); s.stats.raids++;
    say(s, `BUSTED! Lost ${lost} product, paid $${fine} in fines, and the heat is on.`);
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
    for (const k in INGREDIENTS) s.prices[k] = Math.max(2, Math.round(INGREDIENTS[k].base * rnd(0.6, 1.6)));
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
    if (s.task) { s.task.remaining -= ms; if (s.task.remaining <= 0) finishTask(s); }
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
      advance(s, gap, true);
      s.marketClock += gap;
      let n = 0;
      while (s.marketClock >= MARKET_MS) { s.marketClock -= MARKET_MS; if (n++ < 50) marketUpdate(s, true); }
      say(s, `Welcome back. You were away ${dur(gap)}.`);
    }
    s.lastSeen = now;
  }

  const api = { GROW, TOOLS, ACTIONS, CLIENTS, addClient, sellToClient, migrate, buyPot, buyTool, plantStage, taskBlock, startTask, VERSION, MIN, HOUR, MARKET_MS, dur, INGREDIENTS, RECIPES, DISTRICTS, UPGRADES, EVENTS, AGENTS, buyAgent, cut, districtOpen, newState, buy, brew, canBrew,
    sell, bustChance, productPrice, buyUpgrade, tick, catchUp, batchSize, jobTime, unlocked };
  if (typeof module !== 'undefined') module.exports = api; else root.Game = api;
})(typeof window !== 'undefined' ? window : globalThis);
