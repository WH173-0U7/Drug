// Game logic (no DOM here, so it can be tested in Node).
(function (root) {
  const VERSION = 3;
  const DAY_MS = 20000; // one in-game day = 20 seconds
  const MAX_OFFLINE_MS = 8 * 3600 * 1000;

  // Real drug names for flavor, but production is abstract: generic inputs, no real chemistry.
  const INGREDIENTS = {
    crop:       { name: 'Raw Crop',     base: 8 },
    supplies:   { name: 'Lab Supplies', base: 14 },
    precursors: { name: 'Precursors',   base: 25 },
  };

  const RECIPES = {
    weed:    { name: 'Weed',    needs: { crop: 2, supplies: 1 },       time: 8000,  base: 45,  unlock: 0 },
    cocaine: { name: 'Cocaine', needs: { crop: 3, precursors: 1 },     time: 14000, base: 140, unlock: 500 },
    meth:    { name: 'Meth',    needs: { supplies: 2, precursors: 2 }, time: 22000, base: 300, unlock: 3000 },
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
    { id: 'informant', text: 'An informant flipped (a classic way real empires fell). You get busted.',
      run: (s) => { raid(s); } },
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
    speed:  { name: 'Faster Gear',   desc: 'Batches finish 15% faster', cost: (l) => Math.round(150 * Math.pow(1.8, l)), max: 8 },
    batch:  { name: 'Bigger Batches', desc: '+2 units per batch',         cost: (l) => Math.round(200 * Math.pow(2.0, l)), max: 8 },
    lawyer: { name: 'Lawyer',         desc: 'Heat cools off faster',      cost: (l) => Math.round(300 * Math.pow(2.2, l)), max: 6 },
    stash:  { name: 'Hidden Stash',   desc: 'Raids take less stock',      cost: (l) => Math.round(250 * Math.pow(2.0, l)), max: 5 },
  };

  function newState() {
    return {
      v: VERSION, cash: 200, day: 1, heat: 0, dayClock: 0, lastSeen: Date.now(),
      ing: { crop: 0, supplies: 0, precursors: 0 },
      prod: { weed: 0, cocaine: 0, meth: 0 },
      purity: { weed: 1, cocaine: 1, meth: 1 },
      taint: { weed: 0, cocaine: 0, meth: 0 },
      agents: { babypowder: 0, bakingsoda: 0, creatine: 0, sketchy: 0 },
      rep: 50,
      prices: { crop: 8, supplies: 14, precursors: 25 },
      demand: { weed: 1, cocaine: 1, meth: 1 },
      job: null, // { recipe, remaining }
      up: { speed: 0, batch: 0, lawyer: 0, stash: 0 },
      log: ['You rent a cramped back room. Every empire starts somewhere.'],
      stats: { earned: 0, raids: 0 },
    };
  }

  function say(s, msg) { s.log.unshift(msg); if (s.log.length > 30) s.log.pop(); }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function batchSize(s) { return 4 + 2 * s.up.batch; }
  function jobTime(s, r) { return RECIPES[r].time * Math.pow(0.85, s.up.speed); }
  function unlocked(s, r) { return s.stats.earned >= RECIPES[r].unlock; }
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
    qty = Math.min(qty, s.prod[r], s.agents[id]);
    if (qty <= 0) return 0;
    const total = s.prod[r] + qty;
    s.purity[r] = (s.prod[r] * s.purity[r]) / total;
    s.taint[r] = (s.prod[r] * s.taint[r] + qty * AGENTS[id].danger) / total;
    s.prod[r] = total; s.agents[id] -= qty;
    return qty;
  }

  function canBrew(s, r) {
    if (s.job || !unlocked(s, r)) return false;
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

  function productPrice(s, r, d) {
    const quality = 0.4 + 0.6 * s.purity[r];
    const repMult = 0.7 + 0.6 * (s.rep / 100);
    return Math.round(RECIPES[r].base * s.demand[r] * DISTRICTS[d].demand * quality * repMult);
  }

  function bustChance(s, d) { return Math.min(1, DISTRICTS[d].risk * (1 + s.heat / 50)); }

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
    if (Math.random() < bustChance(s, d)) raid(s);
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

  function newDay(s, quiet) {
    s.day++;
    for (const k in INGREDIENTS) s.prices[k] = Math.max(2, Math.round(INGREDIENTS[k].base * rnd(0.6, 1.6)));
    for (const k in s.demand) s.demand[k] = Math.min(1.8, Math.max(0.5, s.demand[k] + rnd(-0.1, 0.18)));
    // Heat sources: busts, deaths, and a big name on the street (high rep). Lawyer + time cool it down.
    if (s.rep > 60) s.heat = Math.min(100, s.heat + (s.rep - 60) * 0.1);
    s.heat = Math.max(0, s.heat - (3 + 2 * s.up.lawyer));
    if (!quiet && Math.random() < 0.12) { const e = EVENTS[Math.floor(Math.random() * EVENTS.length)]; e.run(s); say(s, e.text); }
  }

  function tick(s, ms) {
    s.dayClock += ms;
    while (s.dayClock >= DAY_MS) { s.dayClock -= DAY_MS; newDay(s); }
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

  function catchUp(s, now) {
    const gap = Math.min(MAX_OFFLINE_MS, Math.max(0, now - s.lastSeen));
    if (gap > 5000) {
      // Offline progress: finish the running batch, advance days, no raids.
      if (s.job) tick(s, Math.min(gap, s.job.remaining));
      const days = Math.floor(gap / DAY_MS);
      for (let i = 0; i < Math.min(days, 200); i++) newDay(s, true);
      say(s, `Welcome back. ${Math.round(gap / 60000)} min passed.`);
    }
    s.lastSeen = now;
  }

  const api = { VERSION, DAY_MS, INGREDIENTS, RECIPES, DISTRICTS, UPGRADES, EVENTS, AGENTS, buyAgent, cut, districtOpen, newState, buy, brew, canBrew,
    sell, bustChance, productPrice, buyUpgrade, tick, catchUp, batchSize, jobTime, unlocked };
  if (typeof module !== 'undefined') module.exports = api; else root.Game = api;
})(typeof window !== 'undefined' ? window : globalThis);
