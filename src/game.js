// Game logic (no DOM here, so it can be tested in Node).
(function (root) {
  const VERSION = 1;
  const DAY_MS = 20000; // one in-game day = 20 seconds
  const MAX_OFFLINE_MS = 8 * 3600 * 1000;

  // All substances are fictional.
  const INGREDIENTS = {
    glowroot: { name: 'Glowroot', base: 8 },
    bluesalt: { name: 'Blue Salt', base: 14 },
    ashresin: { name: 'Ash Resin', base: 25 },
  };

  const RECIPES = {
    haze:  { name: 'Haze',  needs: { glowroot: 2, bluesalt: 1 },  time: 8000,  base: 45,  unlock: 0 },
    drift: { name: 'Drift', needs: { bluesalt: 2, ashresin: 1 }, time: 14000, base: 110, unlock: 500 },
    neon:  { name: 'Neon',  needs: { glowroot: 3, ashresin: 2 }, time: 22000, base: 260, unlock: 3000 },
  };

  const DISTRICTS = {
    docks:    { name: 'The Docks',   demand: 1.0, risk: 0.04 },
    downtown: { name: 'Downtown',    demand: 1.4, risk: 0.10 },
    uptown:   { name: 'Uptown Club', demand: 2.0, risk: 0.18 },
  };

  const UPGRADES = {
    speed:  { name: 'Faster Gear',   desc: 'Batches finish 15% faster', cost: (l) => Math.round(150 * Math.pow(1.8, l)), max: 8 },
    batch:  { name: 'Bigger Batches', desc: '+2 units per batch',         cost: (l) => Math.round(200 * Math.pow(2.0, l)), max: 8 },
    lawyer: { name: 'Lawyer',         desc: 'Heat cools off faster',      cost: (l) => Math.round(300 * Math.pow(2.2, l)), max: 6 },
    stash:  { name: 'Hidden Stash',   desc: 'Raids take less stock',      cost: (l) => Math.round(250 * Math.pow(2.0, l)), max: 5 },
  };

  function newState() {
    return {
      v: VERSION, cash: 200, day: 1, heat: 0, dayClock: 0, lastSeen: Date.now(),
      ing: { glowroot: 0, bluesalt: 0, ashresin: 0 },
      prod: { haze: 0, drift: 0, neon: 0 },
      prices: { glowroot: 8, bluesalt: 14, ashresin: 25 },
      demand: { haze: 1, drift: 1, neon: 1 },
      job: null, // { recipe, remaining }
      up: { speed: 0, batch: 0, lawyer: 0, stash: 0 },
      log: ['You rent a cramped back room. Time to build something.'],
      stats: { earned: 0, raids: 0 },
    };
  }

  function say(s, msg) { s.log.unshift(msg); if (s.log.length > 30) s.log.pop(); }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function batchSize(s) { return 4 + 2 * s.up.batch; }
  function jobTime(s, r) { return RECIPES[r].time * Math.pow(0.85, s.up.speed); }
  function unlocked(s, r) { return s.stats.earned >= RECIPES[r].unlock; }

  function buy(s, id, qty) {
    const cost = s.prices[id] * qty;
    if (cost > s.cash) return false;
    s.cash -= cost; s.ing[id] += qty; return true;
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
    return Math.round(RECIPES[r].base * s.demand[r] * DISTRICTS[d].demand);
  }

  function sell(s, r, d, qty) {
    qty = Math.min(qty, s.prod[r]);
    if (qty <= 0) return 0;
    const earn = productPrice(s, r, d) * qty;
    s.prod[r] -= qty; s.cash += earn; s.stats.earned += earn;
    s.demand[r] = Math.max(0.5, s.demand[r] - 0.02 * qty); // saturating the market
    s.heat = Math.min(100, s.heat + qty * DISTRICTS[d].risk * 4);
    if (Math.random() < DISTRICTS[d].risk * (1 + s.heat / 50)) raid(s);
    return earn;
  }

  function raid(s) {
    const keep = Math.min(0.8, 0.2 + 0.12 * s.up.stash);
    let lost = 0;
    for (const r in s.prod) { const l = Math.floor(s.prod[r] * (1 - keep)); s.prod[r] -= l; lost += l; }
    const fine = Math.floor(s.cash * 0.15);
    s.cash -= fine; s.heat = Math.max(0, s.heat - 30); s.stats.raids++;
    say(s, `RAID! Lost ${lost} product and paid $${fine} in fines.`);
  }

  function buyUpgrade(s, id) {
    const u = UPGRADES[id], lvl = s.up[id];
    if (lvl >= u.max) return false;
    const c = u.cost(lvl);
    if (s.cash < c) return false;
    s.cash -= c; s.up[id]++; say(s, `Upgraded ${u.name} to level ${s.up[id]}.`); return true;
  }

  function newDay(s) {
    s.day++;
    for (const k in INGREDIENTS) s.prices[k] = Math.max(2, Math.round(INGREDIENTS[k].base * rnd(0.6, 1.6)));
    for (const k in s.demand) s.demand[k] = Math.min(1.8, Math.max(0.5, s.demand[k] + rnd(-0.1, 0.18)));
    s.heat = Math.max(0, s.heat - (3 + 2 * s.up.lawyer));
  }

  function tick(s, ms) {
    s.dayClock += ms;
    while (s.dayClock >= DAY_MS) { s.dayClock -= DAY_MS; newDay(s); }
    if (s.job) {
      s.job.remaining -= ms;
      if (s.job.remaining <= 0) {
        const n = batchSize(s), r = s.job.recipe;
        s.prod[r] += n; s.job = null;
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
      for (let i = 0; i < Math.min(days, 200); i++) newDay(s);
      say(s, `Welcome back. ${Math.round(gap / 60000)} min passed.`);
    }
    s.lastSeen = now;
  }

  const api = { VERSION, DAY_MS, INGREDIENTS, RECIPES, DISTRICTS, UPGRADES, newState, buy, brew, canBrew,
    sell, productPrice, buyUpgrade, tick, catchUp, batchSize, jobTime, unlocked };
  if (typeof module !== 'undefined') module.exports = api; else root.Game = api;
})(typeof window !== 'undefined' ? window : globalThis);
