// Quick logic check: node test.js
const G = require('./src/game.js');
const assert = require('assert');
const s = G.newState();
assert(G.buy(s, 'crop', 4) && G.buy(s, 'supplies', 2));
assert(G.brew(s, 'weed'));
G.tick(s, 9000);
assert.strictEqual(s.prod.weed, 4);
const before = s.cash;
Math.random = () => 0.99; // no raid
assert(G.sell(s, 'weed', 'docks', 4) > 0 && s.cash > before);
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
