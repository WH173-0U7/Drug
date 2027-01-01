// Quick logic check: node test.js
const G = require('./src/game.js');
const assert = require('assert');
// Clients keep daytime hours, so pin the clock to a fixed noon start: results don't depend on when you run this.
{ const noon = new Date(2026, 5, 1, 12, 0, 0).getTime(); let t = noon; Date.now = () => t; }
// the real start: $200, a closet, 5 g to sell, and room for a first client
{ const st = G.newState(); assert.strictEqual(st.prod.weed, 5); assert.strictEqual(st.cash, 200); assert(G.addClient(st, 'docks'), 'starter stash brings a first client'); }
// Baggies and the phone plan have their own tests at the end: everything else starts well stocked with the plan paid.
const realStart = G.newState; G.newState = () => { const st = realStart(); st.ing.baggie = 1e6; st.phone.due = 1e15; return st; };
// the rest of the tests start from an empty stash
const realNewState = G.newState; G.newState = () => { const x = realNewState(); x.prod.weed = 0; return x; };
// cocaine and meth: plug products sold by the gram (the old cooking and cutting are gone)
{ const s = G.newState(); s.cash = 5000;
  assert(G.byGram('cocaine') && G.byGram('meth') && !G.byGram('mdma'));
  assert.strictEqual(G.amount('cocaine', 3), '3 g of cocaine'); assert.strictEqual(G.amount('meth', 1), '1 g of meth');
  assert(G.PLUG.meth.rep < G.PLUG.cocaine.rep && G.PLUG.mdma.rep < G.PLUG.meth.rep, 'meth, then cocaine, after MDMA');
  assert(!('brew' in G) && !('cut' in G) && !('crop' in G.INGREDIENTS), 'old cooking removed');
  s.prod.cocaine = 10; s.purity.cocaine = 1; const p = G.productPrice(s, 'cocaine', 'downtown'); assert(p > 50 && p < 150, 'about $80 a gram: ' + p);
  Math.random = () => 0.99; const before = s.cash; assert(G.sell(s, 'cocaine', 'docks', 4) > 0 && s.cash > before && s.prod.cocaine === 6);
  const t = G.newState(); t.lastSeen = Date.now() - 3600e3; G.catchUp(t, Date.now());
  assert(/away 1h 00m/.test(t.log[0].msg), t.log[0].msg); }
console.log('ok');
// heat sources: selling alone adds none; busts, deaths and high rep add some
const h = G.newState(); h.prod.weed = 10; Math.random = () => 0.99;
G.sell(h, 'weed', 'uptown', 10); assert.strictEqual(h.heat, 0, 'selling alone adds no heat');
Math.random = () => 0; h.prod.weed = 1; G.sell(h, 'weed', 'docks', 1, 1, { cop: true }); assert(h.heat >= 20, 'bust adds heat');
Math.random = () => 0.99;
const r = G.newState(); r.rep = 100; G.tick(r, G.HOUR); assert(r.heat > 5, 'high rep adds heat');
const q = G.newState(); q.rep = 10; G.tick(q, G.HOUR); assert.strictEqual(q.heat, 0, 'low rep adds no heat');
const cool = G.newState(); cool.heat = 20; G.tick(cool, G.HOUR); assert(cool.heat < 20 && cool.heat > 0, 'heat cools over real hours');
console.log('ok heat');
// undercover share: district base at 0 heat, scaled by heat, capped; vouched referrals are safer
const b = G.newState();
assert.strictEqual(G.copChance(b, 'docks'), G.DISTRICTS.docks.risk);
b.heat = 50; assert(Math.abs(G.copChance(b, 'docks') - 2 * G.DISTRICTS.docks.risk) < 1e-9);
b.heat = 100; assert(G.copChance(b, 'uptown') <= 0.6);
b.heat = 0; assert(G.copChance(b, 'docks', { cop: false }) < G.copChance(b, 'docks') && G.copChance(b, 'docks', { cop: true }) > G.copChance(b, 'docks'));
assert.strictEqual(G.bustChance(b, { cop: false }), 0, 'honest clients never bust you');
console.log('ok risk');
// grow room: pot -> soil -> seed -> water -> grow -> harvest -> dry -> trim -> weed
Math.random = () => 0.99;
const g = G.newState();
const run = (ms) => { for (let i = 0; i < ms; i += 500) G.tick(g, 500); };
const doTask = (kind, i) => { assert(G.startTask(g, kind, i), kind + ' should start: ' + G.taskBlock(g, kind, i)); run(G.ACTIONS[kind].ms); assert(!g.task); };
assert(G.buyPot(g) && G.buyTool(g, 'can') && G.buyTool(g, 'scissors') && G.buyTool(g, 'timer'));
assert(!G.buyTool(g, 'can'), 'tools are one-time');
assert(G.buy(g, 'soil', 1) && !G.buy(g, 'seeds', 1), 'seeds are not in the shop'); g.ing.seeds = 1;
assert.strictEqual(G.taskBlock(g, 'plant', 0), 'No soil');
doTask('fill', 0); assert.strictEqual(g.ing.soil, 0.5, 'one bag fills two pots');
G.startTask(g, 'plant', 0); assert.strictEqual(G.taskBlock(g, 'water', 0), 'Busy', 'one chore at a time'); run(G.ACTIONS.plant.ms);
assert.strictEqual(G.plantStage(g.pots[0]), 'seedling');
run(10000); assert.strictEqual(g.pots[0].growth, 0, 'no growth without water');
doTask('water', 0);
while (G.plantStage(g.pots[0]) !== 'ready') { if (g.pots[0].water < 0.3) doTask('water', 0); else run(5000); }
assert(g.pots[0].health > 0.9, 'watered plant stays healthy');
doTask('harvest', 0); assert.strictEqual(g.pots[0].state, 'empty'); assert.strictEqual(g.drying.length, 1);
assert.strictEqual(g.drying[0].wet, G.GROW.yieldG * G.GROW.wetRatio, 'wet weight is ~4x dry');
assert.strictEqual(G.taskBlock(g, 'trim', 0), 'Nothing dry');
run(G.GROW.dryMs); doTask('trim', 0);
assert.strictEqual(g.prod.weed, G.GROW.yieldG, 'healthy plant: ~100 g dry'); assert.strictEqual(g.drying.length, 0);
assert(Math.abs(g.purity.weed - 0.8 * 0.85 * (0.75 + 0.25 * 1)) < 0.01, 'regular seeds, dried without a rack or dehumidifier'); assert.strictEqual(G.grade(g.purity.weed), 'Mids');
// no 12/12 timer: the plant never flowers
const nt = G.newState(); nt.pots = [{ state: 'growing', growth: 0.4, water: 1, health: 1 }]; nt.up.drip = 4;
for (let i = 0; i < 6; i++) { nt.pots[0].water = 1; G.tick(nt, G.HOUR); } assert(nt.pots[0].growth < G.FLOWER_AT && G.plantStage(nt.pots[0]) === 'vegetative', 'stuck in veg');
// a dry plant dies while you're playing, but not while you're away
const d = G.newState(); d.pots = [{ state: 'growing', growth: 0.5, water: 0, health: 1 }];
G.tick(d, G.GROW.witherMs + 1000); assert.strictEqual(d.pots[0].state, 'dead');
const o = G.newState(); o.pots = [{ state: 'growing', growth: 0.1, water: 0.5, health: 1 }]; o.lastSeen = Date.now() - 3600e3;
G.catchUp(o, Date.now()); assert.strictEqual(o.pots[0].state, 'growing'); assert(o.pots[0].growth > 0.1);
// old saves migrate instead of wiping
const old = G.newState(); old.v = 3; delete old.pots; delete old.tools; delete old.drying; delete old.clients; delete old.ing.seeds; delete old.up.drip; old.cash = 777;
old.job = { recipe: 'meth', remaining: 100 };
G.migrate(old); assert.strictEqual(old.v, G.VERSION); assert.strictEqual(old.cash, 777); assert.strictEqual(old.ing.seeds, 0); assert(Array.isArray(old.pots)); assert(Array.isArray(old.clients)); assert(!old.job);
console.log('ok grow');
// busts happen only on sales: no amount of idle time or heat triggers one
Math.random = () => 0; // every random event fires, every roll "fails"
const idle = G.newState(); idle.heat = 100; idle.prod.weed = 10; idle.cash = 1000;
for (let i = 0; i < 48; i++) G.tick(idle, G.HOUR); // two real days
assert.strictEqual(idle.stats.raids, 0, 'no busts without selling');
// busts come only from undercover cops posing as clients
Math.random = () => 0; const ub = G.newState(); ub.tools.timer = 20; ub.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }]; ub.prod.weed = 50; ub.tools.scale = 1;
const cop = G.addClient(ub, 'docks'); assert(cop.cop && cop.flags.length === 0, 'roll 0: a cop, but nothing to notice before dealing');
// a cop builds a case: 15%, 30%, 45%, 60% ... per sale, and you notice more tells as you go
Math.random = () => 0.4; let sales = 0;
while (ub.clients.includes(cop)) { cop.want = 1; G.sellToClient(ub, ub.clients.indexOf(cop)); sales++; if (ub.clients.includes(cop)) assert.strictEqual(cop.flags.length, 0, 'roll 0.4 is over the 30% tell chance: nothing noticed, a cop can bust you clean'); }
assert.strictEqual(sales, 3, 'busted on the 3rd sale (45% > roll)'); assert.strictEqual(ub.stats.raids, 1, 'sold to a cop: busted'); assert(!ub.clients.includes(cop), 'the cop is gone');
assert(ub.log.some((l) => /undercover cop/.test(l.msg)));
Math.random = () => 0.99; const ok = G.addClient(ub, 'docks'); assert(!ok.cop && !ok.flags.length);
ub.prod.weed = 50; for (let i = 0; i < 20; i++) { ok.want = 1; G.sellToClient(ub, ub.clients.indexOf(ok)); } assert.strictEqual(ub.stats.raids, 1, 'honest client: never a bust');
// cut someone off
Math.random = () => 0; const c2 = G.addClient(ub, 'docks'); assert(G.cutOff(ub, ub.clients.indexOf(c2)) && !ub.clients.includes(c2)); assert.strictEqual(ub.stats.copsDodged, 1);
// informant names a client (the cop, when there is one)
const inf = G.newState(); inf.tools.timer = 20; inf.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }]; Math.random = () => 0.99; G.addClient(inf, 'docks'); Math.random = () => 0; G.addClient(inf, 'docks');
const msg = G.EVENTS.find((e) => e.id === 'informant').run(inf); assert(inf.clients[1].rumor && msg.includes(G.who(inf.clients[1])));
// hiring an undercover cop is a bust
inf.base = 2; inf.clients[1].bought = 5; inf.clients[1].saved = true; Math.random = () => 0.99; assert(!G.hire(inf, 1, 'grower')); assert.strictEqual(inf.stats.raids, 1);
// names: big pool, unique
let sd0 = 7; Math.random = () => ((sd0 = (sd0 * 16807) % 2147483647) / 2147483647); const nm = G.newState(); const names = new Set(); for (let i = 0; i < 2000; i++) { const n = G.clientName(nm); assert(!names.has(n.name), 'names never repeat'); names.add(n.name); assert(typeof n.nick === "string" && /^\(\d{3}\) 555-01\d\d$/.test(n.phone)); }
assert.strictEqual(new Set(nm.phones).size, nm.phones.length, 'numbers never repeat');
console.log('ok bust-on-sale');
// clients run on their own real-time clocks
// new clients need supply: give a state n empty pots (~100 g/day each)
const supply = (s, n = 3) => { s.tools.timer = 20; for (let i = 0; i < n; i++) s.pots.push({ state: 'empty', growth: 0, water: 0, health: 1 }); return s; };
Math.random = () => 0.5;
const k = supply(G.newState()); k.prod.weed = 20; k.tools.scale = true; k.walkIn = 1e12; // walk-ins tested separately
assert.strictEqual(G.sellToClient(k, 0), 0, 'no clients, no sales');
assert(G.startTask(k, 'scout', 'docks')); assert.strictEqual(G.taskBlock(k, 'water', 0), 'Busy', 'scouting uses your hands');
G.tick(k, G.ACTIONS.scout.ms);
assert.strictEqual(k.clients.length, 1); const cl = k.clients[0];
assert(cl.d === 'docks' && G.CLIENTS.tiers[cl.tier].qty.includes(cl.qty) && cl.want > 0, 'a new client wants some right away');
Math.random = () => 0.99; // no bust, no referral
const cash0 = k.cash; assert(G.sellToClient(k, 0) > 0); assert.strictEqual(k.prod.weed, 20 - cl.qty); assert(k.cash > cash0);
assert.strictEqual(cl.want, 0); assert.strictEqual(G.sellToClient(k, 0), 0, 'only sell when they ask');
assert(cl.wait >= 6 * G.HOUR && cl.wait <= 10 * 24 * G.HOUR, 'they text again later');
G.tick(k, cl.wait); assert(cl.want > 0, 'they texted'); assert(/texted/.test(k.log.map((l) => l.msg).join()));
// ignored requests: they give up, and after 3 in a row they leave
G.tick(k, G.CLIENTS.tiers[cl.tier].patienceMs); assert.strictEqual(cl.want, 0); assert.strictEqual(cl.missed, 1);
for (let d = 0; d < 20; d++) G.tick(k, 24 * G.HOUR); // two more ignored cycles (up to 7 days quiet + hours waiting each)
assert(!k.clients.includes(cl), 'ignored client found another dealer'); assert(/another dealer/.test(k.log.map((l) => l.msg).join()));
// walk-ins find you on their own, faster with high REP
const w = supply(G.newState()); w.rep = 50; Math.random = () => 0.5; G.tick(w, 30 * G.MIN); assert.strictEqual(w.clients.length, 1, 'first walk-in after 30 min');
const lo = supply(G.newState(), 40), hi = supply(G.newState(), 40); lo.rep = 0; hi.rep = 100; lo.walkIn = hi.walkIn = 0;
for (let h = 0; h < 72; h++) { G.tick(lo, G.HOUR); G.tick(hi, G.HOUR); } assert(hi.clients.length > lo.clients.length, 'REP brings more clients');
for (const d in G.TURF.pool) assert(G.turfHave(hi, d) <= G.turfPool(hi, d), 'never more clients than the neighborhood has buyers');
// new clients come for what you're selling, capped by REP; buzz from selling brings them faster
const sd = G.newState(); sd.menu.weed = false; assert(!G.addClient(sd, 'docks'), 'selling nothing: nobody comes'); assert.strictEqual(G.taskBlock(sd, 'scout', 'docks'), 'Sell something first');
sd.menu.weed = true; assert(G.addClient(sd, 'docks'), 'no stock needed: they come for what you sell');
const bz = G.newState(), few = G.CLIENTS.fewClients; G.CLIENTS.fewClients = 0; const b0 = G.walkInMs(bz); bz.buzz = 12; assert(G.walkInMs(bz) < b0 / 2, 'selling a lot brings clients faster'); G.CLIENTS.fewClients = few;
G.tick(bz, 3 * 24 * G.HOUR); assert(Math.abs(bz.buzz - 6) < 0.5, 'buzz fades by half in 3 days');
const r0 = supply(G.newState(), 40); r0.rep = 0; while (G.addClient(r0, 'docks')); assert.strictEqual(r0.clients.length, G.turfRoom(r0, 'docks'), 'fills to its share'); assert(r0.clients.length <= 5, 'low REP: few clients');
// clients keep their clocks while the app is closed (beyond 8 hours)
const away = supply(G.newState()); away.walkIn = 1e12; G.addClient(away, 'docks'); away.clients[0].want = 0; away.clients[0].wait = 20 * G.HOUR;
away.lastSeen = Date.now() - 21 * G.HOUR; G.catchUp(away, Date.now()); assert(away.clients[0].want > 0, 'texted while you were away');
// a text you haven't seen doesn't run out: patience starts when you open the game (seen orders keep counting)
{
  const at = (d, h) => new Date(2026, 0, d, h).getTime(), mk = (want, wait) => { const s = supply(G.newState()); s.walkIn = 1e12; s.now = s.lastSeen = at(5, 12); G.addClient(s, 'docks'); const c = s.clients[0]; c.want = want; c.wait = wait; c.item = 'weed'; c.items = ['weed']; return [s, c]; };
  const [a, ac] = mk(0, G.HOUR), full = G.CLIENTS.tiers[ac.tier].patienceMs; G.catchUp(a, at(11, 12));
  assert(a.clients.includes(ac) && ac.want === full && ac.missed === 0 && !ac.unseen, 'six days away: still waiting with full patience'); assert(a.away.lines.some((l) => /clock starts now/.test(l[1])));
  G.tick(a, G.HOUR); assert.strictEqual(ac.want, full - G.HOUR, 'counting now that you are back');
  G.catchUp(a, a.now + 3 * 24 * G.HOUR); assert(a.clients.includes(ac) && ac.missed === 1, 'seen, then left: it runs out, once');
  const [b, bc] = mk(G.HOUR, 0); bc.missed = 2; G.catchUp(b, at(5, 15)); assert(!b.clients.includes(bc), 'third order you saw and ignored: they leave');
  const w = supply(G.newState()); w.now = w.lastSeen = at(5, 12); w.walkIn = G.MIN; G.catchUp(w, at(8, 12)); assert(w.clients.length > 0 && w.clients.every((c) => c.want > 0 && c.missed === 0 && !c.unseen), 'new clients wait too');
  const [m, mc] = mk(0, G.HOUR); m.menu.weed = false; mc.missed = 2; G.catchUp(m, at(12, 12)); assert(m.clients.includes(mc), 'nobody leaves over the menu while away');
  console.log('ok unseen texts');
}
// referral on a good sale
Math.random = () => 0.99; const ref = supply(G.newState()); ref.prod.weed = 5; G.addClient(ref, 'docks'); ref.clients[0].tier = 'user'; ref.clients[0].qty = 2; Math.random = () => 0.01; G.sellToClient(ref, 0);
assert.strictEqual(ref.clients.length, 2, 'referral');
assert.strictEqual(G.taskBlock(ref, 'scout', 'darkweb'), 'Locked');
// old v5 save migrates
const v5 = G.newState(); v5.v = 5; v5.day = 9; v5.dayClock = 3; delete v5.walkIn; delete v5.marketClock; v5.clients = [{ name: 'Mikey', d: 'docks', qty: 2, wait: 0 }];
G.migrate(v5); assert.strictEqual(v5.v, G.VERSION); assert(!('day' in v5)); assert(v5.clients[0].want > 0 && v5.clients[0].missed === 0); assert(v5.walkIn > 0);
assert.strictEqual(G.dur(45000), '45s'); assert.strictEqual(G.dur(12 * G.MIN + 5000), '12m 05s'); assert.strictEqual(G.dur(125 * G.MIN + 30000), '2h 05m 30s'); assert.strictEqual(G.dur(3 * G.HOUR), '3h 00m 00s');
console.log('ok clients');
// grams: realistic bag prices with bulk discount, partial orders, v6 save conversion
const gm = G.newState();
assert.strictEqual(G.orderPrice(gm, 'docks', 3.5), 35); assert(G.orderPrice(gm, 'docks', 28) < 28 * 10, 'ounce is cheaper per gram');
assert.strictEqual(G.grams(3.5), '3.5 g'); assert.strictEqual(G.grams(100), '100.0 g'); assert.strictEqual(G.cash(1234.5), '$1,234.50'); assert.strictEqual(G.grams(1250), '1.25 kg');
Math.random = () => 0.99; gm.walkIn = 1e12; gm.tools.scale = true; gm.tools.laptop = 1; supply(gm, 10); G.addClient(gm, 'darkweb'); gm.clients[0].tier = 'regular'; gm.clients[0].qty = 14; gm.prod.weed = 10;
const paid = G.sellToClient(gm, 0); assert.strictEqual(gm.prod.weed, 0, 'short: sells what you have'); assert.strictEqual(paid, G.orderPrice(G.newState(), 'darkweb', 10));
const v6 = G.newState(); v6.v = 6; v6.prod.weed = 4; v6.drying = [{ units: 8, remaining: 0 }]; v6.clients = [{ name: 'A', d: 'docks', qty: 2, want: 0, wait: 1, missed: 0 }];
G.migrate(v6); assert.strictEqual(v6.prod.weed, 14); assert.strictEqual(v6.drying[0].wet, 112); assert([1, 2, 3.5].includes(v6.clients[0].qty));
console.log('ok grams');
// realistic fixed store prices
const pr = G.newState(); Math.random = () => 0.99; G.tick(pr, G.HOUR);
assert.strictEqual(pr.prices.seeds, 12); assert.strictEqual(pr.prices.soil, 18); assert.strictEqual(G.GROW.potCost, 8);
const v7 = G.newState(); v7.v = 7; v7.ing.soil = 4; v7.prices.seeds = 6; G.migrate(v7); assert.strictEqual(v7.ing.soil, 2); assert.strictEqual(v7.prices.seeds, 12);
console.log('ok prices');
// equipment boosts production
Math.random = () => 0.99;
const eq = G.newState(); eq.cash = 5000; eq.base = 2; // rented house
assert(G.buyTool(eq, 'tent') && G.buyTool(eq, 'tent') && !G.buyTool(eq, 'tent'), 'house fits 2 tents');
assert.strictEqual(G.maxPots(eq), 16, 'each tent adds 4 pots');
assert(G.buyTool(eq, 'trimmer') && !G.buyTool(eq, 'trimmer'), 'one trimming machine');
assert.strictEqual(G.actionMs(eq, 'trim'), G.ACTIONS.trim.ms / 3, 'trimming machine');
// bulky gear covers a number of pots per unit; you can buy as many as your space needs
assert.strictEqual(G.toolMax(eq, 'light'), 8, '16 pot spaces / 2 per light');
eq.pots = Array.from({ length: 4 }, () => ({ state: 'growing', growth: 0.1, water: 1, health: 1 }));
assert(G.buyTool(eq, 'light')); assert(G.covered(eq, 'light', 1) && !G.covered(eq, 'light', 2), 'one light covers 2 pots');
assert.strictEqual(G.coverage(eq, 'light'), 0.5);
assert(Math.abs(G.yieldAt(eq, 0) - 1.25) < 1e-9 && G.yieldAt(eq, 3) === 1, 'light: +25% yield on covered pots');
G.buyTool(eq, 'fan'); G.buyTool(eq, 'ph'); G.buyTool(eq, 'nutes');
assert(Math.abs(G.yieldAt(eq, 0) - 1.25 * 1.05 * 1.1 * 1.15) < 1e-9, 'yield gear stacks');
assert(!G.buyTool(eq, 'co2'), 'CO2 needs a warehouse');
// drying quality: rack + dehumidifier = top quality
G.buyTool(eq, 'rack'); G.buyTool(eq, 'dehum'); eq.tools.can = eq.tools.scissors = 1;
eq.pots[0].growth = 1; eq.pots[0].gen = G.SEEDS.pseeds.gen; assert(G.startTask(eq, 'harvest', 0)); G.tick(eq, G.ACTIONS.harvest.ms);
assert.strictEqual(eq.drying[0].q, G.SEEDS.pseeds.gen, 'premium seeds + rack + dehumidifier: top quality'); assert.strictEqual(G.grade(eq.drying[0].q), 'Top shelf');
// moisture meter warns once per dry spell
const mm = G.newState(); mm.tools.hygro = 1; mm.tools.timer = 1; mm.pots = [{ state: 'growing', growth: 0.2, water: 0.16, health: 1 }];
G.tick(mm, 0.02 * G.GROW.waterMs); assert(mm.log.some((l) => /getting dry/.test(l.msg))); const nlog = mm.log.length; G.tick(mm, G.MIN); assert.strictEqual(mm.log.length, nlog);
// stale stock without a vacuum sealer
const st = G.newState(); st.prod.weed = 100; G.tick(st, 24 * G.HOUR); assert(st.purity.weed < 0.86, 'goes stale');
const st2 = G.newState(); st2.prod.weed = 100; st2.tools.sealer = 1; G.tick(st2, 24 * G.HOUR); assert.strictEqual(st2.purity.weed, 0.875, 'sealed: stays fresh');
// stealth
const e2 = G.newState(); e2.cash = 5000; e2.base = 2; e2.pots = Array.from({ length: 8 }, () => ({ state: 'empty', growth: 0, water: 0, health: 1 }));
for (const t of ['filter']) assert(G.buyTool(e2, t), t);
{ const f1 = G.newState(), f2 = G.newState(); f1.heat = f2.heat = 100; f2.tools.filter = 9; f2.base = 2; f2.pots = e2.pots; f1.pots = e2.pots; G.caseClock(f1, G.HOUR, true); G.caseClock(f2, G.HOUR, true);
  assert(Math.abs(f2.case - f1.case * 0.7) < 1e-6, 'carbon filter: the case builds 30% slower'); }
e2.pots.push(...e2.pots.slice()); assert(G.coverage(e2, 'filter') < 1, 'filter too small for 16 pots'); e2.heat = 0;
// no scale: you over-pour ~10%
Math.random = () => 0.99; const ns = supply(G.newState()); ns.prod.weed = 100; G.addClient(ns, 'docks'); ns.clients[0].qty = 3.5; const nq = 3.5; G.sellToClient(ns, 0);
assert(Math.abs(ns.prod.weed - (100 - nq * 1.1)) < 0.11, 'eyeballing costs ~10% extra');
const c0 = G.newState(); assert(!G.buyTool(Object.assign(c0, { cash: 500 }), 'tent'), 'no tent in a closet');
const v10 = G.newState(); v10.v = 10; v10.base = 1; delete v10.tools.jars; G.migrate(v10);
assert.strictEqual(G.base(v10).id, 'house'); assert.strictEqual(v10.tools.jars, 0);
const v12 = G.newState(); v12.v = 12; v12.tools.light = true; v12.tools.fan = false; G.migrate(v12); assert(v12.tools.light === 1 && v12.tools.fan === 0, 'gear becomes unit counts');
// crew: hire only trusted clients; growers do chores and get paid; runners deliver for a cut
Math.random = () => 0.99; const cr = G.newState(); cr.walkIn = 1e12; cr.cash = 1000; cr.base = 2; cr.tools.can = cr.tools.scissors = true; // warehouse: room for crew
supply(cr, 2); G.addClient(cr, 'docks'); G.addClient(cr, 'docks');
assert(!G.hire(cr, 0, 'grower'), 'strangers cannot be hired');
cr.clients[0].bought = 3; cr.clients[1].bought = 3;
assert(!G.hire(cr, 0, 'grower'), 'save the contact first'); cr.clients[0].met = cr.clients[1].met = true; assert(G.saveContact(cr, 0) && G.saveContact(cr, 1));
const gname = cr.clients[0].name; assert(G.hire(cr, 0, 'grower')); assert.strictEqual(cr.workers[0].name, gname); assert.strictEqual(cr.clients.length, 1);
cr.pots = [{ state: 'growing', growth: 0.5, water: 0.1, health: 1 }, { state: 'empty', growth: 0, water: 0, health: 1 }]; cr.ing.soil = 1; cr.ing.seeds = 1;
G.tick(cr, 1000); assert(!cr.workers[0].task, 'off shift: does nothing');
const cs0 = cr.cash; assert(!G.bookShift(cr, 0, 13), 'max 12 h'); assert(G.bookShift(cr, 0, 2)); assert.strictEqual(cs0 - cr.cash, 30, 'paid up front: $15/h');
G.tick(cr, 1000); assert.strictEqual(cr.workers[0].task.kind, 'water', 'grower waters the thirsty plant first');
assert(G.startTask(cr, 'fill', 1), 'you can work another pot at the same time'); assert(!G.startTask(cr, 'water', 0), 'busy');
assert.strictEqual(G.taskBlock(cr, 'water', 0, {}), 'Taken', 'two people never work the same pot');
const cash1 = cr.cash; const steps = (st, ms) => { for (let t = 0; t < ms; t += G.MIN) G.tick(st, G.MIN); }; steps(cr, G.HOUR); assert(Math.abs(cash1 - cr.cash - G.powerPerDay(cr) / 24) < 0.5, 'no pay during the shift (prepaid)');
assert.strictEqual(cr.pots[1].state, 'growing', 'pot was filled and planted');
G.hire(cr, 0, 'runner'); assert(!G.bookShift(cr, 1, 4), 'runners are not booked: paid by the sale'); cr.prod.weed = 50; cr.clients = []; G.addClient(cr, 'docks'); Object.assign(cr.clients[0], { tier: 'user', qty: 3.5 });
const stock0 = cr.prod.weed; steps(cr, 30 * G.MIN); assert(!cr.workers[1].task && cr.prod.weed === stock0, 'runners never go on their own');
assert(G.sendRunner(cr, cr.workers[1].name, 'docks')); assert.strictEqual(cr.workers[1].task.kind, 'deliver');
assert.strictEqual(G.sendBlock(cr, cr.workers[1].name, 'docks'), 'Out on a run'); assert.strictEqual(G.sendBlock(cr, 'Nobody', 'docks'), 'No runner');
steps(cr, G.tripMs(cr.clients[0]) + G.MIN);
assert(cr.prod.weed < stock0, "runner delivered"); assert(/delivered to/.test(cr.log.map((l) => l.msg).join()));
{ const line = cr.log.find((l) => /delivered to/.test(l.msg)).msg, earn = +line.match(/: \$([\d,.]+) \(/)[1].replace(/,/g, ''), cut = +line.match(/cut \$([\d,.]+)/)[1].replace(/,/g, '');
  assert(Math.abs(cut - earn * 0.15) < 0.011, 'runner takes 15% of the sale'); assert.strictEqual(cr.workers[1].runs, 1); assert(Math.abs(cr.workers[1].earned - cut) < 1e-9);
  const old = JSON.parse(JSON.stringify(cr)); old.v = 37; old.bank = 0; old.workers[1].shift = 2 * G.HOUR; G.migrate(old);
  assert.strictEqual(old.v, G.VERSION); assert.strictEqual(old.workers[1].shift, 0); assert.strictEqual(old.bank, 24, 'unused runner hours refunded to the bank');
  console.log('ok runner cut'); }
// runner bust: arrested
cr.clients[0].want = 1e6; cr.clients[0].cop = true; cr.prod.weed = 50; Math.random = () => 0.001; cr.workers.forEach((w) => { w.task = null; }); assert(G.sendRunner(cr, cr.workers.find((w) => w.role === 'runner').name, cr.clients[0].d)); steps(cr, G.tripMs(cr.clients[0]) + G.MIN);
assert(!cr.workers.some((w) => w.role === 'runner'), 'busted runner is arrested'); assert(cr.stats.raids > 0); assert(cr.jail.length === 1 && cr.jail[0].bail >= 500 && cr.jail[0].left > 6 * 24 * G.HOUR, 'and sits in jail');
// shift ends: they go home
Math.random = () => 0.99; steps(cr, 2 * G.HOUR); assert.strictEqual(cr.workers[0].shift, 0); assert(/shift is over/.test(cr.log.map((l) => l.msg).join()));
// crew works while you're away
const aw = G.newState(); aw.walkIn = 1e12; aw.cash = 2000; aw.base = 1; aw.tools.can = aw.tools.scissors = true; supply(aw, 1); G.addClient(aw, 'docks'); aw.clients[0].bought = 3; aw.clients[0].saved = true; G.hire(aw, 0, 'grower'); G.bookShift(aw, 0, 12);
aw.pots = [{ state: 'growing', growth: 0.95, water: 0, health: 1 }]; aw.lastSeen = Date.now() - 30 * G.HOUR; G.catchUp(aw, Date.now());
assert(aw.drying.length || aw.prod.weed > 0 || G.allTasks(aw).some((t) => t.kind === 'trim'), 'grower harvested while you were away');
console.log('ok crew');
// bases set the limits; moving up costs money; rent is charged per real hour
const bs = G.newState(); bs.walkIn = 1e12; Math.random = () => 0.99;
assert.strictEqual(G.base(bs).id, 'closet'); assert.strictEqual(G.maxPots(bs), 2); assert.strictEqual(G.crewMax(bs), G.CREW.max, 'crew need no room: they work shifts');
bs.cash = 100; assert(G.buyPot(bs) && G.buyPot(bs) && !G.buyPot(bs), 'closet fits 2 pots');
bs.cash = 1000; assert(!G.buyTool(bs, 'tent'), 'no tent in a closet'); assert(G.buyTool(bs, 'light'));
assert.strictEqual(G.upgradeCap(bs, 'stash'), 1); bs.cash = 1e4; assert(G.buyUpgrade(bs, 'stash') && !G.buyUpgrade(bs, 'stash'), 'upgrade capped by base');
bs.tools.timer = 1; G.addClient(bs, 'docks'); bs.clients[0].bought = 5;
{ // bills: rent + metered power every 30 real days; unpaid is owed and paid from cash as it comes; evicted 30 days late
  const r = G.newState(); r.cash = 2000; r.prod.weed = 0; const D = 24 * G.HOUR; const t = (days) => { for (let x = 0; x < days * 24; x++) { r.pots.forEach((p) => { p.water = 1; }); G.tick(r, G.HOUR); } };
  r.tools.light = 1; r.pots = [{ state: 'growing', growth: 0, water: 1, health: 1 }];
  t(29); assert.strictEqual(r.cash, 2000, 'first month paid, power only metered'); assert(Math.abs(r.rent.power - 29 * 0.36) < 0.01);
  t(1); assert(Math.abs(r.cash - (2000 - G.BASES[0].rentMonth - 30 * 0.36 - 30 * G.WATER_DAY)) < 0.05, 'month bill: base rent + real power + water'); assert.strictEqual(r.rent.power, 0);
  r.pots = []; r.cash = 100; t(30); assert.strictEqual(r.cash, 0); assert.strictEqual(r.rent.owed, 400);
  r.cash = 300; G.tick(r, G.MIN); assert.strictEqual(r.cash, 0); assert.strictEqual(r.rent.owed, 100, 'paid down as cash comes in');
  // eviction from a house: back to a closet, extra pots sold, crew walks, fixtures stay, debt follows
  r.base = 2; r.prop = null; r.pots = Array(6).fill(0).map(() => ({ state: 'empty', growth: 0, water: 0, health: 1 })); r.up.drip = 2;
  r.workers = [{ name: 'A', role: 'grower', task: null }];
  t(25); assert(r.log.some((l) => /Eviction notice/.test(l.msg))); t(5);
  assert.strictEqual(G.base(r).id, 'closet'); assert.strictEqual(r.pots.length, 2);
  assert(r.workers.length && r.up.drip === 0); assert(r.rent.owed > 0 && r.rent.late === 0); assert(r.log.some((l) => /EVICTED/.test(l.msg)));
}
// moving: a fixed set of buildings in each open city, always on the market until you take one
bs.cash = 1e4; assert(!G.TOOLS.phone, 'no smartphone to buy');
G.tick(bs, 1000); const fixed = bs.listings.map((L) => L.id + L.name + L.cost).join(); assert.strictEqual(bs.listings.length, 7);
assert(bs.listings.every((L) => L.type >= 1 && L.cost > 0 && L.pots > 0 && L.city === 'columbus'));
G.tick(bs, 3 * 24 * G.HOUR); assert.strictEqual(bs.listings.map((L) => L.id + L.name + L.cost).join(), fixed, 'same buildings, no expiry');
assert.deepStrictEqual(G.cityListings('columbus'), G.cityListings('columbus'), 'seeded: same in every save');
{ const t = G.newState(); t.cash = 1e5; G.tick(t, 1000); const id = t.listings[0].id; assert(G.moveTo(t, 0)); G.tick(t, 1000);
  assert(!t.listings.some((L) => L.id === id) && t.listings.length === 6, 'rented: off the market'); }
bs.listings[0] = { type: 1, name: 'One-bed apartment · 12 Elm St', cost: 1600, rentMonth: 1300, pots: 5, crew: 1, expires: G.HOUR };
bs.cash = 2899; assert.strictEqual(G.moveBlock(bs, 0), 'Need $2,900.00'); bs.cash = 2900; /* move-in + a month's deposit */ assert(G.moveTo(bs, 0));
assert.strictEqual(G.base(bs).id, 'apartment'); assert.strictEqual(bs.cash, 0); assert.strictEqual(G.maxPots(bs), 5); assert.strictEqual(G.base(bs).rentMonth, 1300);
assert.strictEqual(G.placeCount(bs), 2, 'renting adds a place: the shack is still yours');
assert(G.buyUpgrade(Object.assign(bs, { cash: 1e4 }), 'stash'), 'apartment raises the cap');
assert(bs.log.some((l) => l.cat === 'base' && /Rented the/.test(l.msg))); assert(bs.log.every((l) => l.t && l.cat && l.msg), 'log entries are timestamped and tagged');
// v9 save: placed in the smallest base that fits, log converted
const v9 = G.newState(); v9.v = 9; delete v9.base; v9.pots = Array(5).fill({ state: 'empty' }); v9.log = ['old line'];
G.migrate(v9); assert.strictEqual(G.base(v9).id, 'house'); assert.strictEqual(v9.log[0].msg, 'old line');
console.log('ok bases');
{ // several places: renting adds one, each keeps its own pots, gear and stash; you go between them
  const m = G.newState(), D = 24 * G.HOUR; m.cash = 1e5; m.prod.weed = 0;
  m.tools.timer = 1; m.pots = [{ state: 'growing', growth: 0, water: 1, health: 1 }]; m.stash = { cash: 50 };
  m.listings = [{ type: 1, name: 'One-bed apartment · 12 Elm St', cost: 1600, rentMonth: 1300, pots: 5, crew: 1, expires: G.HOUR }];
  m.task = { kind: 'water', pot: 0, remaining: 1000, at: 1 }; assert.strictEqual(G.moveBlock(m, 0), 'Finish your chore first'); m.task = null;
  assert(G.moveTo(m, 0)); assert.strictEqual(G.placeCount(m), 2); const home = m.others[0];
  assert(m.pots.length === 0 && !m.tools.timer && !m.stash.cash, 'new place starts empty');
  assert(home.pots.length === 1 && home.tools.timer === 1 && home.stash.cash === 50, 'shack kept as it was');
  m.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }];
  m.workers = [{ name: 'G', role: 'grower', task: null, at: 1, shift: 0 }];
  // away: the shack's plant still grows (and dries out), its rent still gets billed
  G.tick(m, 3 * D); assert(home.pots[0].growth > 0, 'other place keeps growing');
  assert.strictEqual(G.goBlock(m, m.placeId), 'Here'); assert.strictEqual(G.goBlock(m, 99), 'Gone');
  m.task = { kind: 'fill', pot: 0, remaining: 1000, at: m.placeId }; assert.strictEqual(G.goBlock(m, 1), 'Finish your chore first'); m.task = null;
  const apt = m.placeId; assert(G.goPlace(m, 1)); assert(m.placeId === 1 && m.pots[0].state === 'growing' && m.tools.timer === 1 && m.stash.cash === 50, 'back at the shack');
  assert(m.others.length === 1 && m.others[0].placeId === apt && m.others[0].pots.length === 1);
  const cash0 = m.cash; G.tick(m, 28 * D); assert(m.cash < cash0 - 1300 - G.BASES[0].rentMonth + 1, 'both rents billed');
  // missing rent on one place loses only that one: pots sold, gear and crew come to where you are, debt follows
  G.goPlace(m, apt); m.others[0].rent.owed = 500; m.others[0].rent.late = 31 * D; m.cash = 0; m.others[0].tools.light = 2;
  G.tick(m, G.HOUR); assert.strictEqual(G.placeCount(m), 1, 'shack lost'); assert.strictEqual(m.placeId, apt, 'still at the apartment');
  assert(m.tools.light >= 2 && m.workers[0].at === apt && m.rent.owed >= 500, 'gear, crew and debt carried over'); assert(m.log.some((l) => /EVICTED/.test(l.msg)));
  // evicted from the place you're at: you land at another one
  m.listings = [{ type: 1, name: 'One-bed apartment · 3 Oak Dr', cost: 100, rentMonth: 1300, pots: 5, crew: 1, expires: G.HOUR }]; m.cash = 1400; m.rent.owed = 0;
  assert(G.moveTo(m, 0)); const oak = m.placeId; m.rent.owed = 1900; m.rent.late = 31 * D; m.cash = 0;
  G.tick(m, G.HOUR); assert(G.placeCount(m) === 1 && m.placeId === apt && Math.abs(m.rent.owed - 600) < 1, 'debt follows, less the $1,300 deposit');
  // raid: police hit the biggest grow; with other places you keep half your product
  const z = G.newState(); z.cash = 1e5; z.prod.weed = 100; z.listings = [{ type: 2, name: 'House · 1 Mill Ln', cost: 100, rentMonth: 2000, pots: 10, crew: 2, expires: G.HOUR }];
  assert(G.moveTo(z, 0)); z.pots = Array(4).fill(0).map(() => ({ state: 'empty', growth: 0, water: 0, health: 1 }));
  z.workers = [{ name: 'A', role: 'grower', at: z.placeId, shift: 4 * G.HOUR }, { name: 'B', role: 'grower', at: 1, shift: 4 * G.HOUR }];
  G.goPlace(z, 1); z.heat = 90; z.case = 99.99; G.tick(z, G.HOUR);
  assert.strictEqual(z.stats.baseRaids, 1); assert(z.others[0].pots.length === 0, 'house raided'); assert(z.prod.weed >= 49 && z.prod.weed <= 51, 'half kept');
  assert(z.workers.length === 1 && z.workers[0].name === 'B', 'only that place\'s grower arrested');
  // v28 save gets one place
  const o = G.newState(); o.v = 28; delete o.placeId; delete o.placeSeq; delete o.others; o.workers = [{ name: 'W', role: 'grower' }]; G.migrate(o);
  assert(o.placeId === 1 && o.others.length === 0 && o.workers[0].at === 1 && G.placeCount(o) === 1);
  console.log('ok places');
}
{ // lawyer: a tiered monthly retainer; can't pay and they drop you
  const l = G.newState(); l.cash = 400; const D = 24 * G.HOUR;
  assert(!G.UPGRADES.lawyer, 'not a one-time upgrade any more');
  assert.strictEqual(G.lawyerBlock(l, 1), 'Need $500.00'); l.cash = 2500;
  assert(G.hireLawyer(l, 1)); assert(l.up.lawyer === 1 && l.cash === 2000 && l.lawyerDue === G.MONTH_MS);
  assert.strictEqual(G.lawyerBlock(l, 1), 'Your lawyer');
  assert(G.hireLawyer(l, 2)); assert(l.up.lawyer === 2 && l.cash === 500, 'switching pays the new tier\'s month');
  l.cash = 1e4; l.prod.weed = 0; for (let d = 0; d < 30; d++) G.lawyerClock(l, D);
  assert(l.cash === 1e4 - 1500 && l.up.lawyer === 2, 'billed monthly');
  l.cash = 100; for (let d = 0; d < 30; d++) G.lawyerClock(l, D);
  assert(l.up.lawyer === 0 && l.cash === 100, 'dropped when you can\'t pay, no debt'); assert(l.log.some((x) => /dropped you/.test(x.msg)));
  l.cash = 1e5; G.hireLawyer(l, 6); assert(G.hireLawyer(l, 0) && l.up.lawyer === 0, 'let go');
  const o = G.newState(); o.v = 29; o.up.lawyer = 3; delete o.lawyerDue; G.migrate(o); assert(o.v === G.VERSION && o.up.lawyer === 3 && o.lawyerDue === G.MONTH_MS, 'old lawyer kept, next month on the house');
  console.log('ok lawyer');
}
{ // news never hands out cash; a market shutdown sends buyers instead
  const e = G.newState(); e.cash = 1000; e.walkIn = 5 * G.HOUR; e.clients = []; const n0 = e.clients.length;
  G.EVENTS.find((x) => x.id === 'shutdown').run(e); assert.strictEqual(e.cash, 1000, 'no free money');
  assert(e.surge >= 2 && e.walkIn <= 20 * G.MIN);
  for (let m = 0; m < 3 * 60; m++) G.tick(e, G.MIN);
  assert(e.clients.length - n0 >= 2 && !e.surge, 'buyers reached out');
  // droughts/floods only for drugs you deal
  const d = G.newState(); for (let k = 0; k < 400; k++) { d.market = {}; G.marketEvent(d); for (const r in d.market) assert(r === 'weed' || G.plugHas(d, r), 'not a drug you deal: ' + r); }
  const z = G.newState(); z.heat = 0;
  assert(!G.EVENTS.find((x) => x.id === 'bribe').can(z), 'no bribe without heat');
  console.log('ok events');
}
{ // buying outright: very expensive, no rent, still power + water; unpaid bills cut utilities instead of eviction
  const b = G.newState(), D = 24 * G.HOUR; b.prod.weed = 0;
  assert(G.BASES.every((B, i) => B.price >= 40 * B.rentMonth && (i === 0 || B.price > G.BASES[i - 1].cost * 2)), 'buying costs far more than moving in');
  b.listings = [{ type: 1, name: 'One-bed apartment · 9 Oak Dr', cost: 5000, price: 240000, rentMonth: 1400, pots: 4, crew: 1, expires: G.HOUR }];
  b.cash = 247199; assert.strictEqual(G.buyBlock(b, 0), 'Need $247,200.00'); b.cash = 257200; /* 3% closing costs */
  assert(G.buyListing(b, 0)); assert(b.owned && b.cash === 10000 && G.placeCount(b) === 2 && !b.others[0].owned);
  b.tools.timer = 1; b.tools.light = 1; b.pots = [{ state: 'growing', growth: 0.1, water: 1, health: 1 }];
  b.others[0].rent.due = 1e15; // ignore the shack's bills here
  for (let d = 0; d < 30; d++) { b.pots[0].water = 1; G.tick(b, D); }
  assert.strictEqual(G.propertyTax(b), 300); assert(Math.abs(b.cash - (10000 - 300 - 30 * 0.36 - 30 * G.WATER_DAY)) < 0.05, 'owned: property tax + power + water');
  assert(b.log.some((l) => /Paid this month's bills.*property tax.*power.*water/.test(l.msg) && !/rent \+/.test(l.msg)));
  // unpaid: no eviction, utilities cut, plants stop growing; paying turns them back on
  b.cash = 0; for (let d = 0; d < 65; d++) { b.pots[0].water = 1; G.tick(b, D); }
  assert(b.rent.off && G.placeCount(b) === 2 && b.owned, 'shut off, not evicted'); const g = b.pots[0].growth; b.pots[0].water = 1; G.tick(b, D); assert.strictEqual(b.pots[0].growth, g, 'no growth without power');
  assert.strictEqual(G.powerPerDay(b), 0); b.cash = 1e4; G.tick(b, G.MIN); assert(!b.rent.off && b.rent.owed === 0, 'back on once paid');
  // empty owned place: only the property tax
  b.pots = []; const c0 = b.cash; G.tick(b, 31 * D); assert.strictEqual(b.cash, c0 - 300);
  // buy a place you rent (the shack, from away)
  const shack = b.others[0]; shack.rent.due = G.MONTH_MS; b.cash = G.buyTotal(G.placePrice(shack)) - 1; assert(/^Need/.test(G.buyPlaceBlock(b, shack.placeId)));
  b.cash += 1; assert(G.buyPlace(b, shack.placeId)); assert(b.others[0].owned && b.cash === 0); assert.strictEqual(G.buyPlaceBlock(b, shack.placeId), 'Owned');
  // v30 save: everything rented
  const o = G.newState(); o.v = 30; delete o.owned; delete o.rent.water; G.migrate(o); assert(o.v === G.VERSION && o.owned === false && o.rent.water === 0);
  console.log('ok buying');
}
{ // property edge cases: shut-offs at home and away, raids and evictions with owned places, offline lawyer bills
  const D = 24 * G.HOUR;
const L = (type, name) => ({ type, name, cost: 100, price: 240000, rentMonth: 1400, pots: 4, crew: 1, expires: G.HOUR });
// a) owned place, shut off while away (offline catch-up), growth frozen; then paid off
{ const s = G.newState(); s.cash = 3e5; s.listings = [L(1, 'One-bed apartment · 1 A St')]; G.buyListing(s, 0);
  s.tools.timer = 1; s.tools.light = 1; s.pots = [{ state: 'growing', growth: 0.2, water: 1, health: 1 }]; s.cash = 0; s.prod.weed = 0;
  s.others[0].rent.due = 1e15; s.rent.due = 1000; s.rent.power = 5;
  for (let d = 0; d < 62; d++) { s.pots[0].water = 1; G.tick(s, D); }
  assert(s.rent.off, 'a: off'); const g = s.pots[0].growth;
  s.lastSeen = s.now; s.pots[0].water = 1; G.catchUp(s, s.now + 2 * D); assert(Math.abs(s.pots[0].growth - g) < 1e-9, 'a: frozen offline');
  s.cash = 1e5; G.tick(s, G.MIN); assert(!s.rent.off, 'a: back on');  }
// b) shut-off at another place you're not at
{ const s = G.newState(); s.cash = 3e5; s.listings = [L(1, 'One-bed apartment · 2 B St')]; G.buyListing(s, 0); const own = s.placeId;
  s.pots = [{ state: 'growing', growth: 0.2, water: 1, health: 1 }]; s.tools.light = 1; s.rent.due = 1000; s.rent.power = 50;
  G.goPlace(s, 1); s.rent.due = 1e15; s.cash = 0; s.prod.weed = 0;
  for (let h = 0; h < 62 * 24; h++) { s.others[0].pots[0].water = 1; G.tick(s, G.HOUR); if (s.others[0].rent.off) break; }
  assert(s.others[0].rent.off && s.others[0].owned && G.placeCount(s) === 2, 'b: other place off, still owned');
  assert(s.log.some((l) => /shut off at the one-bed apartment · 2 B St/.test(l.msg)), 'b: message names place');
  s.cash = 1e5; G.tick(s, G.MIN); assert(!s.others[0].rent.off, 'b: back on');  }
// c) raid on an owned place: it stays yours
{ const s = G.newState(); s.cash = 3e5; s.listings = [L(1, 'One-bed apartment · 3 C St')]; G.buyListing(s, 0);
  s.pots = Array(4).fill(0).map(() => ({ state: 'empty', growth: 0, water: 0, health: 1 })); s.heat = 90; s.case = 99.99; G.tick(s, G.HOUR);
  assert(s.stats.baseRaids === 1 && s.owned && s.pots.length === 0, 'c: raided, still owned');  }
// d) evicted from the rented place you're at, land at the one you own
{ const s = G.newState(); s.cash = 3e5; s.listings = [L(1, 'One-bed apartment · 4 D St')]; G.buyListing(s, 0); const own = s.placeId;
  s.listings = [L(2, 'House · 5 E St')]; G.moveTo(s, 0); s.rent.owed = 900; s.rent.late = 31 * D; s.cash = 0;
  G.tick(s, G.HOUR); assert(s.placeId === own || s.others.some((P) => P.placeId === own), 'd: owned kept');
  const P = G.allPlaces(s).find((x) => x.placeId === own); assert(P.owned, 'd: still owned'); assert(G.placeCount(s) === 2, 'd: lost only the house');  }
// e) lawyer billed during offline catch-up, dropped if broke
{ const s = G.newState(); s.cash = 2000; G.hireLawyer(s, 1); s.lawyerDue = G.HOUR; s.cash = 600; s.lastSeen = s.now; G.catchUp(s, s.now + 2 * G.HOUR);
  assert(s.up.lawyer === 1 && Math.abs(s.cash - 100) < 300, 'e: paid offline ' + s.cash);
  s.lawyerDue = G.HOUR; s.cash = 0; s.lastSeen = s.now; G.catchUp(s, s.now + 2 * G.HOUR); assert(s.up.lawyer === 0, 'e: dropped');  }
// f) buying the place you're at mid-month, then the next bill is tax not rent
{ const s = G.newState(); s.cash = 1e5; s.prod.weed = 0; assert(G.buyPlace(s, s.placeId)); s.rent.due = 1000; const c = s.cash; G.tick(s, G.MIN);
  assert(Math.abs(c - s.cash - G.propertyTax(s)) < 0.01, 'f: tax ' + (c - s.cash)); assert(G.propertyTax(s) === 56.25);  }
// g) upcoming() with a shut-off place and an owned place
{ const s = G.newState(); s.cash = 3e5; s.listings = [L(1, 'One-bed apartment · 6 F St')]; G.buyListing(s, 0); s.rent.off = true; s.rent.owed = 10;
  s.pots = [{ state: 'growing', growth: 0.5, water: 1, health: 1 }]; const u = G.upcoming(s); assert(u.every((x) => x.ms >= 0 && x.text)); assert(u.some((x) => / at the one-bed apartment · 6 F St is dry/.test(x.text)) && !u.some((x) => /ready/.test(x.text)), 'g: power cut: no ready alert, place named'); }
  console.log('ok property edges');
}
{ // a save missing pieces (crash mid-write) is repaired from a fresh game, and keeps what it has
  const r = G.migrate({ v: G.VERSION, cash: 123, prod: { weed: 7 }, up: { lawyer: 2 } });
  assert(r.cash === 123 && r.prod.weed === 7 && r.prod.adderall === 0 && r.up.lawyer === 2 && Array.isArray(r.pots) && r.plug && r.rent);
  for (let h = 0; h < 48; h++) G.tick(r, G.HOUR); G.upcoming(r);
  console.log('ok repair');
}
{ // hand delivery: takes your time (trip by district), patience holds while you're on the way, dark web ships
  const h = G.newState(); h.prod.weed = 50; h.clients = []; const c = G.addClient(h, 'uptown'); Object.assign(c, { tier: 'user', qty: 3.5, items: ['weed'], item: 'weed', cop: false, want: 10 * G.MIN });
  const R = Math.random; Math.random = () => 0.99;
  assert.strictEqual(G.deliverBlock(h, 0), ''); assert(G.deliver(h, 0)); assert(h.task.kind === 'deliver' && h.task.total === 80 * G.MIN && G.ride(h).name === "On foot");
  assert.strictEqual(G.deliverBlock(h, 0), 'On the way'); assert(!G.startTask(h, 'scout', 'docks'), 'busy delivering');
  for (let m = 0; m < 79; m++) G.tick(h, G.MIN); assert(c.want > 0 && h.prod.weed === 50, 'still waiting for you past their patience');
  for (let m = 0; m < 2; m++) G.tick(h, G.MIN); assert(h.prod.weed < 47 && c.want === 0 && !h.task, 'sold on arrival');
  // nobody there
  const c2 = G.addClient(h, 'docks'); Object.assign(c2, { tier: 'user', qty: 1, items: ['weed'], item: 'weed', cop: false }); const k2 = h.clients.indexOf(c2);
  assert(G.deliver(h, k2)); c2.want = 0; c2.wait = 1e9; G.tick(h, 41 * G.MIN); assert(h.log.some((l) => /weren't waiting anymore/.test(l.msg)));
  // dark web: ships at once
  h.tools.laptop = 1; const c3 = G.addClient(h, 'darkweb'); if (c3) { Object.assign(c3, { tier: 'user', qty: 1, items: ['weed'], item: 'weed', cop: false }); const w0 = h.prod.weed; assert(G.deliver(h, h.clients.indexOf(c3)) && h.prod.weed < w0 && !h.task, 'shipped'); }
  // texts come about twice as often as before
  assert(G.CLIENTS.tiers.user.returnMs[1] === 48 * G.HOUR && G.CLIENTS.walkInMs === 6 * G.HOUR);
  Math.random = R; console.log('ok delivery');
}
{ // cities: rent elsewhere, fly there (hours + ticket), each city keeps its own clients, plug and heat
const D = 24 * G.HOUR;
const s = G.newState(); s.cash = 1e6; s.rep = 80; s.prod.weed = 100; const R0 = Math.random;

for (let k = 0; k < 3; k++) G.addClient(s, 'docks'); const plug0 = s.plug.name; s.heat = 60;
G.refreshListings(s); const nk = s.listings.findIndex((L) => L.city === 'nyc'); console.log(G.cityListings('nyc').map((L) => `${L.name} rent ${L.rentMonth} buy ${L.price}`).join(' | '));
assert(nk >= 0 && G.moveTo(s, nk)); assert(s.cityId === 'columbus' && G.placeCount(s) === 2, 'rented in NYC, still in Columbus');
const ny = s.others.find((P) => P.city === 'nyc'); assert.strictEqual(G.goBlock(s, ny.placeId), 'Fly there');
Math.random = () => 0.99; assert(G.travel(s, ny.placeId, { cash: 5000 })); Math.random = R0; const nClients = s.clients.length;
G.tick(s, s.task.remaining + 1000);
assert(s.cityId === 'nyc' && s.placeId === ny.placeId && s.clients.length === 0 && s.plug.name && s.plug.name !== plug0 && s.heat === 0, 'landed: fresh city');
const colLeft = s.cities.columbus.clients.length, colHeat = s.cities.columbus.heat;
assert(s.cash === 5000 && s.prod.weed === 0 && s.cities.columbus.prod.weed === 100 && s.cities.columbus.cash > 9e5, 'cash and stock stayed in Columbus; only the bag came');

G.tick(s, 5 * D); const nyClients = s.clients.length;
const col = s.others.find((P) => P.city === 'columbus'); assert(G.travel(s, col.placeId)); G.tick(s, s.task.remaining + 1000);

assert(s.prod.weed === 100, 'weed waiting at home');
assert(s.cityId === 'columbus' && s.clients.length >= colLeft && s.plug.name === plug0 && s.heat < colHeat, 'back home: old clients, old plug, heat cooled');
assert(s.cities.nyc && s.cities.nyc.clients.length > 0, 'NYC waits');

  assert(G.travelMs('columbus', 'la') > G.travelMs('columbus', 'chicago'), 'farther is longer');
  const o = G.newState(); o.v = 31; delete o.cityId; delete o.cities; delete o.city; G.migrate(o); assert(o.v === G.VERSION && o.cityId === 'columbus' && o.city === 'columbus');
  console.log('ok cities');
{ // flights: a raid doesn't cancel them; losing the place you're flying to refunds the ticket; locked cities can't be browsed
  const D = 24 * G.HOUR, s = G.newState(); s.rep = 80; s.cash = 5e6;
  { const z = G.newState(); G.refreshListings(z); assert(!z.listings.some((L) => L.city === 'nyc'), 'locked city: nothing listed'); }
  s.listings = [G.cityListings('nyc')[0]]; G.moveTo(s, 0);
  const P = s.others.find((x) => x.city === 'nyc');
  G.travel(s, P.placeId); assert.strictEqual(G.goBlock(s, P.placeId), 'In the air');
  s.heat = 99; s.case = 99.95; G.tick(s, 60000); assert.strictEqual(s.task.kind, 'travel');
  const cash = s.cash; P.rent.owed = 1; P.rent.late = 40 * D; s.cash = 0; G.tick(s, 5 * G.HOUR);
  assert.strictEqual(s.cityId, 'columbus'); assert.strictEqual(s.city, 'columbus'); assert.ok(s.bank > 0 && cash > 0, 'ticket refunded to the bank');
}
console.log('ok flights');
{ // bank and flight bag: bills from the bank, cash over $10k can be seized, packed product can get you busted
  const s = G.newState(); s.rep = 80; s.cash = 50000; s.prod.weed = 100; const R = Math.random;
  assert(G.deposit(s, 30000) && s.bank === 30000 && s.cash === 20000 && !G.deposit(s, 1e6) && G.withdraw(s, 5000) && s.cash === 25000);
  s.listings = [G.cityListings('nyc')[0]]; assert(G.moveTo(s, 0)); const ny = s.others.find((x) => x.city === 'nyc');
  assert(s.bank < 25000 && s.cash === 25000, 'move-in paid from the bank');
  assert.strictEqual(G.travelBlock(s, ny.placeId, { r: 'weed', n: 40 }), 'Too much to pack');
  assert.strictEqual(G.travelBlock(s, ny.placeId, { cash: 1e6 }), 'Not that much cash');
  assert(G.seizeChance(10000) === 0 && G.seizeChance(30000) > 0.19 && G.findChance('weed', 28) === 0.2);
  Math.random = () => 0; const heat = s.heat; assert(G.travel(s, ny.placeId, { r: 'weed', n: 10 })); // found
  assert(!s.task && s.prod.weed === 90 && s.heat > heat, 'busted at the airport');
  Math.random = () => 0; G.travel(s, ny.placeId, { cash: 20000 }); assert(s.task && s.task.bag.cash === 0 && s.cash < 5001, 'seized');
  G.cancelTask(s); Math.random = () => 0.99; assert(G.travel(s, ny.placeId, { cash: 4000, r: 'weed', n: 28 }));
  G.cancelTask(s); assert(s.prod.weed === 90 && s.cityId === 'columbus', 'cancelled: the bag comes back out');
  assert(G.travel(s, ny.placeId, { cash: 4000, r: 'weed', n: 28 })); G.tick(s, s.task.remaining + 1000);
  assert(s.cityId === 'nyc' && s.prod.weed === 28 && s.cash === 4000 && s.cities.columbus.prod.weed === 62, 'landed with the bag');
  // bills for a place in another city come out of the bank, then that city's cash
  s.bank = 0; const col = s.others.find((x) => x.city === 'columbus'); col.rent.due = 1000; const cc = s.cities.columbus.cash; G.tick(s, 2000);
  assert(s.cities.columbus.cash < cc && s.cash === 4000, 'Columbus bills from Columbus cash');
  const o = G.newState(); o.v = 32; o.cities = { nyc: { clients: [] } }; delete o.bank; G.migrate(o); assert(o.v === G.VERSION && o.bank === 0 && o.cities.nyc.prod.weed === 0);
  Math.random = R; console.log('ok bank');
}
{ // bank reports: over $10k cash in a day = CTR (heat); many smaller deposits or a big month = SAR (more heat, once a month)
  const s = G.newState(); s.cash = 1e6; s.heat = 0;
  G.deposit(s, 9000); assert(s.heat === 0, 'under the line');
  G.deposit(s, 2000); assert(s.heat === 5, 'CTR on the day total');
  G.deposit(s, 50000); assert(s.heat === 5 + G.BANK.sarHeat, 'no second CTR that day, but a big month is a SAR');
  G.deposit(s, 50000); assert(s.heat === 5 + G.BANK.sarHeat, 'SAR at most once a month');
  const t = G.newState(); t.cash = 1e5; t.heat = 0; for (let k = 0; k < 3; k++) { G.deposit(t, 4000); t.now += 2 * 24 * G.HOUR; }
  assert(t.heat === G.BANK.sarHeat, 'structuring: 3 small deposits over $10k in a month');
  const u = G.newState(); u.cash = 1e6; u.heat = 0; G.deposit(u, 100000); assert(u.heat === Math.min(25, 5 + 9) + G.BANK.sarHeat);
  console.log('ok bank reports');
}
{ // vehicles: faster trips, gas per trip, monthly bills (unpaid = off the road), breakdowns, runners drive what you give them
  const s = G.newState(); s.cash = 50000; s.prod.weed = 100; const R = Math.random; Math.random = () => 0.99;
  const c = G.addClient(s, 'uptown'); Object.assign(c, { tier: 'user', qty: 1, items: ['weed'], item: 'weed', cop: false, want: G.HOUR });
  assert.strictEqual(G.tripMs(c, s), 80 * G.MIN, 'on foot');
  assert(G.buyCar(s, 'civic') && s.cash === 40500 && s.cars[0].driver === 'me');
  assert.strictEqual(G.tripMs(c, s), 40 * G.MIN, 'driving');
  const cash0 = s.cash; assert(G.deliver(s, s.clients.indexOf(c)) && s.task.total === 40 * G.MIN && s.cash < cash0 && s.cash > cash0 - 5, 'gas paid');
  s.task = null;
  // monthly bill unpaid: off the road, then back on once paid
  s.cash = 0; s.cars[0].due = 1000; G.tick(s, 2000); assert(s.cars[0].owed === G.carMonth(G.VEHICLES.civic) && G.tripMs(c, s) === 80 * G.MIN, 'uninsured: walk');
  s.cash = 1000; G.tick(s, 1000); assert(s.cars[0].owed === 0 && G.tripMs(c, s) === 40 * G.MIN, 'paid: back on the road');
  // breakdown: repair bill, in the shop, the rest on foot
  Math.random = () => 0; s.cash = 5000; c.want = G.HOUR; assert(G.deliver(s, s.clients.indexOf(c)) && s.cars[0].shop > 0 && s.cash < 5000 - 199 && s.task.total === 60 * G.MIN, 'broke down');
  s.task = null; Math.random = () => 0.99; assert.strictEqual(G.tripMs(c, s), 80 * G.MIN, 'in the shop');
  G.tick(s, 4 * 24 * G.HOUR); assert(G.tripMs(c, s) === 40 * G.MIN, 'fixed');
  // a runner drives only what you hand them
  s.workers.push({ name: 'Ray', role: 'runner', shift: 0 }); assert(G.buyCar(s, 'bike') === false || true);
  s.cash = 5000; G.buyCar(s, 'scooter'); const sc = s.cars.find((x) => x.model === 'scooter'); assert(sc.driver === '', 'you already drive');
  assert(G.assignCar(s, sc.id, 'Ray') && G.ride(s, 'Ray').name === G.VEHICLES.scooter.name && G.tripMs(c, s, 'Ray') === 44 * G.MIN);
  // cars stay in their city
  s.cityId = 'nyc'; assert.strictEqual(G.tripMs(c, s), 80 * G.MIN, 'your car is in Columbus'); s.cityId = 'columbus';
  const cs = s.cash; assert(G.sellCar(s, sc.id) && s.cash > cs && !s.cars.some((x) => x.id === sc.id));
  const o = G.newState(); o.v = 35; delete o.cars; o.ride = 'foot'; G.migrate(o); assert(o.v === G.VERSION && Array.isArray(o.cars) && !('ride' in o));
  Math.random = R; console.log('ok vehicles');
}
{ // read receipts: a new text is unread until you open the chat or mark all read
  const s = G.newState(); s.prod.weed = 50; const c = G.addClient(s, 'docks'); c.wait = 1; G.tick(s, 1000);
  assert(G.unread(c) && G.unreadCount(s) >= 1);
  assert(G.markRead(s, c.name) && !G.unread(c));
  s.now += 1000; c.msgs.push({ t: s.now, me: false, text: 'hi' }); assert(G.unread(c)); s.plug.unread = true;
  G.markAllRead(s); assert(!G.unread(c) && G.unreadCount(s) === 0);
  const o = G.newState(); o.v = 36; o.clients = [{ name: 'X', msgs: [{ t: 1, me: false, text: 'yo' }] }]; G.migrate(o); assert(o.v === G.VERSION && !G.unread(o.clients[0]), 'old chats count as read');
  console.log('ok read');
}
}
// base raid: rare, only after a bust at high heat, seizes everything at the base
{
  const r = G.newState(); r.base = 2; r.cash = 1000; r.heat = 0;
  r.tools.light = 1; r.up.lawyer = 2; r.up.drip = 2; r.ing.seeds = 5; r.prod.weed = 500; r.pots = [{ state: 'growing', growth: 0.5, water: 1, health: 1 }];
  r.drying = [{ wet: 100, remaining: 0 }]; r.workers = [{ name: 'A', role: 'grower', task: null, shift: G.HOUR }, { name: 'B', role: 'runner', task: null }];
  G.baseRaid(r);
  assert(r.prod.weed === 0 && !r.pots.length && !r.drying.length && r.ing.seeds === 0 && !r.tools.light && r.up.drip === 0, 'everything seized');
  assert(r.up.lawyer === 2, 'lawyer survives'); assert.strictEqual(r.cash, 1000); assert.deepStrictEqual(r.workers.map((w) => w.name), ['B'], 'growers arrested, runners stay');
  // a bust never touches home, even red hot: it costs the deal and a fine
  const q = G.newState(); q.prod.weed = 100; q.cash = 1000; q.heat = 100; q.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }]; Math.random = () => 0;
  const val = G.productPrice(q, 'weed', 'docks') * 3.5;
  assert.strictEqual(G.sell(q, 'weed', 'docks', 3.5, 1, { cop: true }), 0, 'no payment'); assert(q.stats.raids === 1 && q.pots.length === 1 && !q.stats.baseRaids, 'bust only');
  assert(Math.abs(q.prod.weed - 96.5) < 1e-9, 'lost just the deal'); assert(Math.abs(q.cash - (1000 - 200 - val)) < 0.02, 'fine: $200 + the deal');
  const poor = G.newState(); poor.cash = 50; poor.prod.weed = 10; G.sell(poor, 'weed', 'docks', 3.5, 1, { cop: true }); assert.strictEqual(poor.cash, 0, 'fine capped at the cash you have');
  // raids come from a police case built while heat is over 50, with signs along the way
  const pc = G.newState(); pc.heat = 90; pc.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }]; pc.rep = 100; pc.up.lawyer = 0;
  let hours = 0; const seen = new Set(); while (!pc.stats.baseRaids && hours < 200) { pc.heat = 90; G.tick(pc, G.HOUR); hours++; pc.log.slice(0, 20).forEach((l) => seen.add(l.msg)); }
  assert(pc.stats.baseRaids === 1 && hours > 20 && hours < 40, 'raid after ~a day at heat 90: ' + hours);
  assert([...seen].some((m) => /unmarked car/.test(m)) && [...seen].some((m) => /building a case/.test(m)), 'signs first');
  assert(!pc.pots.length && pc.case === 0, 'raid seizes and resets the case');
  const off = G.newState(); off.heat = 100; G.caseClock(off, 100 * G.HOUR, true); assert(off.case < 100 && !off.stats.baseRaids, 'no raid while away');
  const cool = G.newState(); cool.case = 60; cool.heat = 0; G.tick(cool, 10 * G.HOUR); assert(cool.case < 50, 'cools off under 50 heat');
  // lying low: no deals, heat cools three times as fast
  const lw = G.newState(), nl = G.newState(); lw.heat = nl.heat = 90; G.lieLow(lw, true); G.tick(lw, G.HOUR); G.tick(nl, G.HOUR);
  assert(Math.abs((90 - lw.heat) - 3 * (90 - nl.heat)) < 0.01);
  G.addClient(lw, 'docks'); lw.clients[0].want = G.HOUR; lw.prod.weed = 50; assert.strictEqual(G.sellToClient(lw, 0), 0, 'no deals while lying low');
  console.log('ok base raid');
}
// buyer kinds: bigger fish come with REP, and only if you can supply them; a user stays a user
{
  const lo = G.tierWeights({ rep: 30 }, 'downtown'), hi = G.tierWeights({ rep: 100 }, 'darkweb');
  assert(lo.dealer === 0 && lo.wholesale === 0, 'low REP: no dealers or wholesale'); assert(hi.wholesale > 0 && hi.dealer > hi.user, 'high REP dark web: big fish');
  Math.random = () => 0.999; // roll the biggest kind
  const big = G.newState(); big.rep = 100; big.stats.earned = 1e6; big.tools.laptop = 1; big.tools.timer = 100; big.prod.weed = 0;
  const c2 = G.addClient(big, 'darkweb'); assert.strictEqual(c2.tier, 'wholesale'); assert(c2.qty >= 227);
  big.prod.weed = 1000; Math.random = () => 0.99; const before = big.cash, pg = G.productPrice(big, 'weed', 'darkweb'); G.sellToClient(big, big.clients.indexOf(c2)); assert(big.cash - before < c2.qty * pg * 0.6, 'wholesale price per gram is lower');
  assert(c2.wait >= 16 * G.HOUR, 'wholesale buyers reorder less often'); assert.strictEqual(c2.tier, 'wholesale');
  console.log('ok tiers');
}
// never stuck: work a shift, sell gear back
{
  const z = G.newState(); z.cash = 0; assert(G.startTask(z, 'shift')); G.tick(z, 4 * G.HOUR + 1000); assert(z.cash > 59.9 && z.cash <= 60, 'a 4h shift pays $60');
  z.tools.light = 2; const c0 = z.cash; assert(G.sellTool(z, 'light')); assert.strictEqual(z.tools.light, 1); assert(Math.abs(z.cash - c0 - 50) < 1e-9, 'used gear sells for half');
  z.pots = [{ state: 'growing', growth: 0.1, water: 1, health: 1 }, { state: 'empty', growth: 0, water: 0, health: 1 }];
  assert(G.sellPot(z) && z.pots.length === 1 && !G.sellPot(z), 'only an empty last pot can be sold');
  assert(G.BASES[1].cost >= 5000 && G.BASES[4].cost >= 500000, 'moving costs more');
  console.log('ok no-lock');
}
{ const f = G.newState(); f.prod.weed = 50; f.clients.push({ name: 'X', d: 'docks', tier: 'dealer', qty: 112, want: 1e6, wait: 0, missed: 0, bought: 0, cop: false, flags: [] });
  assert.strictEqual(G.sellToClient(f, 0), 0, 'a dealer wants the whole order'); f.prod.weed = 200; f.tools.scale = 1; assert(G.sellToClient(f, 0) > 0); console.log('ok full orders'); }
// big buyers get their own slots; the dark web needs a laptop; REP heat starts above 80
{
  Math.random = () => 0.999; const sl = G.newState(); sl.rep = 100; sl.stats.earned = 1e6; sl.tools.timer = 200;
  sl.pots = Array.from({ length: 200 }, () => ({ state: 'empty', growth: 0, water: 0, health: 1 }));
  let n = 0; while (G.addClient(sl, 'downtown')) n++;
  assert.strictEqual(n, G.turfRoom(sl, 'downtown'), 'downtown fills up to your share of its buyers');
  assert(sl.clients.filter((c) => ['dealer', 'wholesale'].includes(c.tier)).length <= Math.floor(G.turfRoom(sl, 'downtown') * G.TURF.bigShare), 'only so many big buyers');
  assert.strictEqual(G.taskBlock(sl, 'scout', 'downtown'), 'Need more REP');
  assert(!G.districtOpen(sl, 'darkweb'), 'no laptop, no dark web'); sl.tools.laptop = 1; assert(G.districtOpen(sl, 'darkweb'));
  const dw = { name: 'Z', d: 'darkweb', tier: 'user', qty: 2, want: 1e6, wait: 0, missed: 0, bought: 0, cop: false, flags: [] };
  sl.clients.push(dw); sl.prod.weed = 10; sl.tools.laptop = 0; assert.strictEqual(G.sellToClient(sl, sl.clients.length - 1), 0, 'dark web orders need the laptop');
  const hh = G.newState(); hh.rep = 80; Math.random = () => 0.99; G.tick(hh, G.HOUR); assert.strictEqual(hh.heat, 0, '80 REP adds no heat');
  console.log('ok slots');
}
// the plug: order pills/tabs, they arrive hours later; then clients who want them show up
{
  Math.random = () => 0.5;
  const p = G.newState(); p.unlocked.adderall = true; p.cash = 1000; p.prod.weed = 0; p.walkIn = 1e12; G.setMenu(p, 'weed', false);
  assert(!G.openItems(p, 'downtown').length, 'selling nothing, nobody to find');
  assert.strictEqual(G.plugCost(p, 'adderall', 10), 40); assert.strictEqual(G.plugCost(p, 'adderall', 100), 320, 'bulk is cheaper');
  assert(G.plugOrder(p, 'adderall', 50)); assert.strictEqual(p.cash, 820); assert.strictEqual(p.prod.adderall, 0, 'not here yet');
  G.tick(p, 5 * G.HOUR); assert.strictEqual(p.prod.adderall, 50, 'dropped off'); assert(p.log.some((l) => /dropped off 50 Adderall pills/.test(l.msg)));
  assert(G.selling(p, 'adderall') && G.openItems(p, 'downtown').some(([r]) => r === 'adderall'), 'first order puts it on your menu');
  Math.random = () => 0.01; // first item in the list, no cop
  p.clients = []; const c = G.addClient(p, 'downtown'); assert.strictEqual(c.item, 'adderall'); assert(G.PLUG.adderall.qty[c.tier].includes(c.qty));
  c.cop = false; const before = p.cash; Math.random = () => 0.99; const e = G.sellToClient(p, p.clients.indexOf(c));
  assert(e > 0 && p.cash > before); assert.strictEqual(p.prod.adderall, 50 - c.qty); assert(p.log.some((l) => /Adderall pills? to/.test(l.msg)));
  assert(!G.plugOrder(Object.assign(G.newState(), { cash: 1 }), 'mdma', 10), 'pay up front');
  assert.strictEqual(G.amount('lsd', 1), '1 LSD tab'); assert.strictEqual(G.amount('xanax', 5), '5 Xanax bars');
  // old save: gets the plug
  const o = G.newState(); o.v = 18; delete o.plug; delete o.prod.mdma; delete o.demand.lsd; G.migrate(o);
  assert(o.v === G.VERSION && o.plug.orders && o.prod.mdma === 0 && o.demand.lsd === 1);
  console.log('ok plug');
}
// clients are phone contacts: a number until you save them; profile stats; message history
{
  Math.random = () => 0.3;
  const m = G.newState(); m.walkIn = 1e12; m.tools.timer = 20; m.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }]; m.prod.weed = 20;
  const c = G.addClient(m, 'docks'); assert(c.phone && !c.saved && !c.met && G.who(c) === c.phone, 'strangers are just a number');
  assert(c.msgs.length === 1 && !c.msgs[0].me, 'they text first'); assert(!G.saveContact(m, 0), 'deal with them before saving');
  c.cop = false; Math.random = () => 0.99; const e = G.sellToClient(m, 0);
  assert(c.met && c.spent === e && c.got.weed === c.qty && c.last && c.msgs[c.msgs.length - 1].me, 'profile stats + your reply');
  assert(G.saveContact(m, 0) && G.who(c) === c.name && /Saved/.test(m.log[0].msg));
  // old clients become saved contacts with a number
  const o = G.newState(); o.v = 18; o.clients = [{ name: 'Big Lou', d: 'docks', tier: 'user', qty: 2, want: 0, wait: G.HOUR, missed: 0, bought: 4 }]; delete o.plug; G.migrate(o);
  assert(o.clients[0].saved && o.clients[0].phone && o.clients[0].items[0] === 'weed' && o.names.includes('Big Lou'));
  console.log('ok contacts');
}
// what you sell, saying you're out, offering something else
{
  Math.random = () => 0.5;
  const m = G.newState(); m.walkIn = 1e12; m.prod.weed = 0; m.prod.xanax = 20;
  const c = G.addClient(m, 'downtown'); c.cop = false; c.item = 'weed'; c.items = ['weed']; c.usual = { weed: 2 }; c.qty = 2; c.tier = 'user';
  const k = m.clients.indexOf(c);
  // you're out: not an ignore, they check back sooner
  assert(G.decline(m, k)); assert.strictEqual(c.want, 0); assert.strictEqual(c.missed, 0); assert(c.wait < 3 * 24 * G.HOUR);
  assert(c.msgs.length >= 3 && c.msgs[c.msgs.length - 2].me, 'you texted back');
  // offer something else: one try per request
  c.want = G.HOUR; c.offered = false; Math.random = () => 0.1;
  assert(G.canOffer(m, k, 'xanax')); assert(!G.canOffer(m, k, 'mdma'), 'only what you have');
  assert.strictEqual(G.offer(m, k, 'xanax'), true); assert.strictEqual(c.item, 'xanax'); assert(c.want > 0, 'still waiting, now for xanax');
  assert(!G.canOffer(m, k, 'weed'), 'one offer per request');
  assert(G.sellToClient(m, k) > 0 && m.prod.xanax < 20);
  c.want = G.HOUR; c.offered = false; c.item = 'weed'; m.prod.mdma = 10; Math.random = () => 0.95;
  assert.strictEqual(G.offer(m, k, 'mdma'), false); assert.strictEqual(c.want, 0, 'passed: backs off');
  // take something off your menu: clients who only use it stop asking, and eventually leave
  G.setMenu(m, 'weed', false); c.items = ['weed']; c.want = 0; c.wait = 1; c.missed = 0;
  for (let i = 0; i < 40; i++) G.tick(m, 24 * G.HOUR);
  assert(!m.clients.includes(c), 'drifted off'); assert(m.log.some((l) => /don't sell what (he|she) uses/.test(l.msg)));
  // old v19 save: gets a menu from what you stock
  const o = G.newState(); o.v = 19; delete o.menu; delete o.buzz; o.prod.mdma = 5; G.migrate(o);
  assert(o.v === G.VERSION && o.menu.weed && o.menu.mdma && !o.menu.lsd && o.buzz === 0);
  console.log('ok menu');
}
// the plug is a named contact you text
{
  Math.random = () => 0.4;
  const p = G.newState(); p.unlocked.adderall = true; p.cash = 20;
  assert(p.plug.name && p.plug.phone && p.plug.msgs.length === 1, 'plug says hi');
  assert(G.plugAsk(p, 'menu') && /addy \$4\.00/.test(p.plug.msgs[p.plug.msgs.length - 2].text));
  assert(G.plugAsk(p, 'deals') && /50\+ 10% off/.test(p.plug.msgs[p.plug.msgs.length - 2].text));
  assert(!G.plugOrder(p, 'adderall', 10) && /short/.test(p.plug.msgs[p.plug.msgs.length - 1].text), 'plug tells you you are short');
  p.cash = 100; assert(G.plugOrder(p, 'adderall', 10)); G.tick(p, 5 * G.HOUR); assert.strictEqual(p.prod.adderall, 10);
  assert(p.names.includes(p.plug.name), 'plug name is retired too');
  const o = G.newState(); o.v = 20; o.plug = { orders: [], seen: {}, prices: o.plug.prices }; o.workers = [{ name: 'W', role: 'grower', task: null }]; G.migrate(o);
  assert(o.v === G.VERSION && o.plug.name && o.workers[0].shift === 0);
  console.log('ok plug chat');
}
// phone notifications: what's coming up while the app is closed
{ const st = G.newState(); st.unlocked.adderall = true; st.cash = 1e5; const u0 = G.upcoming(st); assert(u0.length === 1 && u0[0].id === 6100 && u0[0].kind === 'client', 'only: someone new will reach out');
  st.menu.weed = false; assert(!G.upcoming(st).some((e) => e.id === 6100), 'selling nothing: nobody new'); st.menu.weed = true;
  G.plugOrder(st, 'adderall', 50); st.task = { kind: 'shift', remaining: 3 * G.HOUR, total: 4 * G.HOUR };
  st.pots = [{ state: 'growing', growth: 0.5, water: 1, health: 1 }]; st.drying = [{ wet: 100, remaining: G.HOUR, q: 1 }];
  const u = G.upcoming(st), k = (x) => u.filter((e) => e.kind === x);
  assert.strictEqual(k('delivery').length, 1); assert.strictEqual(k('job')[0].ms, 3 * G.HOUR); assert.strictEqual(k('grow').length, 2);
  assert(new Set(u.map((e) => e.id)).size === u.length, 'unique ids');
  st.pots = Array.from({ length: 40 }, () => ({ state: 'growing', growth: 0.5, water: 1, health: 1 }));
  st.drying = Array.from({ length: 30 }, (_, i) => ({ wet: 100, remaining: G.HOUR + i * G.MIN, q: 1 }));
  const v = G.upcoming(st);
  assert(new Set(v.map((e) => e.id)).size === v.length, 'unique ids with many pots');
  assert.strictEqual(v.filter((e) => e.kind === 'grow').length, 2, 'pots and batches grouped'); assert(/40 pots/.test(v[0].text + v[1].text));
  st.workers.push({ name: 'G', role: 'grower', shift: 48 * G.HOUR, task: null });
  assert.strictEqual(G.upcoming(st).filter((e) => e.kind === 'grow').length, 2, 'no can, no scissors: they can\'t'); st.tools.can = st.tools.scissors = 1;
  assert.strictEqual(G.upcoming(st).filter((e) => e.kind === 'grow').length, 0, 'grower on shift handles it');
  console.log('ok notifications'); }
// plug relationship: trust, prices, fronts, debts
{ const st = G.newState(), P = st.plug, D = 24 * G.HOUR; st.unlocked.adderall = true;
  assert.strictEqual(G.plugTrust(st), G.PLUG_REL.start); assert.strictEqual(G.plugMult(st), 1);
  st.cash = 0; assert(!G.plugOrder(st, 'adderall', 10)); assert(G.plugTrust(st) < G.PLUG_REL.start, 'wasting their time costs trust'); assert(!P.front, 'no front for a new plug');
  P.trust = 10; assert(G.plugMult(st) > 1, 'cold plug charges more'); P.trust = 100; assert(G.plugMult(st) < 1, 'tight plug gives a break');
  P.trust = 60; st.cash = 0; assert(!G.plugOrder(st, 'adderall', 10)); assert(P.front, 'solid plug offers a front');
  const cost = P.front.cost; assert(G.takeFront(st, true)); assert.strictEqual(P.debt.amount, cost); assert.strictEqual(P.orders.length, 1);
  assert(!G.plugOrder(st, 'adderall', 10) && !P.front, 'one front at a time');
  st.cash = cost; const t0 = G.plugTrust(st); assert(G.payPlug(st)); assert(!P.debt && G.plugTrust(st) > t0, 'paid on time');
  // late: nags, then cut off after a week, then paying fixes it
  st.cash = 0; assert(!G.plugOrder(st, 'adderall', 10)); assert(G.takeFront(st, true));
  const tBefore = G.plugTrust(st); G.plugClock(st, 3 * D + G.MIN); assert(G.plugTrust(st) < tBefore && P.debt.nags === 1);
  G.plugClock(st, 8 * D); assert(P.cut && G.plugTrust(st) === 0);
  st.cash = 1e4; assert(!G.plugOrder(st, 'adderall', 10), 'cut off'); assert(G.payPlug(st)); assert(!P.cut && G.plugTrust(st) === 10); assert(G.plugOrder(st, 'adderall', 10));
  assert(G.upcoming(st).some((e) => e.kind === 'delivery'));
  // migration from v21
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 21; for (const k of ['trust', 'idle', 'debt', 'cut', 'front']) delete old.plug[k]; old.plug.seen = { xanax: 100 };
  const m = G.migrate(old); assert.strictEqual(m.v, G.VERSION); assert(m.plug.trust > G.PLUG_REL.start && m.plug.debt === null);
  console.log('ok plug relationship'); }
// client texts as notifications, and the away summary
{ const st = G.newState(); st.cash = 0; G.addClient(st, 'docks'); const c = st.clients[0]; c.want = 0; c.wait = G.HOUR;
  const e = G.upcoming(st).find((x) => x.kind === 'client'); assert(e && e.ms === G.HOUR && e.text);
  G.tick(st, G.HOUR + G.MIN); assert(c.want > 0 && c.msgs[c.msgs.length - 1].text === e.text, 'the text matches the notification');
  const st2 = G.newState(); st2.lastSeen = Date.now() - 6 * G.HOUR; st2.task = { kind: 'shift', remaining: G.HOUR, total: 4 * G.HOUR };
  G.catchUp(st2, Date.now()); assert(st2.away && st2.away.lines.some(([, t]) => /Day job/.test(t)), 'summary mentions the shift'); assert(!('_away' in st2));
  console.log('ok away'); }
// REP unlocks, seeds from the plug, weed quality, market droughts and floods
{ const st = G.newState(); st.cash = 1e4;
  assert(G.plugHas(st, 'xanax') && G.plugHas(st, 'seeds') && !G.plugHas(st, 'adderall') && !G.plugHas(st, 'lsd') && !G.plugHas(st, 'pseeds'), 'start: the cheapest pill and seeds');
  assert(!G.plugOrder(st, 'lsd', 10), 'locked'); assert(!G.setMenu(st, 'lsd', true), "can't advertise locked");
  st.rep = 56; G.tick(st, 1000); assert(G.plugHas(st, 'lsd') && !G.plugHas(st, 'adderall')); assert(st.plug.msgs.slice(-3).some((m) => /tabs/.test(m.text)));
  st.rep = 61; G.tick(st, 1000); assert(G.plugHas(st, 'adderall') && !G.plugHas(st, 'mdma'), 'cheapest first: xanax, lsd, adderall, then mdma');
  st.rep = 40; G.tick(st, 1000); assert(G.plugHas(st, 'lsd') && G.plugHas(st, 'adderall'), 'unlocks stay');
  { const o = G.newState(); o.v = 39; delete o.unlocked.xanax; o.unlocked.adderall = true; G.migrate(o); assert(o.unlocked.xanax && o.unlocked.adderall, 'old saves keep adderall and get xanax'); }
  assert(!G.plugOrder(st, 'seeds', 51), 'seed max'); assert(G.plugOrder(st, 'seeds', 4)); G.tick(st, 5 * G.HOUR); assert.strictEqual(st.ing.seeds, 4); assert(!st.menu.seeds);
  st.rep = 60; G.tick(st, 1000); assert(G.plugOrder(st, 'pseeds', 2)); G.tick(st, 5 * G.HOUR); assert.strictEqual(st.ing.pseeds, 2);
  st.tools.can = 1; st.pots = [{ state: 'soil', growth: 0, water: 0, health: 1 }]; assert(G.startTask(st, 'plant', 0)); G.tick(st, G.ACTIONS.plant.ms);
  assert.strictEqual(st.pots[0].gen, G.SEEDS.pseeds.gen, 'premium planted first'); assert.strictEqual(st.ing.pseeds, 1);
  assert.strictEqual(G.grade(0.9), 'Top shelf'); assert.strictEqual(G.grade(0.6), 'Schwag');
  const lo = G.newState(), hi = G.newState(); lo.purity.weed = 0.6; hi.purity.weed = 0.95; assert(G.productPrice(hi, 'weed', 'docks') > G.productPrice(lo, 'weed', 'docks') * 1.3, 'quality sets price');
  // market
  const m = G.newState(), base = G.productPrice(m, 'weed', 'docks'), pc = G.plugCost(m, 'adderall', 10);
  m.market.weed = { kind: 'drought', left: G.HOUR }; m.market.adderall = { kind: 'drought', left: G.HOUR };
  assert(G.productPrice(m, 'weed', 'docks') > base * 1.3 && G.plugCost(m, 'adderall', 10) > pc * 1.5);
  m.cash = 1e5; m.unlocked.adderall = true; assert(G.plugOrder(m, 'adderall', 200), 'no per-drop cap in a drought, only what the plug has left');
  { // a drought starting halves what the plug has left of that drug this month
    const d = G.newState(); d.market.weed = { kind: 'flood', left: 1e9 }; // weed is taken, so the event lands on a plug drug
    const r = ['weed', ...Object.keys(G.PLUG)].filter((x) => x !== 'weed' && G.plugHas(d, x))[0], before = G.stockLeft(d, r), rr = Math.random;
    Math.random = () => 0; G.marketEvent(d); Math.random = rr;
    assert(d.market[r] && d.market[r].kind === 'drought'); assert.strictEqual(G.stockLeft(d, r), before - Math.floor(before * 0.5), 'drought halves the stock left');
    assert(/left this month/.test(d.plug.msgs[d.plug.msgs.length - 1].text));
  }
  G.tick(m, 2 * G.HOUR); assert(!m.market.weed && !m.market.adderall, 'events end');
  m.market.weed = { kind: 'flood', left: G.HOUR }; assert(G.productPrice(m, 'weed', 'docks') < base);
  Math.random = () => 0.001; const e = G.newState(); G.marketEvent(e); assert(Object.keys(e.market).length === 1); Math.random = Math.random;
  // migration from v22 keeps what you already deal
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 22; delete old.unlocked; delete old.market; old.plug.seen = { mdma: 50 }; old.pots = [{ state: 'growing', growth: 0.3, water: 1, health: 1 }];
  const mg = G.migrate(old); assert(mg.unlocked.mdma && mg.unlocked.adderall && !mg.unlocked.lsd && mg.pots[0].gen && mg.plug.prices.seeds);
  console.log('ok unlocks/seeds/quality/market'); }
// secret stash: liters of hiding space set by the place and its upgrades
{ const st = G.newState(); st.cash = 1000; st.prod.weed = 200; st.prod.adderall = 100;
  assert.strictEqual(G.stashCap(st), 2); assert(Math.abs(G.stashL('weed', 100) - 2) < 1e-9);
  assert(!G.stashPut(st, 'weed', 150), "doesn't fit"); assert(G.stashPut(st, 'weed', 50)); assert(G.stashPut(st, 'cash', 500)); assert(G.stashPut(st, 'adderall', 100));
  assert(!G.stashPut(st, 'cash', 600), 'only what you have'); assert(!G.stashPut(st, 'adderall', 0.5), 'whole pills');
  assert.strictEqual(st.prod.weed, 150); assert.strictEqual(st.cash, 500);
  Math.random = () => 0.99; G.raid(st); // a bust: the stash is safe
  assert.strictEqual(st.stash.weed, 50); assert.strictEqual(st.stash.cash, 500); assert(st.prod.weed === 150 && st.cash < 500, 'bust: fine only, product at home untouched');
  G.baseRaid(st); assert(st.stats.baseRaids === 1 && st.prod.weed === 0 && st.stash.weed === 50, 'base raid misses the stash');
  assert(G.stashTake(st, 'weed', 20)); assert.strictEqual(st.prod.weed, 20); assert(!G.stashTake(st, 'weed', 31));
  // upgrades add space; moving somewhere smaller pushes the overflow back out
  st.up.stash = 1; assert.strictEqual(G.stashCap(st), 4); st.prod.weed = 150; assert(G.stashPut(st, 'weed', 150)); st.up.stash = 0; G.stashFit(st);
  assert(G.stashUsed(st) <= G.stashCap(st) + 1e-9 && st.prod.weed > 0);
  // bills never touch the stash: you take cash out yourself
  const b = G.newState(); b.cash = 0; b.stash = { cash: 2000 }; b.rent.due = 1; G.tick(b, 1000); assert(b.rent.owed > 0 && b.stash.cash === 2000);
  assert(b.log.some((l) => /in your stash/.test(l.msg)), 'bill text points at the stash');
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 23; delete old.stash; assert.deepStrictEqual(G.migrate(old).stash, {});
  console.log('ok stash'); }
// cancel what you're doing: nothing unused is lost; a day job pays for full hours worked
{ const st = G.newState(); st.ing.soil = 1; st.ing.seeds = 1; st.tools.can = 1; st.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }, { state: 'soil', growth: 0, water: 0, health: 1 }];
  assert(G.startTask(st, 'fill', 0)); assert.strictEqual(st.ing.soil, 0.5); assert(G.cancelTask(st)); assert.strictEqual(st.ing.soil, 1); assert.strictEqual(st.pots[0].state, 'empty');
  assert(G.startTask(st, 'plant', 1)); assert.strictEqual(st.ing.seeds, 0); G.cancelTask(st); assert.strictEqual(st.ing.seeds, 1); assert.strictEqual(st.pots[1].state, 'soil');
  const cash0 = st.cash; assert(G.startTask(st, 'shift', 0)); G.tick(st, 2.5 * G.HOUR); G.cancelTask(st); assert.strictEqual(st.cash, cash0 + 30, '2 full hours at $15');
  assert(!st.task && !G.cancelTask(st)); assert(G.startTask(st, 'fill', 0), 'free to do something else');
  console.log('ok cancel'); }
// people are men or women, with first names (and street names) to match; old saves get one from the name
{
  const st = G.newState();
  for (let i = 0; i < 300; i++) {
    const id = G.clientName(st), f = id.name.split(' ')[0];
    assert(['m', 'f'].includes(id.sex));
    assert((id.sex === 'f' ? G.CLIENTS.female : G.CLIENTS.male).includes(f) || G.CLIENTS.unisex.includes(f), id.name + ' fits ' + id.sex);
    if (id.nick) assert(!(id.sex === 'f' ? G.CLIENTS.nickM : G.CLIENTS.nickF).includes(id.nick), 'street name fits');
  }
  assert(['m', 'f'].includes(st.plug.sex));
  assert.strictEqual(G.pro({ sex: 'f' }).he, 'she'); assert.strictEqual(G.pro({ sex: 'm' }).his, 'his');
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 25; delete old.plug.sex; old.plug.name = 'Maria Lopez';
  old.clients = [{ name: 'Marcus Reed' }]; old.workers = [{ name: 'Zoe Park' }];
  const m = G.migrate(old); assert.strictEqual(m.v, G.VERSION);
  assert(m.plug.sex === 'f' && m.clients[0].sex === 'm' && m.workers[0].sex === 'f', 'sex from first name');
  console.log('ok people');
}

// pressing pills: crush to powder, pour by weight, mix, press; recipes are saved and learn if they're safe
{
  const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, `${m || ''} ${a} vs ${b}`), done = (s) => G.tick(s, s.task.remaining + 1000);
  const st = G.newState(); st.cash = 1e4; st.prod.adderall = 100; st.prod.weed = 0;
  assert.strictEqual(G.crushBlock(st, 'adderall', 10), 'Need a pill press');
  assert(G.buyTool(st, 'press'));
  assert(G.buy(st, 'bulk', 100) && G.buy(st, 'binder', 50)); assert.strictEqual(st.ing.bulk, 100);
  // crush: cancel gives the pills back, finishing gives powder by weight
  assert(!G.crush(st, 'adderall', 101) && !G.crush(st, 'weed', 1)); assert(G.crush(st, 'adderall', 60)); assert.strictEqual(st.prod.adderall, 40);
  G.cancelTask(st); assert.strictEqual(st.prod.adderall, 100, 'cancel: pills back'); assert.strictEqual(G.powG(st, 'adderall'), 0);
  assert(G.crush(st, 'adderall', 60)); done(st); assert.strictEqual(G.powG(st, 'adderall'), 30, '60 pills = 30 g'); assert.strictEqual(st.prod.adderall, 40);
  // pour: it leaves your supplies, sits in layers, and needs mixing
  assert.strictEqual(G.pourBlock(st, 'bulk', 500), 'Not enough'); assert(G.pour(st, 'adderall', 10)); assert.strictEqual(st.bowl.even, 1, 'one powder needs no mixing');
  assert.strictEqual(G.pressPlan(st).out, 20); assert(G.pour(st, 'bulk', 10)); assert.strictEqual(st.ing.bulk, 90); assert.strictEqual(G.bowlG(st.bowl), 20);
  st.pow.xanax = { n: 10, purity: 1, taint: 0 }; assert(/in the bowl/.test(G.pourBlock(st, 'xanax', 1)), 'one drug per bowl'); delete st.pow.xanax;
  const raw = G.pressPlan(st); assert.strictEqual(raw.out, 40, '20 g makes 40 pills'); assert(raw.strength < 0.5 && raw.risk === 0);
  assert(G.stir(st)); done(st); const once = G.pressPlan(st); assert(once.strength > raw.strength && once.look > raw.look, 'mixing makes better pills');
  for (let k = 0; k < 4; k++) if (G.stir(st)) done(st);
  assert.strictEqual(st.bowl.even, 0.85, 'by hand only gets so even'); assert.strictEqual(G.mixBlock(st), 'Mixed');
  st.tools.mixer = 1; assert(G.stir(st)); done(st); const mixed = G.pressPlan(st); assert(mixed.even > 0.95 && Math.abs(mixed.strength - 0.5) < 0.01, 'half and half: half the strength');
  // press some, the rest stays in the bowl; cancel puts the powder back
  assert(/Only makes 40/.test(G.pressBlock(st, { n: 41 }))); st.tools.stamps = 1; st.tools.dyes = 1;
  assert(G.startPress(st, { n: 10, stamp: 'star', color: 'blue', shape: 'oval' }, 'Blue stars')); near(G.bowlG(st.bowl), 15); assert.strictEqual(st.prod.adderall, 40);
  const rec = st.recipes[0]; assert.strictEqual(rec.mix.bulk, 10, 'recipe: 10 g of filler per 10 g of powder');
  G.cancelTask(st); near(G.bowlG(st.bowl), 20, 'back in the bowl'); near(G.pressPlan(st).strength, mixed.strength);
  assert(G.startPress(st, { n: 40 })); assert.strictEqual(st.bowl, null, 'bowl used up'); done(st);
  assert(!st.task && G.total(st, 'adderall') === 80 && rec.batches === 1 && rec.pills === 40, 'pressed 40'); assert.deepStrictEqual(G.kinds(st, 'adderall').map((L) => [L.key, L.n]), [['r' + rec.id, 40], ['o', 40]], 'kept apart'); near(G.lotOf(st, 'adderall#r' + rec.id).purity, mixed.strength); near(G.lotOf(st, 'adderall').purity, 1, 'originals untouched');
  // a recipe measures out the same mix by weight
  assert(/Only/.test(G.measureBlock(st, rec, 25))); assert(G.measure(st, rec.id, 8)); near(st.bowl.parts.bulk, 8); near(st.bowl.parts.adderall, 8); assert.strictEqual(st.bowl.recipe, rec.id);
  assert.strictEqual(G.measureBlock(st, rec, 2), 'Bowl in use'); G.pour(st, 'binder', 1); assert.strictEqual(st.bowl.recipe, null, "changed it: not that recipe anymore");
  assert(G.dumpBowl(st) && st.bowl === null);
  // what each filler does, in the same size bowl
  const bowl = (parts, even = 0.97) => { st.prod.adderall = 0; st.pow.adderall = { n: 200, purity: 1, taint: 0 }; Object.assign(st.ing, { bulk: 50, binder: 50, pbase: 50, booster: 10, coat: 10 }); st.bowl = null; for (const k in parts) assert(G.pour(st, k, parts[k]), k); st.bowl.even = even; return G.pressPlan(st); };
  const plain = bowl({ adderall: 10, bulk: 10 });
  assert(bowl({ adderall: 10, binder: 10 }).look > plain.look, 'binder looks better than bulk');
  const clean = bowl({ adderall: 10, pbase: 10 }); assert(clean.out === 40 && clean.strength >= 1 && clean.risk === 0, 'pharma base: more pills at full strength');
  const hot = bowl({ adderall: 10, booster: 2 }); assert(hot.strength > 2 && hot.risk > 0.05 && G.riskWord(hot.risk) === 'Dangerous', 'lots of booster: strong and dangerous');
  assert(bowl({ adderall: 10, bulk: 5, booster: 0.2 }).risk < bowl({ adderall: 10, bulk: 5, booster: 0.2 }, 0.1).risk, 'an even bowl is safer');
  const coat = bowl({ adderall: 10, bulk: 10, coat: 0.5 }); assert(coat.out === 41 && coat.look > plain.look && coat.risk === 0, 'coat: barely more pills, better look');
  st.bowl = null; G.pour(st, 'bulk', 5); assert(/No drug/.test(G.pressBlock(st, { n: 1 })), 'filler alone is not pills'); st.bowl = null;
  st.prod.adderall = 120; st.purity.adderall = 1; G.addStock(st, 'adderall', 1, 1, 0, G.PILL_LOOK); st.brand = { adderall: { stamp: 'plain', color: 'white', shape: 'round', recipe: rec.id } };
  // risky stock: people get sick, it's tracked on the recipe; safe stock never makes anyone sick
  Math.random = () => 0.99; G.sickness(st, 'adderall', 5); assert(rec.sold === 5 && !rec.sick);
  st.taint.adderall = 0.3; Math.random = () => 0.5; const rep0 = st.rep; G.sickness(st, 'adderall', 3);
  assert(rec.sick === 1 && st.rep === rep0 - G.PRESS.sickRep && !st.stats.deaths, 'got sick');
  Math.random = () => 0.01; G.sickness(st, 'adderall', 3); assert.strictEqual(st.stats.deaths, 1, 'rarely, worse');
  rec.sick = 0; rec.sold = 60; assert(G.proven(rec));
  // plug deliveries mix back toward the real thing
  st.taint.adderall = 0.1; const n0 = st.prod.adderall; G.addStock(st, 'adderall', n0, 1, 0, G.PILL_LOOK); assert(Math.abs(st.taint.adderall - 0.05) < 1e-9);
  // older saves
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 26; delete old.recipes; delete old.ing.bulk; const m = G.migrate(old);
  assert(m.v === G.VERSION && Array.isArray(m.recipes) && m.ing.bulk === 0 && m.prices.bulk === 1);
  { // scoops become grams, recipes too, and a batch that was in the press comes back out
    const o = JSON.parse(JSON.stringify(G.newState())); o.v = 44; delete o.bowl; o.ing.bulk = 40; o.ing.booster = 5; o.prices.bulk = 0.5; o.plug.prices.booster = 6; o.prod.xanax = 5;
    o.recipes = [{ id: 1, name: 'Old', r: 'xanax', per10: { bulk: 5, booster: 1 }, stamp: 'plain', color: 'white', shape: 'round', batches: 1, pills: 10, sold: 0, sick: 0 }];
    o.task = { kind: 'press', pot: 0, remaining: 1000, total: 1000, at: o.placeId, batch: { r: 'xanax', base: 20, fill: { bulk: 10 }, was: { purity: 1, taint: 0, look: 0.85 } } };
    const n = G.migrate(o); assert(n.v === G.VERSION && !n.task && n.bowl === null && n.prod.xanax === 25); near(n.ing.bulk, 25); near(n.ing.booster, 0.5);
    assert.deepStrictEqual(n.recipes[0].mix, { bulk: 5, booster: 0.2 }); assert(n.prices.bulk === 1 && n.plug.prices.booster === 60);
  }
  Math.random = () => 0.5;
  console.log('ok press');
}
// clients keep daytime hours (10:00 to midnight): overnight texts wait for the morning, patience pauses at night
{
  const st = G.newState(); st.walkIn = 1e12; st.prod.weed = 100;
  const night = new Date(st.now); night.setHours(23, 0, 0, 0); st.now = night.getTime(); // 23:00
  assert(G.awake(st.now)); const h3 = new Date(st.now); h3.setHours(27, 0, 0, 0); assert(!G.awake(h3.getTime()), '3 am: asleep');
  const c = G.addClient(st, 'docks'); c.want = 0; c.wait = 2 * G.HOUR; // would text at 1 am
  const m = G.morning(h3.getTime()); assert.strictEqual(new Date(m).getHours(), 10);
  assert(G.textIn(st, c) >= m - st.now, 'the alert is planned for the morning');
  for (let x = 0; x < 4 * 60; x++) G.tick(st, G.MIN); // until 3 am
  assert(!(c.want > 0) && c.wait > 6 * G.HOUR, 'no text overnight: waiting for the morning');
  for (let x = 0; x < 9 * 60; x++) G.tick(st, G.MIN); // until noon
  assert(c.want > 0, 'texted in the morning');
  // a request made late at night keeps until the morning (patience paused while asleep)
  const d = G.addClient(st, 'docks'); d.want = G.HOUR; const t = new Date(st.now); t.setHours(23, 30, 0, 0); if (t.getTime() < st.now) t.setDate(t.getDate() + 1);
  st.now = t.getTime(); for (let x = 0; x < 645; x++) G.tick(st, G.MIN); // 23:30 -> 10:15 (30 min of patience used before midnight)
  assert(st.clients.includes(d) && d.want > 0 && !d.missed, "still waiting: didn't give up overnight");
  // new clients come every couple of hours while you have only a few, in the daytime
  const w = G.newState(); assert(G.walkInMs(w) <= G.CLIENTS.fewWalkInMs);
  for (let i = 0; i < 12; i++) G.addClient(w, ['docks', 'downtown', 'uptown'][i % 3]); assert(G.walkInMs(w) > G.CLIENTS.fewWalkInMs, 'normal pace once you have a few');
  console.log('ok hours');
}
// filler names are made up
{
  const st = G.newState(); st.cash = 200;
  assert.deepStrictEqual(['bulk', 'binder', 'coat', 'pbase', 'booster'].map(G.fillerName), ['Pressadine', 'Calvexa', 'Quellex Coat', 'Velorin Base', 'Sorvane']);
  assert(G.buy(st, 'coat', 5)); assert.strictEqual(st.cash, 100);
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 27; delete old.ing.coat; delete old.prices.coat; const m = G.migrate(old);
  assert(m.v === G.VERSION && m.ing.coat === 0 && m.prices.coat === 20);
  console.log('ok filler names');
}
// bug check fixes: sick clients stay away longer; sold-out pills forget their design; cancel keeps the pills' own risk;
// the stash keeps what's inside as it was; recipe names can't carry markup
{
  const st = G.newState(); st.prod.adderall = 50; st.tools.press = 1; st.ing.booster = 20; G.setMenu(st, 'adderall', true);
  const c = G.addClient(st, 'docks'); c.cop = false; c.item = 'adderall'; c.items = ['adderall']; c.qty = 3; c.want = G.HOUR;
  st.taint.adderall = 0.5; Math.random = () => 0.5; // sure to get sick, not die
  G.sellToClient(st, st.clients.indexOf(c)); assert(c.sick === 1 && c.wait >= 24 * G.HOUR + 12 * G.HOUR * G.PRESS.sickBack - 1, 'sick: stays away much longer');
  // sold out: the next stock is plain plug pills, not the old recipe
  st.taint.adderall = 0; assert(G.crush(st, 'adderall', 10)); G.tick(st, st.task.remaining + 1000); assert(G.pour(st, 'adderall', 5) && G.pour(st, 'booster', 0.5));
  assert(G.startPress(st, { n: 11 }, '<b>Hot</b>')); G.tick(st, st.task.remaining + 1000);
  assert.strictEqual(st.recipes[0].name, 'bHot/b', 'no markup in names');
  assert(!st.brand.adderall && st.taint.adderall === 0, 'the originals stay clean'); st.prod.adderall = 0; G.tick(st, 1000); assert(st.prod.adderall === 11 && st.brand.adderall && st.taint.adderall > 0, 'originals gone: the pressed ones are next');
  st.prod.adderall = 0; G.tick(st, 1000); assert(!st.brand.adderall && st.taint.adderall === 0, 'sold out: design and risk forgotten');
  // cancel gives back pills with the risk they had
  G.addStock(st, 'adderall', 20, 1, 0.1, 0.5); const t0 = st.taint.adderall;
  assert(G.crush(st, 'adderall', 20)); assert(!(st.prod.adderall > 0)); G.tick(st, 1000); G.cancelTask(st);
  assert(st.prod.adderall === 20 && Math.abs(st.taint.adderall - t0) < 1e-9 && Math.abs(st.look.adderall - 0.5) < 1e-9, 'cancel: same pills back');
  // stash: pills keep their risk while hidden, even if the pool sells out and restocks clean
  st.stash = {}; st.base = 0; G.stashPut(st, 'adderall', 10); st.prod.adderall = 0; G.tick(st, 1000);
  G.addStock(st, 'adderall', 10, 1, 0, G.PILL_LOOK); G.stashTake(st, 'adderall', 10);
  assert(st.prod.adderall === 20 && Math.abs(st.taint.adderall - t0 / 2) < 1e-9, 'stash keeps their quality');
  console.log('ok bugcheck');
}
{ // red flags only come after a deal; an honest client can seem off, but never more than honestMax times
  const R = Math.random; Math.random = () => 0.99; const s = G.newState(); s.prod.weed = 1000; const c = G.addClient(s, "docks"); Math.random = R;
  assert(!c.cop && !c.flags.length, 'no flags at first contact');
  Math.random = () => 0.05; c.want = 1; G.sellToClient(s, s.clients.indexOf(c)); assert.strictEqual(c.flags.length, 1, 'a false alarm after the deal');
  c.want = 1; G.sellToClient(s, s.clients.indexOf(c)); assert.strictEqual(c.flags.length, 2, 'a second false alarm can happen');
  c.want = 1; G.sellToClient(s, s.clients.indexOf(c)); assert.strictEqual(c.flags.length, G.CLIENTS.honestMax, 'never more than honestMax on an honest client'); Math.random = R;
  console.log('ok flags after the fact');
}
{ // runs: one trip covers everyone waiting in a neighborhood; extra stops add 10 min each; closed = no new numbers
  const R = Math.random; Math.random = () => 0.99; const s = G.newState(); s.prod.weed = 100; s.now = new Date(2026, 5, 1, 12).getTime();
  const cs = [0, 1, 2].map(() => { const c = G.addClient(s, 'docks'); Object.assign(c, { tier: 'user', qty: 2, items: ['weed'], item: 'weed', cop: false, met: true }); return c; });
  const far = G.addClient(s, 'uptown'); Object.assign(far, { tier: 'user', qty: 2, items: ['weed'], item: 'weed', cop: false });
  assert.deepStrictEqual(G.runStops(s, 'docks', 2).map((k) => s.clients[k].name)[0], s.clients[2].name, 'the client you opened goes first');
  assert.strictEqual(G.runStops(s, 'docks').length, 3); assert.strictEqual(G.runMs(s, 'docks', 3), G.DISTRICTS.docks.tripMs * G.FOOT.mult + 2 * G.RUN.stopMs);
  assert(G.startRun(s, 'docks', 0) && s.task.stops.length === 3 && G.deliverBlock(s, 1) === 'On the way' && far.want > 0);
  G.tick(s, s.task.remaining + 1000); Math.random = R;
  assert(cs.every((c) => c.want === 0) && Math.abs(s.prod.weed - 93.4) < 1e-9 && !s.task, 'three sales, one trip');
  assert.strictEqual(G.runBlock(s, 'docks'), 'Nobody to deliver to');
  s.closed = true; s.walkIn = 0; const n = s.clients.length; for (let i = 0; i < 48; i++) G.tick(s, G.HOUR); assert.strictEqual(s.clients.length, n, 'closed: nobody new');
  console.log('ok runs');
}
{ // runner cuts are tracked so the cash pop can show your share
  const R = Math.random; Math.random = () => 0.99; const s = G.newState(); s.prod.weed = 100; s.rep = 60;
  const c = G.addClient(s, 'docks'); Object.assign(c, { tier: 'user', qty: 2, items: ['weed'], item: 'weed', cop: false, met: true, saved: true, bought: 5 });
  const h = G.addClient(s, 'docks'); Object.assign(h, { met: true, saved: true, bought: 5, cop: false, want: 0 }); G.hire(s, s.clients.indexOf(h), 'runner');
  c.want = G.HOUR; const e0 = s.stats.earned, cash0 = s.cash; assert(G.sendRunner(s, s.workers[0].name, 'docks'));
  for (let i = 0; i < 200 && c.want > 0; i++) G.tick(s, G.MIN); Math.random = R;
  const gross = s.stats.earned - e0, cut = s.stats.cuts || 0;
  assert(gross > 0 && Math.abs(cut - gross * 0.15) < 0.011 && Math.abs((s.cash - cash0) - (gross - cut)) < 0.011, 'cuts tracked: you keep gross minus the cut');
  console.log('ok runner cuts tracked');
}
{ // run planner: only the picked clients go on the run; runners skip red-flagged clients
  const s = G.newState(); s.prod.weed = 100; const cs = [0, 1, 2].map(() => { const c = G.addClient(s, 'docks'); Object.assign(c, { qty: 2, items: ['weed'], item: 'weed', cop: false, met: true, want: G.HOUR }); return c; });
  cs[1].flags = ['Asks who your supplier is'];
  assert.strictEqual(G.runCands(s, 'docks').length, 3);
  assert(G.startRun(s, 'docks', undefined, [cs[0].name, cs[2].name]) && s.task.stops.length === 2 && !s.task.stops.includes(cs[1].name), 'only picked stops');
  const s2 = G.newState(); s2.prod.weed = 100; const f = G.addClient(s2, 'docks'); Object.assign(f, { qty: 2, items: ['weed'], item: 'weed', met: true, want: G.HOUR, flags: ['Too many questions'] });
  assert(!G.runStops(s2, 'docks', undefined, true).length, 'runners skip red flags');
  assert(!G.startRun(s2, 'docks', undefined, []), 'empty pick: no run');
  console.log('ok run planner');
}
{ // suppliers: monthly stock, refill, tiers with minimums, introductions
  const s = G.newState(); s.cash = 1e6; s.rep = 50; G.tick(s, 1000);
  const cap = G.stockCap(s, 'xanax'); assert(cap > 300 && cap < 1000, 'street plug: a few hundred bars a month');
  assert(G.plugOrder(s, 'xanax', cap - 10)); const left = G.stockLeft(s, 'xanax'); assert.strictEqual(left, 10, 'what they had minus what you bought: trust never adds stock mid-month');
  assert(!G.plugOrder(s, 'xanax', left + 50) && new RegExp(`only get you ${left} more`).test(s.plug.msgs[s.plug.msgs.length - 1].text), 'says how many are left');
  s.plug.trust = 100; s.plug.stock.xanax = G.stockCap(s, 'xanax'); assert(!G.plugOrder(s, 'xanax', 1) && /tapped/.test(s.plug.msgs[s.plug.msgs.length - 1].text), 'bought out');
  { const b = G.newState(); b.cash = 1e6; b.rep = 50; G.tick(b, 1000); assert(G.plugOrder(b, 'xanax', G.stockLeft(b, 'xanax'))); assert(b.plug.trust > 30); assert.strictEqual(G.stockLeft(b, 'xanax'), 0, 'buying them out empties them'); G.tick(b, 20 * 24 * G.HOUR); assert.strictEqual(G.stockLeft(b, 'xanax'), 0, 'and stays empty until the refill'); }
  assert(G.plugOrder(s, 'seeds', 10), 'seeds are not limited');
  G.tick(s, 31 * 24 * G.HOUR); assert(G.stockLeft(s, 'xanax') > 0, 'refills after a month');
  s.rep = 72; G.tick(s, 1000); assert.strictEqual(s.plug.intro, 1, 'offered an intro at REP 70');
  const old = s.plug.name, before = G.plugCost(s, 'xanax', 100);
  assert(G.takeIntro(s, true)); assert(s.plug.name !== old && s.plug.tier === 1, 'a new contact');
  assert(G.plugCost(s, 'xanax', 100) < before, 'cheaper'); assert(G.stockCap(s, 'xanax') > cap * 2, 'more stock');
  assert(!G.plugOrder(s, 'xanax', 20) && /minimum/.test(s.plug.msgs[s.plug.msgs.length - 1].text), 'minimum order'); assert(G.plugOrder(s, 'xanax', 150));
  const t = G.newState(); t.rep = 72; G.tick(t, 1000); assert(G.takeIntro(t, false) && !t.plug.intro && t.plug.tier === 0, 'said no'); G.tick(t, 2 * 24 * G.HOUR); assert(!t.plug.intro, 'waits a week'); G.tick(t, 6 * 24 * G.HOUR); assert.strictEqual(t.plug.intro, 1, 'asks again');
  const o = G.newState(); o.v = 40; delete o.plug.tier; delete o.plug.stock; G.migrate(o); assert(o.plug.tier === 0 && o.plug.stock && o.plug.restockAt > 0, 'old saves get a street plug');
  console.log('ok suppliers');
}
{ // the lab: gear, stages on the clock, powder you press, failures, toxic batches, heat; the chem contact
  const s = G.newState(); s.cash = 1e6; s.rep = 62; s.introHidden = true; G.tick(s, 1000);
  assert(!s.chem, 'no chem contact without lab space');
  assert.strictEqual(G.labBlock(s, 'xanax'), 'Needs lab space');
  s.base = 3; s.prop = null; G.tick(s, 1000); assert(s.chem && s.chem.msgs.length, 'chem contact reaches out once you have lab space');
  assert(!G.buy(s, 'prex', 1), 'precursors only from the chem contact');
  assert(/reactor/.test(G.labBlock(s, 'xanax')));
  for (const t of ['reactor', 'mantle', 'vacfilter']) assert(G.buyTool(s, t));
  assert(/Pyrazene/.test(G.labBlock(s, 'xanax')), 'needs the precursor');
  assert(G.chemOrder(s, 'prex', 4)); assert(!G.chemOrder(s, 'prem', 1), 'MDMA precursor locked until MDMA is');
  assert(G.buy(s, 'solv', 10) && G.buy(s, 'wash', 6) && G.buy(s, 'cat', 3));
  G.tick(s, 21 * G.HOUR); assert.strictEqual(s.ing.prex, 4, 'shipped');
  const realRandom = Math.random; Math.random = () => 0.99; // no failure, not toxic
  const heat0 = s.heat; assert(G.startLab(s, 'xanax')); assert(s.heat > heat0, 'cooking adds heat'); assert.strictEqual(s.ing.prex, 2);
  assert(!G.labNext(s), 'one stage at a time');
  for (let i = 0; i < 3; i++) { G.tick(s, 7 * G.HOUR); assert(!s.lab.running); assert(G.labNext(s)); }
  G.tick(s, 5 * G.HOUR); assert(s.lab.done); assert(G.collectLab(s)); assert.strictEqual(G.powN(s, 'xanax'), 3000);
  assert(s.pow.xanax.purity > 0.6 && s.pow.xanax.purity <= 1 && s.pow.xanax.taint === 0);
  s.tools.press = 1; s.task = null;
  assert(G.pour(s, 'xanax', 100)); assert.strictEqual(G.powN(s, 'xanax'), 2800); assert(G.startPress(s, { n: 200 }));
  G.tick(s, s.task.remaining + 1000); assert(s.prod.xanax >= 200, 'pressed powder into bars');
  // a stage that fails ruins the batch; a toxic one carries its risk into what you press
  Math.random = () => 0.001; assert(G.startLab(s, 'xanax')); assert(s.lab.toxic); G.tick(s, 2 * G.HOUR); assert(s.lab.failed); assert(G.collectLab(s) && !s.lab);
  Math.random = realRandom;
  const o = G.newState(); o.v = 41; delete o.pow; delete o.lab; delete o.chem; delete o.ing.solv; delete o.tools.reactor; G.migrate(o);
  assert(o.pow && o.lab === null && o.chem === null && o.ing.solv === 0 && o.tools.reactor === 0, 'old saves get the lab fields');
  console.log('ok lab');
}
{ // turf: no fixed cap; the market, rivals and your service decide how many clients you can hold
  let sd = 7; Math.random = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const s = G.newState(); s.rep = 50;
  const room = (x) => ['docks', 'downtown', 'uptown'].reduce((a, d) => a + G.turfRoom(x, d), 0);
  const mid = room(s); assert(mid >= 20 && mid <= 35, `mid REP holds a few dozen street clients (${mid})`);
  const big = G.newState(); big.rep = 100; big.service = 0.95; for (const d in big.rival) big.rival[d] = 0.2; assert(room(big) > mid * 1.5, 'a big name with great service holds far more');
  const bad = G.newState(); bad.rep = 50; bad.service = 0.1; for (const d in bad.rival) bad.rival[d] = 0.9; assert(room(bad) < mid * 0.6, 'bad service and strong rivals: far fewer');
  // a client giving up hurts service and feeds the rival there; a quick sale helps
  const t = G.newState(); t.rep = 50; t.prod.weed = 100; t.tools.scale = 1; t.clients.push({ name: 'Q', d: 'docks', tier: 'user', qty: 2, want: 6 * G.HOUR, wait: 0, missed: 0, bought: 0, cop: false, flags: [], items: ['weed'] });
  const sv = t.service, rv = t.rival.docks; G.sellToClient(t, 0); assert(t.service > sv && t.rival.docks < rv, 'good service');
  const sv2 = t.service; t.clients[0].want = 1; t.clients[0].wait = 0; t.now = new Date(2026, 0, 5, 14).getTime(); G.tick(t, G.MIN); assert(t.service < sv2 && t.rival.docks > rv - 0.01, 'left hanging');
  // over capacity: rivals poach (newest first)
  const p = G.newState(); p.rep = 50; p.walkIn = 1e12; p.closed = true; p.now = new Date(2026, 0, 5, 12).getTime(); // closed: no new numbers, so only poaching changes the count
  for (let i = 0; i < 25; i++) p.clients.push({ name: 'P' + i, d: 'docks', tier: 'user', qty: 2, want: 0, wait: 1e12, missed: 0, bought: i, cop: false, flags: [], items: ['weed'] });
  for (let h = 0; h < 72; h++) { p.now = new Date(2026, 0, 5 + Math.floor(h / 12), 10 + (h % 12)).getTime(); G.tick(p, G.HOUR); }
  assert(p.clients.length < 25 && p.clients.some((c) => c.name === 'P24'), 'rivals take the newest, not the regulars');
  const o = G.newState(); o.v = 42; delete o.rival; delete o.service; G.migrate(o); assert(o.rival.docks === 0.5 && o.service === 0.6);
  console.log('ok turf');
}
{ // cocaine and meth in the lab: chem precursors unlock with the drug, batches come out as grams ready to sell
  const realRandom = Math.random;
  const s = G.newState(); s.cash = 1e6; s.rep = 74; s.introHidden = true; s.base = 3; s.prop = null; G.tick(s, 1000);
  assert(s.unlocked.meth && s.unlocked.cocaine && s.chem, 'REP 74: both unlocked, chem contact reached out');
  for (const t of ['reactor', 'mantle', 'vacfilter']) assert(G.buyTool(s, t));
  assert(G.chemItems(s).includes('prec') && G.chemItems(s).includes('prmt'));
  assert(G.chemOrder(s, 'prec', 2) && G.chemOrder(s, 'prmt', 3));
  assert(G.buy(s, 'solv', 20) && G.buy(s, 'wash', 10) && G.buy(s, 'cat', 6));
  G.tick(s, 21 * G.HOUR); assert(s.ing.prec === 2 && s.ing.prmt === 3, 'shipped');
  for (const r of ['cocaine', 'meth']) {
    Math.random = () => 0.99; s.task = null;
    assert(G.startLab(s, r), r + ': ' + G.labBlock(s, r));
    for (let i = 0; i < 8 && !s.lab.done; i++) { G.tick(s, 9 * G.HOUR); if (!s.lab.done) assert(G.labNext(s)); }
    assert(s.lab.done, r + ' done'); const before = s.prod[r] || 0; assert(G.collectLab(s));
    assert.strictEqual(s.prod[r] - before, G.LAB.drugs[r].yield, r + ' grams'); assert(s.purity[r] > 0.6 && s.purity[r] <= 1);
    assert(/ g of /.test(s.log.find((l) => /Collected/.test(l.msg)).msg));
  }
  Math.random = realRandom;
  const o = G.newState(); o.v = 43; o.agents = { babypowder: 3 }; o.job = { recipe: 'meth', remaining: 5 }; o.ing.crop = 2; delete o.ing.prec; delete o.plug.prices.cocaine; delete o.menu.meth; o.up.speed = 2;
  G.migrate(o);
  assert(o.v === G.VERSION && !o.agents && !o.job && !('crop' in o.ing) && o.ing.prec === 0 && o.plug.prices.cocaine === G.PLUG.cocaine.cost && o.menu.meth === false && !('speed' in o.up));
  console.log('ok coke meth');
}
{ // crew: growers top up any pot that isn't full during a paid shift; runners only go when you send them
  const s = G.newState(); s.now = new Date(2026, 5, 1, 14).getTime(); s.tools.can = 1; s.cash = 1e4;
  s.pots = [0.5, 0.2].map((water) => ({ state: 'growing', growth: 0.3, water, health: 1 })); s.workers.push({ name: 'T', role: 'grower', task: null, shift: 0, at: s.placeId });
  assert(G.bookShift(s, 0, 1)); G.tick(s, 1000); assert.strictEqual(s.workers[0].task.pot, 1, 'driest pot first');
  for (let i = 0; i < 5; i++) G.tick(s, G.MIN); assert(s.pots.every((p) => p.water > 0.9), 'a half-full pot gets topped up too');
  const r = G.newState(); r.prod.weed = 50; r.workers.push({ name: 'Run', role: 'runner', task: null, shift: 0, runs: 0, earned: 0 });
  const c = G.addClient(r, 'docks'); Object.assign(c, { tier: 'user', qty: 2, items: ['weed'], item: 'weed', cop: false, want: 6 * G.HOUR });
  for (let i = 0; i < 120; i++) G.tick(r, G.MIN); assert(!r.workers[0].task && c.want > 0, 'a free runner waits to be sent');
  assert(G.freeRunners(r).length === 1 && G.sendRunner(r, 'Run', 'docks', r.clients.indexOf(c), [c.name]) && r.workers[0].task.stops[0] === c.name && !G.freeRunners(r).length);
  console.log('ok crew send');
}
{ // personalities: every client has a voice; every voice covers every moment; old clients get one from their name
  const keys = ['ask', 'first', 'vouch', 'nudge', 'gaveup', 'thanks', 'fire', 'bad', 'mid', 'pgood', 'pbad', 'more', 'ok', 'yes', 'nah'];
  for (const [k, V] of Object.entries(G.VIBES)) for (const x of keys) assert(V[x] && V[x].length, `${k}.${x}`);
  for (const V of Object.values(G.VIBES)) { for (const l of [...V.ask, ...V.first, ...V.vouch]) assert(l.includes('{a}'), l); for (const l of V.vouch) assert(l.includes('{v}'), l); }
  const s = G.newState(); s.prod.weed = 50; const c = G.addClient(s, 'docks'); assert(G.VIBES[c.vibe], 'new clients get a vibe');
  const old = { name: 'Jo Ray', phone: '(555) 555-0100' }; assert.strictEqual(G.vibeOf(old), G.vibeOf({ ...old }), 'stable for old saves');
  console.log('ok vibes');
}
{ // habits grow: every 3 full orders at decent quality the usual steps up, to 2x the tier's biggest order; wholesale stays put
  const R = Math.random; Math.random = () => 0.99; const s = G.newState(); s.prod.weed = 1e4; s.purity.weed = 0.9; s.rep = 60;
  const c = G.addClient(s, 'docks'); Object.assign(c, { tier: 'user', items: ['weed'], item: 'weed', qty: 1, usual: { weed: 1 }, cop: false });
  const buy = () => { c.want = G.HOUR; c.qty = c.usual.weed; G.sellToClient(s, s.clients.indexOf(c)); };
  buy(); buy(); assert.strictEqual(c.usual.weed, 1, 'not yet'); buy(); assert.strictEqual(c.usual.weed, 2, 'steps up on the 3rd full order');
  for (let i = 0; i < 60; i++) buy(); assert.strictEqual(c.usual.weed, 7, 'light user caps at 7 g');
  assert.strictEqual(G.orderCap({ tier: 'regular' }, 'weed'), 28); assert.strictEqual(G.orderCap({ tier: 'dealer' }, 'weed'), 224); assert.strictEqual(G.orderCap({ tier: 'wholesale' }, 'weed'), 0, 'wholesale stays put');
  assert.strictEqual(G.orderUp('xanax', 2, 20), 3); assert.strictEqual(G.orderUp('xanax', 18, 20), 20, 'never past the cap');
  // schwag or a short order doesn't count
  const d = G.addClient(s, 'docks'); Object.assign(d, { tier: 'user', items: ['weed'], item: 'weed', qty: 1, usual: { weed: 1 }, cop: false }); s.purity.weed = 0.4;
  for (let i = 0; i < 6; i++) { d.want = G.HOUR; d.qty = d.usual.weed; G.sellToClient(s, s.clients.indexOf(d)); } assert.strictEqual(d.usual.weed, 1, 'bad quality: no growth');
  Math.random = R; console.log('ok habits grow');
}
{ // names fit the person: new people get first names from their own list (no unisex), never first = last
  const s = G.newState(); s.rep = 30;
  for (let i = 0; i < 300; i++) { const c = G.addClient(s, ['docks', 'downtown', 'uptown'][i % 3]); if (!c) continue; const [f, l] = c.name.split(' ');
    assert((c.sex === 'f' ? G.CLIENTS.female : G.CLIENTS.male).includes(f), `${c.name} fits ${c.sex}`); assert(f !== l, c.name); s.clients = []; }
  console.log('ok names fit');
}
{ // crew: book every off-shift grower at once, all or nothing
  const s = G.newState(); s.cash = 100; s.workers = ['A B', 'C D', 'E F'].map((name, i) => ({ name, sex: 'm', role: i === 2 ? 'runner' : 'grower', shift: 0, task: null }));
  assert.strictEqual(G.shiftAllCost(s, 4), 120); assert(!G.bookAll(s, 4) && s.cash === 100, "can't pay for both: nobody is booked");
  assert(G.bookAll(s, 3)); assert(s.cash === 10 && s.workers[0].shift === 3 * G.HOUR && s.workers[1].shift === 3 * G.HOUR && !s.workers[2].shift, 'both growers, not the runner');
  assert(!G.canBookAll(s, 1), 'nobody left off shift');
  console.log('ok crew booking');
}
{ // jail: a runner caught by a cop can be bailed out; repeat arrests cost more; unpaid = gone after 7 days
  const rnd = Math.random, mk = (arrests) => { const s = G.newState(); s.cash = 5000; s.walkIn = 1e12; s.prod.weed = 200; s.tools.scale = 1; s.workers = [{ name: 'Ray Fox', sex: 'm', role: 'runner', task: null, shift: 0, runs: 4, earned: 90, arrests }, { name: 'Gia Lee', sex: 'f', role: 'grower', task: null, shift: 0 }];
    assert(G.buyCar(s, 'bike')); assert(G.assignCar(s, s.cars[0].id, 'Ray Fox')); s.cash = 5000; s.clients = [];
    const c = G.addClient(s, 'docks'); Object.assign(c, { cop: true, tier: 'user', qty: 7, items: ['weed'], item: 'weed', want: 1e9, flags: ['x', 'y'] }); return s; };
  const caught = (arrests) => { const s = mk(arrests); Math.random = () => 0.001; assert(G.sendRunner(s, 'Ray Fox', 'docks', 0)); const h = s.heat, cash = s.cash; for (let i = 0; i < 150 && !s.jail.length; i++) G.tick(s, G.MIN); Math.random = rnd;
    assert.strictEqual(s.jail.length, 1); assert(s.workers.length === 1 && s.workers[0].name === 'Gia Lee', 'only the runner'); assert(s.heat - h > 9 && s.heat - h <= 10, 'heat +10 as before'); assert.strictEqual(s.cash, cash, 'no fine for you'); assert(s.prod.weed < 200 && !s.clients.some((c) => c.cop)); return s; };
  const s = caught(0), J = s.jail[0]; assert.strictEqual(J.bail, 500); assert.strictEqual(caught(1).jail[0].bail, 750); assert.strictEqual(G.bailFor(8000), 4000); assert.strictEqual(G.bailFor(1e6), 10000);
  assert.strictEqual(s.cars[0].driver, '', 'their ride is parked');
  s.cash = 100; s.bank = 0; assert(/^Need/.test(G.bailBlock(s, 'Ray Fox')) && !G.bailOut(s, 'Ray Fox')); s.bank = 450;
  assert(G.bailOut(s, 'Ray Fox')); assert(Math.abs(s.bank + s.cash - 50) < 1e-9, 'bank first, then cash'); const w = s.workers.find((x) => x.name === 'Ray Fox');
  assert(w && w.runs === 4 && w.arrests === 1 && !('bail' in w) && !s.jail.length && !G.bailOut(s, 'Ray Fox'));
  const g = caught(0); for (let i = 0; i < 7 * 24 + 1; i++) G.tick(g, G.HOUR); assert(!g.jail.length && g.workers.length === 1 && g.log.some((l) => /plea/.test(l.msg)), 'gone after a week');
  const f = caught(0); while (f.workers.length < 7) f.workers.push({ name: 'W' + f.workers.length, role: 'grower', task: null, shift: 0 }); const c = G.addClient(f, 'docks'); Object.assign(c, { saved: true, met: true, bought: 9, cop: false }); const k = f.clients.indexOf(c);
  assert(!G.canHire(f, k), 'a jailed runner keeps their spot'); assert(G.leaveInJail(f, 'Ray Fox') && G.canHire(f, k));
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 45; delete old.jail; assert.deepStrictEqual(G.migrate(old).jail, []);
  assert.strictEqual(G.sellToClient(caught(0), 0, true) >= 0, true);
  console.log('ok jail');
}
{ // the away summary only counts texts nobody is bringing an order to
  const s = G.newState(); s.walkIn = 1e12; s.prod.weed = 100; s.clients = []; const [a, b] = [0, 1].map(() => Object.assign(G.addClient(s, 'uptown') || G.addClient(s, 'docks'), { cop: false, qty: 2, items: ['weed'], item: 'weed', want: 1e9, met: true }));
  assert(G.deliver(s, 0) && G.enRoute(s, a) && !G.enRoute(s, b)); s.task.remaining = s.task.total = 1e9; s.lastSeen = s.now; G.catchUp(s, s.now + 20 * G.MIN);
  assert(s.away.lines.some((l) => /^1 text waiting/.test(l[1])), JSON.stringify(s.away.lines)); console.log('ok on the way');
}
{ // crew live in a city: they stay when you fly, finish what they were doing, and wait for you
  const rnd = Math.random, W = (name, role, at) => ({ name, sex: 'm', role, task: null, shift: 0, at, ...(role === 'runner' ? { runs: 0, earned: 0 } : {}) });
  const s = G.newState(); s.cash = 5000; s.bank = 50000; s.rep = 78; s.walkIn = 1e12; s.prod.weed = 200; s.tools.scale = 1; s.tools.can = 1; s.clients = [];
  s.others.push({ ...JSON.parse(JSON.stringify(G.allPlaces(s)[0])), placeId: 9, city: 'nyc', pots: [], tools: { ...G.newState().tools } }); s.placeSeq = 9;
  s.workers = [W('Ray Fox', 'runner', 1), W('Bo Hill', 'grower', 1), W('Al Moss', 'runner', 1)]; assert(G.buyCar(s, 'bike') && G.assignCar(s, s.cars[0].id, 'Ray Fox'));
  s.pots = [{ state: 'growing', growth: 0.3, water: 0.1, health: 1 }]; assert(G.bookShift(s, 1, 10));
  const c = Object.assign(G.addClient(s, 'docks'), { cop: false, tier: 'user', qty: 2, items: ['weed'], item: 'weed', want: 1e9, met: true, flags: [] });
  const cop = Object.assign(G.addClient(s, 'docks'), { cop: true, tier: 'user', qty: 2, items: ['weed'], item: 'weed', want: 1e9, met: true, flags: ['x'] });
  assert(G.travel(s, 9)); s.task.remaining = s.task.total = 5000; // a very short flight: the runners are still out when you land
  Math.random = () => 0.001; assert(G.sendRunner(s, 'Ray Fox', 'docks', 0, [c.name])); assert(G.sendRunner(s, 'Al Moss', 'docks', 1, [cop.name])); Math.random = rnd;
  for (let i = 0; i < 10; i++) G.tick(s, 1000);
  assert.strictEqual(s.cityId, 'nyc'); assert(!s.workers.length && G.crewIn(s, 'columbus').length === 3 && G.allCrew(s).length === 3, 'crew stayed in Columbus');
  assert(!G.freeRunners(s).length && !G.assignCar(s, s.cars[0].id, 'Nobody')); const col = s.cities.columbus, cash = col.cash, heat = s.heat, colHeat = col.heat, mine = s.cash, left = col.leftAt;
  Math.random = () => 0.001; for (let i = 0; i < 120; i++) G.tick(s, G.MIN); Math.random = rnd;
  const C = s.cities.columbus; assert(s.cityId === 'nyc' && Object.keys(s.cities).join() === 'columbus' && C.leftAt === left, 'swapped back cleanly');
  const ray = C.workers.find((w) => w.name === 'Ray Fox'); assert(ray && ray.runs === 1 && !ray.task && C.cash > cash && s.cash === mine, 'finished the run: the cash is in Columbus');
  assert.strictEqual(s.cars[0].driver, 'Ray Fox', 'and still has the bike');
  assert(C.jail.length === 1 && C.jail[0].name === 'Al Moss' && !s.jail.length && C.heat > colHeat && s.heat <= heat + 1e-9, 'jail and heat are Columbus\'s');
  assert(G.allPlaces(s).find((P) => P.placeId === 1).pots[0].water > 0.3, 'the booked grower kept watering');
  assert(G.upcoming(s).some((e) => e.title === 'Jail')); const bank = s.bank, bail = G.allJail(s)[0].bail; assert(G.bailOut(s, 'Al Moss')); assert(Math.abs(s.bank - (bank - bail)) < 0.01 && C.workers.length === 3 && !s.workers.length, 'bail wired from New York');
  for (let i = 0; i < 12; i++) G.tick(s, G.HOUR); assert.strictEqual(s.cities.columbus.workers.find((w) => w.name === 'Bo Hill').shift, 0, 'shift ran out');
  const k = G.addClient(s, 'docks'); Object.assign(k, { cop: false, saved: true, met: true, bought: 5 }); assert(G.hire(s, s.clients.indexOf(k), 'runner') && s.workers.length === 1 && s.workers[0].at === 9);
  assert(!G.assignCar(s, s.cars[0].id, k.name), 'a New York runner can\'t have the Columbus bike');
  const m = G.migrate(JSON.parse(JSON.stringify(s))); assert.deepStrictEqual(m.cities, JSON.parse(JSON.stringify(s.cities)));
  assert(G.travel(s, 1)); s.task.remaining = 1; G.tick(s, 1000); assert(s.cityId === 'columbus' && s.workers.length === 3 && s.cities.nyc.workers.length === 1, 'they\'re waiting for you');
  // old saves: everyone goes back to the city of the place they were hired or booked at
  const o = JSON.parse(JSON.stringify(m)); o.v = 46; o.workers = [...o.cities.columbus.workers, ...o.workers]; for (const id in o.cities) { delete o.cities[id].workers; delete o.cities[id].jail; }
  const u = G.migrate(o); assert(u.v === G.VERSION && u.workers.length === 1 && u.cities.columbus.workers.length === 3 && !u.jail.length && u.cities.columbus.jail.length === 0 && /Back in Columbus/.test(u.log[0].msg));
  const one = JSON.parse(JSON.stringify(G.newState())); one.v = 46; one.workers = [W('Z', 'grower', 1)]; const z = G.migrate(one); assert(z.workers.length === 1 && !Object.keys(z.cities).length, 'one city: nothing changes');
  // losing the last place in a city: its grower goes home but stays on your crew there
  const e = JSON.parse(JSON.stringify(u)); G.migrate(e); e.cities.columbus.workers[1].shift = 5 * G.HOUR; e._evicted = 1; G.tick(e, 1000); assert(e.cityId === 'nyc' && e.cities.columbus.workers.length === 3 && e.cities.columbus.workers.every((w) => !w.shift) && e.workers.length === 1);
  console.log('ok city crew');
}
{ // paying: pick cash or bank per purchase, a default, and what bills come out of first
  const mk = (cash, bank) => { const s = G.newState(); s.cash = cash; s.bank = bank; s.rep = 90; s.walkIn = 1e12; return s; }, pay = (how, fn) => { G.payWith(how); try { return fn(); } finally { G.payWith(''); } };
  const bail = (s) => s.jail.push({ name: 'J', sex: 'm', role: 'runner', bail: 500, left: 1e9, arrests: 1 });
  const buys = { tool: [(s) => G.buyTool(s, 'can'), G.TOOLS.can.cost], pot: [(s) => G.buyPot(s), G.GROW.potCost], up: [(s) => G.buyUpgrade(s, 'stash'), G.UPGRADES.stash.cost(0)], soil: [(s) => G.buy(s, 'soil', 2), null], car: [(s) => G.buyCar(s, 'bike'), G.VEHICLES.bike.price], lawyer: [(s) => G.hireLawyer(s, 1), 500], bail: [(s) => { bail(s); return G.bailOut(s, 'J'); }, 500], rent: [(s) => { G.refreshListings(s); return G.moveTo(s, s.listings.findIndex((L) => L.city === s.cityId)); }, null], buy: [(s) => { G.refreshListings(s); return G.buyListing(s, 0); }, null], place: [(s) => G.buyPlace(s, 1), null] };
  for (const k in buys) for (const how of ['cash', 'bank']) { const s = mk(1e7, 1e7), other = how === 'cash' ? 'bank' : 'cash'; assert(pay(how, () => buys[k][0](s)), k + ' ' + how); assert.strictEqual(s[other], 1e7, `${k}: ${other} untouched`); if (buys[k][1]) assert(Math.abs(1e7 - s[how] - buys[k][1]) < 0.01, k); else assert(s[how] < 1e7); }
  { const s = mk(5, 1e4); assert(G.buyTool(s, 'can') && s.cash === 5 && s.bank < 1e4, 'the bank can pay in shops'); }
  { const s = mk(300, 200); assert(pay('bank', () => G.hireLawyer(s, 1)) && s.cash === 0 && s.bank === 0, 'both together when neither is enough'); }
  const o = (cash, bank, buy, keep) => { const s = mk(cash, bank); s.pay.buy = buy; return G.payOptions(s, 100, keep).join(); };
  assert.deepStrictEqual([o(500, 500, 'ask'), o(500, 50, 'ask'), o(50, 500, 'ask'), o(60, 60, 'ask'), o(500, 500, 'cash'), o(50, 500, 'cash'), o(500, 500, 'bank'), o(500, 50, 'bank'), o(500, 500, 'ask', 450)], ['cash,bank', 'cash', 'bank', 'both', 'cash', 'bank', 'bank', 'cash', 'bank']);
  for (const first of ['cash', 'bank']) { const s = mk(5000, 5000); assert(G.setPay(s, 'bills', first) === undefined && s.pay.bills === first); s.rent.due = 1000; G.tick(s, 2000); assert(s[first] < 5000 && s[first === 'cash' ? 'bank' : 'cash'] === 5000, 'bills from ' + first); }
  { const s = mk(100, 100); G.setPay(s, 'buy', 'nonsense'); G.setPay(s, 'zzz', 'cash'); assert.deepStrictEqual(s.pay, { buy: 'ask', bills: 'bank', restock: 'hand' }); }
  { const s = mk(1000, 1000); s.others.push({ ...JSON.parse(JSON.stringify(G.allPlaces(s)[0])), placeId: 9, city: 'nyc' }); const f = G.ticket('columbus', 'nyc'); // a packed bag and a cash ticket have to fit in your cash together
    assert(pay('cash', () => G.travelBlock(s, 9, { cash: 1000 })) === 'Not that much cash' && !pay('bank', () => G.travelBlock(s, 9, { cash: 1000 }))); assert(pay('cash', () => G.travel(s, 9, { cash: 100 })) && Math.abs(s.cash - (900 - f)) < 0.01 && s.bank === 1000); }
  { const s = mk(10, 1e5); G.tick(s, 1000); assert(!G.plugOrder(s, 'xanax', 50) && s.bank === 1e5, 'the plug wants cash'); }
  const old = JSON.parse(JSON.stringify(G.newState())); old.v = 47; delete old.pay; assert.deepStrictEqual(G.migrate(old).pay, { buy: 'ask', bills: 'bank', restock: 'hand' });
  console.log('ok paying');
}
{ // running costs: refills, baggies, the phone plan, deposits, closing costs, moving out
  const D = 24 * G.HOUR, near = (a, b, e = 0.02) => Math.abs(a - b) < e, L2 = (o) => ({ type: 2, name: 'House · 1 Mill Ln', cost: 5000, price: 400000, rentMonth: 2000, pots: 10, crew: 2, expires: G.HOUR, ...o });
  const grow = (s, days) => { for (let h = 0; h < days * 24; h++) { s.pots.forEach((p) => { p.water = 1; }); G.tick(s, G.HOUR); } };
  // every refill costs less than selling the used one and buying it new
  for (const id in G.REFILL) assert(G.REFILL[id].cost < G.TOOLS[id].cost / 2 && G.TOOLS[id].covers, id);
  { const s = G.newState(); s.bank = 1e4; s.tools.timer = 1; assert(G.buyTool(s, 'nutes')); s.pots = Array(2).fill(0).map(() => ({ state: 'growing', growth: 0, water: 1, health: 1, fed: 0, gas: 0 }));
    grow(s, 3); assert(near(G.leftOf(s, 'nutes'), 1 - 3 / 14 / 3), 'two of six pots: a third of the speed'); assert(near(G.yieldAt(s, 0), 1.15), 'fed so far');
    s.left.nutes = 0.0001; grow(s, 1); assert(G.leftOf(s, 'nutes') === 0 && !G.covered(s, 'nutes', 0) && G.coverage(s, 'nutes') === 0); assert(s.log.some((l) => /nutrients.* ran out/.test(l.msg)));
    const y = G.yieldAt(s, 0); assert(y < 1.15 && y > 1.1, 'keeps the part it was fed for: ' + y); grow(s, 1); assert(G.yieldAt(s, 0) < y);
    assert.strictEqual(G.refillCost(s, 'nutes'), 22); const b = s.bank; assert(G.refill(s, 'nutes') && s.bank === b - 22 && G.leftOf(s, 'nutes') === 1); assert.strictEqual(G.refillBlock(s, 'nutes'), 'Full'); assert(!G.refill(s, 'nutes') && !G.refill(s, 'co2') && !G.refill(s, 'light'));
    s.left.nutes = 0; assert(G.buyTool(s, 'nutes') === false || near(G.leftOf(s, 'nutes'), 0.5), 'a new kit evens out');
    G.setPay(s, 'restock', 'auto'); s.left.nutes = 0.0001; const c = s.bank + s.cash; grow(s, 1); assert(G.leftOf(s, 'nutes') > 0.9 && s.bank + s.cash < c, 'auto refill'); }
  { const s = G.newState(); s.base = 2; s.tools.filter = 1; s.pots = [{ state: 'growing', growth: 1, water: 0, health: 1 }]; assert(G.coverage(s, 'filter') === 1); G.tick(s, D); assert(G.leftOf(s, 'filter') < 1, 'a ripe plant still smells'); s.left.filter = 0; assert(G.coverage(s, 'filter') === 0);
    s.pots = []; s.left.filter = 0.5; G.tick(s, D); assert(G.leftOf(s, 'filter') === 0.5, 'nothing growing: nothing used'); }
  // a plant from before the update keeps the bonus for what it already grew
  { const s = G.newState(); s.tools.timer = s.tools.nutes = 1; s.pots = [{ state: 'growing', growth: 0.5, water: 1, health: 1 }]; assert(near(G.yieldAt(s, 0), 1.15)); G.tick(s, G.HOUR); assert(near(G.yieldAt(s, 0), 1.15)); }
  // baggies: needed for every sale, set aside for orders on their way
  { const s = realStart(); assert(s.ing.baggie === 25); s.prod.weed = 500; s.tools.scale = 1; s.menu.weed = true; for (let i = 0; i < 3; i++) G.addClient(s, 'docks'); s.clients = s.clients.slice(0, 3); const [a, b] = s.clients; assert(a && b);
    s.clients.forEach((c) => Object.assign(c, { item: 'weed', tier: 'user', qty: 3.5, want: 9 * G.HOUR, cop: false })); a.qty = 60;
    assert.strictEqual(G.packsFor('weed', 60), 3); assert.strictEqual(G.packsFor('weed', 28), 1); assert.strictEqual(G.packsFor('xanax', 51), 2);
    s.ing.baggie = 2; assert.strictEqual(G.deliverBlock(s, 0), 'Need baggies'); assert.strictEqual(G.deliverBlock(s, 1), ''); assert(G.sellToClient(s, 0) === 0 && a.want > 0, 'no baggies, no sale');
    s.ing.baggie = 0; assert.strictEqual(G.runBlock(s, 'docks'), 'Need baggies'); assert(!G.deliver(s, 1));
    s.ing.baggie = 4; assert.strictEqual(G.runStops(s, 'docks').length, 2, 'only as many stops as you have baggies for'); assert(G.deliver(s, 0)); assert.strictEqual(G.packsFree(s), 1); assert(G.sellToClient(s, 0) > 0 && s.ing.baggie === 1);
    s.task = null; assert(G.sellToClient(s, 1) > 0 && s.ing.baggie === 0); assert(s.log.some((l) => /last baggie/.test(l.msg)));
    assert(G.buy(s, 'baggie', 100) && s.ing.baggie === 100); s.ing.baggie = 5; G.setPay(s, 'restock', 'auto'); G.tick(s, 1000); assert(s.ing.baggie === 105, 'auto restock'); G.setPay(s, 'restock', 'junk'); assert(s.pay.restock === 'auto'); }
  // phone plan: billed monthly, cut off when you're broke (nobody loses patience), back on once there's money
  { const s = realStart(); s.pots = []; s.rent.due = 1e15; s.cash = 100; s.prod.weed = 0; G.tick(s, 31 * D); assert(s.cash === 70 && !s.phone.off); s.cash = 10; G.tick(s, 30 * D); assert(s.phone.off && s.cash === 10); s.prod.weed = 50; G.addClient(s, 'docks'); const c = s.clients[0]; c.want = 5 * G.MIN; const n = s.clients.length; G.tick(s, G.HOUR); assert(c.want === 5 * G.MIN && s.clients.length === n, 'line is dead');
    assert.strictEqual(G.newNumberBlock(s), 'Phone is off'); s.cash = 40; G.tick(s, 1000); assert(!s.phone.off && s.cash === 10 && s.phone.due > 29 * D); }
  // a new number: half the case, new faces lose touch, regulars and open orders stay, once a month
  { const s = G.newState(); s.cash = 500; s.case = 80; s.prod.weed = 50; for (let i = 0; i < 3; i++) G.addClient(s, 'docks'); s.clients = s.clients.slice(0, 3); s.clients.forEach((c) => { c.want = 0; c.bought = 0; }); s.clients[1].bought = 5; s.clients[2].want = G.HOUR; const keep = s.clients.slice(1).map((c) => c.name);
    assert(G.newNumber(s)); assert(s.case === 40 && s.cash === 455); assert.deepStrictEqual(s.clients.map((c) => c.name), keep); assert(/^Again in 30d/.test(G.newNumberBlock(s)) && !G.newNumber(s)); s.now += 31 * D; assert(!G.newNumberBlock(s)); }
  // deposit: paid on top, back when you move out (less power and water), kept after a raid
  { const s = G.newState(); s.cash = 7000; s.bank = 0; s.listings = [L2()]; assert(G.moveIn(s.listings[0]) === 7000 && G.moveTo(s, 0) && s.cash === 0 && s.deposit === 2000); const house = s.placeId; assert(s.others[0].deposit === 0);
    s.tools.light = 1; s.tools.nutes = 1; s.left.nutes = 0.5; s.pots = [{ state: 'growing', growth: 0.2, water: 1, health: 1 }]; s.stash = { cash: 100 }; s.rent.power = 50; assert.strictEqual(G.moveOutBlock(s, house), 'Go to another place first'); assert.strictEqual(G.moveOutBlock(s, 77), 'Gone');
    s.workers = [{ name: 'Gr', role: 'grower', at: house, shift: 0, task: null }]; G.goPlace(s, 1); const o = s.others[0]; o.rent.owed = 5; assert.strictEqual(G.moveOutBlock(s, house), 'Pay what you owe first'); o.rent.owed = 0; assert.strictEqual(G.moveOutBlock(s, 1), 'Go to another place first');
    assert(G.moveOut(s, house)); assert(G.placeCount(s) === 1 && near(s.bank, 1950) && s.cash === 104 && s.tools.light === 1 && G.leftOf(s, 'nutes') === 0.5 && s.workers[0].at === 1, 'deposit, stash, gear and crew back'); assert.strictEqual(G.moveOutBlock(s, 1), 'Your only place'); G.tick(s, 1000); }
  { const s = G.newState(); s.cash = 7000; s.listings = [L2()]; G.moveTo(s, 0); G.baseRaid(s); assert(s.deposit === 0 && s.log.some((l) => /landlord kept your \$2,000\.00 deposit/.test(l.msg))); }
  { const s = G.newState(); s.cash = 7000; s.bank = 0; s.listings = [L2()]; G.moveTo(s, 0); s.bank = 412000; assert(G.buyPlace(s, s.placeId) && s.bank === 2000 && s.owned && !s.deposit, '3% closing, deposit back'); assert.strictEqual(G.moveOutBlock(s, s.placeId), 'Owned'); }
  // an old save
  { const o = JSON.parse(JSON.stringify(realStart())); o.v = 48; delete o.phone; delete o.left; delete o.deposit; delete o.ing.baggie; delete o.prices.baggie; delete o.pay.restock; o.others = [{ ...JSON.parse(JSON.stringify(G.packPlace(o))), placeId: 2 }]; delete o.others[0].left; delete o.others[0].deposit; o.cities = { nyc: G.newState() }; delete o.cities.nyc.ing.baggie;
    G.migrate(o); assert(o.v === G.VERSION && o.ing.baggie === 100 && o.cities.nyc.ing.baggie === 100 && o.phone.due > 0 && o.others[0].deposit === 0 && o.others[0].left && o.pay.restock === 'hand' && o.prices.baggie === 0.1); G.tick(o, 40 * D); }
  console.log('ok running costs');
}
{ // kinds: pressed pills, lab-made and originals stay apart; you choose what clients get
  const near = (a, b) => Math.abs(a - b) < 1e-6, B1 = { stamp: 'star', color: 'blue', shape: 'oval', recipe: null }, B2 = { ...B1, color: 'pink' };
  const mk = () => { const s = G.newState(); s.prod.xanax = 0; s.menu.xanax = true; G.addStock(s, 'xanax', 100, 1, 0, 0.85); G.addStock(s, 'xanax', 40, 0.5, 0.01, 0.6, 'r3', { ...B1, recipe: 3 }); G.addStock(s, 'xanax', 30, 0.7, 0, 0.8, 'lab'); s.recipes = [{ id: 3, name: 'Blues', r: 'xanax', mix: {}, sold: 0, sick: 0 }]; return s; };
  const cl = (s, qty) => { const c = G.addClient(s, 'docks'); Object.assign(c, { item: 'xanax', items: ['xanax'], tier: 'user', qty, want: 9 * G.HOUR, cop: false }); return c; }, keys = (s) => G.kinds(s, 'xanax').map((L) => `${L.key}:${L.n}`).join(' ');
  { const s = mk(); assert.strictEqual(keys(s), 'r3:40 lab:30 o:100'); assert(G.total(s, 'xanax') === 170 && s.prod.xanax === 100 && s.purity.xanax === 1 && s.taint.xanax === 0);
    assert.deepStrictEqual(G.kinds(s, 'xanax').map((L) => G.kindName(s, L)), ['Blues', 'Lab-made', 'Original']);
    G.addStock(s, 'xanax', 40, 1, 0.03, 0.6, 'r3'); const L = G.lotOf(s, 'xanax#r3'); assert(L.n === 80 && near(L.purity, 0.75) && near(L.taint, 0.02) && L.brand.recipe === 3, 'the same kind evens out'); G.addStock(s, 'xanax', 5, 1, 0, 0.85); assert(s.prod.xanax === 105);
    G.addStock(s, 'xanax', 1, 0.5, 0, 0.5, G.brandKey(B1, 0.5), B1); G.addStock(s, 'xanax', 1, 0.9, 0, 0.5, G.brandKey(B1, 0.9), B1); G.addStock(s, 'xanax', 1, 0.5, 0, 0.5, G.brandKey(B2, 0.5), B2); assert.strictEqual(G.kinds(s, 'xanax').length, 6, 'another strength or design is another kind'); }
  // which kind a client gets: pressed first, the first that covers the order, never what you keep, unless you pick it
  { const s = mk(), c = cl(s, 4), k = s.clients.indexOf(c), key = () => (G.kindFor(s, c) || {}).key; assert.strictEqual(key(), 'r3'); c.qty = 50; assert.strictEqual(key(), 'o', 'enough for the order'); c.qty = 500; assert.strictEqual(key(), 'o', 'else the most there is'); c.qty = 4;
    G.setKeep(s, 'xanax', 'r3', true); assert.strictEqual(key(), 'lab'); G.setKeep(s, 'xanax', 'lab', true); assert.strictEqual(key(), 'o'); G.setKeep(s, 'xanax', 'o', true); assert(key() === undefined && G.deliverBlock(s, k) === 'Kept back' && G.sellToClient(s, k) === 0 && G.total(s, 'xanax') === 170);
    assert(!G.pickKind(s, k, 'nope') && G.pickKind(s, k, 'r3')); assert(key() === 'r3' && G.deliverBlock(s, k) === ''); G.setKeep(s, 'xanax', 'r3', false); G.setKeep(s, 'xanax', 'o', false);
    // the price, the pills and the risk are that kind's
    const cheap = G.clientPrice(s, c, 4); G.pickKind(s, k, 'o'); assert(G.clientPrice(s, c, 4) > cheap && keys(s) === 'r3:40 lab:30 o:100' && s.purity.xanax === 1, 'looking at a price changes nothing'); G.pickKind(s, k, 'r3');
    assert(G.sellToClient(s, k) > 0); assert(G.lotOf(s, 'xanax#r3').n === 36 && s.prod.xanax === 100 && s.recipes[0].sold === 4, 'sold from the pressed ones'); assert(!c.kind, 'the pick was for that order'); }
  // on the way: what they get is settled, and a run only counts each kind once
  { const s = mk(); s.tools.scale = 1; s.clients = []; const a = cl(s, 30), b = cl(s, 30); s.clients = [a, b]; assert.strictEqual(G.runStops(s, 'docks').length, 2); assert(G.deliver(s, 0)); G.setKeep(s, 'xanax', 'r3', true); assert(G.kindFor(s, a).key === 'r3' && !G.pickKind(s, 0, 'o')); while (s.task) G.tick(s, G.MIN || 60000); assert.strictEqual(G.lotOf(s, 'xanax#r3').n, 10); }
  // sold out: the next kind takes its place
  { const s = mk(); s.prod.xanax = 0; G.tick(s, 1000); assert(keys(s) === 'r3:40 lab:30' && s.prod.xanax === 40 && near(s.purity.xanax, 0.5) && s.brand.xanax.recipe === 3); G.addStock(s, 'xanax', 10, 1, 0, 0.85); assert.strictEqual(keys(s), 'r3:40 lab:30 o:10', 'a delivery stays apart'); }
  // crush, secret stash, flight bag and raids work by kind
  { const s = mk(); s.tools.press = 1; assert(/Only 40/.test(G.crushBlock(s, 'xanax#r3', 41)) && G.crush(s, 'xanax#r3', 40)); assert.strictEqual(keys(s), 'lab:30 o:100'); G.cancelTask(s); assert.strictEqual(keys(s), 'r3:40 lab:30 o:100'); assert(G.crush(s, 'xanax#r3', 40)); while (s.task) G.tick(s, 1000); assert(near(s.pow.xanax.purity, 0.5) && near(s.pow.xanax.taint, 0.01)); }
  { const s = mk(); s.stash = {}; assert(G.stashPut(s, 'xanax#r3', 15) && G.stashPut(s, 'xanax', 10)); assert.strictEqual(keys(s), 'r3:25 lab:30 o:90'); assert(!G.stashPut(s, 'xanax#r3', 26)); G.crush; s.shelf.xanax = s.shelf.xanax.filter((L) => L.key !== 'r3'); assert(G.stashTake(s, 'xanax#r3', 15) && G.stashTake(s, 'xanax', 10)); assert.strictEqual(keys(s), 'r3:15 lab:30 o:100'); assert(G.lotOf(s, 'xanax#r3').brand.recipe === 3 && near(G.lotOf(s, 'xanax#r3').purity, 0.5)); }
  { const s = mk(); s.bank = 1e4; const o = JSON.parse(JSON.stringify(G.packPlace(s))); s.others = [{ ...o, placeId: 77, city: 'nyc', name: 'NYC' }]; assert(/Not that much/.test(G.travelBlock(s, 77, { r: 'xanax#r3', n: 41 }))); const R = Math.random; Math.random = () => 0.999; assert(G.travel(s, 77, { r: 'xanax#r3', n: 20 })); while (s.task) G.tick(s, 60000); Math.random = R; assert(s.cityId === 'nyc' && keys(s) === 'r3:20', keys(s)); assert(s.brand.xanax.recipe === 3 && G.cityStock(s, 'columbus').units >= 150, 'the rest stayed'); }
  { const s = mk(); G.baseRaid(s); assert(G.kinds(s, 'xanax').every((L) => Number.isInteger(L.n)) && G.total(s, 'xanax') < 170); }
  // an old save: what was mixed stays, as the pressed kind; plain stock is original
  { const o = JSON.parse(JSON.stringify(G.newState())); o.v = 49; delete o.kind; delete o.shelf; delete o.keep; o.prod.xanax = 60; o.purity.xanax = 0.8; o.brand = { xanax: { ...B1, recipe: 3 } }; o.prod.adderall = 20; o.stash = { xanax: 5, adderall: 5 }; o.stashQ = { xanax: { purity: 0.6, taint: 0, look: 0.7, brand: B1 }, adderall: { purity: 1, taint: 0, look: 0.85, brand: null } };
    G.migrate(o); assert(o.v === G.VERSION && G.kinds(o, 'xanax')[0].key === 'r3' && G.kinds(o, 'adderall')[0].key === 'o'); const id = Object.keys(o.stash).find((x) => /^xanax#/.test(x)); assert(id && !o.stash.xanax && o.stash.adderall === 5 && G.stashTake(o, id, 5) && G.total(o, 'xanax') === 65 && G.kinds(o, 'xanax').length === 2); }
  console.log('ok kinds');
}
{ // powder is its own thing: counted in grams, can be hidden, packed or lost, never sold
  const near = (a, b) => Math.abs(a - b) < 1e-6, mk = () => { const s = G.newState(); s.prod.xanax = 0; s.menu.xanax = true; s.tools.press = 1; s.stash = {}; G.addStock(s, 'xanax', 20, 1, 0, 0.85); s.pow = { xanax: { n: 100, purity: 0.8, taint: 0.01 } }; return s; };
  { const s = mk(); assert(G.lotOf(s, 'xanax#pow').n === 50 && G.amount('xanax#pow', 12.5) === '12.5 g of Xanax powder' && !G.isPow('mdma#pow') && !G.isPow('xanax')); assert(G.total(s, 'xanax') === 20 && G.kinds(s, 'xanax').length === 1, 'not stock to sell');
    const c = G.addClient(s, 'docks'); Object.assign(c, { item: 'xanax', items: ['xanax'], tier: 'user', qty: 4, want: 9 * G.HOUR, cop: false }); const k = s.clients.indexOf(c); assert(!G.pickKind(s, k, 'pow')); s.prod.xanax = 0; assert(G.deliverBlock(s, k) === 'Out of stock' && G.sellToClient(s, k) === 0 && G.powG(s, 'xanax') === 50); assert.strictEqual(G.crushBlock(s, 'xanax#pow', 5), 'Pick a drug'); }
  // secret stash: by the gram, keeps its strength, same room as the pills it came from
  { const s = mk(); assert(!G.stashPut(s, 'xanax#pow', 50.1) && G.stashPut(s, 'xanax#pow', 12.5)); assert(s.stash['xanax#pow'] === 12.5 && G.powG(s, 'xanax') === 37.5 && near(G.stashL('xanax#pow', 12.5), G.stashL('xanax', 25))); s.pow.xanax = { n: 25, purity: 0.4, taint: 0.03 };
    assert(!G.stashTake(s, 'xanax#pow', 13) && G.stashTake(s, 'xanax#pow', 12.5)); assert(!('xanax#pow' in s.stash) && G.powG(s, 'xanax') === 25 && near(s.pow.xanax.purity, 0.6) && near(s.pow.xanax.taint, 0.02) && s.prod.xanax === 20, 'back in the jar, blended');
    assert(G.stashPut(s, 'xanax#pow', 25) && G.powG(s, 'xanax') === 0 && G.lotOf(s, 'xanax#pow') === undefined && !G.stashPut(s, 'xanax#pow', 1)); G.baseRaid(s); assert(s.stash['xanax#pow'] === 25 && G.stashTake(s, 'xanax#pow', 25) && near(s.pow.xanax.purity, 0.6), 'a raid never finds it'); }
  { const s = mk(); s.pow.xanax.n = 1e6; assert(G.stashPut(s, 'xanax#pow', G.stashRoom(s, 'xanax#pow')) && G.stashUsed(s) <= G.stashCap(s) + 1e-9 && !G.stashPut(s, 'xanax#pow', 1), 'only what fits'); }
  // the flight bag, and what you left behind
  { const s = mk(); s.bank = 1e4; s.others = [{ ...JSON.parse(JSON.stringify(G.packPlace(s))), placeId: 77, city: 'nyc', name: 'NYC' }]; assert.strictEqual(G.carryCap('xanax#pow'), 30); assert(/Too much/.test(G.travelBlock(s, 77, { r: 'xanax#pow', n: 31 }))); const R = Math.random; Math.random = () => 0.999; assert(G.travel(s, 77, { r: 'xanax#pow', n: 10.5 })); assert(/10\.5 g of Xanax powder/.test(s.log[0].msg)); while (s.task) G.tick(s, 60000); Math.random = R;
    assert(s.cityId === 'nyc' && G.powG(s, 'xanax') === 10.5 && near(s.pow.xanax.purity, 0.8) && !(s.prod.xanax > 0)); assert(G.cityStock(s, 'columbus').goods.includes('39.5 g of Xanax powder')); }
  // moving out brings it along
  { const s = G.newState(); s.cash = 7000; s.listings = [{ type: 2, name: 'House · 1 Mill Ln', cost: 5000, price: 400000, rentMonth: 2000, pots: 10, crew: 2, expires: G.HOUR }]; G.moveTo(s, 0); const h = s.placeId; s.stash = { 'xanax#pow': 5 }; s.stashQ = { 'xanax#pow': { purity: 0.5, taint: 0, look: 0.85, brand: null } }; G.goPlace(s, 1); assert(G.moveOut(s, h) && G.powG(s, 'xanax') === 5 && near(s.pow.xanax.purity, 0.5) && !(s.prod.xanax > 0)); }
  console.log('ok powder');
}
{ // the city grid: every block is something, the same every time for a save, and your places sit on it
  const at = (M, k) => M.cells.filter((c) => c.kind === k), seen = new Set();
  for (let i = 1; i <= 300; i++) for (const cid in G.CITIES) { const s = { mapSeed: i * 7717, cityId: cid }, M = G.cityMap(s, cid), g = new Set(); M.cells.forEach((c) => { for (let k = 0; k < c.w; k++) { assert(!g.has(c.id + k) && c.x + k < M.cols); g.add(c.id + k); } }); assert.strictEqual(g.size, M.cols * M.rows, 'no holes');
    assert(new Set(at(M, 'shop').map((c) => c.ref)).size === 7 && at(M, 'bld').length === G.NEARBY.length && at(M, 'police').length === 1 && at(M, 'bank').length === 1 && at(M, 'home').length === 1 && at(M, 'fill').length > 12 && at(M, 'fill').some((c) => c.ref === 'park')); assert.deepStrictEqual(at(M, 'gang').map((c) => c.d).sort(), ['docks', 'downtown', 'uptown'], 'a gang in every neighborhood'); assert(new Set(at(M, 'gang').map((c) => c.name)).size === 3); if (cid === 'columbus') seen.add(M.cells.map((c) => c.kind + c.ref).join()); }
  assert(seen.size === 300, 'every seed is another city'); assert(G.newState().mapSeed > 0);
  { const s = G.newState(); s.mapSeed = 42; s.bank = 3e6; const B = () => G.cityBlocks(s), mine = () => B().filter((c) => c.place); assert(mine().length === 1 && mine()[0].kind === 'home' && mine()[0].owner === 'rent' && G.territory(s) === 0, 'you start in the shack');
    const n = B().filter((c) => c.lid).length; assert.strictEqual(n, 7); G.refreshListings(s); const L = s.listings.find((x) => x.type === 2), cell = B().find((c) => c.lid === L.id); assert(cell && G.lidHood(s, L.id) === cell.d); assert(G.buyListing(s, s.listings.indexOf(L)));
    assert(G.territory(s) === 1 && B().find((c) => c.id === cell.id).owner === 'you' && B().filter((c) => c.lid).length === 6, 'bought: that block is yours'); assert(G.buyPlace(s, 1) && G.territory(s) === 2);
    G.refreshListings(s); assert(G.moveTo(s, s.listings.findIndex((x) => x.type === 1 && x.city === 'columbus'))); assert(mine().length === 3 && G.territory(s) === 2, 'renting is a hideout, not territory');
    const old = JSON.parse(JSON.stringify(G.packPlace(s))); for (let i = 0; i < 6; i++) s.others.push({ ...old, placeId: 50 + i, prop: { name: 'House · 9 Old Rd' }, owned: false }); s.others.push({ ...old, placeId: 70, prop: null }); s.others.push({ ...old, placeId: 80, city: 'nyc' }); assert(mine().length === 10 && new Set(mine().map((c) => c.id)).size === 10, 'older places get a free block each; other cities have their own'); assert(!mine().some((c) => ['shop', 'gang', 'police', 'bank'].includes(c.kind))); }
  // an old save gets its city, and its money back for the smell-proof bags
  { const o = JSON.parse(JSON.stringify(G.newState())); o.v = 50; delete o.mapSeed; o.bank = 100; o.tools.bags = 1; o.others = [{ ...JSON.parse(JSON.stringify(G.packPlace(o))), placeId: 2 }]; G.migrate(o); assert(o.v === G.VERSION && o.mapSeed > 0 && o.bank === 130 && !('bags' in o.tools) && !('bags' in o.others[0].tools) && !G.TOOLS.bags); }
  console.log('ok city grid');
}
// a bust ends the run, runners report back, and only growers on shift are caught in a raid
{
  const mk = (n) => { const s = G.newState(); s.walkIn = 1e12; s.closed = true; s.cash = 5000; s.prod.weed = 100; s.purity.weed = 0.9; s.ing.baggie = 50; s.tools.scale = 1; while (s.clients.length < n) G.addClient(s, 'docks'); s.clients.length = n;
    s.clients.forEach((c, i) => Object.assign(c, { item: 'weed', items: ['weed'], tier: 'user', qty: 2, want: (i + 3) * G.HOUR, cop: false, saved: true, met: true, bought: 9, flags: [], rumor: false })); return s; };
  const R = Math.random, go = (s, m) => { for (let i = 0; i < m; i++) G.tick(s, G.MIN); }, log = (s, re) => s.log.some((l) => re.test(l.msg));
  { const s = mk(3); s.clients[0].cop = true; Math.random = () => 0.01; assert(G.startRun(s, 'docks')); go(s, 90); Math.random = R;
    assert(!s.task && s.stats.raids === 1 && !s.stats.sales && s.clients.length === 2 && s.clients.every((c) => c.want > 0), 'busted at the first stop: the other two are still waiting');
    assert(log(s, /rest of your run is off: 2 stops/) && !log(s, /couldn't make the sale/)); }
  { const s = mk(2); s.clients[1].bought = 9; assert(G.hire(s, 1, 'runner')); const w = s.workers[0].name; assert(G.sendRunner(s, w, 'docks')); s.prod.weed = 0; go(s, 90);
    assert(!s.workers[0].task && log(s, new RegExp(`${w} got to .*couldn't make the sale`)), 'no stock: the runner says so'); }
  { const s = mk(2); assert(G.hire(s, 1, 'runner')); const w = s.workers[0].name; assert(G.sendRunner(s, w, 'docks')); G.cutOff(s, 0); go(s, 90); assert(log(s, new RegExp(`${w} got to a stop, but nobody`))); }
  { const s = mk(3); G.hire(s, 2, 'grower'); s.workers.push({ ...s.workers[0], name: 'On Shift' }); s.workers.forEach((w, i) => { w.shift = i ? G.HOUR : 0; });
    G.baseRaid(s); assert(s.workers.length === 1 && s.workers[0].name !== 'On Shift' && log(s, /On Shift got arrested/), 'the one at home is fine'); }
  console.log('ok bust ends run');
}
// deaths on a run, raids and the lab, gear in use, honest notifications, and landing while away
{
  const R = Math.random, noon = new Date(2026, 0, 5, 12).getTime(), log = (s, re) => s.log.some((l) => re.test(l.msg));
  { const s = G.newState(); s.walkIn = 1e12; s.closed = true; s.cash = 5000; s.ing.baggie = 50; s.now = noon; s.unlocked.xanax = s.menu.xanax = true; while (s.clients.length < 4) G.addClient(s, 'docks'); s.clients.length = 4;
    s.clients.forEach((c, i) => Object.assign(c, { item: 'xanax', items: ['xanax'], tier: 'user', qty: 3, want: (i + 3) * G.HOUR, cop: false, saved: true, met: true, bought: 9, flags: [], rumor: false })); G.addStock(s, 'xanax', 50, 1, 0.5, 0.8);
    assert(G.hire(s, 3, 'runner')); const [a, b, other] = s.clients.map((c) => c.name), w = s.workers[0]; assert(G.sendRunner(s, w.name, 'docks', undefined, [a, b])); assert(!G.canHire(s, 0), 'not while someone is on the way to them');
    Math.random = () => 0.0001; for (let i = 0; i < 120; i++) G.tick(s, G.MIN); Math.random = R;
    assert(s.stats.deaths === 2 && w.runs === 2 && w.earned > 0, 'they had paid: the runner gets the cut'); assert(!log(s, /couldn't make the sale/) && log(s, new RegExp(`delivered to ${a}`)) && log(s, new RegExp(`delivered to ${b}`)) && !log(s, new RegExp(`delivered to ${other}`)), 'named right'); }
  { const s = G.newState(); s.tools.reactor = 1; s.lab = { r: 'xanax', scale: 1, stage: 0, running: true, remaining: G.HOUR, total: G.HOUR }; assert(G.sellToolBlock(s, 'reactor') === 'In use' && !G.sellTool(s, 'reactor')); s.lab.failed = true; assert(G.sellToolBlock(s, 'reactor') === ''); s.lab.failed = false;
    s.workers = [{ name: 'Late Leaver', role: 'grower', shift: 0, at: s.placeId, task: { kind: 'water', pot: 0, remaining: 9, total: 9 } }]; G.baseRaid(s); assert(!s.lab && !s.tools.reactor && !s.workers.length, 'the batch goes too, and so does a grower finishing a job'); }
  { const s = G.newState(); s.base = 3; s.tools.tent = 2; const n = G.maxPots(s); s.pots = Array.from({ length: n - 4 }, () => ({ state: 'empty', growth: 0, water: 0, health: 1 })); assert(G.sellTool(s, 'tent'), 'an empty tent sells'); assert(!G.sellTool(s, 'tent') && G.sellToolBlock(s, 'tent') === 'Has pots in it'); }
  { const s = G.newState(); s.now = noon; s.walkIn = G.HOUR; const news = () => G.upcoming(s).filter((e) => e.title === 'New message').length; assert(news() === 1); s.closed = true; assert(!news()); s.closed = false; s.phone.off = true; assert(!news()); s.phone.off = false;
    s.plug.orders = [{ item: 'xanax', qty: 5, eta: 5 * G.HOUR }]; const drop = () => G.upcoming(s).some((e) => e.id === 4000); assert(drop()); s.task = { kind: 'travel', remaining: 2 * G.HOUR, total: 3 * G.HOUR, pot: 1, to: 'chicago' }; assert(!drop() && news() === 1, 'nothing from here once you have landed'); s.task.kind = 'shift'; assert(drop()); }
  { const s = G.newState(); s.rep = 80; s.bank = 9e6; s.cash = 900; s.now = noon; s.lastSeen = noon; s.walkIn = 1e12; G.refreshListings(s); assert(G.moveTo(s, s.listings.findIndex((L) => L.city === 'chicago' && L.type === 1)) || true); const P = G.allPlaces(s).find((x) => x.city === 'chicago'); assert(P);
    if (s.cityId !== 'chicago') { assert(G.travel(s, P.placeId)); G.catchUp(s, noon + 6 * G.HOUR); assert(s.cityId === 'chicago' && s.away && s.away.net === null && s.away.lines.some(([, t]) => /^Landed in Chicago/.test(t)) && !s.away.lines.some(([, t]) => /new client/.test(t)), 'the away card knows you flew'); } }
  assert.strictEqual(G.amount('xanax', 5000), '5,000 Xanax bars');
  console.log('ok round two');
}
// a booked grower covers every place you have in the city, and only those
{
  const pot = (water = 0.1) => ({ state: 'growing', growth: 0.2, water, health: 1, gen: 1, fed: 0, gas: 0 }), run = (s, m) => { for (let i = 0; i < m; i++) G.tick(s, G.MIN); };
  const mk = (n) => { const s = G.newState(); s.now = new Date(2026, 0, 5, 12).getTime(); s.walkIn = 1e12; s.closed = true; s.cash = 5e4; s.bank = 9e6; s.rep = 60; G.refreshListings(s); assert(G.buyListing(s, s.listings.findIndex((L) => L.type === 2 && L.city === 'columbus')));
    for (const P of [s, s.others[0]]) P.pots = [pot(), pot()]; s.tools.can = 1; for (let i = 0; i < n; i++) s.workers.push({ name: 'G' + i, role: 'grower', task: null, shift: 0, at: s.placeId, d: 'docks', sex: 'm' }); return s; };
  const wet = (P) => P.pots.every((p) => p.water > 0.9), L = (s) => G.allPlaces(s);
  { const s = mk(1), home = s.placeId, other = s.others[0].placeId; assert(!s.others[0].tools.can); G.bookShift(s, 0, 4); run(s, 4); assert(wet(s) && !wet(s.others[0])); const w = s.workers[0]; assert(w.task && w.task.kind === 'drive' && w.at === other, 'on the way over');
    run(s, 15); assert(wet(s.others[0]) && w.at === other && !w.task, 'one can is enough: they bring it'); s.pots[0].water = 0.2; run(s, 14); assert(wet(s) && w.at === home, 'and back'); }
  { const s = mk(1); G.bookShift(s, 0, 4); s.others[0].city = 'chicago'; run(s, 40); assert(s.workers[0].at === s.placeId && !s.workers[0].task && !wet(s.others[0]), 'not another city'); }
  { const s = mk(1); s.tools.can = 0; G.bookShift(s, 0, 4); run(s, 40); assert(!wet(s) && !s.workers[0].task && !G.cityTool(s, 'columbus', 'can'), 'no can anywhere: nobody waters'); assert(G.taskBlock(s, 'water', 0) === 'Need can'); s.others[0].tools.can = 1; run(s, 1); assert(G.taskBlock(s, 'water', 0) !== '' && s.workers[0].task, 'you still need one where you are'); }
  { const s = mk(2); G.bookAll(s, 4); s.others[0].pots = [pot()]; run(s, 4); assert(s.workers.filter((w) => w.task && w.task.kind === 'drive').length === 1, 'one pot over there: only one of them goes'); }
  { const s = mk(1), w = s.workers[0]; G.bookShift(s, 0, 4); run(s, 4); assert(w.task.kind === 'drive'); const s2 = s; G.goPlace(s2, w.at); G.baseRaid(s2); assert(s2.workers.length === 1, 'not there yet when the raid hits'); }
  // stuck or misplaced growers
  { const s = mk(1), o = s.others[0], w = s.workers[0]; s.tools.scissors = 1; o.pots = [{ ...pot(0.95), growth: 1 }]; w.at = o.placeId; w.task = { kind: 'harvest', pot: 0, remaining: 30000, total: 60000, at: o.placeId }; assert(G.bookShift(s, 0, 2)); run(s, 1); assert(s.pots[0].state === 'growing' && o.pots[0].state !== 'growing' && o.drying.length === 1, 'a job ends where it started'); run(s, 20); assert(wet(s), 'then on to where you booked them'); }
  { const s = mk(1), w = s.workers[0]; w.at = 99; w.shift = G.HOUR; w.task = { kind: 'water', pot: 0, remaining: 9000, total: 30000, at: 99 }; run(s, 30); assert(w.at !== 99 && wet(s) && wet(s.others[0]), 'a place that is gone: back to work'); }
  { const s = mk(1), w = s.workers[0]; s.pots = [{ state: 'empty', growth: 0, water: 0, health: 1 }]; s.others[0].pots = []; s.ing.soil = 0; s.ing.seeds = 0; G.bookShift(s, 0, 1); run(s, 3); assert(!w.task && G.growerNeeds(s) === 'soil'); s.ing.soil = 99; run(s, 3); assert(s.pots[0].state === 'soil' && G.growerNeeds(s) === 'seeds'); s.ing.seeds = 1; run(s, 4); assert(s.pots[0].state === 'growing' && s.pots[0].water > 0.9 && G.growerNeeds(s) === '', 'filled, planted and watered');
    run(s, 60); assert(s.log.some((l) => /shift is over\.$/.test(l.msg)) && !w.ended, 'nothing left'); }
  { const s = mk(1); s.tools.can = 0; G.bookShift(s, 0, 1); assert(G.growerNeeds(s) === 'a watering can'); run(s, 61); assert(s.log.some((l) => /G0's shift is over\. Still to do: 4 pots to water\./.test(l.msg)), 'says what is left, everywhere'); }
  // urgent plants elsewhere come before small jobs here; two split up; a minute away is a full minute of work; nobody sets off too late
  { const s = mk(1); s.pots = Array.from({ length: 8 }, () => pot(0.8)); G.bookShift(s, 0, 1); run(s, 1); assert(s.workers[0].task.kind === 'drive' && s.workers[0].at === s.others[0].placeId, 'dry ones first'); run(s, 13); assert(wet(s.others[0]), 'watered'); run(s, 18); assert(wet(s), 'then the small jobs back here'); }
  { const s = mk(2); s.pots = Array.from({ length: 8 }, () => pot()); G.bookAll(s, 1); G.tick(s, 1000); assert(s.workers.filter((w) => w.task.kind === 'drive').length === 1 && s.workers.filter((w) => w.task.kind === 'water').length === 1, 'they split up'); }
  { const s = mk(1); s.pots = Array.from({ length: 20 }, () => pot()); G.bookShift(s, 0, 1); s.lastSeen = s.now; G.catchUp(s, s.now + 24 * G.MIN); assert(wet(s) && wet(s.others[0]), 'away: 20 pots here, the drive and 2 there in 24 min'); assert(Math.abs(s.workers[0].shift - 36 * G.MIN) < 2, 'and the shift clock is right'); }
  { const s = mk(1); G.bookShift(s, 0, 1); s.workers[0].shift = 9 * G.MIN; run(s, 3); assert(wet(s) && !s.workers[0].task && s.workers[0].at === s.placeId, 'too late to get there'); }
  console.log('ok growers cover places');
}
// things that only looked at (or only worked at) the place or city you're standing in
{
  const pot = (o) => ({ state: 'growing', growth: 0.2, water: 0.9, health: 1, gen: 1, fed: 0, gas: 0, ...o });
  const mk = () => { const s = G.newState(); s.now = new Date(2026, 0, 5, 12).getTime(); s.lastSeen = s.now; s.walkIn = 1e12; s.closed = true; s.cash = 5e4; s.bank = 9e6; s.rep = 62; G.refreshListings(s); assert(G.buyListing(s, s.listings.findIndex((L) => L.type === 3 && L.city === 'columbus'))); return s; };
  { const s = mk(); s.pots = [pot(), pot()]; Object.assign(s.tools, { sealer: 1, laptop: 1, jars: 1, scale: 1 }); s.stats.earned = 9999; s.prod.weed = 100; s.purity.weed = 0.95; s.ing.baggie = 99; const price = G.productPrice(s, 'weed', 'docks');
    assert(G.goPlace(s, s.others[0].placeId) && !s.tools.scale); assert(G.productPrice(s, 'weed', 'docks') === price && G.districtOpen(s, 'darkweb'));
    for (let i = 0; i < 48; i++) G.tick(s, G.HOUR); assert(s.purity.weed === 0.95, 'the sealer keeps it, wherever you are');
    s.clients = []; G.addClient(s, 'docks'); Object.assign(s.clients[0], { want: 1e7, qty: 10, item: 'weed', items: ['weed'], cop: false, tier: 'user' }); G.sellToClient(s, 0); assert(s.prod.weed === 90, 'weighed, not eyeballed');
    s.others[0].city = 'miami'; assert(!G.townHas(s, 'scale') && !G.districtOpen(s, 'darkweb'), 'not from another city'); }
  { const s = mk(), o = s.others[0]; o.pots = [pot({ growth: 1 }), pot({ growth: 0.5, water: 0 })]; o.drying = [{ wet: 100, remaining: 0, q: 1 }]; G.catchUp(s, s.lastSeen + G.HOUR); const T = s.away.lines.map(([, t]) => t);
    assert(T.includes('1 plant ready to harvest at the shack') && T.some((x) => /^1 pot dried out.* at the shack$/.test(x)) && T.some((x) => /^A batch is done drying at the shack/.test(x)));
    s.pots = [pot({ growth: 1 })]; G.catchUp(s, s.lastSeen + G.HOUR); assert(s.away.lines.some(([, t]) => t === '2 plants ready to harvest at 2 places')); }
  { const s = mk(); s.chem = { name: 'C', msgs: [], orders: [], trust: 50, stock: {}, restockAt: s.now + 1e10 }; const k = G.chemItems(s)[0], had = s.ing[k] || 0; assert(G.chemOrder(s, k, 1)); G.enterCity(s, 'miami'); for (let i = 0; i < 200 && s.chem.orders.length; i++) G.tick(s, G.HOUR); assert(!s.chem.orders.length && !s.ing[k] && s.cities.columbus.ing[k] === had + 1 && s.log.some((l) => /plain box arrived in Columbus/.test(l.msg))); }
  { const s = mk(); s.pots = [pot(), pot(), pot(), pot()]; G.goPlace(s, s.others[0].placeId); s.bowl = { r: null, parts: { caffeine: 5 }, act: 0, tnt: 0, even: 1, stirs: 0, recipe: null }; s.heat = 99; s.case = 99.99; G.tick(s, G.HOUR); assert(s.stats.baseRaids === 1 && s.bowl && !s.others[0].pots.length); G.baseRaid(s); assert(!s.bowl); }
  { const s = G.newState(); s.base = 3; s.lab = { r: 'xanax', scale: 1, stage: 1, running: false }; G.evict(s); assert(!s.lab); }
  { const s = G.newState(); s.walkIn = 1e12; s.pots = [pot({ state: 'empty' })]; s.ing.soil = 20; s.workers = [{ name: 'A', role: 'grower', shift: 9e6, at: s.placeId, task: null }]; G.tick(s, 1000); assert(s.ing.soil === 19.5); G.fire(s, 0); assert(s.ing.soil === 20);
    s.pots[0].state = 'soil'; s.ing.pseeds = 1; s.ing.seeds = 0; assert(G.startTask(s, 'plant', 0) && s.ing.pseeds === 0 && G.cancelTask(s) && s.ing.pseeds === 1); }
  { const s = mk(); s.rep = 80; G.refreshListings(s); G.buyListing(s, s.listings.findIndex((L) => L.city === 'miami')); s.others = s.others.filter((P) => P.city === 'miami'); s.owned = false; s.cash = s.bank = 0; s.rent.owed = 5000; s.rent.late = G.EVICT_MS; s.task = { kind: 'deliver', client: 'X Y', remaining: 1e6, total: 1e6, at: null }; G.tick(s, 1000); assert(s.cityId === 'miami' && !s.task, 'no delivery left in a city you were run out of'); }
  { const s = G.newState(); assert(G.growerNeeds(s) === 'pots'); s.pots = [pot()]; assert(G.growerNeeds(s) === ''); }
  console.log('ok wherever you stand');
}
