(function () {
  const G = window.Game;
  const KEY = 'backroom-save';
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
  if (!s || s.v !== G.VERSION) s = G.newState();
  G.catchUp(s, Date.now());

  let tab = 'lab', lastHtml = '';
  const $ = (id) => document.getElementById(id);
  const money = (n) => '$' + Math.round(n).toLocaleString();
  const save = () => { s.lastSeen = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };

  function logHtml() { return '<div class="log">' + s.log.slice(0, 5).map((l) => '<div>' + l + '</div>').join('') + '</div>'; }

  const views = {
    lab() {
      let h = '';
      if (s.job) {
        const r = G.RECIPES[s.job.recipe];
        // Timer and bar are filled in by updateJob() so the HTML stays stable while cooking.
        h += `<div class="card"><h3>Cooking ${r.name}</h3><p id="jobtime"></p>
          <div class="bar"><i id="jobbar"></i></div></div>`;
      }
      for (const id in G.RECIPES) {
        const r = G.RECIPES[id];
        if (!G.unlocked(s, id)) { h += `<div class="card"><h3>??? </h3><p>Unlocks after earning ${money(r.unlock)} total.</p></div>`; continue; }
        const needs = Object.entries(r.needs).map(([k, v]) => `${v} ${G.INGREDIENTS[k].name}`).join(', ');
        h += `<div class="card"><div class="row"><div><h3>${r.name} <small>(x${s.prod[id]}, ${Math.round(s.purity[id] * 100)}% pure)</small></h3><p>${needs} → ${G.batchSize(s)} units</p></div>
          <button class="act" data-brew="${id}" ${G.canBrew(s, id) ? '' : 'disabled'}>Cook</button></div></div>`;
      }
      return h + logHtml();
    },
    market() {
      let h = '';
      for (const id in G.INGREDIENTS) {
        const p = s.prices[id];
        h += `<div class="card"><div class="row"><div><h3>${G.INGREDIENTS[id].name} <small>(have ${s.ing[id]})</small></h3><p>${money(p)} each</p></div>
          <div class="btns"><button class="act" data-buy="${id}:1" ${s.cash >= p ? '' : 'disabled'}>+1</button>
          <button class="act" data-buy="${id}:10" ${s.cash >= p * 10 ? '' : 'disabled'}>+10</button></div></div></div>`;
      }
      return h;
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
      let h = '';
      for (const d in G.DISTRICTS) {
        const D = G.DISTRICTS[d];
        if (!G.districtOpen(s, d)) { h += `<div class="card"><h3>???</h3><p>Opens after earning ${money(D.unlock)} total.</p></div>`; continue; }
        h += `<div class="card"><h3>${D.name}</h3><p>Bust risk ${Math.round(G.bustChance(s, d) * 100)}% per sale${s.heat >= 1 ? ' (heat raises it)' : ''}</p>`;
        for (const r in G.RECIPES) {
          if (!G.unlocked(s, r)) continue;
          h += `<div class="row" style="margin-top:8px"><div>${G.RECIPES[r].name} <small>x${s.prod[r]} @ ${money(G.productPrice(s, r, d))}</small></div>
            <div class="btns"><button class="act" data-sell="${r}:${d}:1" ${s.prod[r] ? '' : 'disabled'}>Sell 1</button>
            <button class="act" data-sell="${r}:${d}:all" ${s.prod[r] ? '' : 'disabled'}>All</button></div></div>`;
        }
        h += '</div>';
      }
      return h + logHtml();
    },
    upgrades() {
      let h = '';
      for (const id in G.UPGRADES) {
        const u = G.UPGRADES[id], l = s.up[id], maxed = l >= u.max, c = u.cost(l);
        h += `<div class="card"><div class="row"><div><h3>${u.name} <small>Lv ${l}/${u.max}</small></h3><p>${u.desc}</p></div>
          <button class="act" data-up="${id}" ${!maxed && s.cash >= c ? '' : 'disabled'}>${maxed ? 'MAX' : money(c)}</button></div></div>`;
      }
      return h;
    },
  };

  function render() {
    $('cash').textContent = money(s.cash);
    $('day').textContent = s.day;
    $('heat').textContent = Math.round(s.heat);
    $('rep').textContent = Math.round(s.rep);
    $('heatfill').style.width = s.heat + '%';
    // Only rebuild the view when it changed: replacing buttons mid-press drops clicks.
    const html = views[tab]();
    if (html !== lastHtml) { $('view').innerHTML = html; lastHtml = html; }
    updateJob();
  }

  function updateJob() {
    const tm = $('jobtime'), bar = $('jobbar');
    if (!s.job || !tm || !bar) return;
    const t = G.jobTime(s, s.job.recipe);
    tm.textContent = Math.ceil(s.job.remaining / 1000) + 's left';
    bar.style.width = Math.max(0, 100 - (s.job.remaining / t) * 100) + '%';
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-brew],[data-buy],[data-sell],[data-up],[data-abuy],[data-cut]');
    if (!t) return;
    if (t.dataset.tab) {
      tab = t.dataset.tab;
      document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b === t));
    } else if (t.dataset.brew) G.brew(s, t.dataset.brew);
    else if (t.dataset.buy) { const [i, q] = t.dataset.buy.split(':'); G.buy(s, i, +q); }
    else if (t.dataset.sell) {
      const [r, d, q] = t.dataset.sell.split(':');
      G.sell(s, r, d, q === 'all' ? s.prod[r] : +q);
    } else if (t.dataset.abuy) { const [i, q] = t.dataset.abuy.split(':'); G.buyAgent(s, i, +q); }
    else if (t.dataset.cut) { const [r, a] = t.dataset.cut.split(':'); G.cut(s, r, a, Math.min(s.prod[r], s.agents[a])); }
    else if (t.dataset.up) G.buyUpgrade(s, t.dataset.up);
    render(); save();
  });

  let last = Date.now();
  setInterval(() => {
    const now = Date.now(); G.tick(s, now - last); last = now; render();
  }, 500);
  setInterval(save, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save(); else { G.catchUp(s, Date.now()); last = Date.now(); render(); }
  });

  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
