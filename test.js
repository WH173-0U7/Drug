// Quick logic check: node test.js
const G = require('./src/game.js');
const assert = require('assert');
const s = G.newState(); s.stats.earned = 500; s.cash = 1000;
assert(!G.brew(s, 'weed'), 'weed is grown, not cooked');
assert(G.buy(s, 'crop', 3) && G.buy(s, 'precursors', 1));
assert(G.brew(s, 'cocaine'));
G.tick(s, 15000);
assert.strictEqual(s.prod.cocaine, 4);
const before = s.cash;
Math.random = () => 0.99; // no raid
assert(G.sell(s, 'cocaine', 'docks', 4) > 0 && s.cash > before);
assert(!G.canBrew(s, 'meth'), 'meth locked');
const t = G.newState(); t.lastSeen = Date.now() - 3600e3; G.catchUp(t, Date.now());
assert(t.day > 100);
// cutting: more units, lower purity, still profitable
const c = G.newState(); c.cash = 1000; c.prod.weed = 10; Math.random = () => 0.99;
const base = G.productPrice(c, 'weed', 'docks') * 10;
assert(G.buyAgent(c, 'babypowder', 10));
assert.strictEqual(G.cut(c, 'weed', 'babypowder', 10), 10);
assert.strictEqual(c.prod.weed, 20);
assert(Math.abs(c.purity.weed - 0.5) < 1e-9);
assert(G.productPrice(c, 'weed', 'docks') * 20 > base, 'cutting is profitable');
console.log('ok');
// heat sources: selling alone adds none; busts, deaths and high rep add some
const h = G.newState(); h.prod.weed = 10; Math.random = () => 0.99;
G.sell(h, 'weed', 'uptown', 10); assert.strictEqual(h.heat, 0, 'selling alone adds no heat');
Math.random = () => 0; h.prod.weed = 1; G.sell(h, 'weed', 'docks', 1); assert(h.heat >= 20, 'bust adds heat');
Math.random = () => 0.99;
const r = G.newState(); r.rep = 100; G.tick(r, G.DAY_MS); assert(r.heat > 0, 'high rep adds heat');
const q = G.newState(); q.rep = 10; G.tick(q, G.DAY_MS); assert.strictEqual(q.heat, 0, 'low rep adds no heat');
console.log('ok heat');
// displayed bust risk matches the roll: base risk at 0 heat, scaled by heat, capped at 1
const b = G.newState();
assert.strictEqual(G.bustChance(b, 'docks'), G.DISTRICTS.docks.risk);
b.heat = 50; assert(Math.abs(G.bustChance(b, 'docks') - 2 * G.DISTRICTS.docks.risk) < 1e-9);
b.heat = 100; assert(G.bustChance(b, 'uptown') <= 1);
console.log('ok risk');
// grow room: pot -> soil -> seed -> water -> grow -> harvest -> dry -> trim -> weed
Math.random = () => 0.99;
const g = G.newState();
const run = (ms) => { for (let i = 0; i < ms; i += 500) G.tick(g, 500); };
const doTask = (kind, i) => { assert(G.startTask(g, kind, i), kind + ' should start: ' + G.taskBlock(g, kind, i)); run(G.ACTIONS[kind].ms); assert(!g.task); };
assert(G.buyPot(g) && G.buyTool(g, 'can') && G.buyTool(g, 'scissors'));
assert(!G.buyTool(g, 'can'), 'tools are one-time');
assert(G.buy(g, 'soil', 1) && G.buy(g, 'seeds', 1));
assert.strictEqual(G.taskBlock(g, 'plant', 0), 'No soil');
doTask('fill', 0); assert.strictEqual(g.ing.soil, 0);
G.startTask(g, 'plant', 0); assert.strictEqual(G.taskBlock(g, 'water', 0), 'Busy', 'one chore at a time'); run(G.ACTIONS.plant.ms);
assert.strictEqual(G.plantStage(g.pots[0]), 'seedling');
run(10000); assert.strictEqual(g.pots[0].growth, 0, 'no growth without water');
doTask('water', 0);
while (G.plantStage(g.pots[0]) !== 'ready') { if (g.pots[0].water < 0.3) doTask('water', 0); else run(5000); }
assert(g.pots[0].health > 0.9, 'watered plant stays healthy');
doTask('harvest', 0); assert.strictEqual(g.pots[0].state, 'empty'); assert.strictEqual(g.drying.length, 1);
assert.strictEqual(G.taskBlock(g, 'trim', 0), 'Nothing dry');
run(G.GROW.dryMs); doTask('trim', 0);
assert.strictEqual(g.prod.weed, G.GROW.yield); assert.strictEqual(g.drying.length, 0);
// a dry plant dies while you're playing, but not while you're away
const d = G.newState(); d.pots = [{ state: 'growing', growth: 0.5, water: 0, health: 1 }];
G.tick(d, G.GROW.witherMs + 1000); assert.strictEqual(d.pots[0].state, 'dead');
const o = G.newState(); o.pots = [{ state: 'growing', growth: 0.1, water: 0.5, health: 1 }]; o.lastSeen = Date.now() - 3600e3;
G.catchUp(o, Date.now()); assert.strictEqual(o.pots[0].state, 'growing'); assert(o.pots[0].growth > 0.1);
// old saves migrate instead of wiping
const old = G.newState(); old.v = 3; delete old.pots; delete old.tools; delete old.drying; delete old.ing.seeds; delete old.up.drip; old.cash = 777;
G.migrate(old); assert.strictEqual(old.v, G.VERSION); assert.strictEqual(old.cash, 777); assert.strictEqual(old.ing.seeds, 0); assert(Array.isArray(old.pots));
console.log('ok grow');
// busts happen only on sales: no amount of idle time or heat triggers one
Math.random = () => 0; // every random event fires, every roll "fails"
const idle = G.newState(); idle.heat = 100; idle.prod.weed = 10; idle.cash = 1000;
for (let i = 0; i < 50; i++) G.tick(idle, G.DAY_MS);
assert.strictEqual(idle.stats.raids, 0, 'no busts without selling');
assert(idle.tipped, 'informant only warns');
idle.heat = 0; assert.strictEqual(G.bustChance(idle, 'docks'), 2 * G.DISTRICTS.docks.risk);
Math.random = () => 0.99; G.sell(idle, 'weed', 'docks', 1); assert(!idle.tipped, 'tip clears after one sale');
console.log('ok bust-on-sale');
