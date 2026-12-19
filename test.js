// Quick logic check: node test.js
const G = require('./src/game.js');
const assert = require('assert');
const s = G.newState();
assert(G.buy(s, 'glowroot', 4) && G.buy(s, 'bluesalt', 2));
assert(G.brew(s, 'haze'));
G.tick(s, 9000);
assert.strictEqual(s.prod.haze, 4);
const before = s.cash;
Math.random = () => 0.99; // no raid
assert(G.sell(s, 'haze', 'docks', 4) > 0 && s.cash > before);
assert(!G.canBrew(s, 'neon'), 'neon locked');
const t = G.newState(); t.lastSeen = Date.now() - 3600e3; G.catchUp(t, Date.now());
assert(t.day > 100);
console.log('ok');
