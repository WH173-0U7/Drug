(function () {
  const G = window.Game;
  const KEY = 'backroom-save';
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
  if (s) G.migrate(s);
  if (!s || s.v !== G.VERSION) s = G.newState();
  G.catchUp(s, Date.now());

  let tab = 'lab', lastHtml = '';
  const $ = (id) => document.getElementById(id);
  const money = (n) => '$' + Math.round(n).toLocaleString();
  const save = () => { s.lastSeen = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };

  function logHtml() { return '<div class="log">' + s.log.slice(0, 5).map((l) => '<div>' + l + '</div>').join('') + '</div>'; }

  const secs = G.dur; // 45s, 12m, 2h 05m
  const STAGE = { empty: 'Empty', soil: 'Soil ready', seedling: 'Seedling', vegetative: 'Vegetative', flowering: 'Flowering', ready: 'Ready to harvest', dead: 'Dead' };
  const NEXT = { empty: 'fill', soil: 'plant', seedling: 'water', vegetative: 'water', flowering: 'water', ready: 'harvest', dead: 'clear' };

  const cooking = () => Object.keys(G.RECIPES).some((r) => !G.RECIPES[r].grown && G.unlocked(s, r));

  // What you're doing with your hands right now (shown on Lab and Street).
  function busy() {
    if (!s.task) return '<p class="hint">Your hands are free. Each chore takes real time, one at a time.</p>';
    const k = s.task.kind, where = k === 'scout' ? ' (' + G.DISTRICTS[s.task.pot].name + ')' : k === 'trim' ? '' : ' (pot ' + (s.task.pot + 1) + ')';
    return `<div class="card busy"><h3>${G.ACTIONS[k].name}${where}</h3><p data-live="tasktime"></p>
      <div class="bar"><i data-live="taskbar"></i></div></div>`;
  }

  function growRoom() {
    let h = busy();
    if (!s.pots.length) return h + '<div class="card"><p>No pots yet. Buy pots, potting soil, seeds and a watering can in the Market.</p></div>';
    s.pots.forEach((p, i) => {
      const st = G.plantStage(p), kind = NEXT[st], why = G.taskBlock(s, kind, i);
      const label = why && why !== 'Busy' && why !== 'Not thirsty' ? why : `${G.ACTIONS[kind].name.split(' ')[0]} · ${secs(G.ACTIONS[kind].ms)}`;
      h += `<div class="card"><div class="row"><div class="grow"><h3>Pot ${i + 1} <small class="st-${st}">${STAGE[st]}</small></h3>`;
      if (p.state === 'growing') h += `<div class="meter"><span>Growth</span><div class="bar"><i data-live="growth:${i}"></i></div></div>
        <div class="meter"><span>Water</span><div class="bar water"><i data-live="water:${i}"></i></div></div>
        <div class="meter"><span>Health</span><div class="bar health"><i data-live="health:${i}"></i></div></div>`;
      h += `</div><button class="act" data-task="${kind}:${i}" ${why ? 'disabled' : ''}>${label}</button></div></div>`;
    });
    if (s.drying.length) {
      const why = G.taskBlock(s, 'trim', 0);
      h += '<div class="card"><div class="row"><div class="grow"><h3>Drying rack</h3>';
      s.drying.forEach((d, k) => { h += `<p>${G.grams(d.wet)} wet → ~${G.grams(d.wet / G.GROW.wetRatio)} · ${d.remaining > 0 ? 'drying <span data-live="dry:' + k + '"></span>' : 'dry'}</p>`; });
      h += `</div><button class="act" data-task="trim:0" ${why ? 'disabled' : ''}>${why && why !== 'Busy' ? why : 'Trim · ' + secs(G.ACTIONS.trim.ms)}</button></div></div>`;
    }
    return h;
  }

  const views = {
    lab() {
      let h = `<h2>Grow room <small>weed · ${G.grams(s.prod.weed)} bagged · ~${G.GROW.yieldG} g per plant</small></h2>` + growRoom();
      if (!cooking()) return h + '<h2>Cook</h2><div class="card"><p>Cocaine and meth are locked for now. Build your weed business first.</p></div>' + logHtml();
      h += '<h2>Cook</h2>';
      if (s.job) {
        const r = G.RECIPES[s.job.recipe];
        // Timers and bars are filled in by updateLive() so the HTML stays stable while things tick.
        h += `<div class="card"><h3>Cooking ${r.name}</h3><p data-live="jobtime"></p>
          <div class="bar"><i data-live="jobbar"></i></div></div>`;
      }
      for (const id in G.RECIPES) {
        const r = G.RECIPES[id];
        if (r.grown) continue;
        if (!G.unlocked(s, id)) { h += `<div class="card"><h3>??? </h3><p>Unlocks after earning ${money(r.unlock)} total.</p></div>`; continue; }
        const needs = Object.entries(r.needs).map(([k, v]) => `${v} ${G.INGREDIENTS[k].name}`).join(', ');
        h += `<div class="card"><div class="row"><div><h3>${r.name} <small>(x${s.prod[id]}, ${Math.round(s.purity[id] * 100)}% pure)</small></h3><p>${needs} → ${G.batchSize(s)} units</p></div>
          <button class="act" data-brew="${id}" ${G.canBrew(s, id) ? '' : 'disabled'}>Cook</button></div></div>`;
      }
      return h + logHtml();
    },
    market() {
      const T = G.TOOLS;
      let h = '<h2>Grow gear <small>one-time</small></h2>';
      const full = s.pots.length >= G.GROW.maxPots;
      h += `<div class="card"><div class="row"><div><h3>Pot <small>(have ${s.pots.length}/${G.GROW.maxPots})</small></h3><p>Holds one plant. Reusable. ${money(G.GROW.potCost)}</p></div>
        <button class="act" data-pot="1" ${!full && s.cash >= G.GROW.potCost ? '' : 'disabled'}>${full ? 'Full' : '+1'}</button></div></div>`;
      for (const id in T) {
        const own = s.tools[id];
        h += `<div class="card"><div class="row"><div><h3>${T[id].name}</h3><p>${id === 'can' ? 'Needed to water plants.' : 'Needed to harvest and trim.'} ${money(T[id].cost)}</p></div>
          <button class="act" data-tool="${id}" ${!own && s.cash >= T[id].cost ? '' : 'disabled'}>${own ? 'Owned' : 'Buy'}</button></div></div>`;
      }
      let grow = '', lab = '';
      for (const id in G.INGREDIENTS) {
        const p = s.prices[id];
        const c = `<div class="card"><div class="row"><div><h3>${G.INGREDIENTS[id].name} <small>(have ${s.ing[id]})</small></h3><p>${money(p)} each</p></div>
          <div class="btns"><button class="act" data-buy="${id}:1" ${s.cash >= p ? '' : 'disabled'}>+1</button>
          <button class="act" data-buy="${id}:10" ${s.cash >= p * 10 ? '' : 'disabled'}>+10</button></div></div></div>`;
        if (G.INGREDIENTS[id].grow) grow += c; else lab += c;
      }
      return h + '<h2>Grow supplies</h2>' + grow + (cooking() ? '<h2>Lab ingredients</h2>' + lab : '');
    },
    store() {
      let h = '';
      for (const id in G.AGENTS) {
        const a = G.AGENTS[id];
        h += `<div class="card"><div class="row"><div><h3>${a.name} <small>(have ${s.agents[id]})</small></h3><p>${a.blurb} · ${money(a.cost)} each</p></div>
          <div class="btns"><button class="act" data-abuy="${id}:1" ${s.cash >= a.cost ? '' : 'disabled'}>+1</button>
          <button class="act" data-abuy="${id}:10" ${s.cash >= a.cost * 10 ? '' : 'disabled'}>+10</button></div></div></div>`;
      }
      h += '<div class="card"><h3>Cut product</h3><p>Stretch stock with filler: more units, lower purity. Low purity cuts your price and reputation.</p></div>';
      for (const r in G.RECIPES) {
        if (!G.unlocked(s, r) || !s.prod[r]) continue;
        h += `<div class="card"><h3>${G.RECIPES[r].name} <small>x${s.prod[r]}, ${Math.round(s.purity[r] * 100)}% pure</small></h3><div class="btns" style="flex-wrap:wrap;margin-top:8px">`;
        for (const id in G.AGENTS) h += `<button class="act" data-cut="${r}:${id}" ${s.agents[id] ? '' : 'disabled'}>Cut: ${G.AGENTS[id].name}</button>`;
        h += '</div></div>';
      }
      return h;
    },
    street() {
      let h = busy() + `<h2>Clients <small>${s.clients.length}/${G.CLIENTS.max} · ${G.grams(s.prod.weed)} weed bagged</small></h2>`;
      h += `<p class="hint">${s.clients.length ? '' : 'You need clients before you can sell. '}Clients text you when they want more and wait up to ${secs(G.CLIENTS.patienceMs)}. New ones find you on their own, or go look for one below.</p>`;
      for (const d in G.DISTRICTS) {
        const D = G.DISTRICTS[d];
        if (!G.districtOpen(s, d)) { h += `<div class="card"><h3>???</h3><p>Opens after earning ${money(D.unlock)} total.</p></div>`; continue; }
        const price = G.productPrice(s, 'weed', d);
        h += `<div class="card"><h3>${D.name} <small>${money(price)}/g · eighth ${money(G.orderPrice(s, d, 3.5))} · oz ${money(G.orderPrice(s, d, 28))}</small></h3><p>Bust risk ${Math.round(G.bustChance(s, d) * 100)}% per sale${s.tipped ? ' (informant tip: next sale ×2)' : s.heat >= 1 ? ' (heat raises it)' : ''}</p>`;
        s.clients.forEach((c, k) => {
          if (c.d !== d) return;
          const q = Math.round(Math.min(c.qty, s.prod.weed) * 10) / 10;
          h += c.want > 0
            ? `<div class="row client wants"><div>${c.name} <small>wants ${G.grams(c.qty)} · waits <span data-live="client:${k}"></span></small></div>
              <button class="act" data-client="${k}" ${q ? '' : 'disabled'}>${q ? 'Sell ' + G.grams(q) + ' · ' + money(G.orderPrice(s, d, q)) : 'No weed'}</button></div>`
            : `<div class="row client"><div>${c.name} <small>buys ${G.grams(c.qty)}</small></div><small class="wait">Quiet</small></div>`;
        });
        const why = G.taskBlock(s, 'scout', d);
        h += `<button class="act find" data-task="scout:${d}" ${why ? 'disabled' : ''}>${why && why !== 'Busy' ? why : 'Find a client · ' + secs(G.ACTIONS.scout.ms)}</button></div>`;
      }
      return h + logHtml();
    },
    upgrades() {
      let h = '';
      for (const id in G.UPGRADES) {
        if (G.UPGRADES[id].cook && !cooking()) continue;
        const u = G.UPGRADES[id], l = s.up[id], maxed = l >= u.max, c = u.cost(l);
        h += `<div class="card"><div class="row"><div><h3>${u.name} <small>Lv ${l}/${u.max}</small></h3><p>${u.desc}</p></div>
          <button class="act" data-up="${id}" ${!maxed && s.cash >= c ? '' : 'disabled'}>${maxed ? 'MAX' : money(c)}</button></div></div>`;
      }
      return h + `<p class="hint build">Build ${self.BUILD} · updates are in the ☰ menu</p>`;
    },
  };

  function render() {
    $('cash').textContent = money(s.cash);
    $('weed').textContent = G.grams(s.prod.weed);
    const asks = s.clients.filter((c) => c.want > 0).length;
    $('streettab').textContent = asks ? `Street (${asks})` : 'Street';
    $('heat').textContent = Math.round(s.heat);
    $('rep').textContent = Math.round(s.rep);
    $('heatfill').style.width = s.heat + '%';
    // Only rebuild the view when it changed: replacing buttons mid-press drops clicks.
    const html = views[tab]();
    if (html !== lastHtml) { $('view').innerHTML = html; lastHtml = html; }
    updateLive();
  }

  const pct = (f) => Math.max(0, Math.min(100, f * 100)) + '%';
  function updateLive() {
    document.querySelectorAll('[data-live]').forEach((el) => {
      const [k, i] = el.dataset.live.split(':'), p = s.pots[+i];
      if (k === 'jobtime' && s.job) el.textContent = secs(s.job.remaining) + ' left';
      else if (k === 'jobbar' && s.job) el.style.width = pct(1 - s.job.remaining / G.jobTime(s, s.job.recipe));
      else if (k === 'tasktime' && s.task) el.textContent = secs(s.task.remaining) + ' left';
      else if (k === 'taskbar' && s.task) el.style.width = pct(1 - s.task.remaining / s.task.total);
      else if (k === 'client' && s.clients[+i]) el.textContent = secs(s.clients[+i].want);
      else if (k === 'dry' && s.drying[+i]) el.textContent = secs(s.drying[+i].remaining);
      else if (p && k in p) el.style.width = pct(p[k]);
    });
  }

  function setTab(next, dir) {
    tab = next;
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const v = $('view');
    v.classList.remove('slide-l', 'slide-r'); void v.offsetWidth; // restart the animation
    if (dir) v.classList.add(dir > 0 ? 'slide-l' : 'slide-r');
    v.scrollTop = 0;
  }

  // Swipe left/right on the main area to change tabs (mostly-horizontal swipes only, so scrolling still works).
  let sx = 0, sy = 0, st = 0;
  $('view').addEventListener('touchstart', (e) => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; st = Date.now(); }, { passive: true });
  $('view').addEventListener('touchend', (e) => {
    const p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy;
    if (!$('menu').hidden || Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy) || Date.now() - st > 800) return;
    const tabs = [...document.querySelectorAll('nav button')].map((b) => b.dataset.tab);
    const i = tabs.indexOf(tab) + (dx < 0 ? 1 : -1);
    if (i < 0 || i >= tabs.length) return;
    setTab(tabs[i], dx < 0 ? 1 : -1); render(); save();
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const m = e.target.closest('[data-menu]');
    if (m) {
      const a = m.dataset.menu;
      if (a === 'open') { $('menu').hidden = false; renderUpdate(); if (upd.state === 'idle' || upd.state === 'offline') checkForUpdate('manual'); }
      else if (a === 'close') $('menu').hidden = true;
      else if (a === 'check') checkForUpdate('manual');
      else if (a === 'update') applyUpdate();
      else if (a === 'auto') localStorage.setItem('autoUpdate', m.checked ? '1' : '0');
      return;
    }
    if (e.target.id === 'menu') { $('menu').hidden = true; return; } // tap outside the sheet
    const t = e.target.closest('[data-tab],[data-brew],[data-buy],[data-sell],[data-up],[data-abuy],[data-cut],[data-pot],[data-tool],[data-task],[data-client]');
    if (!t) return;
    if (t.dataset.tab) setTab(t.dataset.tab);
    else if (t.dataset.brew) G.brew(s, t.dataset.brew);
    else if (t.dataset.buy) { const [i, q] = t.dataset.buy.split(':'); G.buy(s, i, +q); }
    else if (t.dataset.sell) {
      const [r, d, q] = t.dataset.sell.split(':');
      G.sell(s, r, d, q === 'all' ? s.prod[r] : +q);
    } else if (t.dataset.abuy) { const [i, q] = t.dataset.abuy.split(':'); G.buyAgent(s, i, +q); }
    else if (t.dataset.cut) { const [r, a] = t.dataset.cut.split(':'); G.cut(s, r, a, Math.min(s.prod[r], s.agents[a])); }
    else if (t.dataset.up) G.buyUpgrade(s, t.dataset.up);
    else if (t.dataset.pot) G.buyPot(s);
    else if (t.dataset.tool) G.buyTool(s, t.dataset.tool);
    else if (t.dataset.task) { const [k, i] = t.dataset.task.split(':'); G.startTask(s, k, k === 'scout' ? i : +i); }
    else if (t.dataset.client) G.sellToClient(s, +t.dataset.client);
    render(); save();
  });

  // Smooth clock: the game ticks and bars/timers update every animation frame (~60/s);
  // the heavier full re-render runs 4 times a second.
  let last = Date.now(), lastRender = 0;
  function frame() {
    const now = Date.now();
    if (now > last) { G.tick(s, Math.min(now - last, 5000)); last = now; }
    if (now - lastRender >= 250) { render(); lastRender = now; } else updateLive();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(save, 5000);
  // ---- Updates ----
  // The live site's src/version.js says which build is out. We check on launch, on resume and every
  // 5 minutes. "Update now" saves, reloads, and comes back on the same tab. Auto-update (menu toggle,
  // on by default) applies an update by itself only on launch/resume, never mid-play.
  const autoOn = () => localStorage.getItem('autoUpdate') !== '0';
  let upd = { state: 'idle', live: self.BUILD, notes: [] }, checking = false, toastTimer = 0;

  function parseVersion(txt) {
    const live = +(txt.match(/BUILD\s*=\s*(\d+)/) || [])[1] || 0;
    let notes = [];
    try { const a = txt.indexOf('self.NOTES ='); if (a >= 0) notes = JSON.parse(txt.slice(a + 12, txt.lastIndexOf(']') + 1)); } catch (e) {}
    return { live, notes };
  }

  async function checkForUpdate(why) {
    if (checking) return; checking = true;
    if (why === 'manual') { upd.state = 'checking'; renderUpdate(); }
    try {
      const txt = await (await fetch('src/version.js?t=' + Date.now(), { cache: 'no-store' })).text();
      const v = parseVersion(txt);
      upd = { state: v.live > self.BUILD ? 'ready' : 'current', live: v.live, notes: v.notes };
      if (upd.state === 'ready' && why === 'resume' && autoOn() && sessionStorage.getItem('autoTried') !== String(v.live)) {
        sessionStorage.setItem('autoTried', v.live); applyUpdate(); return;
      }
    } catch (e) { upd.state = 'offline'; }
    checking = false; renderUpdate();
  }

  function applyUpdate() {
    save();
    sessionStorage.setItem('resume', JSON.stringify({ tab, from: self.BUILD, to: upd.live }));
    location.reload();
  }

  function notesHtml(list, from, to) {
    return list.filter((n) => n.build > from && n.build <= to)
      .map((n) => `<p class="nb">Build ${n.build}</p><ul>` + n.notes.map((t) => `<li>${t}</li>`).join('') + '</ul>').join('');
  }

  function renderUpdate() {
    const bar = $('updbar');
    if (upd.state === 'ready' && !bar.dataset.toast) { bar.hidden = false; bar.className = 'ready'; bar.dataset.menu = 'update'; bar.textContent = `Update ready (build ${upd.live}) · tap to update`; }
    else if (!bar.dataset.toast) bar.hidden = true;
    if ($('menu').hidden) return;
    const status = { idle: 'Not checked yet', checking: 'Checking…', current: 'Up to date', offline: 'Offline, can\'t check right now', ready: `Build ${upd.live} is ready` }[upd.state];
    let h = `<div class="sheet"><div class="row"><h3>Menu</h3><button class="act ghost" data-menu="close">Close</button></div>
      <div class="card"><h3>Game version</h3><p>Build ${self.BUILD} · ${status}</p>
      <div class="btns" style="margin-top:10px">${upd.state === 'ready' ? `<button class="act" data-menu="update">Update now</button>` : ''}
      <button class="act ${upd.state === 'ready' ? 'ghost' : ''}" data-menu="check">Check for updates</button></div>
      <label class="toggle"><input type="checkbox" data-menu="auto" ${autoOn() ? 'checked' : ''}> Update automatically when I open the app</label></div>`;
    if (upd.state === 'ready') h += `<div class="card"><h3>Coming in the update</h3>${notesHtml(upd.notes, self.BUILD, upd.live) || '<p>No notes.</p>'}</div>`;
    h += `<div class="card"><h3>What's new</h3>${notesHtml(self.NOTES || [], 0, self.BUILD)}</div></div>`;
    $('menu').innerHTML = h;
  }

  function toast(msg) {
    const bar = $('updbar'); bar.dataset.toast = '1'; bar.hidden = false; bar.className = 'toast'; delete bar.dataset.menu; bar.textContent = msg;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { delete bar.dataset.toast; renderUpdate(); }, 6000);
  }

  // Coming back from an update: same tab, and say what happened.
  try {
    const r = JSON.parse(sessionStorage.getItem('resume') || 'null');
    sessionStorage.removeItem('resume');
    if (r) {
      tab = r.tab || tab;
      document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      setTimeout(() => toast(self.BUILD > r.from ? `Updated to build ${self.BUILD} ✓` : 'Update didn\'t load yet. Close the app fully and reopen it.'), 0);
    }
  } catch (e) {}

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save(); else { G.catchUp(s, Date.now()); last = Date.now(); render(); checkForUpdate('resume'); }
  });

  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  checkForUpdate('resume');
  setInterval(() => checkForUpdate('timer'), 5 * 60000);
})();
