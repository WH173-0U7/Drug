(function () {
  const G = window.Game;
  const KEY = 'backroom-save';
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
  if (s) G.migrate(s);
  if (!s || s.v !== G.VERSION) {
    // Can't read it (corrupt, or from a newer version): keep a copy before starting over, so nothing is lost for good.
    try { const raw = localStorage.getItem(KEY); if (raw && raw !== 'null') localStorage.setItem(KEY + '-backup', raw); } catch (e) {}
    s = G.newState();
  }
  G.catchUp(s, Date.now());

  let tab = 'phone', lastHtml = '';
  const $ = (id) => document.getElementById(id);
  const money = G.cash; // $1,234.56
  // Money on a button: whole dollars from $1,000 ($9,500), millions short ($1.67M), so price buttons stay narrow.
  const plural = (u) => (/(x|s|ch|sh)$/.test(u) ? u + 'es' : u + 's');
  const bmoney = (n) => n >= 1e6 ? '$' + (Math.round(n / 1e4) / 100).toLocaleString('en-US') + 'M' : n >= 1000 ? '$' + Math.round(n).toLocaleString('en-US') : money(n);
  let wiped = false, eraseSel = false;
  const save = () => { if (wiped) return; s.lastSeen = Math.min(Date.now(), s.now || Date.now()); // how far the game has actually run, so a paused app catches up later
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };

  const secs = G.dur;
  const hm = (ms) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60); return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`; }; // 3h 30m // 45s, 12m 05s, 2h 05m 30s
  const STAGE = { empty: 'Empty', soil: 'Soil ready', seedling: 'Seedling', vegetative: 'Vegetative', flowering: 'Flowering', ready: 'Ready', dead: 'Dead' };
  // Drawn plant in its pot, by stage: seedling, leafy veg, flowering with buds, ready (amber buds), dead (brown, drooping).
  // g = growth 0..1 sets the height; sick plants yellow. Steps are rounded so the HTML doesn't change every tick.
  // A potted plant by stage (64×64): serrated fan leaves with veins on petioles, bud clusters with pistils
  // when flowering (amber and frosty when ready), a fabric pot with stitching and handles, soil (darker when wet).
  // Sick plants yellow and spot; dead ones droop brown.
  function leaflet(len, w) { // one serrated leaflet pointing up from (0,0)
    let l = 'M0 0', r = '';
    const n = 9;
    for (let i = 1; i <= n; i++) { const t = i / n, y = -len * t, ww = w * Math.sin(Math.PI * Math.min(1, t * 1.08)) * (1 - t * 0.25), tooth = i % 2 ? 1.25 : 0.85;
      l += ` L${(-ww * tooth).toFixed(2)} ${y.toFixed(2)}`; r = ` L${(ww * tooth).toFixed(2)} ${y.toFixed(2)}` + r; }
    return `${l} L0 ${-len}${r.replace(/^ L/, ' L')} Z`;
  }
  function fanLeaf(x, y, ang, size, c, vein, n = 7) {
    const spec = n === 7 ? [[0, 1], [-24, 0.86], [24, 0.86], [-50, 0.62], [50, 0.62], [-80, 0.36], [80, 0.36]] : n === 5 ? [[0, 1], [-30, 0.8], [30, 0.8], [-62, 0.5], [62, 0.5]] : [[0, 1], [-38, 0.75], [38, 0.75]];
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})">` + spec.map(([a, k]) => `<g transform="rotate(${a})"><path d="${leaflet(size * k, size * k * 0.16)}" fill="${c}"/><path d="M0 0V${(-size * k * 0.92).toFixed(2)}" stroke="${vein}" stroke-width="${(size * 0.025).toFixed(2)}"/></g>`).join('') + '</g>';
  }
  function plantSvg(st, g, health, water) {
    const dead = st === 'dead', sick = !dead && health != null && health < 0.5;
    const sz = st === 'seedling' ? 0.3 : st === 'vegetative' ? 0.5 + Math.round(g * 10) / 22 : st === 'flowering' ? 0.86 + Math.round(g * 10) / 70 : 1;
    const C = dead ? ['#7a5a34', '#5e4428', '#a07a4a'] : sick ? ['#b8b648', '#8f9a36', '#d4cf6a'] : ['#3fae55', '#2b8a43', '#79d27a']; // leaf, dark leaf, vein
    const base = 44, H = 36 * sz, top = base - H, uid = `pl${st}${Math.round(g * 20)}${sick ? 's' : ''}`;
    let p = '';
    if (st === 'seedling') {
      p = `<path d="M32 ${base}V${base - 9}" stroke="#5f9a46" stroke-width="1.6"/><ellipse cx="27.5" cy="${base - 9}" rx="4.6" ry="2.2" transform="rotate(-20 27.5 ${base - 9})" fill="${C[0]}"/><ellipse cx="36.5" cy="${base - 9}" rx="4.6" ry="2.2" transform="rotate(20 36.5 ${base - 9})" fill="${C[0]}"/>`
        + fanLeaf(32, base - 10, -28, 6, C[1], C[2], 3) + fanLeaf(32, base - 10, 28, 6, C[1], C[2], 3);
    } else {
      const droop = dead ? 38 : sick ? 12 : 0, nodes = st === 'vegetative' ? 3 : 4;
      p = `<path d="M32 ${base}C${dead ? 36 : 32} ${base - H * 0.5} ${dead ? 38 : 31.5} ${top + 6} ${dead ? 40 : 32} ${top}" stroke="${dead ? '#6b5030' : '#4f8a3a'}" stroke-width="${(1.4 + sz).toFixed(1)}" fill="none" stroke-linecap="round"/>`;
      for (let k = 0; k < nodes; k++) {
        const y = base - (H * (k + 0.55)) / (nodes + 0.4), size = 15 * sz * (1 - k * 0.17), spread = 14 * sz * (1 - k * 0.2), a = 62 - k * 6 + droop;
        const flip = k % 2 ? 1 : -1;
        p += `<path d="M32 ${y.toFixed(1)}l${(-spread * 0.7).toFixed(1)} ${(-spread * 0.25).toFixed(1)}M32 ${(y - 2).toFixed(1)}l${(spread * 0.7).toFixed(1)} ${(-spread * 0.25).toFixed(1)}" stroke="#5a9a44" stroke-width="1" opacity="${dead ? 0.4 : 1}"/>`;
        p += fanLeaf(32 - spread * 0.7, y - spread * 0.25, -a * (flip > 0 ? 1 : 0.92), size, k % 2 ? C[1] : C[0], C[2]) + fanLeaf(32 + spread * 0.7, y - 2 - spread * 0.25, a, size, k % 2 ? C[0] : C[1], C[2]);
      }
      p += fanLeaf(32, top + 2, dead ? 60 : 0, 8 * sz, C[0], C[2], 5);
      if (sick) p += `<g fill="#8a5a2a" opacity=".7"><circle cx="24" cy="${base - H * 0.3}" r="1"/><circle cx="40" cy="${base - H * 0.45}" r=".9"/><circle cx="27" cy="${base - H * 0.6}" r=".8"/></g>`;
      if (st === 'flowering' || st === 'ready') {
        const ready = st === 'ready', bud = ready ? ['#d9c27a', '#9c8a3e'] : ['#b9dc8a', '#5c9a3a'], hair = ready ? '#d0702a' : '#f4f4ee';
        const cluster = (x, y, r) => `<g><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${uid}b)"/><circle cx="${x - r * 0.5}" cy="${y + r * 0.6}" r="${r * 0.7}" fill="url(#${uid}b)"/><circle cx="${x + r * 0.5}" cy="${y + r * 0.6}" r="${r * 0.7}" fill="url(#${uid}b)"/>`
          + `<path d="M${x - r * 0.4} ${y - r * 0.2}q-.6 -.9 .1 -1.5M${x + r * 0.5} ${y}q.7 -.6 .2 -1.4M${x} ${y + r * 0.8}q-.8 .2 -1 1" stroke="${hair}" stroke-width=".35" fill="none" stroke-linecap="round" opacity=".9"/>`
          + (ready ? `<circle cx="${x - r * 0.3}" cy="${y - r * 0.3}" r=".35" fill="#fff"/><circle cx="${x + r * 0.4}" cy="${y + r * 0.5}" r=".3" fill="#fff"/>` : '') + '</g>';
        p = `<defs><radialGradient id="${uid}b" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${bud[0]}"/><stop offset="1" stop-color="${bud[1]}"/></radialGradient></defs>` + p;
        for (let k = 1; k < nodes; k++) { const y = base - (H * (k + 0.55)) / (nodes + 0.4) - 2.5, r = 2.2 * sz + (ready ? 0.6 : 0); p += cluster(32 - 4 * sz, y, r) + cluster(32 + 4 * sz, y - 1.5, r); }
        const cr = 3.4 * sz + (ready ? 0.8 : 0);
        p += cluster(32, top + 3, cr) + cluster(32, top + 3 + cr * 1.8, cr * 0.9) + cluster(32, top + 3 + cr * 3.4, cr * 0.8);
      }
    }
    return `<svg class="potsvg plant" viewBox="0 0 64 64" aria-hidden="true">${p}${potArt(water == null ? 0.6 : water, true)}</svg>`;
  }
  // A 5-gallon fabric pot: felt texture, stitched rim, side handles; soil on top darker when watered.
  function potArt(water, soil) {
    const wet = Math.max(0, Math.min(1, water)), sc = soil ? `rgb(${Math.round(120 - wet * 55)},${Math.round(84 - wet * 40)},${Math.round(52 - wet * 25)})` : '#1d1f26';
    return `<path d="M15 45h34l-3.5 15.5q-13.5 2.6-27 0z" fill="#2f333d"/><path d="M15 45h34l-.6 2.6H15.6z" fill="#3b404c"/>
      <path d="M16.5 49.5h31" stroke="#596071" stroke-width=".6" stroke-dasharray="1.2 1"/><path d="M14 47q-2.4 1.6-.6 4.2M50 47q2.4 1.6.6 4.2" stroke="#2f333d" stroke-width="2" fill="none" stroke-linecap="round"/>
      <g fill="#454b58" opacity=".6"><circle cx="21" cy="53" r=".5"/><circle cx="27" cy="56" r=".5"/><circle cx="35" cy="52.5" r=".5"/><circle cx="41" cy="56.5" r=".5"/><circle cx="31" cy="58.5" r=".5"/><circle cx="24" cy="58" r=".4"/><circle cx="43" cy="51.5" r=".4"/></g>
      <ellipse cx="32" cy="45" rx="17" ry="3.4" fill="${sc}"/>${soil ? `<g fill="rgba(0,0,0,.25)"><circle cx="24" cy="45" r=".8"/><circle cx="37" cy="44.2" r=".7"/><circle cx="42" cy="45.6" r=".6"/><circle cx="28" cy="46.2" r=".6"/></g>${wet > 0.5 ? '<ellipse cx="35" cy="45.2" rx="5" ry="1" fill="rgba(160,200,255,.18)"/>' : ''}` : ''}
      <path d="M17 47l3 12" stroke="rgba(255,255,255,.07)" stroke-width="2.5"/>`;
  }
  // A drying rack: a wooden frame, clips on a line, branches hanging upside down with bud clusters and small
  // sugar leaves, green while wet and turning golden as they dry.
  function rackSvg(wet, prog, k) {
    const n = Math.max(2, Math.min(7, Math.round(Math.sqrt(wet / 20) + 1))); // ~2 branches for a small batch, up to 7
    const mix = (a, b) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * prog)).join(',')})`;
    const b1 = mix([170, 214, 120], [222, 200, 120]), b2 = mix([70, 140, 60], [150, 122, 60]), leaf = mix([58, 140, 70], [128, 118, 66]), stem = mix([80, 130, 60], [130, 112, 70]), hair = prog > 0.6 ? '#c46a2b' : '#f0ece0';
    const gid = `rk${k}`;
    let g = `<defs><radialGradient id="${gid}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></radialGradient></defs>`;
    const bud = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${gid})"/><circle cx="${x - r * 0.55}" cy="${y - r * 0.5}" r="${r * 0.7}" fill="url(#${gid})"/><circle cx="${x + r * 0.55}" cy="${y - r * 0.5}" r="${r * 0.7}" fill="url(#${gid})"/><path d="M${x - r * 0.3} ${y + r * 0.2}q-.8 1 .2 1.8M${x + r * 0.4} ${y - r * 0.1}q.9 .8 .3 1.8" stroke="${hair}" stroke-width=".4" fill="none"/>`;
    for (let i = 0; i < n; i++) {
      const x = 12 + (i + 0.5) * (76 / n), len = 28 + ((i * 7 + k * 3) % 9), sway = ((i + k) % 3) - 1;
      g += `<path d="M${x} 11.5V15" stroke="#c9ced8" stroke-width=".8"/><rect x="${x - 1.2}" y="10.5" width="2.4" height="3.4" rx=".6" fill="#d9a441"/>`
        + `<path d="M${x} 15Q${x + sway * 2} ${15 + len / 2} ${x + sway} ${15 + len}" stroke="${stem}" stroke-width="1.3" fill="none"/>`;
      for (let j = 0; j < 4; j++) { const y = 19 + j * (len / 4.2), side = j % 2 ? 1 : -1, bx = x + side * 3.2 + sway * (j / 4);
        g += `<path d="M${x + sway * (j / 4)} ${y - 2}l${side * 3} 1.5" stroke="${stem}" stroke-width=".9"/>${fanLeaf(x + sway * (j / 4), y - 2, side * 130, 4.2, leaf, 'rgba(0,0,0,.15)', 3)}${bud(bx, y, 2.1)}`; }
      g += bud(x + sway, 15 + len + 1, 3);
    }
    return `<svg class="racksvg" viewBox="0 0 100 58" aria-hidden="true"><defs><linearGradient id="${gid}w" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#9a7550"/><stop offset="1" stop-color="#6b5236"/></linearGradient></defs>
      <rect x="5" y="6" width="3.4" height="52" rx="1" fill="url(#${gid}w)"/><rect x="91.6" y="6" width="3.4" height="52" rx="1" fill="url(#${gid}w)"/><rect x="3" y="7" width="94" height="3.4" rx="1.5" fill="#8a6a46"/><path d="M4 7.6h92" stroke="rgba(255,255,255,.18)" stroke-width=".6"/>
      <path d="M8 11.5h84" stroke="#c9ced8" stroke-width=".5"/>${g}</svg>`;
  }
  const POT_SVG = (soil) => `<svg class="potsvg" viewBox="0 0 64 64" aria-hidden="true"><g transform="translate(0 -10)">${potArt(0, soil)}</g></svg>`;
  const NEXT = { empty: 'fill', soil: 'plant', seedling: 'water', vegetative: 'water', flowering: 'water', ready: 'harvest', dead: 'clear' };
  const ICON = { press: '💊', crush: '🥣', mix: '🥄', fill: '🪴', plant: '🌱', water: '💧', harvest: '✂️', trim: '✂️', clear: '🗑️', scout: '🔎', deliver: '🚶', browse: '📱', shift: '💼', travel: '✈️' };
  const VERB = { press: 'Press', crush: 'Crush', mix: 'Mix', fill: 'Fill', plant: 'Plant', water: 'Water', harvest: 'Harvest', trim: 'Trim', clear: 'Clear', scout: 'Find', browse: 'Browse', shift: 'Work' };
  const sub = { msgs: 'chats', shop: 'dealing', menu: 'home', log: 'all', grow: 'pots', maps: 'map' }; // sub-tab per screen
  let hireSel = '', fireSel = '', cutSel = '', sellSel = '', buySel = '', delSel = 0; // open Hire options / pending 'Let go' confirm (no browser dialogs: the Android app can't show them)
  // Which crew member (index) is working on pot i, if any.
  const crewOn = (i) => s.workers.findIndex((w) => w.task && w.task.pot === i && w.task.kind !== 'deliver' && w.task.kind !== 'trim');
  const crewTag = (k) => `<span class="crew">👷 ${s.workers[k].name} · ${G.ACTIONS[s.workers[k].task.kind].name.split(' ')[0]} <span data-live="wtask:${k}"></span></span>`;

  // Small building blocks: section label, a row, a segmented control.
  const label = (t, extra = '<span></span>') => `<div class="lbl"><span>${t}</span>${extra}</div>`;
  // A collapsible section: tap the header to open or fold it. Remembered per section (localStorage 'folds').
  let folds = {}; try { folds = JSON.parse(localStorage.getItem('folds') || '{}'); } catch (e) {}
  let forceOpen = false; // Settings pages show a section's body without its fold header
  const isOpen = (key, def) => forceOpen || (key in folds ? folds[key] : def);
  const fold = (key, title, body, def = false, extra = '') =>
    `<div class="lbl fold ${isOpen(key, def) ? 'open' : ''}" data-fold="${key}" data-def="${def ? 1 : 0}"><span>${title}</span><span class="fx">${extra}<i class="chev"></i></span></div>` + (isOpen(key, def) ? body : '');
  const item = (main, subtxt, right = '', cls = '') => `<div class="item ${cls}"><div class="main"><b>${main}</b>${subtxt ? `<span class="sub">${subtxt}</span>` : ''}</div>${right}</div>`;
  // An app's sections: a row of tabs under its title.
  const seg = (key, opts) => '<div class="seg">' + opts.map(([v, t]) => `<button data-sub="${key}:${v}" class="${sub[key] === v ? 'on' : ''}">${t}</button>`).join('') + '</div>';
  // A purchase button asks first (Settings › Gameplay): the first tap arms it, the second buys.
  let armed = '', armTimer = 0;
  const confirmOn = () => { try { return localStorage.getItem('confirmBuy') !== '0'; } catch (e) { return true; } };
  const btn = (attr, text, ok = true, cls = '') => (ok && armed && attr === armed ? `<button class="act danger ${cls.replace(/\bghost\b/, '')}" ${attr}>Confirm · ${text}</button>` : `<button class="act ${cls}" ${attr} ${ok ? '' : 'disabled'}>${text}</button>`);
  const BUY_ATTRS = ['data-tool', 'data-pot', 'data-up', 'data-lawyer', 'data-move', 'data-travel', 'data-qgo', 'data-front', 'data-bank'];
  function buyKey(el) { // the button's attr as btn() wrote it, if it spends money
    const a = BUY_ATTRS.find((x) => el.hasAttribute(x)); if (!a) return '';
    const v = el.getAttribute(a);
    if (a === 'data-qgo' && !/^(buy|plug|plugo|shift):?/.test(v)) return ''; // pressing, stashing: not a purchase
    if (a === 'data-front' && v !== '1') return '';
    if (a === 'data-bank') return ''; // moving your own money
    return `${a}="${v}"`;
  }
  const empty = (t) => `<p class="empty">${t}</p>`;
  // A friendly empty screen: big icon, a title, one line, maybe one button.
  const hero = (icon, title, line, button = '') => `<div class="hero"><div class="hi">${icon}</div><b>${title}</b><span>${line}</span>${button}</div>`;

  // What your hands are doing (shown on every screen while busy).
  function busy() {
    if (!s.task) return '';
    const k = s.task.kind, where = k === 'travel' ? 'to ' + G.CITIES[s.task.to].name : k === 'deliver' ? (G.stopsOf(s.task).length > 1 ? `${G.stopsOf(s.task).length} stops` : s.clients.find((c) => c.name === s.task.client) ? G.who(s.clients.find((c) => c.name === s.task.client)) : 'a client') : k === 'scout' ? G.districtName(s, s.task.pot) : k === 'browse' ? 'your phone' : k === 'shift' ? 'your day job' : k === 'trim' ? 'drying rack' : k === 'press' ? 'pill press' : k === 'crush' ? G.grams(s.task.batch.n * G.PILL_G) : k === 'mix' ? G.grams(G.bowlG(s.bowl)) : 'pot ' + (s.task.pot + 1);
    const stop = k === 'shift' ? `Leave early${G.shiftPaySoFar(s.task) ? ' · +' + money(G.shiftPaySoFar(s.task)) : ''}` : 'Cancel';
    return `<div class="busy"><div class="row"><span>${ICON[k]} ${G.ACTIONS[k].name} · ${where}</span><span class="fx"><span data-live="tasktime"></span>${btn('data-canceltask="1"', stop, true, 'ghost sm')}</span></div>
      <div class="bar thin"><i data-live="taskbar"></i></div></div>`;
  }

  // Log helpers: icon per category, relative time.
  // Small line icons (same style as the app icons) for Activity, the Today card and Settings.
  const LINE = {
    sale: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5M18 9.5v5"/>',
    grow: '<path d="M12 21v-8"/><path d="M12 13C12 7 16 4 21 3.5 20.5 9 17 13 12 13z"/><path d="M12 15.5C12 11 9 8.5 3.5 8 4 12.5 7 15.5 12 15.5z"/>',
    client: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/>',
    crew: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><circle cx="17" cy="9.5" r="2.5"/><path d="M15.8 14.2c3 0 5.2 2.2 5.2 5.3"/>',
    heat: '<path d="M7 20h10M8.5 20v-6a3.5 3.5 0 0 1 7 0v6"/><path d="M12 4v2.5M5 7l1.8 1.8M19 7l-1.8 1.8M3 13h2.2M21 13h-2.2"/>',
    news: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 11.5h8M8 15h5"/>',
    base: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    system: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9"/>',
    drop: '<path d="M12 3.5C9 8 6.5 11 6.5 14.5a5.5 5.5 0 0 0 11 0C17.5 11 15 8 12 3.5z"/>',
    wilt: '<path d="M12 21v-7c0-3-2-4.5-5-5"/><path d="M7 9c-2 0-3.5 1.5-3.5 4 2.5 0 3.5-1.5 3.5-4zM12 14c0-3 3-5 6-4.5-.5 3-3 4.5-6 4.5z"/>',
    cut: '<circle cx="6" cy="17" r="2.6"/><circle cx="6" cy="7" r="2.6"/><path d="M8.2 8.4 20 17M8.2 15.6 20 7"/>',
    box: '<path d="M3.5 8 12 3.5 20.5 8v8.5L12 21l-8.5-4.5z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5V21"/>',
    warn: '<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.7 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="14.5" cy="7" r="1.2"/>',
    game: '<path d="M7 7.5h10a4.5 4.5 0 0 1 4.3 5.8l-1 3.4a2.3 2.3 0 0 1-3.9.8L14.5 15h-5l-1.9 2.5a2.3 2.3 0 0 1-3.9-.8l-1-3.4A4.5 4.5 0 0 1 7 7.5z"/><path d="M7.5 10.5v3M6 12h3M15.5 11h.01M17.5 13h.01"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2M3.5 9v6M20.5 9v6"/>',
    update: '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5"/><path d="M4 16.5v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.3"/>',
    trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6"/>',
  };
  function lineIco(k) { return `<svg viewBox="0 0 24 24" class="lico" aria-hidden="true">${LINE[k] || LINE.news}</svg>`; }
  const CAT = new Proxy({}, { get: (o, k) => lineIco(k) });
  function ago(t) {
    const m = Math.floor((s.now - t) / 60000);
    if (m < 1) return 'now';
    if (m < 60) return m + 'm ago';
    if (m < 1440) return Math.floor(m / 60) + 'h ago';
    return Math.floor(m / 1440) + 'd ago';
  }
  const logRow = (l) => `<div class="logline"><span class="li">${CAT[l.cat] || '•'}</span><span class="lm">${l.msg}</span><span class="lt">${ago(l.t)}</span></div>`;
  // Smallest base where a tool fits / upgrade cap is higher.
  const baseFor = (id) => G.BASES.find((b) => !b.tools || b.tools.includes(id));

  // ---- Messaging (Messages app) ----
  const navHist = []; let navAt = '', navBack = false, navArmed = false, navExit = 0; // back-button history (see goBack)
  let chatSel = '', infoOpen = false; // which chat is open; whether its profile is expanded
  const hue = (t) => [...t].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
  // Drawn portraits, seeded by name so a person always looks the same. The first picks (skin, hair, clothes, style,
  // glasses, beard…) come from R; finer detail (face shape, age, haircut variant, clothes cut) from R2, so adding
  // detail there never changes who someone is. The plug gets a gold chain; the chem contact gets safety glasses.
  const FACES = {};
  const SKIN = ['#f6d3b3', '#eabf98', '#d6a273', '#b97f52', '#8d5a36', '#613d24'], HAIR = ['#1b1512', '#3a2618', '#6b4426', '#a8743c', '#d9b26a', '#8a8f99', '#7a2e1e'];
  const CLOTH = ['#2f6fd0', '#2e7d4f', '#8a2a24', '#3a4050', '#c9a227', '#6b3fa0', '#e8e2d0', '#1d2230', '#d0632f'];
  // sex = 'm' or 'f' (the person's own, so the face matches their name and pronouns); unknown: from the name.
  const HAIR_F = ['long', 'long', 'long', 'long', 'pony', 'pony', 'bob', 'bob', 'curlyL', 'curlyL', 'bun', 'beanie'];
  const HAIR_M = ['crop', 'crop', 'crop', 'buzz', 'buzz', 'part', 'part', 'curlyS', 'cap', 'cap', 'beanie', 'bald', 'bald'];
  const IRIS = ['#3b2414', '#3b2414', '#5a3a1e', '#5a3a1e', '#2f5a7a', '#3d6b3a', '#6b5a2a'];
  const mixc = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
  function faceSvg(name, kind, sex) {
    const key = name + '|' + (kind || '') + '|' + (sex || ''); if (FACES[key]) return FACES[key];
    let h = 7; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    let h2 = (h ^ 0x5bd1e995) >>> 0;
    const R = () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296), pick = (a) => a[Math.floor(R() * a.length)];
    const R2 = () => ((h2 = (h2 * 1664525 + 1013904223) >>> 0) / 4294967296), pick2 = (a) => a[Math.floor(R2() * a.length)]; for (let i = 0; i < 4; i++) R2();
    const fem = sex ? sex === 'f' : R() < 0.5;
    const hu = hue(name), skin = pick(SKIN), hair = fem && R() < 0.9 ? pick(HAIR.filter((x) => x !== '#8a8f99')) : pick(HAIR), cloth = pick(CLOTH), id = 'f' + Object.keys(FACES).length;
    const style = kind === 'lawyer' ? (fem ? pick(['bun', 'bob', 'long']) : pick(['part', 'crop', 'buzz'])) : pick(fem ? HAIR_F : HAIR_M);
    const glasses = kind === 'chem' || R() < 0.16, beard = !fem && R() < 0.28, stubble = !fem && !beard && R() < 0.25, hoodie = kind ? false : R() < 0.25;
    const earring = R() < (fem ? 0.45 : 0.1), smile = R() < 0.5, necklace = fem && !hoodie && R() < 0.3, iris = pick(IRIS);
    const w = fem ? 10.6 + R() * 0.8 : 11.4 + R() * 1, L = 32 - w, T = 32 + w, n1 = (x) => +x.toFixed(1);
    const older = hair === '#8a8f99' || kind === 'lawyer' || R2() < 0.18, dark = SKIN.indexOf(skin) >= 3;
    const sk = { lo: mixc(skin, '#5a2414', 0.3), deep: mixc(skin, '#2a0f08', 0.5), hi: mixc(skin, '#ffffff', 0.35) };
    const hd = mixc(hair, '#000000', 0.4), hl = mixc(hair, dark ? '#c9a080' : '#ffe6c0', hair === '#1b1512' ? 0.22 : 0.3);
    const P = (d, f, x = '') => `<path d="${d}" fill="${f}" ${x}/>`, S = (d, c, sw, x = '') => `<path d="${d}" stroke="${c}" stroke-width="${sw}" fill="none" stroke-linecap="round" ${x}/>`;
    const H = `url(#${id}h)`;
    // The head: jaw shape and chin.
    const jaw = pick2(fem ? [[0.62, 40], [0.55, 40.6], [0.7, 39.6]] : [[0.74, 40.4], [0.82, 40], [0.66, 41.2]]), jx = w * jaw[0], chin = jaw[1];
    const head = `M${n1(L)} 25C${n1(L)} 15.5 ${n1(32 - w * 0.6)} 12 32 12S${n1(T)} 15.5 ${n1(T)} 25C${n1(T)} 30 ${n1(32 + w * 0.95)} 33 ${n1(32 + jx)} 36.6Q${n1(32 + jx * 0.55)} ${chin} 32 ${chin}T${n1(32 - jx)} 36.6C${n1(32 - w * 0.95)} 33 ${n1(L)} 30 ${n1(L)} 25Z`;
    // Hair: back (behind the head), mid (over the shoulders), fp (the front, also casts a soft shadow on the forehead).
    let back = '', mid = '', front = '', fp = '';
    const strands = (a) => a.map(([d, c, o]) => S(d, c === 1 ? hl : hd, 0.7, `opacity="${o || 0.5}"`)).join('');
    if (style === 'crop') {
      const v = R2();
      if (dark && v < 0.6) { // tight curls with a fade
        fp = `M${n1(L + 0.2)} 21Q${n1(L - 0.4)} 10 32 9.8Q${n1(T + 0.4)} 10 ${n1(T - 0.2)} 21Q${n1(T - 1.6)} 17.4 32 17.2T${n1(L + 0.2)} 21Z`;
        front = P(`M${n1(L)} 26V20Q${n1(L + 1)} 17 ${n1(L + 2.4)} 17.5L${n1(L + 1.2)} 24ZM${n1(T)} 26V20Q${n1(T - 1)} 17 ${n1(T - 2.4)} 17.5L${n1(T - 1.2)} 24Z`, hair, 'opacity=".5"') + P(fp, H)
          + [[25, 13], [29, 11.8], [33, 12.4], [37, 12], [40, 14.2], [23.6, 16], [27, 15], [31, 14.8], [35, 15.2], [38.6, 16.2]].map(([x, y]) => S(`M${x - 1} ${y}q1 -1.3 2 0`, hl, 0.6, 'opacity=".55"')).join('');
      } else { // short on the sides, textured on top
        fp = `M${n1(L + 0.4)} 22.5C${n1(L - 0.8)} 13 24 8.8 33 9C${n1(T - 2)} 9.4 ${n1(T + 1)} 15 ${n1(T - 0.4)} 22.5Q${n1(T - 1.4)} 18.4 ${n1(T - 3)} 16.6Q35 18.6 30.4 16.6Q27 18.8 ${n1(L + 2.6)} 17.4Q${n1(L + 1)} 19 ${n1(L + 0.4)} 22.5Z`;
        front = P(`M${n1(L - 0.1)} 27V19L${n1(L + 2.4)} 17.5L${n1(L + 1.2)} 25ZM${n1(T + 0.1)} 27V19L${n1(T - 2.4)} 17.5L${n1(T - 1.2)} 25Z`, hair, 'opacity=".7"') + P(fp, H) + strands([['M25 16.6Q25.5 12.6 29 10.6', 1], ['M29.5 16Q30 12.6 33.5 10.4', 1, 0.6], ['M34.5 16.6Q35.6 13.6 38 12', 1], ['M27.4 17Q28 13.4 31 11', 0], ['M38.5 16.2Q39.6 14.6 40.4 14.4', 0]]);
      }
    } else if (style === 'buzz') {
      fp = `M${n1(L + 0.1)} 25Q${n1(L - 0.4)} 11.4 32 11.2T${n1(T - 0.1)} 25Q${n1(T - 0.8)} 19 ${n1(T - 2.6)} 17.4Q36 15.8 32 15.8T${n1(L + 2.6)} 17.4Q${n1(L + 0.8)} 19 ${n1(L + 0.1)} 25Z`;
      front = P(fp, hair, 'opacity=".78"') + S(`M${n1(L + 3.4)} 15.4Q32 9.6 ${n1(T - 3.4)} 15.4`, hl, 1.2, 'opacity=".28"');
    } else if (style === 'part') {
      fp = `M${n1(L)} 25C${n1(L - 1.8)} 13 25 8.4 34 8.8C${n1(T + 0.4)} 9.4 ${n1(T + 1.4)} 17 ${n1(T)} 25Q${n1(T - 0.8)} 19.4 ${n1(T - 3)} 17Q32 17.4 26.4 14.4Q${n1(L + 1.4)} 17.4 ${n1(L)} 25Z`;
      front = P(fp, H) + S('M26.4 14.4Q26.8 11.6 28.8 9.8', sk.lo, 0.8, 'opacity=".8"') + strands([['M28.4 14.6Q33 11 39.6 12.6', 1, 0.6], ['M29.8 15.6Q35 12.8 41 15', 1], ['M32 16.4Q37 14.6 41.6 17.6', 0], [`M25 14.2Q22.8 15.8 ${n1(L + 1)} 20`, 1]]);
    } else if (style === 'long') {
      const wave = R2() < 0.45, side = R2() < 0.5, e = wave ? 3 : 0;
      back = P(`M${n1(L - 2)} 22C${n1(L - 4 - e)} 34 ${n1(L - 2)} 44 ${n1(L - 1)} 52H${n1(T + 1)}C${n1(T + 2)} 44 ${n1(T + 4 + e)} 34 ${n1(T + 2)} 22Z`, hd);
      const lock = (x, d) => (wave ? `M${n1(x)} 22C${n1(x - d * 3.4)} 28 ${n1(x - d * 0.6)} 33 ${n1(x - d * 3.8)} 38S${n1(x - d * 0.8)} 47 ${n1(x - d * 3.4)} 57Q${n1(x + d * 2)} 57 ${n1(x + d * 4)} 52C${n1(x + d * 1.4)} 46 ${n1(x + d * 4.6)} 42 ${n1(x + d * 1.8)} 36Q${n1(x + d * 0.4)} 30 ${n1(x + d * 1.4)} 23Z` : `M${n1(x)} 22C${n1(x - d * 2.6)} 32 ${n1(x - d * 2.8)} 46 ${n1(x - d * 1.6)} 58Q${n1(x + d * 3)} 57 ${n1(x + d * 4)} 53C${n1(x + d * 3.4)} 44 ${n1(x + d * 1.4)} 36 ${n1(x + d * 1.4)} 23Z`);
      mid = P(lock(L - 0.2, 1), H) + P(lock(T + 0.2, -1), H) + [[L, 1], [T, -1]].map(([x, d]) => S(`M${n1(x - d * 0.6)} 28C${n1(x - d * 1.8)} 38 ${n1(x - d * 0.6)} 46 ${n1(x)} 55`, hl, 0.8, 'opacity=".5"') + S(`M${n1(x + d * 0.8)} 32C${n1(x)} 40 ${n1(x + d * 1.8)} 47 ${n1(x + d * 2)} 54`, hd, 0.8, 'opacity=".6"')).join('');
      fp = side ? `M${n1(L - 0.8)} 29C${n1(L - 2.6)} 13 25 8.6 33 8.8C${n1(T + 0.6)} 9.2 ${n1(T + 2.6)} 17 ${n1(T + 0.8)} 29Q${n1(T - 0.2)} 21 ${n1(T - 3.4)} 17.4Q33 17.6 27.6 12.4Q${n1(L + 2)} 18 ${n1(L - 0.8)} 29Z`
        : `M${n1(L - 0.8)} 29C${n1(L - 2.8)} 13 25.4 8.6 32 8.6S${n1(T + 2.8)} 13 ${n1(T + 0.8)} 29Q${n1(T - 0.4)} 18.4 32 12.6Q${n1(L + 0.4)} 18.4 ${n1(L - 0.8)} 29Z`;
      front = P(fp, H) + strands(side ? [['M28.6 12Q35 13 41 18', 1, 0.6], ['M29.6 10.6Q37 10.6 42 16', 1], [`M26.4 12.6Q22.4 16.4 ${n1(L + 0.4)} 23`, 1], ['M27.6 12.4Q27.8 10.6 28.6 9.4', 0, 0.9]] : [['M33.6 11.8Q39 14.4 41.6 20', 1, 0.6], ['M30.4 11.8Q25 14.4 22.4 20', 1, 0.6], ['M32 12.6V9', 0, 0.9], ['M35 10.4Q40.4 12.4 43 18', 0], ['M29 10.4Q23.6 12.4 21 18', 0]]);
    } else if (style === 'pony') {
      back = P(`M${n1(T - 5)} 13C${n1(T + 8)} 10 ${n1(T + 11)} 24 ${n1(T + 7.4)} 34S${n1(T + 7)} 46 ${n1(T + 3)} 50C${n1(T + 4)} 42 ${n1(T + 1)} 36 ${n1(T + 1.6)} 28S${n1(T - 1)} 19 ${n1(T - 5)} 18Z`, H) + S(`M${n1(T - 1)} 14.6C${n1(T + 7)} 15 ${n1(T + 7)} 26 ${n1(T + 5)} 34T${n1(T + 4.4)} 46`, hl, 0.8, 'opacity=".55"') + S(`M${n1(T)} 17C${n1(T + 5)} 19 ${n1(T + 3.6)} 28 ${n1(T + 3)} 36`, hd, 0.8, 'opacity=".6"');
      fp = `M${n1(L)} 26C${n1(L - 1.8)} 13.4 25 9 32 9S${n1(T + 1.8)} 13.4 ${n1(T)} 26Q${n1(T - 1.4)} 17.4 32 15.2T${n1(L)} 26Z`;
      front = P(fp, H) + strands([[`M${n1(L + 2)} 19Q26 12.4 40 12`, 1, 0.6], ['M26 15.8Q32 12.2 42 14.4', 1], [`M${n1(L + 1.4)} 17Q26 10.6 38 10.6`, 0], ['M31 15Q37 13.6 42.4 17', 0]]) + `<rect x="${n1(T - 3.4)}" y="12.6" width="3.4" height="4.6" rx="1.6" fill="${pick2(['#d0632f', '#2f6fd0', '#e8e2d0', '#c03a6a'])}" transform="rotate(38 ${n1(T - 1.7)} 15)"/>` + S(`M${n1(L + 0.2)} 24Q${n1(L - 1)} 29 ${n1(L + 0.6)} 33.6`, hair, 1);
    } else if (style === 'bob') {
      const bangs = R2() < 0.5;
      back = P(`M${n1(L - 2.6)} 21C${n1(L - 5)} 32 ${n1(L - 3)} 40 ${n1(L - 0.4)} 42.6H${n1(T + 0.4)}C${n1(T + 3)} 40 ${n1(T + 5)} 32 ${n1(T + 2.6)} 21Z`, hd);
      mid = [[L, 1], [T, -1]].map(([x, d]) => P(`M${n1(x - d * 1.4)} 22C${n1(x - d * 4.8)} 31 ${n1(x - d * 3.4)} 39 ${n1(x - d * 0.6)} 43Q${n1(x + d * 3.4)} 42 ${n1(x + d * 4.4)} 39.4C${n1(x + d * 1.4)} 36 ${n1(x + d * 0.8)} 30 ${n1(x + d * 1.4)} 23Z`, H) + S(`M${n1(x - d * 1.4)} 27C${n1(x - d * 3)} 33 ${n1(x - d * 1.6)} 38 ${n1(x + d * 1)} 41.6`, hl, 0.8, 'opacity=".5"')).join('');
      fp = bangs ? `M${n1(L - 1.2)} 29C${n1(L - 3)} 13 25 8.4 32 8.4S${n1(T + 3)} 13 ${n1(T + 1.2)} 29Q${n1(T - 0.2)} 24 ${n1(T - 1.6)} 21.4Q32 23 ${n1(L + 1.6)} 21.4Q${n1(L + 0.2)} 24 ${n1(L - 1.2)} 29Z` : `M${n1(L - 1.2)} 29C${n1(L - 3)} 13 25 8.4 32 8.4S${n1(T + 3)} 13 ${n1(T + 1.2)} 29Q${n1(T - 0.6)} 21 ${n1(T - 3)} 18Q34 18.4 28 12.6Q${n1(L + 1)} 19 ${n1(L - 1.2)} 29Z`;
      front = P(fp, H) + strands(bangs ? [['M25 21.4Q25 15 29 11', 1], ['M30 22V13', 1], ['M35 22Q35 16 34 12', 0], ['M39.4 21.4Q40 16 37 11.6', 1], ['M27.6 21.8Q27.6 16 31 11', 0]] : [['M29 12.4Q35.6 13.6 41.6 19', 1, 0.6], ['M30 10.8Q38 11 42.4 17', 1], [`M26.8 13Q23 17 ${n1(L)} 24`, 1]]);
    } else if (style === 'bun') {
      back = `<circle cx="32" cy="7.6" r="6" fill="${H}"/>` + S('M28 6.4Q32 2.6 36 6.4M28.4 9.6Q32 5.6 36.4 9', hl, 0.7, 'opacity=".5"');
      fp = `M${n1(L)} 26C${n1(L - 1.4)} 13.6 25 9.6 32 9.6S${n1(T + 1.4)} 13.6 ${n1(T)} 26Q${n1(T - 1.6)} 17.6 32 15.6T${n1(L)} 26Z`;
      front = P(fp, H) + strands([[`M${n1(L + 2)} 18.6Q26 13.4 31 10.4`, 1], [`M${n1(T - 2)} 18.6Q38 13.4 33 10.4`, 1], ['M27 16Q30 13 31.6 10.6', 0], ['M37 16Q34 13 32.4 10.6', 0]]) + S(`M${n1(L + 0.4)} 23Q${n1(L - 1.2)} 29.6 ${n1(L + 0.8)} 34.6`, hair, 1.1) + S(`M${n1(T - 0.4)} 23Q${n1(T + 1.2)} 29.6 ${n1(T - 0.8)} 34.6`, hair, 1.1);
    } else if (style === 'curlyL' && dark && R2() < 0.5) { // braids
      const br = (x, y0, y1, o) => { let b = ''; for (let y = y0; y < y1; y += 2.8) b += `<ellipse cx="${n1(x + Math.sin(y / 6) * 0.6)}" cy="${n1(y)}" rx="1.6" ry="1.9" fill="${o ? hd : H}" stroke="${hd}" stroke-width=".35"/>`; return b; };
      back = [L - 2.4, L + 0.6, T - 0.6, T + 2.4].map((x) => br(x, 22, 50, 1)).join(''); mid = [[L - 1, 57], [L + 2, 54], [T + 1, 57], [T - 2, 54]].map(([x, y]) => br(x, 31, y)).join('');
      fp = `M${n1(L - 0.6)} 28C${n1(L - 2.4)} 13 25 8.8 32 8.8S${n1(T + 2.4)} 13 ${n1(T + 0.6)} 28Q${n1(T - 0.6)} 18.4 32 14.6T${n1(L - 0.6)} 28Z`;
      front = P(fp, H) + [-8, -5, -2, 2, 5, 8].map((x) => S(`M${n1(32 + x * 0.5)} 9.6Q${n1(32 + x * 1.1)} 13 ${n1(32 + x * 1.25)} ${n1(15 + Math.abs(x) * 0.45)}`, hd, 0.7, 'opacity=".9"')).join('');
    } else if (style === 'curlyL' || style === 'curlyS') {
      const big = style === 'curlyL', n = big ? 15 : 12, r0 = big ? 4.2 : 3.1; let c = '', g = '';
      if (big) for (const [x, y] of [[L - 2.4, 24], [L - 2.8, 30], [L - 2, 36], [L, 41], [T + 2.4, 24], [T + 2.8, 30], [T + 2, 36], [T, 41]]) back += `<circle cx="${n1(x)}" cy="${y}" r="4.4" fill="${hd}"/>`, mid += S(`M${n1(x - 1.6)} ${y + 0.8}q1.6 -3 3.4 -0.4`, hl, 0.8, 'opacity=".5"');
      for (let k = 0; k < n; k++) { const a = Math.PI * ((big ? 0.94 : 1.04) + k * (big ? 1.12 : 0.92) / (n - 1)), r = w + (big ? 1 : 0), x = 32 + Math.cos(a) * r, y = 24 + Math.sin(a) * r; c += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r0}" fill="${H}"/>`; g += S(`M${n1(x - 1.4)} ${n1(y + 0.4)}q1.2 -2.2 2.8 -0.6`, k % 2 ? hl : hd, 0.7, 'opacity=".6"'); }
      fp = `M${n1(L)} 24Q${n1(L)} 12 32 11.4T${n1(T)} 24Q${n1(T - 2)} 18.6 ${n1(T - 4)} 18.4Q36.6 16.4 33.6 18T27.6 17.8T${n1(L + 2)} 19.4Z`;
      front = P(fp, H) + c + g;
    } else if (style === 'cap') {
      const cd = mixc(cloth, '#000000', 0.35), ch = mixc(cloth, '#ffffff', 0.25);
      front = P(`M${n1(L)} 28V20L${n1(L + 2.2)} 20L${n1(L + 1.2)} 26ZM${n1(T)} 28V20L${n1(T - 2.2)} 20L${n1(T - 1.2)} 26Z`, hair, 'opacity=".75"')
        + P(`M${n1(L - 0.8)} 21.4C${n1(L - 0.8)} 12 25.4 8.6 32 8.6S${n1(T + 0.8)} 12 ${n1(T + 0.8)} 21.4Q32 17.6 ${n1(L - 0.8)} 21.4Z`, `url(#${id}k)`) + S(`M32 8.8V18.6M26 9.8Q23.4 14 23.4 19.6M38 9.8Q40.6 14 40.6 19.6`, cd, 0.6, 'opacity=".6"') + `<circle cx="32" cy="8.6" r="1" fill="${cd}"/>`
        + P(`M${n1(L - 1.4)} 21.6Q32 15.8 ${n1(T + 1.4)} 21.6Q${n1(T + 1.6)} 24 ${n1(T - 0.4)} 23.4Q32 19.6 ${n1(L + 0.4)} 23.4Q${n1(L - 1.6)} 24 ${n1(L - 1.4)} 21.6Z`, cd) + S(`M${n1(L - 0.4)} 21.2Q32 16.2 ${n1(T + 0.4)} 21.2`, ch, 0.7, 'opacity=".7"')
        + `<rect x="29.4" y="11.6" width="5.2" height="4.4" rx="1" fill="${ch}" opacity=".9"/><path d="M30.6 14.8l1.4 -2.2 1.4 2.2" stroke="${cd}" stroke-width=".7" fill="none"/>`;
      fp = `M${n1(L - 1)} 23.6Q32 19.6 ${n1(T + 1)} 23.6V26Q32 22 ${n1(L - 1)} 26Z`;
    } else if (style === 'beanie') {
      const bc = pick2(['#2a2e36', '#8a2a24', '#c9a227', '#2e7d4f', '#c03a6a']), bd = mixc(bc, '#000000', 0.35), bh = mixc(bc, '#ffffff', 0.25);
      if (fem) mid = P(`M${n1(L - 0.6)} 21C${n1(L - 3)} 32 ${n1(L - 3)} 42 ${n1(L - 1)} 52Q${n1(L + 2.6)} 51 ${n1(L + 3.6)} 48C${n1(L + 1)} 40 ${n1(L + 1)} 30 ${n1(L + 1.6)} 22Z`, H) + P(`M${n1(T + 0.6)} 21C${n1(T + 3)} 32 ${n1(T + 3)} 42 ${n1(T + 1)} 52Q${n1(T - 2.6)} 51 ${n1(T - 3.6)} 48C${n1(T - 1)} 40 ${n1(T - 1)} 30 ${n1(T - 1.6)} 22Z`, H);
      else front = P(`M${n1(L)} 28V21L${n1(L + 1.8)} 21L${n1(L + 1.2)} 26ZM${n1(T)} 28V21L${n1(T - 1.8)} 21L${n1(T - 1.2)} 26Z`, hair, 'opacity=".7"');
      front += P(`M${n1(L - 0.8)} 20C${n1(L - 0.6)} 9 26 6.8 32 6.8S${n1(T + 0.6)} 9 ${n1(T + 0.8)} 20Z`, bc) + [24, 28, 32, 36, 40].map((x) => S(`M${n1(32 + (x - 32) * 0.55)} 7.6Q${x} 12 ${n1(32 + (x - 32) * 1.12)} 18`, bd, 0.7, 'opacity=".6"')).join('')
        + `<rect x="${n1(L - 1.4)}" y="17.2" width="${n1(2 * w + 2.8)}" height="5.4" rx="2.4" fill="${bd}"/>` + Array.from({ length: 11 }, (_, k) => S(`M${n1(L + 0.4 + (k * (2 * w - 0.8)) / 10)} 18.4v3`, bh, 0.6, 'opacity=".45"')).join('') + S(`M${n1(L + 3)} 13Q25 9 30 8.2`, bh, 1, 'opacity=".5"');
      fp = `M${n1(L - 1)} 22H${n1(T + 1)}V24.4H${n1(L - 1)}Z`;
    } else front = S('M27 15.4Q30 13.4 33.4 13.8', '#ffffff', 1.8, 'opacity=".35"') + (older ? P(`M${n1(L)} 27Q${n1(L - 0.4)} 22 ${n1(L + 1.8)} 19L${n1(L + 1.4)} 26ZM${n1(T)} 27Q${n1(T + 0.4)} 22 ${n1(T - 1.8)} 19L${n1(T - 1.4)} 26Z`, hair, 'opacity=".7"') : ''); // bald
    // The face.
    const eyeY = 26.8, hid = ['bald', 'cap', 'beanie'].includes(style), browC = hid && hair !== '#8a8f99' ? '#2e1f15' : mixc(hair, '#1b1008', 0.35);
    const tilt = R2() * 0.8 - 0.3, big = R2() * 0.3;
    const brow = (x, o) => (fem ? P(`M${n1(x - o * 2.5)} ${n1(eyeY - 3.2)}Q${n1(x + o * 0.8)} ${n1(eyeY - 5.5 - tilt)} ${n1(x + o * 3)} ${n1(eyeY - 3.5 - tilt)}Q${n1(x + o * 0.6)} ${n1(eyeY - 4.5 - tilt)} ${n1(x - o * 2.5)} ${n1(eyeY - 3.2)}Z`, browC, `stroke="${browC}" stroke-width=".35" stroke-linejoin="round"`)
      : P(`M${n1(x - o * 2.7)} ${n1(eyeY - 2.7)}L${n1(x - o * 2.5)} ${n1(eyeY - 4.1)}Q${n1(x + o * 1)} ${n1(eyeY - 5 - tilt)} ${n1(x + o * 3.1)} ${n1(eyeY - 3.1 - tilt)}Q${n1(x + o * 0.6)} ${n1(eyeY - 3.9 - tilt)} ${n1(x - o * 2.7)} ${n1(eyeY - 2.7)}Z`, browC, `stroke="${browC}" stroke-width=".4" stroke-linejoin="round"`));
    const eye = (x, o) => { const ry = (fem ? 1.55 : 1.3) + big, lens = `M${n1(x - 2.3)} ${eyeY + 0.2}Q${x} ${n1(eyeY - ry * 1.6)} ${n1(x + 2.3)} ${eyeY}Q${x} ${n1(eyeY + ry * 1.35)} ${n1(x - 2.3)} ${eyeY + 0.2}Z`;
      return `<ellipse cx="${x}" cy="${n1(eyeY - 0.4)}" rx="3.4" ry="2.5" fill="${sk.deep}" opacity=".16"/>` + P(lens, '#f7f4ee') + `<clipPath id="${id}e${o}"><path d="${lens}"/></clipPath><g clip-path="url(#${id}e${o})"><circle cx="${x + 0.1}" cy="${eyeY - 0.1}" r="1.45" fill="${iris}"/><circle cx="${x + 0.1}" cy="${eyeY - 0.1}" r=".7" fill="#0d0806"/><path d="M${x - 3} ${n1(eyeY - 1.5)}h6v1h-6z" fill="#000" opacity=".22"/></g><circle cx="${x + 0.6}" cy="${n1(eyeY - 0.65)}" r=".42" fill="#fff"/>`
        + S(`M${n1(x - 2.4)} ${eyeY + 0.2}Q${x} ${n1(eyeY - ry * 1.65)} ${n1(x + 2.4)} ${eyeY}`, '#1c100a', fem ? 0.85 : 0.65) + S(`M${n1(x - 2)} ${n1(eyeY - 1.6)}Q${x} ${n1(eyeY - ry - 1.7)} ${n1(x + 2)} ${n1(eyeY - 1.7)}`, sk.deep, 0.45, 'opacity=".55"') + S(`M${n1(x - 1.6)} ${n1(eyeY + 1.5)}Q${x} ${n1(eyeY + 2.1)} ${n1(x + 1.6)} ${n1(eyeY + 1.4)}`, sk.deep, 0.4, `opacity="${older ? 0.5 : 0.25}"`)
        + (fem ? S(`M${n1(x + o * 2.2)} ${eyeY}l${o * 1.1} -0.9M${n1(x + o * 1.5)} ${n1(eyeY - 1)}l${o * 0.7} -0.7`, '#1c100a', 0.45) : ''); };
    const nw = fem ? 1.5 : 1.95 + (dark ? 0.25 : 0), ny = 32;
    const nose = P(`M32.4 ${eyeY - 0.4}L${n1(32 + nw)} ${ny - 0.4}Q32.8 ${ny + 0.9} 32 ${ny + 0.7}Z`, sk.deep, 'opacity=".15"') + S(`M31.5 ${eyeY}V${ny - 1.8}`, sk.hi, 0.9, 'opacity=".45"') + S(`M${n1(32 - nw)} ${ny - 0.2}Q${n1(32 - nw + 0.2)} ${ny + 0.8} ${n1(32 - 0.7)} ${ny + 0.5}Q32 ${ny + 1.1} 32.7 ${ny + 0.5}Q${n1(32 + nw - 0.2)} ${ny + 0.8} ${n1(32 + nw)} ${ny - 0.2}`, sk.deep, 0.65, 'opacity=".75"');
    const lip = fem ? mixc(skin, pick2(['#b3203f', '#a8324a', '#c0485a']), 0.62) : mixc(skin, '#8a3a30', 0.45), lipD = mixc(lip, '#3a0a10', 0.45), my = 35.6, mw = fem ? 3.1 : 3.5;
    const mouth = smile
      ? P(`M${32 - mw} ${my - 0.5}Q32 ${my + 0.5} ${32 + mw} ${my - 0.5}Q32 ${my + 3.4} ${32 - mw} ${my - 0.5}Z`, '#5a1a18') + P(`M${n1(32 - mw + 0.6)} ${n1(my - 0.25)}Q32 ${my + 0.6} ${n1(32 + mw - 0.6)} ${n1(my - 0.25)}Q32 ${my + 1.9} ${n1(32 - mw + 0.6)} ${n1(my - 0.25)}Z`, '#fbf8f2') + S(`M${n1(32 - mw + 0.5)} ${my + 0.4}Q32 ${my + 3.1} ${n1(32 + mw - 0.5)} ${my + 0.4}`, lip, fem ? 1 : 0.7) + S(`M${32 - mw} ${my - 0.5}Q${32 - 1} ${n1(my - 0.4)} 32 ${n1(my + 0.05)}Q33 ${n1(my - 0.4)} ${32 + mw} ${my - 0.5}`, fem ? lip : lipD, fem ? 0.9 : 0.6) + S(`M${n1(32 - mw - 1)} ${my - 1.6}Q${n1(32 - mw - 1.2)} ${my - 0.4} ${n1(32 - mw - 0.5)} ${my + 0.4}M${n1(32 + mw + 1)} ${my - 1.6}Q${n1(32 + mw + 1.2)} ${my - 0.4} ${n1(32 + mw + 0.5)} ${my + 0.4}`, sk.deep, 0.45, 'opacity=".4"')
      : P(`M${32 - mw} ${my}Q30.8 ${my - 1.3} 32 ${my - 0.7}Q33.2 ${my - 1.3} ${32 + mw} ${my}Z`, mixc(lip, '#3a0a10', 0.15), fem ? '' : 'opacity=".8"') + P(`M${32 - mw} ${my}H${32 + mw}Q32 ${my + (fem ? 2.7 : 2)} ${32 - mw} ${my}Z`, lip, fem ? '' : 'opacity=".75"') + S(`M${32 - mw} ${my}Q32 ${my + 0.3} ${32 + mw} ${my}`, lipD, 0.55) + S(`M31 ${my + 1.2}h2`, '#ffffff', 0.5, 'opacity=".35"');
    const ear = (x, d) => `<ellipse cx="${n1(x)}" cy="28" rx="2.1" ry="3.1" fill="${skin}"/>` + S(`M${n1(x + d * 0.9)} 26Q${n1(x - d * 0.6)} 26.6 ${n1(x)} 29.6`, sk.deep, 0.55, 'opacity=".5"');
    const nk = fem ? 3.9 : 5.2;
    const neck = P(`M${32 - nk} 34V43Q${32 - nk - 1} 46 ${32 - nk - 5} 47.4L32 56L${32 + nk + 5} 47.4Q${32 + nk + 1} 46 ${32 + nk} 43V34Z`, skin) + P(`M${32 - nk} 38.5Q32 ${chin + 6} ${32 + nk} 38.5V41.5Q32 ${chin + 9} ${32 - nk} 41.5Z`, sk.deep, 'opacity=".38"') + S('M27.4 48.6Q30 49.4 31 50.4M36.6 48.6Q34 49.4 33 50.4', sk.deep, 0.6, 'opacity=".35"');
    let face = ear(L + 0.2, -1) + ear(T - 0.2, 1) + P(head, skin) + `<g clip-path="url(#${id}f)"><path d="${head}" fill="url(#${id}s)"/>`
      + P(`M${n1(T + 1)} 14V41H34Q${n1(T - 3.4)} 37 ${n1(T - 2.6)} 28Q${n1(T - 3)} 20 ${n1(T + 1)} 14Z`, sk.deep, 'opacity=".16"') + `<ellipse cx="${n1(L + 4.6)}" cy="31.4" rx="4" ry="3" fill="url(#${id}r)" opacity="${fem ? 0.5 : 0.25}"/><ellipse cx="${n1(T - 4.6)}" cy="31.4" rx="4" ry="3" fill="url(#${id}r)" opacity="${fem ? 0.5 : 0.25}"/>`
      + S(`M${n1(L + 3)} 29.6Q${n1(L + 5)} 29 ${n1(L + 6.4)} 29.8`, sk.hi, 1.2, 'opacity=".35"') + S('M29 19.6Q32 18.6 35 19.6', sk.hi, 1.6, 'opacity=".28"') + S(`M30.6 ${n1(chin - 1.5)}Q32 ${n1(chin - 1)} 33.4 ${n1(chin - 1.5)}`, sk.hi, 1, 'opacity=".3"')
      + (fp ? `<path d="${fp}" fill="${sk.deep}" opacity=".32" transform="translate(.5 1.5)"/>` : '')
      + (stubble ? P(`M${n1(L)} 28Q${n1(L + 3.4)} 33 27.4 33.4Q32 32.2 36.6 33.4Q${n1(T - 3.4)} 33 ${n1(T)} 28V42H${n1(L)}Z`, '#20150e', 'opacity=".24"') : '')
      + (older ? S('M28 20.6Q32 19.8 36 20.6M28.6 22.2Q32 21.6 35.4 22.2', sk.deep, 0.45, `opacity="${fem ? 0.22 : 0.4}"`) + S(`M29 ${ny}Q27.4 33.6 27.2 35.2M35 ${ny}Q36.6 33.6 36.8 35.2`, sk.deep, 0.5, `opacity="${fem ? 0.2 : 0.45}"`) : '') + '</g>'
      + eye(27.2, -1) + eye(36.8, 1) + brow(27.2, -1) + brow(36.8, 1) + nose;
    if (beard) {
      const bc = hid || style === 'buzz' ? (hair === '#8a8f99' ? hair : '#2e1f15') : hair, bl = mixc(bc, '#ffe6c0', 0.25), v = R2();
      const full = `M${n1(L)} 27Q${n1(L + 1.6)} 31.6 ${n1(L + 4.2)} 32.8Q28.6 32.6 32 32.9Q35.4 32.6 ${n1(T - 4.2)} 32.8Q${n1(T - 1.6)} 31.6 ${n1(T)} 27Q${n1(T + 0.6)} 36 ${n1(32 + jx + 0.8)} 39.4Q32 ${chin + 4.6} ${n1(32 - jx - 0.8)} 39.4Q${n1(L - 0.6)} 36 ${n1(L)} 27Z`;
      const goat = `M27.4 33.6Q29.6 32.4 32 32.9Q34.4 32.4 36.6 33.6Q37.6 37.4 36 40.6Q32 ${chin + 3} 28 40.6Q26.4 37.4 27.4 33.6Z`;
      if (v < 0.6) face += P(full, bc) + [[-6, 38], [-3.4, 40], [0, 41], [3.4, 40], [6, 38], [-8, 34.6], [8, 34.6]].map(([x, y]) => S(`M${n1(32 + x)} ${y}q${n1(-x * 0.06)} 1.4 ${n1(-x * 0.16)} 2.2`, bl, 0.6, 'opacity=".45"')).join('');
      else if (v < 0.85) face += P(goat, bc) + S('M30 39.4q.3 1.2 .8 1.8M34 39.4q-.3 1.2 -.8 1.8', bl, 0.6, 'opacity=".45"');
      else face += P('M27.6 34.6Q28.6 32.6 32 33.1Q35.4 32.6 36.4 34.6Q34 34.9 32 34.4Q30 34.9 27.6 34.6Z', bc, `stroke="${bc}" stroke-width=".5"`);
      if (v < 0.85) face += P(`M28 ${my}Q32 ${my - 1.8} 36 ${my}Q32 ${my + 3.4} 28 ${my}Z`, sk.lo);
    }
    face += mouth;
    if (glasses) face += kind === 'chem'
      ? P(`M${n1(L + 0.4)} 23.4Q32 21.8 ${n1(T - 0.4)} 23.4V29Q${n1(T - 4)} 32 33.6 29.6Q32 28.4 30.4 29.6Q${n1(L + 4)} 32 ${n1(L + 0.4)} 29Z`, 'rgba(170,220,255,.3)', 'stroke="#dfe7f0" stroke-width="1.1"') + S('M24.6 28.4L28 24M35 28.6L38.4 24', '#ffffff', 1, 'opacity=".55"')
      : (() => { const rd = R2() < 0.4, fr = pick2(['#1a1d23', '#1a1d23', '#5a3a1e', '#b9975a']); return `<g fill="rgba(200,230,255,.16)" stroke="${fr}" stroke-width="1">` + (rd ? '<circle cx="27.1" cy="27" r="3.7"/><circle cx="36.9" cy="27" r="3.7"/>' : '<path d="M23.2 24.2h7.6l-.5 4.4q-.2 1.4-1.6 1.4h-3.8q-1.2 0-1.4-1.4zM33.2 24.2h7.6l-.3 4.4q-.2 1.4-1.4 1.4h-3.8q-1.4 0-1.6-1.4z"/>') + `</g>` + S(`M30.8 25.6Q32 24.8 33.2 25.6M23.2 25.6L${n1(L)} 26M40.8 25.6L${n1(T)} 26`, fr, 0.9) + S('M25 28.2l2 -2.8M35 28.2l2 -2.8', '#ffffff', 0.7, 'opacity=".55"'); })();
    if (earring) face += fem ? `<g fill="none" stroke="#e8c45a" stroke-width=".8"><circle cx="${n1(L - 0.6)}" cy="33" r="1.6"/><circle cx="${n1(T + 0.6)}" cy="33" r="1.6"/></g>` : `<circle cx="${n1(T + 0.4)}" cy="30.6" r=".95" fill="#f2dc8a" stroke="#a8842a" stroke-width=".3"/>`;
    // Clothes: a hoodie, or a tee, a shirt collar, a jacket (women: a blouse, a tank with a cardigan).
    const cd = mixc(cloth, '#000000', 0.35), ch = mixc(cloth, '#ffffff', 0.28), C = `url(#${id}k)`, cut = pick2(['tee', 'collar', 'jacket']);
    const sh = fem ? 'M8 64C8.6 53 14 50 25 46.6Q32 50 39 46.6C50 50 55.4 53 56 64Z' : 'M4 64C4.6 52 11 49 24.6 45.6Q32 50 39.4 45.6C53 49 59.4 52 60 64Z';
    const folds = S('M15 64Q15.6 58 17.6 55M49 64Q48.4 58 46.4 55', cd, 0.8, 'opacity=".7"') + S(fem ? 'M12 54.6Q17 50.6 23 48.6' : 'M8.6 53.6Q14 49.6 22 47.4', ch, 0.9, 'opacity=".5"');
    let body;
    if (kind === 'lawyer') {
      const tie = pick2(['#8a2a24', '#2f4a7a', '#4a2f6a']), suit = pick2(['#2a2f3d', '#33302e', '#1f2a44']), sd = mixc(suit, '#000000', 0.4), sl = mixc(suit, '#ffffff', 0.16);
      body = P(sh, suit) + neck + P(`M${fem ? 26 : 25.4} 44.8L32 52L${fem ? 38 : 38.6} 44.8L42 48L36 64H28L22 48Z`, '#f2f2ef') + S('M25.6 45.4L29.4 51.6L32 50.4L34.6 51.6L38.4 45.4', '#c4c8d0', 0.7)
        + (fem ? S('M32 52V64', '#c4c8d0', 0.6) : P('M30.6 51.4H33.4L34 54L33.6 64H30.4L30 54Z', tie) + S('M30.2 54H33.8', mixc(tie, '#000000', 0.4), 0.7) + S('M30.6 58l3 -1.6M30.6 61.4l3 -1.6', mixc(tie, '#ffffff', 0.4), 0.5))
        + P('M22.6 47.2L18 52L22.6 54L20.6 56.4L28.6 64H30L24.6 51ZM41.4 47.2L46 52L41.4 54L43.4 56.4L35.4 64H34L39.4 51Z', sl, `stroke="${sd}" stroke-width=".7" stroke-linejoin="round"`) + P('M44.6 58.4l4 -.8v1.6l-3.6 .8z', '#f2f2ef');
    } else if (hoodie) {
      body = P(sh, C) + folds + neck + P('M17.6 51C17 42 24 41.6 26.4 43.4L32 50.6L37.6 43.4C40 41.6 47 42 46.4 51Q40 55.6 32 56Q24 55.6 17.6 51ZM26.6 44Q27.6 49.4 32 53Q36.4 49.4 37.4 44Q35.6 47 32 50.2Q28.4 47 26.6 44Z', C, `fill-rule="evenodd" stroke="${cd}" stroke-width=".8"`)
        + S('M20 50Q26 54 32 54.2Q38 54 44 50', cd, 0.7, 'opacity=".7"') + S('M28 54.6Q27.4 58 28 61.6M36 54.6Q36.6 58 36 60.4', '#efe9da', 1) + `<path d="M27.5 61.4h1.2v2h-1.2zM35.4 60.2h1.2v2h-1.2z" fill="#b9bec8"/>`;
    } else if (cut === 'collar') {
      body = P(sh, C) + folds + neck + P(`M25.2 45L32 53.4L28.4 57.4L20.4 48.6Q22.6 45.8 25.2 45ZM38.8 45L32 53.4L35.6 57.4L43.6 48.6Q41.4 45.8 38.8 45Z`, ch, `stroke="${cd}" stroke-width=".6" stroke-linejoin="round"`) + S('M32 53.6V64', cd, 0.7) + `<circle cx="33.4" cy="57.6" r=".7" fill="${cd}"/><circle cx="33.4" cy="62" r=".7" fill="${cd}"/>`;
    } else if (cut === 'jacket') {
      const tee = cloth === '#e8e2d0' ? '#3a4050' : '#ece8df';
      body = P(sh, C) + neck + P(fem ? 'M24.4 47Q32 57 39.6 47L42 49L38 64H26L22 49Z' : 'M24 46.4Q32 54.6 40 46.4L42.4 48.6L38.4 64H25.6L21.6 48.6Z', tee) + S(fem ? 'M24.6 47.2Q32 57 39.4 47.2' : 'M24.2 46.6Q32 54.6 39.8 46.6', mixc(tee, '#000000', 0.25), 0.8)
        + P('M22.6 46.4Q18 47.6 18.6 50L26 64H28.4Q24.6 55 22.6 46.4ZM41.4 46.4Q46 47.6 45.4 50L38 64H35.6Q39.4 55 41.4 46.4Z', ch, `stroke="${cd}" stroke-width=".7" stroke-linejoin="round"`) + folds;
    } else body = P(sh, C) + folds + neck.replace(/L32 56L/, `L32 ${fem ? 53 : 50.6}L`) + (fem ? P('M24.4 47Q32 59.6 39.6 47L41 47.6Q32 62.4 23 47.6Z', cd) : P('M23.8 46.4Q32 55.4 40.2 46.4L41.8 47.2Q32 58.2 22.2 47.2Z', cd));
    if (necklace) body += S('M26.8 47Q32 55.4 37.2 47', '#e8c45a', 0.7) + '<circle cx="32" cy="51.6" r="1" fill="#f2dc8a" stroke="#a8842a" stroke-width=".3"/>';
    if (kind === 'plug') body += S('M23.6 47Q32 61 40.4 47', '#a8842a', 2.2) + S('M23.6 46.8Q32 60.4 40.4 46.8', '#f2dc8a', 1.3, 'stroke-dasharray="1.5 .7"');
    const svg = `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="${id}b" cx=".35" cy=".25" r=".95"><stop offset="0" stop-color="hsl(${hu} 48% 66%)"/><stop offset=".6" stop-color="hsl(${(hu + 20) % 360} 42% 42%)"/><stop offset="1" stop-color="hsl(${(hu + 40) % 360} 45% 22%)"/></radialGradient>
      <radialGradient id="${id}s" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="${sk.deep}" stop-opacity=".4"/></radialGradient>
      <radialGradient id="${id}r"><stop offset="0" stop-color="#e0604a" stop-opacity=".7"/><stop offset="1" stop-color="#e0604a" stop-opacity="0"/></radialGradient><linearGradient id="${id}h" x1=".2" x2=".7" y1="0" y2="1"><stop offset="0" stop-color="${mixc(hair, hl, 0.6)}"/><stop offset=".45" stop-color="${hair}"/><stop offset="1" stop-color="${hd}"/></linearGradient><linearGradient id="${id}k" x1=".1" x2=".8" y1="0" y2="1"><stop offset="0" stop-color="${mixc(cloth, '#ffffff', 0.14)}"/><stop offset="1" stop-color="${mixc(cloth, '#000000', 0.32)}"/></linearGradient>
      <clipPath id="${id}c"><rect width="64" height="64"/></clipPath><clipPath id="${id}f"><path d="${head}"/></clipPath></defs><g clip-path="url(#${id}c)"><rect width="64" height="64" fill="url(#${id}b)"/>${back}${body}${face}${mid}${front}</g></svg>`;
    return (FACES[key] = svg);
  }
  // Avatars: a silhouette until you've saved them; a drawn portrait after. A ring in the buyer's tier color once you know it, a red dot if flagged.
  const SILHOUETTE = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="silb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#59647c"/><stop offset="1" stop-color="#2b3242"/></linearGradient><linearGradient id="silp" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#c3cbda"/><stop offset="1" stop-color="#8590a6"/></linearGradient></defs><rect width="64" height="64" fill="url(#silb)"/><path d="M6 64C7 52 14 49 25 46L26 41H38L39 46C50 49 57 52 58 64Z" fill="url(#silp)"/><path d="M26 40Q32 46 38 40V43Q32 49 25.6 43.6Z" fill="#2b3242" opacity=".45"/><path d="M20.5 25C20.5 15.5 25.6 11 32 11S43.5 15.5 43.5 25C43.5 34 38 41 32 41S20.5 34 20.5 25Z" fill="url(#silp)"/></svg>';
  const avatar = (c) => { const known = c.bought || c.met, ring = known ? ` ring-${c.tier || 'user'}` : '', flag = (c.flags && c.flags.length) || c.rumor ? '<i class="flagdot"></i>' : '';
    return c.saved ? `<span class="av face${ring}">${faceSvg(c.name, '', c.sex)}${flag}</span>` : `<span class="av unknown${ring}">${SILHOUETTE}${flag}</span>`; };
  const title = (c) => (c.saved ? `${c.name}${c.nick ? ` <em>“${c.nick}”</em>` : ''}` : c.phone);
  const prefs = (c) => (c.items || [G.itemOf(c)]).map((r) => G.amount(r, (c.usual || {})[r] || c.qty)).join(' or ');
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  // Typed amounts: a number box and one button. qin keeps what you typed between redraws.
  const qin = {};
  function qtyLabel(key, n) {
    const [kind, a, b] = key.split(':'), ok = Number.isFinite(n) && n > 0;
    if (kind === 'plug') { const c = ok && Number.isInteger(n) && n <= G.plugMaxFor(s, a) ? G.plugCost(s, a, n) : 0; return [c ? `Order<small>${money(c)}</small>` : 'Order', !!c && s.cash >= c]; }
    if (kind === 'buy') { const c = ok && Number.isInteger(n) ? s.prices[a] * n : 0; return [c ? `Buy<small>${money(c)}</small>` : 'Buy', !!c && s.cash >= c]; }
    if (kind === 'shift') { const k = s.workers.findIndex((w) => w.name === b), h = n; const c = ok && Number.isInteger(h) ? G.shiftCost(s, k, h) : 0; return [c ? `${s.workers[k] && s.workers[k].shift > 0 ? 'Add' : 'Book'} ${h} h<small>${money(c)}</small>` : 'Book', !!c && G.canBook(s, k, h)]; }
    if (kind === 'shiftall') { const c = ok && Number.isInteger(n) ? G.shiftAllCost(s, n) : 0; return [c ? `Book ${n} h<small>${money(c)}</small>` : 'Book', !!c && G.canBookAll(s, n)]; }
    if (kind === 'stashin') return ['Stash', G.canStash(s, qin.stashr, n)];
    if (['crush', 'pour', 'pressn', 'meas'].includes(kind)) return benchLabel(kind, a, benchN(key));
    if (kind === 'plugo') { // live price check before you text the order
      const r = qin.plugr, valid = ok && Number.isInteger(n) && n <= G.plugMaxFor(s, r), c = valid ? G.plugCost(s, r, n) : 0;
      const off = valid ? Math.round((1 - c / (G.plugUnit(s, r) * n)) * 100) : 0;
      return [valid ? `Send<small>${money(c)}${off > 0 ? ` · ${off}% off` : ''}${c > s.cash ? ' · short' : ''}</small>` : n > G.plugMaxFor(s, r) ? `Max ${G.plugMaxFor(s, r)}` : 'Send', valid];
    }
    if (kind === 'chemo') { const k = qin.chemr, valid = ok && Number.isInteger(n) && !!k && n <= G.chemLeft(s, k), c = valid ? G.chemUnit(s, k) * n : 0; return [valid ? `Send<small>${money(c)}${c > s.cash ? ' · short' : ''}</small>` : k && n > G.chemLeft(s, k) ? `Max ${G.chemLeft(s, k)}` : 'Send', valid && c <= s.cash]; }
    if (kind === 'offer') { const r = qin[`ofr:${b}`]; return ['Offer', ok && G.canOffer(s, s.clients.findIndex((c) => c.name === b), r, n)]; }
    return ['OK', ok];
  }
  function qtyRow(key, def, min, max, step, cls = '') {
    if (qin[key] === undefined || (key.startsWith('offer:') && qin['_d' + key] !== def)) { qin[key] = ''; qin['_d' + key] = def; } // starts empty (the usual amount is the hint)
    const n = +qin[key], [t, ok] = qtyLabel(key, n);
    return `<div class="qtyrow"><input class="qty" type="number" inputmode="${step < 1 ? 'decimal' : 'numeric'}" min="${min}" max="${max}" step="${step}" value="${qin[key]}" placeholder="${def}" data-q="${key}">${btn(`data-qgo="${key}"`, t, ok, cls)}</div>`;
  }
  const PLUG_CHAT = '@plug';
  const plugAvatar = () => `<span class="av plug face">${faceSvg(s.plug.name, 'plug', s.plug.sex)}</span>`;
  // Your plug: a text thread. Ask what they've got, ask about deals, or text an order (product + how many).
  // A text thread like a phone's: a day line when the day changes, the time on each bubble,
  // and back-to-back texts from the same side grouped (tighter corners).
  const tod = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  function dayName(t) {
    const d = new Date(t), now = new Date(s.now || Date.now()), day = (x) => Math.floor((x.getTime() - x.getTimezoneOffset() * 60000) / 864e5), n = day(now) - day(d);
    return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  // Typing dots: a text that comes in while the chat is open shows "..." for a moment first.
  const typer = { id: '', n: 0, until: 0 };
  function threadHtml(msgs, id) {
    let h = '<div class="thread">', lastDay = '';
    const list = msgs || [], now = performance.now();
    if (typer.id !== id) Object.assign(typer, { id, n: list.length, until: 0 });
    else if (list.length > typer.n) { if (!list[list.length - 1].me) typer.until = now + 1100; typer.n = list.length; }
    const hide = now < typer.until ? 1 : 0, shown = hide ? list.slice(0, -1) : list;
    shown.forEach((m, i, a) => {
      const dn = dayName(m.t); if (dn !== lastDay) { lastDay = dn; h += `<div class="day">${dn}</div>`; }
      const prev = a[i - 1], next = a[i + 1], same = (x) => x && !!x.me === !!m.me && dayName(x.t) === dn;
      h += `<div class="bub ${m.me ? 'me' : ''} ${same(prev) ? 'cont' : ''} ${same(next) ? 'more' : 'tail'}">${m.text}<i>${tod(m.t)}</i></div>`;
      if (m.me && i === a.length - 1 && !hide) h += '<div class="seen">Delivered</div>';
    });
    if (hide) h += '<div class="bub typing"><b></b><b></b><b></b></div>';
    return h + '</div>';
  }
  function plugView() {
    const P = s.plug; P.unread = false;
    let h = `<div class="chathead"><button class="back" data-chat="">‹</button>${plugAvatar()}<div class="main"><b>${P.name}${P.nick ? ` <em>“${P.nick}”</em>` : ''}</b><span class="sub">${P.phone} · <span class="tier">Plug</span> · <span class="mood m-${G.plugMood(s).toLowerCase()}">${G.plugMood(s)}</span></span></div></div>`;
    // Pinned card: who they are, how tight you are, and today's menu. Tap an item to put it in the order box.
    const goodsList = [...Object.keys(G.PLUG), ...Object.keys(G.SEEDS)].filter((r) => G.plugHas(s, r));
    if (!goodsList.includes(qin.plugr)) qin.plugr = goodsList[0];
    const have = (r) => (G.SEEDS[r] ? s.ing[r] : s.prod[r]) || 0, nm = (r) => (G.PLUG[r] || G.SEEDS[r]).name, tr = Math.round(G.plugTrust(s));
    const unitOf = (r) => (G.PLUG[r] ? G.PLUG[r].unit : G.SEEDS[r] && G.SEEDS[r].filler ? 'g' : 'seed');
    const menu = goodsList.map((r) => { const m = (s.market || {})[r]; return `<button class="pm ${qin.plugr === r ? 'on' : ''}" data-plugpick="${r}"><b>${art(r)}${nm(r)}</b><span>${money(G.plugCost(s, r, 1))}<small>/${unitOf(r)}</small>${m ? ` <em class="mk ${m.kind}">${m.kind === 'drought' ? '↑' : '↓'}</em>` : ''}</span><small>${G.STOCK[r] ? (G.stockLeft(s, r) > 0 ? `${G.stockLeft(s, r)} left this month` : '<b class="out">out till refill</b>') : `you have ${have(r)}`}</small></button>`; }).join('');
    const locked = Object.keys(G.PLUG).filter((r) => !G.plugHas(s, r)).map((r) => `${G.PLUG[r].name} at REP ${G.PLUG[r].rep}`);
    const card = `<div class="plugcard"><div class="pctier"><b>${G.supTier(s).name}</b><span>${G.supTier(s).min > 1 ? `${G.supTier(s).min}+ per order · ` : ''}refills in ${Math.max(1, Math.ceil((P.restockAt - s.now) / (24 * G.HOUR)))} days</span></div><div class="pcrow"><div class="pctrust"><span>Trust</span><div class="tbar"><i style="width:${tr}%"></i></div><b>${tr}</b></div><span class="mood m-${G.plugMood(s).toLowerCase()}">${G.plugMood(s)}</span></div>
      <div class="pmenu">${menu}</div>${locked.length ? `<span class="sub pclock">🔒 ${locked.join(' · ')}</span>` : ''}</div>`;
    h += fold('plug:card', "Today's menu", card, false, `<span>${goodsList.length} items · trust ${tr}</span>`);
    h += threadHtml(P.msgs, PLUG_CHAT);
    const acts = [];
    P.orders.forEach((o, k) => acts.push(`<span class="due">📦 ${G.goods(o.item, o.qty)} · <span data-live="plug:${k}"></span></span>`));
    if (P.intro) acts.push(`<div class="intro-offer"><span>🤝 Meet a ${G.TIERS[P.intro].name.toLowerCase()}: ~${G.TIERS[P.intro].stock}× stock, ${Math.round((1 - G.TIERS[P.intro].price) * 100)}% cheaper, ${G.TIERS[P.intro].min}+ per order. ${P.name.split(' ')[0]} is out of the picture after.</span><div class="btns">${btn('data-intro="1"', 'Put me on')}${btn('data-intro="0"', 'Not yet', true, 'ghost')}</div></div>`);
    if (P.front) acts.push(`<div class="btns">${btn('data-front="1"', `Take the front · owe ${money(P.front.cost)}`)}${btn('data-front="0"', 'Nah', true, 'ghost')}</div>`);
    if (P.debt) acts.push(`<span class="due ${P.debt.due <= 0 ? 'late' : ''}">💸 You owe ${money(P.debt.amount)} · ${P.cut ? "cut off till it's paid" : P.debt.due > 0 ? 'due in <span data-live="plugdebt"></span>' : 'late'}</span>`,
      btn('data-payplug="1"', s.cash >= P.debt.amount ? `Pay back ${money(P.debt.amount)}` : `Pay ${money(s.cash)} of it`, s.cash > 0));
    acts.push(`<div class="chips quick">${btn('data-plugask="menu"', 'What you got?', true, 'ghost sm')}${btn('data-plugask="deals"', 'Any deals?', true, 'ghost sm')}</div>`);
    acts.push(`<div class="qtyrow offer"><select data-q="plugr">${goodsList.map((r) => `<option value="${r}" ${qin.plugr === r ? 'selected' : ''}>${nm(r)} (${have(r)})</option>`).join('')}</select>${qtyRow('plugo', G.PLUG[qin.plugr] ? Math.max(10, G.supTier(s).min) : 10, 1, G.plugMaxFor(s, qin.plugr), 1)}</div>`);
    return h + `<div class="actions">${acts.join('')}</div>`;
  }
  function chatView(c, k) {
    if (G.unread(c)) c.readAt = s.now; // opening it reads it
    const r = G.itemOf(c), have = s.prod[r] || 0, q = r === 'weed' ? Math.round(Math.min(c.qty, have) * 10) / 10 : Math.min(c.qty, Math.floor(have));
    const rk = s.workers.findIndex((w) => w.task && w.task.kind === 'deliver' && G.stopsOf(w.task).includes(c.name));
    const trusted = (c.bought || 0) >= G.CREW.trustBuys, amt = (n) => (r === 'weed' ? G.grams(n) : n);
    let h = `<div class="chathead"><button class="back" data-chat="">‹</button>${avatar(c)}<div class="main"><b>${title(c)}</b><span class="sub">${c.saved ? c.phone + ' · ' : ''}<span class="tier t-${c.tier || 'user'}">${G.CLIENTS.tiers[c.tier || 'user'].name}</span> · ${G.districtName(s, c.d)}</span></div><button class="info ${infoOpen ? 'on' : ''}" data-info="1">i</button></div>`;
    // Profile: what you know about them.
    const got = Object.entries(c.got || {}).map(([x, n]) => G.amount(x, n)).join(', ') || 'nothing yet';
    const habit = (() => { const r = G.itemOf(c), cap = G.orderCap(c, r), u = (c.usual || {})[r] || c.qty; return !cap ? 'Steady' : u >= cap ? 'At their max' : `Growing, up to ${G.amount(r, cap)}`; })();
    const facts = [['Prefers', prefs(c)], ['Order size', habit], ...(c.met ? [['Vibe', G.VIBES[G.vibeOf(c)].name]] : []), ['Known since', when(c.since || s.now)], ['Orders', c.bought || 0], ['Spent', money(c.spent || 0)], ['Bought', got],
      ['Last deal', c.last ? ago(c.last) : 'never'], ['Ignored', `${c.missed || 0} of the last ${G.CLIENTS.maxMisses}`], ['Told no', `${c.turned || 0} time${c.turned === 1 ? '' : 's'}`], ['Referred', `${c.refs || 0} friend${c.refs === 1 ? '' : 's'}`]];
    if (c.vouch) facts.push(['Vouched by', (s.clients.find((x) => x.name === c.vouch) || { name: c.vouch }).saved ? c.vouch : 'a friend']);
    const flags = [...(c.flags || []).map((f) => `🚩 ${f}`), c.rumor ? `🚩 Street says ${G.pro(c).he} talks to cops` : ''].filter(Boolean);
    h += `<div class="profile">${c.met ? `<p class="who">${c.saved ? '' : `Says ${G.pro(c).his} name is `}<b>${c.name}</b>${c.nick ? `, goes by “${c.nick}”` : ''}</p>` : '<p class="who dim">You don\'t know who this is yet.</p>'}`
      + (infoOpen ? `<div class="facts">${facts.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>` : `<span class="sub">${prefs(c)} · ${c.bought || 0} order${c.bought === 1 ? '' : 's'} · ${money(c.spent || 0)} spent</span>`)
      + flags.map((f) => `<span class="flag">${f}</span>`).join('<br>') + '</div>';
    // The thread.
    h += threadHtml(c.msgs, c.name);
    // What you can do.
    const full = G.fullOnly(c), short = q < c.qty, acts = [];
    const mine = s.task && s.task.kind === 'deliver' && G.stopsOf(s.task).includes(c.name), trip = G.tripMs(c, s), rideIcon = G.ride(s).icon;
    if (rk >= 0) acts.push(`<span class="crew">${G.ride(s, s.workers[rk].name).icon} ${s.workers[rk].name} is on the way · <span data-live="wtask:${rk}"></span></span>`);
    else if (mine) acts.push(`<span class="crew">${rideIcon} You're on the way · <span data-live="tasktime"></span></span>`);
    else if (c.want > 0 && q > 0 && s.low) acts.push(btn('data-goto="phone"', 'Lying low · no deals', false));
    else if (c.want > 0 && q > 0) {
      const why = G.deliverBlock(s, k), how = trip ? `${rideIcon} ${Math.round(trip / 60000)} min` : '📦 ship';
      acts.push(full && short ? btn(`data-client="${k}"`, `Need ${amt(c.qty)} (have ${amt(q)})`, false)
        : btn(`data-client="${k}"`, why === 'Busy' ? `Busy · finish what you're doing` : `${trip ? 'Deliver' : 'Send'} ${short ? amt(q) : G.amount(r, c.qty)}<small>${money(G.orderPrice(s, c.d, q, r))} · ${how}</small>`, !why, 'big'));
      const run = trip && !why ? G.runStops(s, c.d, k) : [];
      if (run.length > 1) acts.push(btn(`data-run="${c.d}:${k}"`, `Run: ${run.length} stops<small>+${run.length - 1} waiting nearby · ${rideIcon} ${Math.round(G.runMs(s, c.d, run.length) / 60000)} min</small>`, true));
      const free = trip && !(full && short) ? G.freeRunners(s) : [];
      if (free.length === 1) acts.push(btn(`data-send="${free[0].name}|${k}"`, `Send ${free[0].name.split(' ')[0]}<small>keeps ${Math.round(G.runnerCut(s, free[0]) * 100)}% · ${G.ride(s, free[0].name).icon} ${Math.round(G.runMs(s, c.d, 1, free[0].name) / 60000)} min</small>`, true));
      else if (free.length > 1) acts.push(btn(`data-run="${c.d}:${k}:${free[0].name}"`, `Send a runner<small>${free.length} free · pick who and where</small>`, true));
    }
    if (c.want > 0 && rk < 0 && !mine) {
      // Don't have it? Say so, or offer something else you've got (once per request).
      acts.push(btn(`data-decline="${k}"`, "I'm out", true, 'ghost'));
      const alt = ['weed', ...Object.keys(G.PLUG)].filter((x) => G.canOffer(s, k, x));
      if (alt.length) {
        const pk = `ofr:${c.name}`; if (!alt.includes(qin[pk])) qin[pk] = alt[0];
        acts.push(`<div class="qtyrow offer"><select data-q="${pk}">${alt.map((x) => `<option value="${x}" ${qin[pk] === x ? 'selected' : ''}>${x === 'weed' ? 'Weed (g)' : G.PLUG[x].name}</option>`).join('')}</select>${qtyRow(`offer:${k}:${c.name}`, G.offerAmount(c, qin[pk]), qin[pk] === 'weed' ? 0.5 : 1, 1000, qin[pk] === 'weed' ? 0.5 : 1, 'ghost')}</div>`);
      }
      acts.push(`<span class="due">Waiting · <span data-live="client:${k}"></span> left</span>`);
    }
    if (c.met && !c.saved) acts.push(btn(`data-save="${k}"`, 'Save contact', true, 'ghost'));
    if (trusted && c.saved) acts.push(G.canHire(s, k) ? (hireSel === c.name ? `<div class="btns">${btn(`data-hire="${k}:grower"`, `Grower · ${money(G.CREW.roles.grower.wagePerHour)}/h`)}${btn(`data-hire="${k}:runner"`, `Runner · ${Math.round(G.CREW.roles.runner.cut * 100)}% cut`)}</div>` : btn(`data-hiresel="${c.name}"`, 'Hire', true, 'ghost')) : '<span class="dim">★ Trusted</span>');
    acts.push(btn(`data-cutoff="${k}"`, cutSel === c.name ? 'Sure? Block' : 'Block', true, cutSel === c.name ? 'danger' : 'ghost'));
    return h + `<div class="actions">${acts.join('')}</div>`;
  }
  const plugStock = () => Object.keys(G.PLUG).reduce((a, r) => a + (s.prod[r] || 0), 0);
  function baseHtml() {
    const B = G.base(s), next = G.BASES[(s.base || 0) + 1];
    let h = fold('home:base', 'Your base', `<div class="list"><div class="pad"><b>🏠 ${B.name}</b><span class="sub">${B.desc}</span>
      <div class="stats"><div><b>${s.pots.length}/${G.maxPots(s)}</b><span>pots</span></div><div><b>${s.workers.length}</b><span>crew</span></div>
      <div><b>${bmoney(G.powerPerDay(s) * 30 + G.waterPerDay(s) * 30)}</b><span>utilities/mo</span></div><div><b>${bmoney(s.owned ? G.propertyTax(s) : B.rentMonth)}</b><span>${s.owned ? 'property tax / mo' : 'rent / mo'}</span></div></div>
      <div class="rentline ${s.rent.owed ? 'late' : ''}">${s.rent.owed ? `⚠️ You owe <b>${money(s.rent.owed)}</b> in bills. Paid from the bank or cash as it comes in. ${s.rent.off ? '<b>Power and water are shut off</b> until it is.' : `${s.owned ? 'Power and water cut' : 'Evicted'} in <span data-live="evict"></span> if it isn't.`}`
        : `${(s.others || []).some((P) => P.rent.owed > 0) ? '⚠️ One of your other places owes bills (Maps).<br>' : ''}Bills are monthly (real clock). Next: <b>${money(s.owned ? G.propertyTax(s) : B.rentMonth)}</b> ${s.owned ? 'property tax' : 'rent'} + <b>${money(s.rent.power)}</b> power + <b>${money(s.rent.water || 0)}</b> water so far, due in <span data-live="rentdue"></span>`}</div></div></div>`, !!s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0), `<span>${G.city(s).name.split(',')[0]} · ${B.name}${(s.others || []).length ? ` · ${s.others.length + 1} places` : ''}${s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0) ? ' · ⚠️ bills owed' : ''}</span>`);
    return h;
  }
  // First-time checklist: what you start with and what to do.
  function introHtml() {
    let h = '';
    if ((!s.stats.earned || !s.stats.grown) && !s.introHidden) {
      const grew = s.pots.some((p) => p.state !== 'empty') || s.drying.length || s.stats.grown > 0;
      // A swipeable row of cards: where you start, then each step with how to do it and a button that takes you there.
      // The step you're on comes first; finished ones drop out (the dots show how far you are).
      const steps = [
        ['🪴', 'Buy a pot', 'Green Thumb Hydro on the map sells pots. Your shack fits 2.', s.pots.length > 0, 'maps:garden', 'Hydro'],
        ['✂️', 'Get a watering can and scissors', 'Also at the hydro store: one waters, the other harvests and trims.', s.tools.can && s.tools.scissors, 'maps:garden', 'Hydro'],
        ['⏱️', 'Buy a light timer', "Plants can't flower without one. Each covers 4 pots.", s.tools.timer > 0, 'maps:garden', 'Hydro'],
        ['🌱', 'Soil, then seeds from your plug', 'Soil at the hydro store; text your plug (pinned in Messages) for seeds.', (s.ing.soil > 0 && (s.ing.seeds > 0 || s.ing.pseeds > 0)) || grew, 'msgs:@plug', 'Plug'],
        ['💧', 'Fill a pot, plant and water it', 'In Grow: fill with soil, plant a seed, then keep it watered.', s.pots.some((p) => p.state === 'growing' && (p.water > 0 || p.growth > 0)) || s.drying.length || s.stats.grown > 0, 'grow', 'Grow'],
        ['🌿', 'Harvest, dry and trim', 'About a week of watered growth, a day drying, then trim it into weed you can sell.', s.stats.grown > 0, 'grow', 'Grow'],
        ['💬', 'Sell your starter 5 g', "Clients text you. Open a chat and deliver: that's your first sale.", s.stats.earned > 0, 'msgs', 'Messages'],
      ];
      const done = steps.filter((x) => x[3]).length, todo = steps.filter((x) => !x[3]);
      const welcome = done ? '' : `<div class="ob welcome"><span class="obi">📱</span><b>Welcome to your burner</b><span>You start with <b>${money(200)}</b>, a run-down shack with room for <b>2 pots</b>, <b>5 g of weed</b> to sell while your first plants grow, and no gear. Your plug sells you seeds, and Xanax to resell meanwhile; more as your REP grows.</span><small>Swipe for your first steps →</small></div>`;
      const cards = todo.map(([ic, title, how, , go, where], k) => `<div class="ob ${k === 0 ? 'now' : ''}"><span class="obi">${ic}</span><b>${title}</b><span>${how}</span>${btn(`data-goto="${go}"`, `Go to ${where}`, true, k === 0 ? 'sm' : 'ghost sm')}</div>`).join('');
      const dots = steps.map((x) => `<i class="${x[3] ? 'on' : ''}"></i>`).join('');
      h += fold('home:intro', 'Getting started', `<div class="obrow">${welcome}${cards}</div>`, true, `<span class="obdots">${dots}</span>${btn('data-dismiss="intro"', '✕', true, 'ghost sm')}`);
    }
    return h;
  }
  // Scanner: heat, what the police are doing, and lying low.
  const CASE_TXT = ['Quiet', 'Being watched', 'Under investigation', 'Raid coming'];
  function heatHtml(bare) {
    const lv = G.caseLevel(s), hot = s.heat > 50;
    const hv = Math.max(0, Math.min(100, s.heat)), ang = Math.PI * (1 - hv / 100), nx = 100 + 70 * Math.cos(ang), ny = 100 - 70 * Math.sin(ang);
    const RADIO = ['10-8 · all quiet', '10-6 · asking around', '10-15 · building a case', '10-33 · case is ready'];
    const ch = ['03', '07', '12', '19'][Math.min(3, lv)], mhz = ['460.250', '460.375', '460.500', '460.625'][Math.min(3, lv)];
    const gauge = bare ? `<div class="gauge scanner lv${Math.min(3, lv)}"><div class="scantop"><span class="ant"></span><span class="led"></span><span class="brand">PD SCANNER</span><span class="grill"></span></div>
      <svg viewBox="0 0 200 116"><defs><linearGradient id="hg" x1="0" x2="1"><stop offset="0" stop-color="#3ddc97"/><stop offset=".55" stop-color="#ffb84d"/><stop offset="1" stop-color="#ff5d6c"/></linearGradient></defs>
      <path d="M22 100 A78 78 0 0 1 178 100" class="gtrack"/><path d="M22 100 A78 78 0 0 1 178 100" class="gfill" stroke="url(#hg)" pathLength="100" stroke-dasharray="${hv.toFixed(1)} 100"/>
      ${Array.from({ length: 21 }, (_, k) => { const a = Math.PI * (1 - k / 20), big = k % 5 === 0, r1 = 64, r2 = big ? 56 : 60; return `<line x1="${(100 + r1 * Math.cos(a)).toFixed(1)}" y1="${(100 - r1 * Math.sin(a)).toFixed(1)}" x2="${(100 + r2 * Math.cos(a)).toFixed(1)}" y2="${(100 - r2 * Math.sin(a)).toFixed(1)}" class="gtick${big ? ' big' : ''}"/>`; }).join('')}${[0, 25, 50, 75, 100].map((v) => { const a = Math.PI * (1 - v / 100); return `<text x="${(100 + 45 * Math.cos(a)).toFixed(1)}" y="${(102.5 - 45 * Math.sin(a)).toFixed(1)}" class="glab">${v}</text>`; }).join('')}<text x="100" y="80" class="gzone">${hv > 70 ? 'HOT' : hv > 50 ? 'WATCHED' : hv > 25 ? 'NOTICED' : 'QUIET'}</text>
      <line x1="100" y1="100" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" class="needle"/><circle cx="100" cy="100" r="7" class="hub"/><circle cx="100" cy="100" r="2.4" class="hubdot"/></svg>
      <div class="gnum"><b>${Math.round(s.heat)}</b><span>heat</span></div>
      <div class="lcd"><div class="lrow"><span>CH ${ch}</span><span>${mhz} MHz</span><span class="sig">${'▮'.repeat(1 + Math.min(3, lv))}${'▯'.repeat(3 - Math.min(3, lv))}</span></div><div class="radio"><i></i>${RADIO[Math.min(3, lv)]}</div></div></div>` : '';
    const b = gauge + `<div class="list"><div class="pad">${bare ? '' : `<div class="bar thin heat"><i style="width:${Math.round(s.heat)}%"></i></div>`}
      <span class="sub">Heat ${Math.round(s.heat)}/100 · Police: <b>${CASE_TXT[lv]}</b>${hot ? ' (a case builds while heat is over 50)' : lv ? ' (going cold)' : ''}.<br>
      Busts only cost the deal and a fine. Raids hit your place when a case is complete; your secret stash is never found. Heat comes from busts, deaths, a big name (REP over 80) and big cash deposits; a Lawyer cools it faster.</span></div>
      ${item(s.low ? 'Lying low' : 'Lie low', s.low ? 'No deals at all (you or runners). Heat cools 3× faster. Clients still text; they\'ll wait or move on.' : 'Stop dealing for a while: heat cools 3× faster.', `<button class="chip ${s.low ? 'on' : ''}" data-low="1">${s.low ? '✓ On' : 'Off'}</button>`)}</div>`;
    if (bare) return b;
    return fold('home:heat', 'Heat & cops', b, lv >= 2, `<span>${Math.round(s.heat)} · ${CASE_TXT[lv]}${s.low ? ' · lying low' : ''}</span>`);
  }
  function bankRisk() {
    const n = Math.min(+qin.bankn || 0, s.cash), R = G.depositRisk(s, n), left = Math.max(0, G.BANK.ctr - R.day);
    const warn = [R.ctr ? 'files a cash report (heat)' : '', R.sar ? 'looks suspicious to the bank (heat)' : ''].filter(Boolean);
    return `Cash deposited today: ${money(R.day)}${left ? ` (${money(left)} more before the bank reports it)` : ' (reported)'}.${n > 0 && warn.length ? ` <span class="warn">This deposit ${warn.join(' and ')}.</span>` : ''} Many small deposits or a lot of cash in a month get flagged too.`;
  }
  // Bank: one account for every city. Bills, the lawyer, property and flights come out of it first.
  // A debit-card style balance card, then 14 days of cash deposits as bars (big days are what get reported).
  function bankCard() {
    const DAY = 24 * 3600000, days = Array.from({ length: 14 }, (_, i) => (s.bankLog || []).filter((d) => Math.floor((s.now - d.t) / DAY) === 13 - i).reduce((a, d) => a + d.amt, 0));
    const max = Math.max(10000, ...days), last4 = String(1000 + (hue(s.plug ? s.plug.name : 'x') * 37) % 9000).slice(-4);
    const bars = days.map((v, i) => `<i class="${v >= 10000 ? 'hot' : ''}" style="height:${Math.max(3, Math.round(v / max * 100))}%" title="${money(v)}"></i>`).join('');
    const wave = Array.from({ length: 9 }, (_, k) => `<path d="M-10 ${40 + k * 9}C40 ${10 + k * 9} 80 ${80 + k * 9} 130 ${40 + k * 9}S230 ${10 + k * 9} 280 ${50 + k * 9}" />`).join('');
    const chip = '<svg class="chipic" viewBox="0 0 34 26" aria-hidden="true"><defs><linearGradient id="chg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#f3dc8f"/><stop offset=".5" stop-color="#c9a44a"/><stop offset="1" stop-color="#9c7a2a"/></linearGradient></defs><rect x=".5" y=".5" width="33" height="25" rx="5" fill="url(#chg)" stroke="rgba(0,0,0,.25)"/><path d="M0 9h11M0 17h11M23 9h11M23 17h11M11 5h12v16H11zM17 0v5M17 21v5" fill="none" stroke="rgba(80,56,10,.55)" stroke-width=".9"/></svg>';
    const nfc = '<svg class="nfc" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 5.5q3 4.5 0 9M9.5 3.5q4.4 6.5 0 13M13 1.8q5.8 8.2 0 16.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    const mark = '<svg class="cmark" viewBox="0 0 40 24" aria-hidden="true"><path d="M2 16Q10 2 20 12T38 8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/><path d="M2 21Q10 9 20 17T38 13" fill="none" stroke="#ffb84d" stroke-width="2" stroke-linecap="round" opacity=".85"/></svg>';
    return `<div class="bankcard"><svg class="guil" viewBox="0 0 270 170" preserveAspectRatio="none" aria-hidden="true">${wave}</svg><div class="bc1"><span>Riverside Credit Union</span>${nfc}</div><div class="bcmid">${chip}<div class="bc2"><small>Balance</small><b>${money(s.bank || 0)}</b></div></div><div class="bc3"><span>•••• •••• •••• ${last4}</span><span class="bcx"><small>VALID THRU</small> 08/29</span>${mark}</div></div>
      <div class="depchart"><div class="dch"><span>Cash deposits · 14 days</span><span>$10k line = reported</span></div><div class="bars">${bars}<em style="bottom:${Math.round(10000 / max * 100)}%"></em></div></div>`;
  }
  function bankHtml(bare) {
    if (qin.bankn === undefined) qin.bankn = '';
    const b = (bare ? bankCard() : '') + `<div class="list"><div class="pad"><span class="sub">Reach it from any city. Bills, your lawyer, property and flights are paid from the bank first, then cash on hand. Cash, product and supplies stay in the city you leave them in.</span>
      <div class="qtyrow offer"><input class="qty" style="min-width:7.5em" type="number" inputmode="decimal" min="1" step="1" value="${qin.bankn}" placeholder="Amount" data-q="bankn">${btn('data-bank="in"', 'Deposit', s.cash > 0, 'ghost')}${btn('data-bank="out"', 'Withdraw', (s.bank || 0) > 0, 'ghost')}</div><span class="sub" id="bankrisk">${bankRisk()}</span></div></div>`;
    if (bare) return b;
    return fold('home:bank', 'Bank', b, false, `<span>${money(s.bank || 0)}</span>`);
  }
  // Stash › Secret stash: a hiding spot measured in liters.
  function stashHtml() {
    const cap = G.stashCap(s), used = G.stashUsed(s), st = s.stash || {};
    const nm = (r) => (r === 'cash' ? 'Cash' : r === 'weed' ? 'Weed' : G.PLUG[r].name), amt = (r, n) => (r === 'cash' ? money(n) : G.amount(r, n));
    const list = ['cash', 'weed', ...Object.keys(G.PLUG)].filter((r) => st[r] > 0 || (r === 'cash' ? s.cash : s.prod[r]) > 0);
    if (!list.includes(qin.stashr)) qin.stashr = list[0] || 'cash';
    const r = qin.stashr, inside = Object.keys(st).filter((k) => st[k] > 0);
    let b = `<div class="list"><div class="pad"><div class="bar thin"><i style="width:${Math.min(100, used / cap * 100)}%"></i></div>
      <span class="sub">${used.toFixed(2)} of ${cap} L. Safe from busts and raids; can't be sold or spent until you take it out (bills use the bank, then cash on hand).<br>100 g weed ≈ 2 L · 1,000 pills ≈ 0.5 L · $10k ≈ 0.55 L</span></div>`;
    b += inside.map((k) => item(`${nm(k)} <em>${amt(k, st[k])}</em>`, `${G.stashL(k, st[k]).toFixed(2)} L`, '')).join('');
    if (list.length) b += `<div class="pad"><div class="qtyrow offer stashrow"><select data-q="stashr">${list.map((k) => `<option value="${k}" ${k === r ? 'selected' : ''}>${nm(k)}</option>`).join('')}</select>${qtyRow('stashin', r === 'cash' ? 100 : 10, r === 'weed' ? 0.1 : 1, 1e7, r === 'weed' ? 0.1 : 1)}${btn('data-stashtake="1"', 'Take', !!st[r], 'ghost')}</div></div>`;
    return fold('home:stash', 'Secret stash', b + '</div>', false, `<span>${used.toFixed(1)}/${cap} L${st.cash ? ' · ' + money(st.cash) : ''}</span>`);
  }
  // The flight bag as typed: { cash, r, n }, and what it risks.
  const bag = () => ({ cash: Math.max(0, +qin.bagcash || 0), r: qin.bagr || 'weed', n: Math.max(0, +qin.bagn || 0) });
  function bagRisk() {
    const B = bag(), sz = G.seizeChance(B.cash), f = G.findChance(B.r, B.n), out = [];
    if (B.cash > 0) out.push(sz ? `<span class="warn">${Math.round(sz * 100)}% chance the cash gets seized</span>` : 'Cash: safe');
    if (B.n > 0) out.push(B.n > G.carryCap(B.r) ? `<span class="warn">Too much to pack (max ${G.amount(B.r, G.carryCap(B.r))})</span>` : `<span class="warn">${Math.round(f * 100)}% chance security finds it</span>`);
    return out.join(' · ') || 'Nothing packed: you fly with empty pockets.';
  }
  // Maps: the places you rent (each its own pots, gear and stash; go between them) and listings to rent more.
  // Maps › Your places: the places you rent or own (each its own pots, gear and stash; go between them).
  function placesView() {
    const others = s.others || [], multiCity = G.allPlaces(s).some((P) => (P.city || 'columbus') !== s.cityId) || Object.keys(G.CITIES).some((c) => c !== s.cityId && G.cityOpen(s, c));
    let h = label('Your places', `<span>${others.length + 1}</span>`) + '<div class="list">';
    G.allPlaces(s).sort((a, b) => a.placeId - b.placeId).forEach((P) => {
      const here = P.placeId === s.placeId, info = here ? { max: G.maxPots(s), rent: G.base(s).rentMonth } : G.withPlace(s, others.find((o) => o.placeId === P.placeId), () => ({ max: G.maxPots(s), rent: G.base(s).rentMonth }));
      const ready = P.pots.filter((p) => G.plantStage(p) === 'ready').length, grow = P.pots.filter((p) => p.state === 'growing').length;
      const crew = s.workers.filter((w) => (w.at || s.placeId) === P.placeId).length, why = G.goBlock(s, P.placeId);
      const bits = [`${P.pots.length}/${info.max} pots`, grow ? `${grow} growing${ready ? ` (${ready} ready)` : ''}` : '', P.drying.length ? `${P.drying.length} drying` : '', crew ? `${crew} crew` : '', P.owned ? `<b>Owned</b> · tax ${money(G.propertyTax(P))}/mo` : `rent ${money(info.rent)}/mo`].filter(Boolean).join(' · ');
      const warn = P.rent.off ? `<br><span class="warn">⚠️ Power and water shut off: owes ${money(P.rent.owed)}</span>` : P.rent.owed ? `<br><span class="warn">⚠️ owes ${money(P.rent.owed)} in bills</span>` : '';
      const bw = G.buyPlaceBlock(s, P.placeId), key = 'own' + P.placeId;
      const buy = P.owned || bw === 'Pay what you owe first' ? '' : btn(`data-buyplace="${P.placeId}"`, buySel === key ? `Sure? ${bmoney(G.placePrice(P))}` : `Buy ${bmoney(G.placePrice(P))}`, !bw, buySel === key ? 'danger sm' : 'ghost sm');
      const far = (P.city || 'columbus') !== s.cityId, tw = far ? G.travelBlock(s, P.placeId, bag()) : '';
      const go = here ? '<span class="ok">Here</span>' : far ? btn(`data-travel="${P.placeId}"`, tw && tw !== 'Need ' + money(G.ticket(s.cityId, P.city)) ? tw : `✈️ ${hm(G.travelMs(s.cityId, P.city))} · ${money(G.ticket(s.cityId, P.city))}`, !tw, 'ghost') : btn(`data-goplace="${P.placeId}"`, why || 'Go', !why, 'ghost');
      h += item(`${here ? '📍 ' : ''}${G.placeName(P)}`, (multiCity ? `${G.CITIES[P.city || 'columbus'].name} · ` : '') + bits + warn, buy ? `<div class="btns col">${go}${buy}</div>` : go).replace('<div class="main">', bldArt(P.base || 0, (P.prop && P.prop.lid) || 'p' + P.placeId) + '<div class="main">');
    });
    h += '</div>';
    return h;
  }
  // Maps › Airport: the flight bag and the cities.
  function airportView() {
    let h = '';
    if (G.allPlaces(s).some((P) => (P.city || 'columbus') !== s.cityId)) { // what you take on the plane (everything else stays here)
      const can = ['weed', ...Object.keys(G.PLUG)].filter((r) => s.prod[r] > 0);
      if (!can.includes(qin.bagr)) qin.bagr = can[0] || 'weed';
      if (qin.bagcash === undefined) qin.bagcash = ''; if (qin.bagn === undefined) qin.bagn = '';
      const nm = (r) => (r === 'weed' ? 'Weed' : G.PLUG[r].name), B = bag();
      let b = `<div class="list"><div class="pad"><span class="sub">Cash, product and supplies you don't pack stay here. Up to ${money(G.CARRY.safeCash)} cash is safe; more can get seized at the airport. You can pack up to ${G.CARRY.cap.weed} g of weed or ${G.CARRY.cap.unit} pills, but security may find it (a bust).</span>
        <div class="qtyrow offer"><span class="dim">Cash</span><input class="qty" type="number" inputmode="decimal" min="0" step="100" value="${qin.bagcash}" placeholder="0" data-q="bagcash"></div>`;
      if (can.length) b += `<div class="qtyrow offer"><select data-q="bagr">${can.map((k) => `<option value="${k}" ${k === qin.bagr ? 'selected' : ''}>${nm(k)} (${G.amount(k, s.prod[k])})</option>`).join('')}</select><input class="qty" type="number" inputmode="decimal" min="0" step="${qin.bagr === 'weed' ? 0.1 : 1}" value="${qin.bagn}" placeholder="0" data-q="bagn"></div>`;
      b += `<span class="sub" id="bagrisk">${bagRisk()}</span></div></div>`;
      const far = G.allPlaces(s).filter((P) => (P.city || 'columbus') !== s.cityId);
      h += label('Flights', `<span>to your places</span>`) + '<div class="list">' + far.map((P) => { const tw = G.travelBlock(s, P.placeId, bag()), fare = G.ticket(s.cityId, P.city);
        return item(`${G.placeName(P)} <em>${G.CITIES[P.city].name}</em>`, 'one way; what you pack goes with you', btn(`data-travel="${P.placeId}"`, tw && tw !== 'Need ' + money(fare) ? tw : `✈️ ${hm(G.travelMs(s.cityId, P.city))} · ${money(fare)}`, !tw, 'sm')); }).join('') + '</div>';
      h += fold('home:bag', 'Flight bag', b, true, `<span>${[B.cash > 0 ? money(B.cash) : '', B.n > 0 ? G.amount(B.r, B.n) : ''].filter(Boolean).join(' · ') || 'empty'}</span>`);
    }
    { // Cities: what each one is like, and when it opens up
      const lvl = (x) => (x < 0.95 ? 'low' : x <= 1.05 ? 'avg' : x <= 1.5 ? 'high' : 'very high');
      let b = '<div class="list">';
      for (const id in G.CITIES) {
        const C = G.CITIES[id], n = G.allPlaces(s).filter((P) => (P.city || 'columbus') === id).length, ok = G.cityOpen(s, id);
        const st = id !== s.cityId && s.cities && s.cities[id] && s.cities[id].prod ? G.cityStock(s, id) : null, left = st ? [st.cash > 0 ? money(st.cash) : '', st.weed > 0 ? G.grams(st.weed) : '', st.units > 0 ? `${st.units} pills/tabs` : ''].filter(Boolean).join(' · ') : '';
        b += item(`${id === s.cityId ? '📍 ' : ''}${C.name}`, `Rent ${lvl(C.rent)} · weed ${lvl(C.weed)} · pills ${lvl(C.pills)} · police ${lvl(C.risk)}${id !== s.cityId ? ` · ✈️ ${hm(G.travelMs(s.cityId, id))}` : ''}${left ? `<br>Left there: ${left}` : ''}`,
          id === s.cityId ? '<span class="ok">Here</span>' : n ? `<span class="dim">${n} place${n > 1 ? 's' : ''}</span>` : ok ? '<span class="dim">Open</span>' : `<span class="dim">REP ${C.rep}</span>`, ok ? '' : 'locked');
      }
      b += `<p class="empty">To expand, rent or buy a building in another city (Listings app), then fly over. Each city has its own clients, plug and police; while you're away its clients don't hear from you.</p></div>`;
      h += fold('home:cities', 'Cities', b, false, `<span>${G.city(s).name}</span>`);
    }
    return h;
  }
  // The Listings app: buildings to rent or buy (the only place listings show up).
  // A listing photo (120×90), seeded by the building's id so each one keeps its look: sky (day, dusk or
  // overcast) with clouds or sun, a far skyline, the street and sidewalk, then the building with its own
  // details. type: 0 shack, 1 apartment, 2 house, 3 warehouse, 4 farmhouse.
  function bldArt(type, id) {
    let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const gid = 'sk' + String(id).replace(/\W/g, '_');
    const R = () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296), pick = (a) => a[Math.floor(R() * a.length)];
    const skyK = Math.floor(R() * 3), sky = [['#6fa8e0', '#d6e8f7'], ['#f08a5d', '#f7d3a6'], ['#7d8fa8', '#c9d2de']][skyK];
    const win = '#ffe6a0', glass = '#9fc3e6', glassD = '#6f93b8', rural = type === 4;
    const tree = (x, y, r) => `<rect x="${x - 1}" y="${y}" width="2.2" height="${r + 4}" fill="#5c4127"/><circle cx="${x}" cy="${y}" r="${r}" fill="#3f8a4a"/><circle cx="${x - r * 0.45}" cy="${y + r * 0.3}" r="${r * 0.7}" fill="#357a40"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.55}" fill="#4f9c58"/>`;
    const winF = (x, y, w, hh, lit) => `<rect x="${x - 0.6}" y="${y - 0.6}" width="${w + 1.2}" height="${hh + 1.2}" fill="#e9e4da"/><rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${lit ? win : glass}"/><path d="M${x} ${y}l${w} ${hh * 0.6}" stroke="rgba(255,255,255,.35)" stroke-width=".6"/><path d="M${x + w / 2} ${y}v${hh}" stroke="#e9e4da" stroke-width=".5"/><rect x="${x - 1}" y="${y + hh + 0.6}" width="${w + 2}" height="1" fill="#cfc8ba"/>`;
    let d = `<rect width="120" height="90" fill="url(#${gid})"/>`;
    d += skyK === 1 ? '<circle cx="96" cy="22" r="9" fill="#ffd98a" opacity=".9"/>' : skyK === 0 ? '<g fill="#fff" opacity=".85"><ellipse cx="24" cy="16" rx="10" ry="3.4"/><ellipse cx="31" cy="13.5" rx="7" ry="3.4"/><ellipse cx="88" cy="22" rx="12" ry="3.2"/><ellipse cx="94" cy="19.5" rx="6" ry="3"/></g>' : '<g fill="#e6ebf2" opacity=".7"><ellipse cx="30" cy="14" rx="26" ry="5"/><ellipse cx="90" cy="18" rx="30" ry="6"/></g>';
    if (!rural) { let x = 0; d += '<g fill="#8fa0b8" opacity=".55">'; while (x < 120) { const w = 6 + R() * 9, hh = 10 + R() * 22; d += `<rect x="${x.toFixed(1)}" y="${(62 - hh).toFixed(1)}" width="${w.toFixed(1)}" height="${hh.toFixed(1)}"/>`; x += w + 1; } d += '</g>'; }
    else d += '<path d="M0 58Q30 48 60 54T120 52V62H0z" fill="#8fae6a"/><path d="M0 60Q40 54 80 58T120 57V64H0z" fill="#7d9c58"/>';
    // ground: lawn or lot, sidewalk, curb, street with a lane line
    d += `<rect y="62" width="120" height="10" fill="${rural ? '#9bb35a' : type === 3 ? '#9aa0a8' : '#6a8f4e'}"/><rect y="72" width="120" height="5" fill="#c9cbd0"/><path d="M0 72h120" stroke="#e6e8ec" stroke-width=".8"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `<path d="M${k * 16 + 4} 72v5" stroke="#b4b7bd" stroke-width=".5"/>`).join('')}
      <rect y="77" width="120" height="13" fill="#3d424c"/><path d="M0 83.5h120" stroke="#e8d27a" stroke-width=".9" stroke-dasharray="7 5"/>`;
    if (type === 1) { // apartment block: brick, framed windows, AC units, fire escape, awning over the door
      const c = pick(['#a4553f', '#8d5a46', '#b5785a', '#7d8794']), x0 = 26, w = 68, top = 14;
      d += `<rect x="${x0}" y="${top}" width="${w}" height="${62 - top}" fill="${c}"/>`;
      for (let y = top + 2; y < 62; y += 2.4) d += `<path d="M${x0} ${y}h${w}" stroke="rgba(0,0,0,.08)" stroke-width=".5"/>`;
      d += `<rect x="${x0 - 2}" y="${top - 3}" width="${w + 4}" height="3.4" fill="#4a4f5a"/><rect x="${x0 - 2}" y="${top - 3}" width="${w + 4}" height="1" fill="#626876"/>`;
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { const x = x0 + 4 + k * 10.6, y = top + 4 + r * 10.5; d += winF(x, y, 5.6, 6.4, R() < 0.3); if (R() < 0.2) d += `<rect x="${x + 0.6}" y="${y + 6.6}" width="4.4" height="2.4" fill="#d6d9de" stroke="#9aa1ad" stroke-width=".4"/>`; }
      d += `<g stroke="#2a2e36" stroke-width=".7" fill="none">${[0, 1, 2].map((r) => `<path d="M${x0 + w - 14} ${top + 12 + r * 10.5}h12v3.4h-12z"/><path d="M${x0 + w - 13} ${top + 15.4 + r * 10.5}l10 7"/>`).join('')}</g>`;
      d += `<rect x="${x0 + w / 2 - 6}" y="52" width="12" height="10" fill="#2b2f38"/><rect x="${x0 + w / 2 - 5}" y="53" width="10" height="9" fill="#3b2a1e"/><rect x="${x0 + w / 2 - 4.2}" y="54" width="3.6" height="7" fill="${glassD}"/><path d="M${x0 + w / 2 - 9} 52l3-3.4h12l3 3.4z" fill="${pick(['#2f6fd0', '#2e7d4f', '#8a2a24'])}"/>`;
      d += `<rect x="${x0 + w / 2 - 8}" y="62" width="16" height="2" fill="#b4b7bd"/>` + tree(12, 56, 6) + tree(108, 58, 5);
    } else if (type === 2) { // house: siding, gabled roof with shingles, chimney, porch and steps, shutters, fence, mailbox, driveway
      const c = pick(['#efe9da', '#b9cde0', '#e3cf86', '#a9bfa0', '#d8ad94']), roof = pick(['#5a4038', '#3d4350', '#6b3b33']), door = pick(['#7a2f2f', '#2f4a7a', '#2e5a3a']);
      d += `<rect x="76" y="24" width="6" height="14" fill="#8a4f3d"/><rect x="75" y="22.5" width="8" height="2" fill="#5a3a30"/>`;
      d += `<path d="M20 40L54 17L88 40z" fill="${roof}"/>${[0, 1, 2, 3, 4].map((k) => { const y = 37 - k * 4.2, hw = (34 * (y - 17)) / 23 - 0.6; return `<path d="M${(54 - hw).toFixed(1)} ${y}H${(54 + hw).toFixed(1)}" stroke="rgba(0,0,0,.18)" stroke-width=".6"/>`; }).join('')}<path d="M18 40.5h72" stroke="#d0d3d8" stroke-width="1.4"/>`;
      d += `<rect x="24" y="40" width="60" height="22" fill="${c}"/>${[0, 1, 2, 3, 4, 5, 6].map((k) => `<path d="M24 ${43 + k * 3}h60" stroke="rgba(0,0,0,.07)" stroke-width=".6"/>`).join('')}`;
      d += `<path d="M44 62V48h20v14" fill="rgba(0,0,0,.08)"/><path d="M42 47.5h24" stroke="#e8e8e8" stroke-width="1.4"/><path d="M43 48v14M65 48v14" stroke="#f2f2f2" stroke-width="1.2"/>`;
      d += `<rect x="50.5" y="50" width="7" height="12" fill="${door}"/><circle cx="56.2" cy="56" r=".6" fill="#e8c45a"/><rect x="51.5" y="51" width="5" height="3" fill="${glassD}"/>`;
      for (const x of [28, 70]) d += `<rect x="${x - 2.6}" y="45" width="2.2" height="9" fill="${door}"/><rect x="${x + 9.4}" y="45" width="2.2" height="9" fill="${door}"/>` + winF(x, 45, 9, 9, R() < 0.4);
      d += `<rect x="46" y="62" width="16" height="1.6" fill="#b4b7bd"/><rect x="47.5" y="63.6" width="13" height="1.4" fill="#a4a7ad"/><path d="M50 65l-2 7M58 65l2 7" stroke="#c9cbd0" stroke-width="1"/>`;
      d += `<rect x="86" y="62" width="14" height="10" fill="#8f939b"/>`;
      d += `<g stroke="#f2f2f2" stroke-width=".9">${Array.from({ length: 8 }, (_, k) => `<path d="M${4 + k * 2.6} 65v6"/>`).join('')}<path d="M3 67h20"/></g><rect x="104" y="63" width="1.2" height="8" fill="#4a4f5a"/><rect x="102" y="61" width="5" height="3" rx="1" fill="#2f6fd0"/>` + tree(112, 54, 7);
    } else if (type === 3) { // warehouse: corrugated walls, loading docks with roll-up doors, sign, lights, fence, pallets
      const c = pick(['#8e98a6', '#a7a18f', '#6f7c8c']);
      d += `<rect x="6" y="28" width="108" height="34" fill="${c}"/><path d="M4 29L60 20L116 29z" fill="#596270"/>`;
      for (let x = 7; x < 114; x += 2.6) d += `<path d="M${x} 29v33" stroke="rgba(0,0,0,.13)" stroke-width=".7"/>`;
      d += `<rect x="14" y="31" width="34" height="6" fill="#1d2230"/><text x="31" y="35.6" font-size="3.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#e8c45a">UNIT ${1 + Math.floor(R() * 40)}</text>`;
      d += [56, 76, 96].map((x) => `<rect x="${x - 1}" y="37" width="16" height="25" fill="#3a4050"/><rect x="${x}" y="38" width="14" height="${R() < 0.3 ? 14 : 24}" fill="#c9cdd4"/>${[0, 1, 2, 3, 4, 5, 6].map((k) => `<path d="M${x} ${40 + k * 3}h14" stroke="#9aa1ad" stroke-width=".6"/>`).join('')}<rect x="${x - 2}" y="60" width="18" height="2" fill="#2a2e36"/><circle cx="${x + 7}" cy="35" r="1.2" fill="#ffe6a0"/>`).join('');
      d += `<rect x="16" y="44" width="10" height="18" fill="#3a4050"/><rect x="17" y="45" width="8" height="17" fill="#6b7385"/>` + winF(30, 44, 14, 6, false);
      d += `<g stroke="#9aa1ad" stroke-width=".4" opacity=".85">${Array.from({ length: 30 }, (_, k) => `<path d="M${k * 4} 64l4 6M${k * 4 + 4} 64l-4 6"/>`).join('')}</g><path d="M0 64h120M0 70h120" stroke="#7d848f" stroke-width=".7"/>`;
      d += `<g fill="#b98d5a"><rect x="8" y="66" width="10" height="1.4"/><rect x="8" y="68.4" width="10" height="1.4"/></g><path d="M9 66v4M13 66v4M17 66v4" stroke="#8a6a46" stroke-width=".8"/>`;
    } else if (type === 4) { // farmhouse with a red gambrel barn, silo, fields and a fence
      d += `<rect y="62" width="120" height="10" fill="#a3b860"/>` + [0, 1, 2].map((k) => `<path d="M0 ${64 + k * 3} Q60 ${61 + k * 3} 120 ${64 + k * 3}" stroke="#8ea24e" stroke-width="1" fill="none"/>`).join('');
      d += `<path d="M8 44L24 31L40 44z" fill="#5a4038"/><rect x="11" y="43" width="26" height="19" fill="#efe9da"/>${[0, 1, 2, 3, 4].map((k) => `<path d="M11 ${46 + k * 3.4}h26" stroke="rgba(0,0,0,.07)" stroke-width=".6"/>`).join('')}<rect x="21" y="50" width="6" height="12" fill="#3b2a1e"/>` + winF(13.5, 47, 5, 5, false) + winF(30, 47, 5, 5, R() < 0.5) + `<path d="M9 50h30" stroke="#d6cfbe" stroke-width="1.2"/>`;
      d += `<rect x="95" y="24" width="12" height="38" fill="#b9c0cc"/><path d="M95 24q6-7 12 0" fill="#8a93a6"/>${[0, 1, 2, 3, 4].map((k) => `<path d="M95 ${30 + k * 6.6}h12" stroke="#9aa1ad" stroke-width=".6"/>`).join('')}`;
      d += `<path d="M50 40L55 28L66 23L77 28L82 40z" fill="#7a2a24"/><rect x="50" y="39" width="32" height="23" fill="#a33a2f"/>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<path d="M${51.6 + k * 3.2} 39v23" stroke="rgba(0,0,0,.12)" stroke-width=".6"/>`).join('')}`;
      d += `<rect x="59" y="45" width="14" height="17" fill="#efe9da"/><rect x="60.2" y="46.2" width="11.6" height="15.8" fill="#a33a2f"/><path d="M60.2 46.2L71.8 62M71.8 46.2L60.2 62" stroke="#efe9da" stroke-width="1.1"/><rect x="63" y="30" width="6" height="5" fill="#efe9da"/>`;
      d += `<g stroke="#e8e2d0" stroke-width="1">${Array.from({ length: 10 }, (_, k) => `<path d="M${3 + k * 12} 64v7"/>`).join('')}<path d="M0 66h120M0 69h120"/></g>`;
    } else { // shack: rusty sheet metal on cinder blocks, a patched roof, a crooked door, weeds
      d += `<path d="M28 42L58 33L90 41L89 44L29 46z" fill="#6b6f78"/><path d="M40 39l10-3 1 3-10 3z" fill="#8a5a3a"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `<path d="M${33 + k * 7} 41.5l2 -1" stroke="rgba(0,0,0,.2)"/>`).join('')}`;
      d += `<rect x="32" y="44" width="54" height="16" fill="#8a6a4a"/>${Array.from({ length: 13 }, (_, k) => `<path d="M${33 + k * 4.2} 44v16" stroke="rgba(0,0,0,.22)" stroke-width=".8"/>`).join('')}<g fill="#a3572f" opacity=".55"><ellipse cx="40" cy="52" rx="3" ry="2"/><ellipse cx="72" cy="48" rx="4" ry="2.4"/><ellipse cx="80" cy="56" rx="2.4" ry="1.6"/></g>`;
      d += `<path d="M52 47l9 .6v12.4h-9z" fill="#5a4030"/><circle cx="59.6" cy="54" r=".6" fill="#c9cbd0"/>` + winF(66, 48, 8, 6, false) + `<path d="M66 48l8 6" stroke="#6b6f78" stroke-width=".8"/>`;
      d += [36, 50, 66, 80].map((x) => `<rect x="${x}" y="60" width="5" height="3" fill="#9aa0a8"/><rect x="${x + 1}" y="60.8" width="1.2" height="1.4" fill="#6b7385"/>`).join('') + `<g stroke="#5f8a3a" stroke-width=".8">${[30, 33, 88, 91, 44].map((x) => `<path d="M${x} 63l-1 -4M${x} 63l1 -3.6M${x} 63v-4.4"/>`).join('')}</g>` + tree(10, 52, 7);
    }
    return `<span class="bart"><svg viewBox="0 0 120 90" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>${d}</svg></span>`;
  }
  function realtorView() {
    let h = '';
    G.refreshListings(s);
    const open = Object.keys(G.CITIES).filter((c) => G.cityOpen(s, c));
    if (!open.includes(qin.bcity)) qin.bcity = s.cityId;
    if (open.length > 1) h += `<div class="pad"><div class="qtyrow offer"><select data-q="bcity">${open.map((c) => `<option value="${c}" ${c === qin.bcity ? 'selected' : ''}>${G.CITIES[c].name}${c === s.cityId ? ' (here)' : ''}</option>`).join('')}</select></div></div>`;
    const list = s.listings.map((L, k) => [L, k]).filter(([L]) => L.city === qin.bcity);
    h += label('On the market', `<span>${list.length} building${list.length === 1 ? '' : 's'}</span>`) + '<div class="list">';
    if (!list.length) h += empty('You have every building here. Give one up and it goes back on the market.');
    list.forEach(([L, k]) => {
      const T = G.BASES[L.type], why = G.moveBlock(s, k), bw = G.buyBlock(s, k), price = L.price || T.price, key = 'L' + k;
      const extra = [T.lab ? 'lab space' : '', T.tools ? '' : 'fits all equipment'].filter(Boolean).join(' · ');
      const rent = btn(`data-move="${k}"`, why && why !== 'Need ' + money(L.cost) ? why : `Rent ${bmoney(L.cost)}`, !why, 'sm');
      const buy = btn(`data-buylist="${k}"`, buySel === key ? `Sure? ${bmoney(price)}` : `Buy ${bmoney(price)}`, !bw, buySel === key ? 'danger sm' : 'ghost sm');
      h += item(L.name, `${L.pots} pots · crew ${L.crew}${extra ? ' · ' + extra : ''}<br>Rent ${bmoney(L.rentMonth)}/mo · or buy (tax ${bmoney(price * G.TAX_YEAR / 12)}/mo)<div class="rowctl">${rent}${buy}</div>`, '').replace('<div class="main">', bldArt(L.type, L.id) + '<div class="main">');
    });
    h += '</div><p class="empty">Renting pays move-in up front (the first month is included). A new place is added to the ones you have; buying swaps rent for property tax (1.5% of the price a year).</p>';
    return h;
  }


  // ---- Stash: what you've got, what it's worth on the street, what you're selling ----
  const gradeKey = (q) => ({ 'Top shelf': 'top', Good: 'good', Mids: 'mids', Schwag: 'bad' })[G.grade(q)];
  const mtag = (r) => { const m = (s.market || {})[r]; return m ? ` <em class="mk ${m.kind}">${m.kind === 'drought' ? 'Drought ↑' : 'Flood ↓'}</em>` : ''; };
  // Street price: the average across districts you can sell in.
  const street = (r) => { const ds = Object.keys(G.DISTRICTS).filter((d) => G.districtOpen(s, d)); return ds.reduce((a, d) => a + G.productPrice(s, r, d), 0) / ds.length; };
  const sellBtn = (r) => `<button class="chip ${G.selling(s, r) ? 'on' : ''}" data-selling="${r}">${G.selling(s, r) ? '✓ Selling' : 'Not selling'}</button>`;
  // Small drawn product art (no image files).
  // Product and supply art: drawn SVGs (64×64) with shading, highlights and texture. art(key) wraps one.
  // Keys: products (weed, xanax, adderall, mdma, lsd), seeds/pseeds, lab powder ('pow:xanax'), fillers, soil,
  // lab reagents (made-up names, generic containers: jug, wash bottle, jar, tin, vial) and finishing supplies.
  const SH = '<ellipse cx="32" cy="57" rx="19" ry="3.2" fill="rgba(0,0,0,.28)"/>'; // ground shadow
  const svg64 = (body) => `<svg viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
  // A round tablet seen at an angle: rim, face with light, score line, imprint.
  function tablet(cx, cy, r, face, rim, mark, id, score = true) {
    const ry = r * 0.62;
    return `<defs><radialGradient id="${id}" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="${face}"/><stop offset="1" stop-color="${rim}"/></radialGradient></defs>
      <ellipse cx="${cx}" cy="${cy + 3}" rx="${r}" ry="${ry}" fill="${rim}"/><rect x="${cx - r}" y="${cy}" width="${2 * r}" height="3" fill="${rim}"/>
      <ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${ry}" fill="url(#${id})"/><ellipse cx="${cx}" cy="${cy}" rx="${r - 1}" ry="${ry - 0.8}" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".7"/>
      ${score ? `<path d="M${cx - r + 3} ${cy}h${2 * r - 6}" stroke="rgba(0,0,0,.25)" stroke-width="1"/><path d="M${cx - r + 3} ${cy + 0.9}h${2 * r - 6}" stroke="rgba(255,255,255,.3)" stroke-width=".6"/>` : ''}
      ${mark ? `<text x="${cx}" y="${cy - 2}" font-size="${r * 0.42}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="rgba(0,0,0,.28)">${mark}</text>` : ''}`;
  }
  // A capsule: two halves, one clear with powder showing.
  const capsule = (x, y, rot, a, id) => `<g transform="translate(${x} ${y}) rotate(${rot})"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient></defs>
    <path d="M0 -6h10v12H0a6 6 0 0 1 0-12z" fill="${a}"/><path d="M10 -6h8a6 6 0 0 1 0 12h-8z" fill="rgba(235,240,248,.55)" stroke="rgba(255,255,255,.6)" stroke-width=".6"/><path d="M11 -3.5h7a3.5 3.5 0 0 1 0 7h-7z" fill="#f3ead8"/>
    <rect x="-6" y="-6" width="30" height="12" rx="6" fill="url(#${id})"/><path d="M10 -6v12" stroke="rgba(0,0,0,.2)" stroke-width=".8"/></g>`;
  // A container label band.
  const tag = (x, y, w, h, bg, txt, fg = '#1d2230') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${bg}"/><text x="${x + w / 2}" y="${y + h / 2 + 2}" font-size="${Math.min(5.5, h * 0.55, (w - 2) / (String(txt).length * 0.68)).toFixed(2)}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="${fg}">${txt}</text>`;
  const glassHi = (x, y, h) => `<path d="M${x} ${y}v${h}" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-linecap="round"/>`;
  const ART = {
    weed: svg64(`<defs><radialGradient id="aw1" cx=".4" cy=".3" r=".75"><stop offset="0" stop-color="#c6e27a"/><stop offset=".55" stop-color="#78ad3f"/><stop offset="1" stop-color="#3b6a22"/></radialGradient></defs>${SH}
      <path d="M19 42 8 35l6-1-7-7 8 2-2-8 8 10zM45 42l11-7-6-1 7-7-8 2 2-8-8 10z" fill="#2f6b2a"/><path d="M19 42 10 33M45 42l9-9" stroke="#3f8a37" stroke-width=".8"/>
      <g fill="url(#aw1)"><ellipse cx="32" cy="39" rx="13" ry="15"/><circle cx="24.5" cy="31" r="8"/><circle cx="39.5" cy="31" r="8"/><circle cx="32" cy="21" r="8.5"/><circle cx="26.5" cy="46" r="7"/><circle cx="37.5" cy="46" r="7"/><circle cx="32" cy="12.5" r="5.5"/></g>
      <g fill="none" stroke="#365f1f" stroke-width=".8" opacity=".55"><path d="M19 31q5-4 11 0M34 31q5-4 11 0M26 21q6-4 12 0M21 46q5-3 10 0M33 46q5-3 10 0M27 38q5-3 10 0M28 13q4-3 8 0"/></g>
      <path d="M26 24c-3-3-3-6-1-8M38 26c3-2 5-1 6 1M23 40c-3 0-5 2-5 4" fill="none" stroke="#4e8a2c" stroke-width="1.6" stroke-linecap="round"/>
      <g fill="none" stroke="#e8893a" stroke-width="1.1" stroke-linecap="round"><path d="M24 27q-2-3 0-5M41 25q2-3 0-5M31 15q-1-3 1-5M36 37q3-1 4 1M22 38q-3 0-4 2M30 31q0-3 2-4M42 43q2 1 2 3M27 50q-2 1-2 3M35 19q2-2 4-1M28 33q-2-2-1-4"/></g>
      <g fill="#fff" opacity=".8"><circle cx="28" cy="25" r=".8"/><circle cx="35" cy="28" r=".7"/><circle cx="31" cy="35" r=".9"/><circle cx="38" cy="38" r=".7"/><circle cx="25" cy="43" r=".7"/><circle cx="33" cy="45" r=".8"/><circle cx="30" cy="18" r=".7"/><circle cx="41" cy="33" r=".6"/><circle cx="22" cy="33" r=".6"/><circle cx="36" cy="50" r=".6"/></g>
      <path d="M32 53v5" stroke="#6b8f3a" stroke-width="2.4" stroke-linecap="round"/>`),
    xanax: svg64(`<defs><linearGradient id="ax1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dde2ea"/></linearGradient></defs>${SH}
      ${[[-16, 22], [7, 38]].map(([rot, y]) => `<g transform="rotate(${rot} 32 ${y})"><rect x="7" y="${y - 4}" width="50" height="13" rx="5.5" fill="#b9c0cc"/><rect x="7" y="${y - 7}" width="50" height="12.5" rx="5.5" fill="url(#ax1)" stroke="#c4cad4" stroke-width=".6"/>
        ${[19.5, 32, 44.5].map((x) => `<path d="M${x} ${y - 6.5}v11.5" stroke="#aab2bf" stroke-width="1.2"/><path d="M${x + 0.9} ${y - 6.5}v11.5" stroke="#fff" stroke-width=".6"/>`).join('')}
        <text x="13.2" y="${y + 1}" font-size="3.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#b6bdc8">XA</text><text x="25.7" y="${y + 1}" font-size="3.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#b6bdc8">NA</text><text x="38.2" y="${y + 1}" font-size="3.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#b6bdc8">X</text><text x="50.7" y="${y + 1}" font-size="3.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#b6bdc8">2</text>
        <path d="M11 ${y - 5.5}h42" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".9"/></g>`).join('')}`),
    adderall: svg64(`${SH}${tablet(23, 30, 13, '#ff9d45', '#b85d12', 'dp', 'aa1')}${tablet(40, 41, 13, '#ffa14c', '#b85d12', '30', 'aa2')}`),
    mdma: svg64(`${SH}${tablet(27, 33, 15, '#ff86cc', '#b23d81', '', 'am1', false)}<path d="M27 25l2.4 4.9 5.4.6-4 3.6 1.1 5.3-4.9-2.7-4.9 2.7 1.1-5.3-4-3.6 5.4-.6z" fill="rgba(120,20,80,.28)" transform="translate(0 -1) scale(1 .7) translate(0 13)"/>${capsule(36, 48, -22, '#7b5cff', 'am2')}`),
    lsd: svg64(`<defs><radialGradient id="al1" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#ffe17a"/><stop offset=".45" stop-color="#ff8a3d"/><stop offset=".8" stop-color="#c3368a"/><stop offset="1" stop-color="#4a2a8a"/></radialGradient></defs>${SH}
      <clipPath id="alc"><rect x="9" y="9" width="46" height="46"/></clipPath><g transform="rotate(-8 32 32)"><path d="M9 9h46v46H22l-13-0z" fill="#f4ead0"/><rect x="9" y="9" width="46" height="46" fill="url(#al1)" opacity=".9"/>
        <g fill="none" stroke="#fff3c0" stroke-width="1.2" opacity=".8" clip-path="url(#alc)">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<path d="M32 32L${(32 + Math.cos(a) * 30).toFixed(1)} ${(32 + Math.sin(a) * 30).toFixed(1)}"/>`; }).join('')}</g>
        <circle cx="32" cy="32" r="7" fill="#ffe680"/><circle cx="32" cy="32" r="3" fill="#3a1d6e"/>
        <path d="M20.5 9v46M32 9v46M43.5 9v46M9 20.5h46M9 32h46M9 43.5h46" stroke="rgba(255,255,255,.75)" stroke-width=".7" stroke-dasharray="1.2 1.2"/>
        <path d="M43.5 43.5h11.5v11.5H43.5z" fill="#1b1f2a" opacity=".85"/><path d="M43.5 43.5v11.5M43.5 43.5h11.5" stroke="#f4ead0" stroke-width=".8" stroke-dasharray="1 1.5"/></g>`),
    cocaine: svg64(`<defs><linearGradient id="ack" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e9cd8e"/><stop offset="1" stop-color="#b08a45"/></linearGradient></defs>${SH}
      <g transform="rotate(-12 26 32)"><rect x="6" y="20" width="36" height="24" rx="3" fill="url(#ack)"/><path d="M6 27h36M6 37h36M15 20v24M30 20v24" stroke="rgba(120,85,30,.35)" stroke-width="1.6"/><path d="M24 26.5l1.8 3.6 4 .5-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.5z" fill="#8a2a24" opacity=".75"/><path d="M8 22h32" stroke="rgba(255,255,255,.45)" stroke-width="1.2"/></g>
      <path d="M32 26h20l1.5 28H30.5z" fill="rgba(220,232,245,.3)" stroke="rgba(255,255,255,.75)" stroke-width="1"/><path d="M32 29.5h20" stroke="#e04a4a" stroke-width="1.4"/><path d="M31 54l1-10q5-4 10-2t11-1l1 13z" fill="#fbfbfd"/><path d="M33 46q5-3 10-1t9-1" stroke="rgba(0,0,0,.08)" fill="none"/><g fill="#fff"><circle cx="38" cy="48" r=".7"/><circle cx="46" cy="50" r=".6"/></g>${glassHi(35, 32, 18)}`),
    meth: svg64(`${SH}<path d="M16 14h32l1.5 40H14.5z" fill="rgba(220,232,245,.3)" stroke="rgba(255,255,255,.75)" stroke-width="1"/><path d="M16 17.5h32" stroke="#e04a4a" stroke-width="1.4"/>${[[22,46,7,-10],[31,43,8,15],[40,47,7,30],[26,38,6,40],[36,37,6,-25],[44,40,5,10],[21,51,5,60],[33,51,6,-40],[42,52,5,20]].map(([x, y, r, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M0 ${-r}L${r * 0.55} ${-r * 0.2}L${r * 0.4} ${r * 0.8}L${-r * 0.45} ${r * 0.6}L${-r * 0.6} ${-r * 0.3}Z" fill="#cfeaf5" stroke="#8fc4da" stroke-width=".6"/><path d="M0 ${-r}L${r * 0.1} ${r * 0.3}L${-r * 0.45} ${r * 0.6}" fill="rgba(255,255,255,.55)"/></g>`).join('')}${glassHi(20, 20, 30)}`),
    seeds: svg64(`<defs><radialGradient id="as1" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#c9a679"/><stop offset=".6" stop-color="#7d5a36"/><stop offset="1" stop-color="#4a3220"/></radialGradient></defs>${SH}
      ${[[22, 34, -25], [38, 30, 20], [31, 44, 80]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="7" ry="10" fill="url(#as1)"/><path d="M0 -10v20" stroke="#3a2614" stroke-width=".8"/><path d="M-4 -5q2 2 0 4M3 -2q-2 2 0 4M-3 3q2 2 0 4M4 -7q-1 2 0 3" stroke="#3a2614" stroke-width=".7" fill="none" opacity=".7"/><ellipse cx="-2.5" cy="-4" rx="1.6" ry="3" fill="#fff" opacity=".45"/></g>`).join('')}`),
    pseeds: svg64(`<defs><radialGradient id="ap1" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#f3d98a"/><stop offset=".6" stop-color="#a7802f"/><stop offset="1" stop-color="#5e4416"/></radialGradient></defs>${SH}
      ${[[24, 34, -25], [40, 32, 22]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="7.5" ry="11" fill="url(#ap1)"/><path d="M0 -11v22" stroke="#4a3410" stroke-width=".8"/><path d="M-4 -5q2 2 0 4M3 -2q-2 2 0 4M-3 3q2 2 0 4" stroke="#4a3410" stroke-width=".7" fill="none" opacity=".7"/><ellipse cx="-2.5" cy="-4" rx="1.8" ry="3.4" fill="#fff" opacity=".5"/></g>`).join('')}
      <path d="M47 14l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5z" fill="#ffe27a"/>`),
    soil: svg64(`${SH}<path d="M14 16q18-6 36 0l3 38q-21 5-42 0z" fill="#6b4a2e"/><path d="M14 16q18-6 36 0l-1 6q-17-5-34 0z" fill="#56391f"/><path d="M20 30h24v14H20z" fill="#e9dfc7" rx="2"/><path d="M32 33c4 2 5 6 0 9-5-3-4-7 0-9z" fill="#4caf50"/><path d="M32 42v-7" stroke="#2e7d32" stroke-width="1"/><path d="M17 20q2 16 0 32" stroke="rgba(255,255,255,.12)" stroke-width="2"/>`),
  };
  // Lab powder in a zip baggie (tinted by drug).
  const POW_COL = { xanax: '#f4f6fa', adderall: '#ffd9ae', mdma: '#efe1c8', lsd: '#efe6ff', meth: '#dff1f8', cocaine: '#fbfbfd' };
  function powArt(r) {
    const c = POW_COL[r] || '#f2f2f2';
    return svg64(`${SH}<path d="M14 14h36l2 40H12z" fill="rgba(220,232,245,.35)" stroke="rgba(255,255,255,.7)" stroke-width="1"/><path d="M14 14h36v4H14z" fill="rgba(255,255,255,.35)"/><path d="M14 18h36" stroke="#e04a4a" stroke-width="1.6"/>
      <path d="M13 54l2-16q8-6 17-3t18-1l2 20z" fill="${c}"/><path d="M15 42q8-5 17-2t18-1" stroke="rgba(0,0,0,.08)" stroke-width="1.2" fill="none"/>${glassHi(18, 22, 26)}`);
  }
  // Fillers: a tub with a scoop, colored by what it is.
  const FILL_COL = { bulk: ['#e8e2d4', 'Pressadine'], binder: ['#cfe3f7', 'Calvexa'], coat: ['#f7d6ea', 'Quellex'], booster: ['#ffcf6e', 'Sorvane'], pbase: ['#d9f2df', 'Velorin'] };
  function tubArt(k) {
    const [c, n] = FILL_COL[k];
    return svg64(`${SH}<path d="M13 24h38l-3 30H16z" fill="#f2f4f8"/><path d="M13 24h38l-.6 6H13.6z" fill="#dfe3ea"/><ellipse cx="32" cy="24" rx="19" ry="5" fill="${c}"/><ellipse cx="32" cy="24" rx="19" ry="5" fill="none" stroke="#c9ced8" stroke-width="1"/>
      <path d="M38 22l10-12" stroke="#9aa3b5" stroke-width="2" stroke-linecap="round"/><ellipse cx="36" cy="23" rx="4" ry="2" fill="#c9ced8"/>${tag(17, 36, 30, 10, c, n.toUpperCase())}<path d="M17 28l2 24" stroke="rgba(255,255,255,.7)" stroke-width="2"/>`);
  }
  // Lab reagents and supplies: generic containers, invented names.
  const LAB_ART = {
    solv: () => svg64(`${SH}<path d="M18 18h20l2-6h8l1 6h3v36H15V22z" fill="#eef2f6"/><path d="M40 12h8v6h-8z" fill="#2f6fd0"/><path d="M15 22c0-3 2-4 3-4h7v8H15z" fill="#d4dbe4"/><path d="M19 22h8v-4" stroke="#c4ccd7" stroke-width="2" fill="none"/>
      <path d="M15 30h37v24H15z" fill="rgba(120,170,230,.18)"/>${tag(19, 34, 28, 11, '#2f6fd0', 'DRAVEX', '#fff')}${glassHi(19, 24, 26)}`),
    wash: () => svg64(`${SH}<path d="M22 22h20v32H22z" rx="3" fill="#f6f8fb"/><path d="M22 36h20v18H22z" fill="rgba(120,200,190,.35)"/><path d="M26 16h12v6H26z" fill="#e05a4a"/><path d="M32 16V8l12-3" stroke="#e8edf3" stroke-width="2.4" fill="none" stroke-linecap="round"/>${tag(24, 27, 16, 8, '#18a999', 'KELMOR', '#fff')}${glassHi(25, 24, 28)}`),
    cat: () => svg64(`${SH}<path d="M18 22h28v32H18z" fill="#8a4a12"/><path d="M18 22h28v32H18z" fill="url(#acj)"/><defs><linearGradient id="acj" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".3" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
      <path d="M20 12h24v10H20z" fill="#1d2230"/><path d="M20 15h24M20 18h24" stroke="#3a4050" stroke-width=".8"/>${tag(21, 32, 22, 12, '#f3e6c8', 'TIROCENE')}<path d="M23 25v26" stroke="rgba(255,255,255,.35)" stroke-width="2"/>`),
    tin: (band, name) => svg64(`${SH}<defs><linearGradient id="at${name}" x1="0" x2="1"><stop offset="0" stop-color="#7d8696"/><stop offset=".35" stop-color="#e6e9ef"/><stop offset=".6" stop-color="#b9c0cc"/><stop offset="1" stop-color="#6b7385"/></linearGradient></defs>
      <path d="M16 18h32v34a16 4 0 0 1-32 0z" fill="url(#at${name})"/><ellipse cx="32" cy="18" rx="16" ry="4" fill="#cfd5de"/><ellipse cx="32" cy="18" rx="12" ry="2.8" fill="#9aa3b5"/>
      <path d="M16 30h32v12H16z" fill="${band}"/><path d="M32 31.5l4.5 4.5-4.5 4.5-4.5-4.5z" fill="#ffb02e" stroke="#1d2230" stroke-width=".7"/><text x="22" y="38.6" font-size="4.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#fff">${name}</text><text x="43" y="38.6" font-size="4.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#fff">${name}</text>`),
    vial: () => svg64(`${SH}<path d="M24 16h16v36a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4z" fill="rgba(220,232,245,.35)" stroke="rgba(255,255,255,.75)" stroke-width="1"/><path d="M25 34h14v18a3 3 0 0 1-3 3h-8a3 3 0 0 1-3-3z" fill="#9b7bff" opacity=".85"/>
      <path d="M23 9h18v8H23z" fill="#b9c0cc"/><path d="M23 12h18" stroke="#8a93a6" stroke-width="1"/>${tag(26, 22, 12, 8, '#f3f0ff', 'C-L')}${glassHi(27, 20, 32)}`),
    brick: () => svg64(`${SH}<defs><linearGradient id="abr" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#7d8a6b"/><stop offset="1" stop-color="#4f5a42"/></linearGradient></defs>
      <path d="M10 26l22-9 22 9v20l-22 9-22-9z" fill="url(#abr)"/><path d="M10 26l22 9 22-9M32 35v20" stroke="rgba(0,0,0,.3)" stroke-width="1" fill="none"/><path d="M10 26l22-9 22 9-22 9z" fill="rgba(255,255,255,.12)"/>
      <path d="M21 21.5l22 9M21 39.5v-9" stroke="#d9c27a" stroke-width="3" opacity=".85"/>${tag(36, 38, 15, 7, '#f3e6c8', 'ANDEVA')}<path d="M14 30l14 6" stroke="rgba(255,255,255,.35)" stroke-width="1.4"/>`),
    paper: () => svg64(`${SH}${[0, 1, 2].map((i) => `<rect x="${12 + i * 2}" y="${30 - i * 7}" width="38" height="24" fill="${i === 2 ? '#fbf6e8' : '#eee5cf'}" stroke="#d8cdb0" stroke-width=".6" transform="rotate(${-8 + i * 4} 32 40)"/>`).join('')}
      <path d="M22 18v24M30 17v24M38 16v24M16 26h36M16 34h36" stroke="#d1c39d" stroke-width=".6" stroke-dasharray="1 1.4" transform="rotate(0 32 40)"/>`),
    caps: () => svg64(`${SH}<path d="M12 30h40v24H12z" fill="#e9edf3"/><path d="M12 30h40l-4-8H16z" fill="#f6f8fb"/>${tag(16, 40, 32, 9, '#7b5cff', '100 CAPS', '#fff')}${capsule(20, 22, -18, '#ff7a59', 'ac1')}${capsule(30, 26, 12, '#7b5cff', 'ac2')}`),
  };
  const PRE = { prex: ['#2f6fd0', 'P-B'], prea: ['#d0632f', 'P-A'], prem: ['#b2368a', 'L-M'], prmt: ['#2e8a6a', 'F-T'] };
  function artSvg(r) {
    if (ART[r]) return ART[r];
    if (String(r).startsWith('pow:')) return powArt(r.slice(4));
    if (FILL_COL[r]) return tubArt(r);
    if (PRE[r]) return LAB_ART.tin(...PRE[r]);
    if (r === 'prel') return LAB_ART.vial();
    if (r === 'prec') return LAB_ART.brick();
    if (LAB_ART[r]) return LAB_ART[r]();
    return '';
  }
  const ARTC = {};
  const art = (r) => { const h = ARTC[r] || (ARTC[r] = artSvg(r)); return h ? `<span class="art">${h}</span>` : ''; };
  function stockView() {
    const worth = (r) => (s.prod[r] || 0) * street(r);
    const shown = ['weed', ...Object.keys(G.PLUG).filter((r) => G.plugHas(s, r) || s.prod[r] > 0)];
    const total = shown.reduce((a, r) => a + worth(r), 0);
    let h = `<div class="stashtotal"><span>Worth on the street</span><b>~${money(total)}</b></div><div class="tiles">`;
    const tile = (r, name, qty, sub, extra = '') => `<div class="tile ${G.selling(s, r) ? 'on' : ''} ${(s.prod[r] || 0) > 0 ? '' : 'none'}">${art(r)}<div class="tn"><b>${name}</b><em>${qty}</em></div><div class="tv">~${money(worth(r))}</div><div class="ts">${sub}${extra}</div>${sellBtn(r)}</div>`;
    const q = s.purity.weed;
    h += tile('weed', `Weed${mtag('weed')}`, G.grams(s.prod.weed), `~${money(street('weed'))}/g · <em class="gr g-${gradeKey(q)}">${G.grade(q)}</em> ${Math.round(q * 100)}%`);
    const locked = [];
    for (const r in G.PLUG) {
      if (!G.plugHas(s, r) && !(s.prod[r] > 0)) { locked.push(r); continue; }
      const P = G.PLUG[r];
      const br = (s.brand || {})[r], lk = (s.look || {})[r];
      const pressed = br && s.prod[r] > 0 ? `<br>${pillChip(br)} ${Math.round(s.purity[r] * 100)}% · look ${Math.round((lk == null ? G.PILL_LOOK : lk) * 100)}%${s.tools.testkit ? ` · ${G.riskWord(s.taint[r] || 0)}` : ''}` : '';
      h += tile(r, `${P.name}${mtag(r)}`, `${Math.floor(s.prod[r] || 0)}`, `<span class="nw">~${money(street(r))} a ${P.unit}</span> · <span class="nw">plug ${money(G.plugUnit(s, r))}</span>`, pressed);
    }
    h += '</div>';
    const stock = h;
    h = fold('stock:drugs', 'Drugs', stock, true, '<span>clients only ask for what you\'re selling</span>');
    let sd = '<div class="list">';
    for (const r in G.SEEDS) {
      const S = G.SEEDS[r];
      if (S.filler) continue;
      sd += G.plugHas(s, r) || s.ing[r] ? item(`${art(r)}${S.name} <em>${s.ing[r] || 0}</em>`, `${S.desc} Plug ${money(G.plugUnit(s, r))} each.`, '')
        : item(`🔒 ${S.name}`, `${S.desc} Your plug gets them at REP ${S.rep} (you: ${Math.round(s.rep)}).`, '', 'locked');
    }
    h += fold('stock:seeds', 'Seeds', sd + '</div>', true, `<span>${(s.ing.seeds || 0) + (s.ing.pseeds || 0)} on hand</span> ` + btn('data-goto="msgs:@plug"', 'Text plug', true, 'ghost sm'));
    if (locked.length) h += fold('stock:locked', 'Not yet', '<div class="list">'
      + locked.sort((a, b) => G.PLUG[a].rep - G.PLUG[b].rep).map((r) => item(`🔒 ${G.PLUG[r].name}`, `${G.PLUG[r].desc} Unlocks at REP ${G.PLUG[r].rep} (you: ${Math.round(s.rep)}).`, '', 'locked')).join('') + '</div>',
      false, `<span>next: ${G.PLUG[locked.sort((a, b) => G.PLUG[a].rep - G.PLUG[b].rep)[0]].name} at REP ${G.PLUG[locked[0]].rep}</span>`);
    return h;
  }

  // ---- Grow › Press: crush plug pills and press your own, with fillers and your own look ----
  const PILL_COLORS = { white: '#eceff3', blue: '#5b8def', pink: '#f28cb8', green: '#58c98a', yellow: '#f2d45c', orange: '#f29a4a', purple: '#a77cf0' };
  function pillChip(d) {
    if (!d) return '';
    const sym = !d.stamp || d.stamp === 'plain' ? '' : d.stamp === 'copy' ? '≡' : (G.PRESS.stamps[d.stamp] || '').split(' ')[0];
    return `<span class="pill p-${d.shape || 'round'}" style="--pc:${PILL_COLORS[d.color] || PILL_COLORS.white}">${sym}</span>`;
  }
  const pc100 = (x) => Math.round(x * 100) + '%';
  const prLook = () => ({ stamp: qin['pr:stamp'] || 'plain', color: qin['pr:color'] || 'white', shape: qin['pr:shape'] || 'round' });
  // Bench amounts: an empty box means "all of it" for crushing, pressing and measuring; pouring needs a weight.
  const benchDef = { crush: (r) => Math.min(500, Math.floor(s.prod[r] || 0)), pour: () => 0, pressn: () => Math.min(G.PRESS.max, G.pillsIn(s.bowl)), meas: (id) => { const rec = (s.recipes || []).find((x) => x.id === +id); return rec ? Math.min(100, Math.floor(G.powG(s, rec.r) * 10) / 10) : 0; } };
  function benchN(key) { const [kind, a] = key.split(':'), v = qin[key]; return v === '' || v == null ? benchDef[kind](a) : +v; }
  function benchLabel(kind, a, n) {
    if (kind === 'crush') { const why = G.crushBlock(s, a, n); return [why && why !== 'Busy' ? why : `Crush ${n}<small>→ ${G.grams(n * G.PILL_G)}</small>`, !why]; }
    if (kind === 'pour') { const why = G.pourBlock(s, a, n); return [!n || why === 'Busy' ? 'Pour' : why || `Pour<small>→ ${Math.floor((G.bowlG(s.bowl) + n) / G.PILL_G + 1e-6)} pills</small>`, !why]; }
    if (kind === 'meas') { const rec = (s.recipes || []).find((x) => x.id === +a), why = rec ? G.measureBlock(s, rec, n) : 'Gone'; return [why && why !== 'Busy' ? why : `Measure<small>→ ${Math.floor(Object.values(G.recipeParts(rec, n)).reduce((x, y) => x + y, 0) / G.PILL_G + 1e-6)} pills</small>`, !why]; }
    const why = G.pressBlock(s, { n }), named = (qin['pr:name'] || '').trim();
    return [why && why !== 'Busy' ? why : `${named ? 'Press & save' : 'Press'} ${n}<small>${secs(G.ACTIONS.press.ms + n * G.PRESS.msPerPill)}</small>`, !why];
  }
  // A drawn pill: shape, dye, logo pressed in, with a bit of light and shadow so it reads as a tablet.
  function pillSvg(d, k = 0) {
    const c = PILL_COLORS[d.color] || PILL_COLORS.white, sh = d.shape || 'round', id = 'pg' + k;
    const sym = !d.stamp || d.stamp === 'plain' ? '' : d.stamp === 'copy' ? '≡' : (G.PRESS.stamps[d.stamp] || '').split(' ')[0];
    const body = sh === 'bar' ? '<rect x="4" y="20" width="56" height="24" rx="8"/>' : sh === 'oval' ? '<ellipse cx="32" cy="32" rx="27" ry="17"/>' : '<circle cx="32" cy="32" r="24"/>';
    const score = sh === 'bar' ? [18, 32, 46].map((x) => `<path d="M${x} 22v20" stroke="rgba(0,0,0,.22)" stroke-width="1.4"/><path d="M${x + 1} 22v20" stroke="rgba(255,255,255,.35)" stroke-width=".8"/>`).join('') : '';
    const logo = sym ? `<text x="32.6" y="${sh === 'bar' ? 37.6 : 39.6}" class="emb hi">${sym}</text><text x="32" y="${sh === 'bar' ? 37 : 39}" class="emb">${sym}</text>` : '';
    return `<svg viewBox="0 0 64 64" class="pillsvg" aria-hidden="true"><defs><radialGradient id="${id}" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs>
      <g transform="translate(1.5 3)" fill="rgba(0,0,0,.35)">${body}</g><g fill="${c}">${body}</g><g fill="url(#${id})">${body}</g>${score}${sh === 'bar' && sym ? '' : logo}</svg>`;
  }
  // The bench, drawn: what's in the bowl lies in layers after pouring, streaks as you stir, and one color once it's
  // blended. While you work it shows the mortar (crushing), the spatula (mixing) or the hand press.
  const BENCH_COL = { xanax: '#eef1f7', adderall: '#ffb56b', bulk: '#d9caa0', binder: '#9cc6ef', pbase: '#9fdcb3', booster: '#ffc02e', coat: '#f2a0d0' };
  const blend = (parts) => { let g = 0; const c = [0, 0, 0]; for (const k in parts) { const v = BENCH_COL[k]; g += parts[k]; for (let i = 0; i < 3; i++) c[i] += parseInt(v.slice(1 + i * 2, 3 + i * 2), 16) * parts[k]; } return g ? `rgb(${c.map((x) => Math.round(x / g)).join(',')})` : '#ccc'; };
  function benchSvg() {
    const kind = s.task && ['crush', 'mix', 'press'].includes(s.task.kind) ? s.task.kind : '', B = s.bowl;
    const table = '<rect x="0" y="94" width="150" height="16" fill="rgba(0,0,0,.22)"/><path d="M0 94h150" stroke="rgba(255,255,255,.12)"/>';
    const wrap = (b) => `<svg viewBox="0 0 150 110" class="bench b-${kind || 'idle'}" aria-hidden="true"><defs><linearGradient id="bst" x1="0" x2="1"><stop offset="0" stop-color="#6b7385"/><stop offset=".3" stop-color="#d5dae3"/><stop offset=".65" stop-color="#98a1b1"/><stop offset="1" stop-color="#565e70"/></linearGradient><linearGradient id="bgl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".2" stop-color="#fff" stop-opacity=".06"/><stop offset=".85" stop-color="#fff" stop-opacity=".03"/><stop offset="1" stop-color="#fff" stop-opacity=".28"/></linearGradient><linearGradient id="bsh" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs>${table}${b}</svg>`;
    if (kind === 'crush') {
      const c = BENCH_COL[s.task.batch.r], bar = s.task.batch.r === 'xanax';
      const bits = [[52, 60, -20], [70, 57, 12], [88, 61, 30], [62, 64, 70], [80, 65, -40]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})">${bar ? `<rect x="-7" y="-3" width="14" height="6" rx="2" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width=".7"/><path d="M0 -3v6" stroke="rgba(0,0,0,.25)" stroke-width=".7"/>` : `<path d="M-6 0a6 4 0 0 1 11 -2l-2 3 2 2a6 4 0 0 1-11-3z" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width=".7"/>`}</g>`).join('');
      return wrap(`<ellipse cx="75" cy="96" rx="40" ry="4" fill="rgba(0,0,0,.3)"/><path d="M32 56q43 14 86 0c0 22-12 34-27 38H59C44 90 32 78 32 56z" fill="#8f98a8"/><path d="M32 56q43 14 86 0c0 22-12 34-27 38H59C44 90 32 78 32 56z" fill="url(#bsh)"/><ellipse cx="75" cy="57" rx="43" ry="9" fill="#5f6777"/><ellipse cx="75" cy="60" rx="36" ry="6.5" fill="${c}"/><path d="M41 60q8 -4 16 -1t18 -1 18 1 16 1" stroke="rgba(0,0,0,.12)" fill="none"/>${bits}
        <g class="pestle"><path d="M71 56l14 -46a5 5 0 0 1 10 3L81 58a6 6 0 0 1-10-2z" fill="#aab2c1"/><path d="M75 54l13 -42" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/></g><path d="M32 56q43 14 86 0" stroke="#c4cad6" stroke-width="2" fill="none"/>`);
    }
    if (kind === 'press') {
      const D = s.task.batch, col = PILL_COLORS[D.color] || PILL_COLORS.white, pill = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})">${D.shape === 'bar' ? `<rect x="-7" y="-3" width="14" height="6" rx="2" fill="${col}" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>` : `<ellipse rx="${D.shape === 'oval' ? 7 : 5}" ry="3.4" fill="${col}" stroke="rgba(0,0,0,.25)" stroke-width=".6"/>`}</g>`;
      return wrap(`<ellipse cx="66" cy="97" rx="46" ry="4" fill="rgba(0,0,0,.3)"/><path d="M34 88h64v7H34z" fill="#3a4152"/><path d="M34 88h64" stroke="#7d8698"/><path d="M40 28h8v60h-8zM84 28h8v60h-8z" fill="url(#bst)"/><path d="M36 20h60v10H36z" fill="#4b5366"/><path d="M36 22h60" stroke="#8a93a6"/>
        <path d="M54 6h24l-5 15H59z" fill="rgba(220,232,245,.3)" stroke="#a9b6c8"/><path d="M57 11h18l-3 10H60z" fill="${blend(D.took.parts)}"/>
        <g class="ram"><path d="M60 30h12v26H60z" fill="url(#bst)"/><path d="M56 54h20v7H56z" fill="#9aa3b3"/></g><path d="M50 74h32v14H50z" fill="url(#bst)"/><ellipse cx="66" cy="74" rx="8" ry="2" fill="#2a2f3b"/>${pill(66, 72, 0)}
        <g class="lever"><path d="M92 25l34 -14" stroke="#aab2c1" stroke-width="4" stroke-linecap="round"/><circle cx="127" cy="10.5" r="5" fill="#c0392b"/><circle cx="125.5" cy="9" r="1.6" fill="#fff" opacity=".5"/></g>${pill(108, 91, 8)}${pill(119, 92, -14)}${pill(113, 87, 20)}${pill(129, 91, 5)}`);
    }
    const g = G.bowlG(B), lvl = g ? 7 + 23 * Math.sqrt(Math.min(1, g / 250)) : 0, bot = 72, top = bot - lvl;
    let pow = '';
    if (g) {
      const ks = Object.keys(B.parts), th = ks.map((k) => Math.max(0.08, B.parts[k] / g)), sum = th.reduce((a, x) => a + x, 0), all = blend(B.parts), mixed = B.even >= 0.65;
      pow = `<path d="M20 ${top + 2}Q50 ${top - 4} 75 ${top - 5}T130 ${top + 2}V80H20z" fill="${all}"/>`;
      if (ks.length > 1 && !mixed) { let y = bot; pow = ks.map((k, i) => { const h = (th[i] / sum) * (lvl + 1); y -= h; return [k, y, i]; }).reverse().map(([k, yy, i]) => `<path d="M20 ${yy + 2}Q48 ${yy - 3 + (i % 2) * 3} 75 ${yy - 3}T130 ${yy + 2}V80H20z" fill="${BENCH_COL[k]}"/><path d="M20 ${yy + 2}Q48 ${yy - 3 + (i % 2) * 3} 75 ${yy - 3}T130 ${yy + 2}" stroke="rgba(0,0,0,.12)" stroke-width=".7" fill="none"/>`).join(''); }
      else if (ks.length > 1 && B.even < 0.95) pow += ks.slice(1).map((k, i) => `<path d="M${42 + i * 13} ${top + 6 + i * 2}q9 ${3 + i} 16 1t15 2" stroke="${BENCH_COL[k]}" stroke-width="${(4 * (1 - B.even) + 1).toFixed(1)}" stroke-linecap="round" fill="none" opacity="${(1.6 * (1 - B.even) + 0.25).toFixed(2)}"/>`).join('');
      pow += `<g fill="rgba(255,255,255,.55)">${[[50, 3], [62, 1], [73, 2], [86, 0], [97, 4], [68, 8], [82, 9]].map(([x, y]) => `<circle cx="${x}" cy="${top + y + 1}" r=".8"/>`).join('')}</g>`;
    }
    return wrap(`<ellipse cx="75" cy="99" rx="46" ry="4" fill="rgba(0,0,0,.3)"/><path d="M33 80h84l5 17a2 2 0 0 1-2 2H30a2 2 0 0 1-2-2z" fill="#2c3240"/><path d="M33 80h84l1 3H32z" fill="url(#bst)"/><rect x="52" y="86" width="46" height="10" rx="2" fill="#0f1a16"/><text x="94" y="94" text-anchor="end" font-family="ui-monospace,monospace" font-size="8.5" font-weight="700" fill="#6ff2b4">${g.toFixed(1)} g</text><circle cx="42" cy="91" r="2.2" fill="#c0392b"/><circle cx="108" cy="91" r="2.2" fill="#5b6478"/>
      <clipPath id="bcl"><path d="M30 36c0 24 14 38 30 38h30c16 0 30-14 30-38z"/></clipPath><g clip-path="url(#bcl)"><g class="heap">${pow}</g></g><path d="M30 36c0 24 14 38 30 38h30c16 0 30-14 30-38z" fill="url(#bgl)" stroke="#b9cbe0" stroke-width="1.4"/><path d="M58 74h34l3 5H55z" fill="rgba(185,203,224,.5)"/><ellipse cx="75" cy="36" rx="45" ry="6" fill="none" stroke="#dbe7f5" stroke-width="1.6"/><path d="M38 44q3 14 12 21" stroke="#fff" stroke-opacity=".6" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      ${kind === 'mix' ? '<g class="spat"><path d="M78 60L104 10" stroke="#c9a36b" stroke-width="4.5" stroke-linecap="round"/><path d="M71 66q-1 -7 5 -11l6 3q0 7 -6 10z" fill="#d5dae3" stroke="#98a1b1" stroke-width=".8"/></g>' : ''}`);
  }
  const EVEN_WORD = (e) => (e >= 0.95 ? 'Blended' : e >= 0.8 ? 'Mostly even' : e >= 0.65 ? 'Streaky' : 'In layers');
  const prBar = (name, v, cls, word) => `<div class="prm"><span>${name}</span><div class="mb"><i class="${cls}" style="width:${Math.round(Math.min(1, v) * 100)}%"></i></div><b>${word || pc100(v)}</b></div>`;
  // What the bowl would press into right now, with the look you picked.
  function prPreview() {
    const d = prLook(), P = G.pressPlan(s, d), look = { ...d, stamp: s.tools.stamps ? d.stamp : 'plain', color: s.tools.dyes ? d.color : 'white' };
    const art = `<div class="prart"><span class="p2">${pillSvg(look, 2)}</span><span class="p3">${pillSvg(look, 3)}</span><span class="p1">${pillSvg(look, 1)}</span></div>`;
    if (!P.out || !s.bowl.r) return `<div class="prbig">${art}<div class="prstats"><span class="dim">${s.bowl && !s.bowl.r ? 'Only filler in the bowl: add drug powder.' : `Every pill takes ${G.PILL_G} g out of the bowl.`}</span></div></div>`;
    const risk = s.tools.testkit ? `<b class="rk rk-${G.riskWord(P.risk).split(' ')[0].toLowerCase()}">${G.riskWord(P.risk)}</b>` : '<span class="dim">unknown (test kits)</span>';
    return `<div class="prbig">${art}<div class="prstats"><div class="prout"><b>${P.out}</b> pills in the bowl</div>${prBar('Strength', P.strength, 'st')}${prBar('Look', P.look, 'lk')}<div class="prm"><span>Risk</span>${risk}</div></div></div>`;
  }
  const powName = (k) => (G.FILLERS[k] ? G.fillerName(k) : `${G.PLUG[k].name} powder`);
  function pressView() {
    if (!s.tools.press) return '<div class="list">' + item('You need a pill press', 'Crush pills into powder, blend it with fillers and press more pills with your own logo and color. The medical supply store on the map has one.', btn('data-goto="maps:med"', 'Map')) + '</div>';
    const B = s.bowl, g = G.bowlG(B), mw = G.mixBlock(s), drugs = G.PRESS.drugs, mixer = !!s.tools.mixer;
    const sel = (key, opts, on = true) => `<select data-q="${key}" ${on ? '' : 'disabled'}>${opts.map(([v, t]) => `<option value="${v}" ${(qin[key] || opts[0][0]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const row = (k, name, sub, q) => `<div class="prrow"><span>${art(k)}<i class="prn">${name}<small>${sub}</small></i></span>${q}</div>`;
    const step = (n, name, note) => `<div class="prstep"><i>${n}</i><b>${name}</b><small>${note}</small></div>`;
    let f = `<div class="pad prform"><div class="benchrow">${benchSvg()}<div class="prstats">${g ? `<div class="prout"><b>${G.grams(g)}</b> in the bowl</div>${prBar('Mixed', B.even, 'st', EVEN_WORD(B.even))}<div class="parts">${Object.keys(B.parts).map((k) => `<span><i style="background:${BENCH_COL[k]}"></i>${powName(k)} <b>${G.grams(B.parts[k])}</b></span>`).join('')}</div>` : '<div class="prout"><b>Empty bowl</b></div><span class="dim">Crush pills into powder, then pour it in with your fillers.</span>'}</div></div>`;
    const cr = drugs.filter((r) => s.prod[r] >= 1);
    f += step(1, 'Crush', 'pills become loose powder');
    for (const r of cr) f += row(r, `${G.PLUG[r].name}`, `${Math.floor(s.prod[r])} ${plural(G.PLUG[r].unit)}`, qtyRow(`crush:${r}`, benchDef.crush(r), 1, 500, 1));
    if (!cr.length) f += '<div class="sub">No pills to crush. Order Xanax or Adderall from your plug.</div>';
    const pw = [...drugs.filter((r) => G.powG(s, r) > 0), ...Object.keys(G.FILLERS).filter((k) => s.ing[k] > 0)];
    f += step(2, 'Pour', "by weight; it can't come back out");
    for (const k of pw) f += row(G.FILLERS[k] ? k : 'pow:' + k, powName(k), `${G.grams(G.FILLERS[k] ? s.ing[k] : G.powG(s, k))}${G.FILLERS[k] ? ` · ${G.FILLERS[k].tag}` : ''}`, qtyRow(`pour:${k}`, 'grams', 0, 500, 0.1));
    if (!Object.keys(G.FILLERS).some((k) => s.ing[k] > 0)) f += '<div class="sub">No fillers: <a data-goto="maps:med">the medical supply store</a> or your plug.</div>';
    f += step(3, 'Mix', mixer ? 'the mixer blends it in one go' : 'by hand: a few stirs, never perfect') + `<div class="btns">${btn('data-stir="1"', mw === 'Mixed' ? 'Mixed ✓' : mw && mw !== 'Busy' ? 'Nothing to mix' : mixer ? 'Run the mixer' : B && B.stirs ? 'Stir again' : 'Stir', !mw)}${g ? btn('data-dumpbowl="1"', delSel === 'bowl' ? 'Sure? Throw out' : 'Empty bowl', !s.task, delSel === 'bowl' ? 'danger sm' : 'ghost sm') : ''}</div>`;
    f += step(4, 'Press', `${G.PILL_G} g a pill; leftovers stay in the bowl`) + `<div class="prprev" id="prprev">${prPreview()}</div>
      <div class="prrow design">${sel('pr:stamp', Object.entries(G.PRESS.stamps).map(([v, t]) => [v, s.tools.stamps ? t : 'No logo (stamps)']), !!s.tools.stamps)}
      ${sel('pr:color', G.PRESS.colors.map((c) => [c, s.tools.dyes ? c[0].toUpperCase() + c.slice(1) : 'White (colors)']), !!s.tools.dyes)}
      ${sel('pr:shape', Object.entries(G.PRESS.shapes))}</div>
      <input class="prname" type="text" maxlength="24" placeholder="Name it to save as a recipe (optional)" value="${(qin['pr:name'] || '').replace(/"/g, '&quot;')}" data-q="pr:name">
      ${qtyRow('pressn', benchDef.pressn(), 1, G.PRESS.max, 1, 'big')}</div>`;
    let h = fold('press:new', 'Bench', '<div class="list">' + f + '</div>', true, `<span>${g ? `${G.grams(g)} · ${EVEN_WORD(B.even).toLowerCase()}` : 'bowl empty'}</span>`);
    const recs = (s.recipes || []);
    let rl = '<div class="list">';
    if (!recs.length) rl += empty('Name a batch before you press it to save the recipe. Sell from it and you\'ll learn if it\'s safe: 50 pills sold with nobody sick makes it Proven.');
    for (const rec of recs) {
      const mix = Object.entries(rec.mix).map(([k, n]) => `${n} g ${G.fillerName(k)}`).join(', ') || 'no filler';
      const safety = rec.sick ? `<span class="warnt">🤢 ${rec.sick} got sick</span>` : G.proven(rec) ? '<em class="gr g-top">Proven ✓</em>' : `${rec.sold}/${G.PRESS.provenSold} sold, nobody sick yet`;
      rl += item(`${pillChip(rec)} ${rec.name}`, `Per 10 g of ${G.PLUG[rec.r].name} powder: ${mix}<br>${rec.pills} made · ${safety}`, `<div class="btns col">${qtyRow(`meas:${rec.id}`, 'grams', 0.5, 500, 0.5)}${btn(`data-delrec="${rec.id}"`, delSel === rec.id ? 'Sure?' : 'Delete', true, delSel === rec.id ? 'danger sm' : 'ghost sm')}</div>`);
    }
    h += fold('press:recipes', 'Recipes', rl + '</div>', recs.length > 0, `<span>${recs.length} saved${recs.filter(G.proven).length ? ` · ${recs.filter(G.proven).length} proven` : ''}</span>`);
    const kit = ['mixer', 'stamps', 'dyes', 'testkit'].filter((t) => s.tools[t]).length;
    h += fold('press:gear', 'Gear', '<div class="list">' + ['press', 'mixer', 'stamps', 'dyes', 'testkit'].map((t) => item(G.TOOLS[t].name, G.TOOLS[t].desc, s.tools[t] ? '<span class="ok">✓</span>' : btn('data-goto="maps:med"', 'Map', true, 'ghost sm'))).join('') + '</div>', false, `<span>press + ${kit}/4</span>`);
    return h;
  }

  // ---- Grow › Lab: your own batches (abstract stages; see LAB in game.js) ----
  const LAB_GEAR = ['reactor', 'mantle', 'vacfilter', 'hood', 'rotovap', 'oven', 'analyzer', 'capper', 'blotter'];
  const LAB_SUP = ['solv', 'wash', 'cat', 'paper', 'caps', 'prex', 'prea', 'prem', 'prel'];
  // A drawn glass reactor: liquid level and color by drug, bubbling while a stage runs.
  const LAB_COL = { xanax: '#cfd8e6', adderall: '#f2a65a', mdma: '#d9c3a0', lsd: '#b39ddb', meth: '#a9dcef', cocaine: '#eef0f4' };
  function reactorSvg(L) {
    // A lab bench: steel stand with clamps, a jacketed glass vessel in a heating mantle (glows while a stage runs),
    // an overhead stirrer, a coil condenser with tubing, and a dial. Liquid fills by stage, tinted by drug.
    const on = !!(L && L.running), c = L ? LAB_COL[L.r] || '#9fc3e6' : 'transparent';
    const lvl = L ? 10 + Math.min(1, (L.stage + (on ? 0.5 : 0)) / G.LAB.drugs[L.r].stages.length) * 20 : 0, top = 66 - lvl;
    const vessel = 'M26 30h28v4c6 3 9 9 9 16 0 10-9 17-23 17S17 60 17 50c0-7 3-13 9-16z';
    return `<svg viewBox="0 0 80 80" class="reactor ${on ? 'on' : ''}" aria-hidden="true"><defs>
      <linearGradient id="rgl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".25" stop-color="#fff" stop-opacity=".05"/><stop offset=".8" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".2"/></linearGradient>
      <linearGradient id="rliq" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity=".6"/></linearGradient>
      <radialGradient id="rman" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="${on ? '#ff8a3d' : '#5a6070'}"/><stop offset="1" stop-color="${on ? '#8a2a10' : '#2a2f3a'}"/></radialGradient>
      <clipPath id="rclip"><path d="${vessel}"/></clipPath></defs>
      <rect x="6" y="4" width="3" height="72" rx="1.2" fill="#8a93a6"/><rect x="4" y="74" width="72" height="4" rx="2" fill="#4a5163"/><path d="M9 18h14M9 34h18" stroke="#8a93a6" stroke-width="2.2"/><rect x="21" y="15.5" width="5" height="5" rx="1" fill="#5a6274"/><rect x="25" y="31.5" width="4" height="5" rx="1" fill="#5a6274"/>
      <rect x="31" y="6" width="18" height="11" rx="2" fill="#3a4050"/><rect x="33" y="8" width="6" height="3" rx="1" fill="${on ? '#3ddc97' : '#6b7385'}"/><path d="M40 17v40" stroke="#b4bccb" stroke-width="1.6"/>
      <path d="M30 26h20v4H30z" fill="#6b7385"/>
      <path d="M16 54c0 11 10 18 24 18s24-7 24-18v-3H16z" fill="url(#rman)"/><path d="M16 51h48" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/>
      ${L ? `<rect x="14" y="${top}" width="52" height="${lvl + 6}" fill="url(#rliq)" clip-path="url(#rclip)"/><path d="M14 ${top}q6 -1.6 12 0t12 0 12 0 12 0" stroke="rgba(255,255,255,.45)" stroke-width=".8" fill="none" clip-path="url(#rclip)"/>` : ''}
      <path d="M33 ${top + 8}h14M36 ${top + 6}l8 4M44 ${top + 6}l-8 4" stroke="#b4bccb" stroke-width="1.2" ${L ? '' : 'opacity=".5"'}/>
      ${on ? '<g class="bubs" clip-path="url(#rclip)"><circle cx="30" cy="62" r="1.4"/><circle cx="38" cy="64" r="1"/><circle cx="47" cy="61" r="1.3"/><circle cx="43" cy="65" r=".9"/></g>' : ''}
      <path d="${vessel}" fill="url(#rgl)" stroke="#a9c8ea" stroke-width="1.3"/><path d="M22 44c-1 4 0 9 3 12" stroke="rgba(255,255,255,.55)" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      <path d="M50 30v-6h6v-14h6v28" fill="none" stroke="#a9c8ea" stroke-width="1.3"/><path d="M57 12v24" stroke="#a9c8ea" stroke-width="3.5" opacity=".25"/>
      <path d="M57 14l4 2-4 2 4 2-4 2 4 2-4 2 4 2-4 2 4 2" stroke="#7fb3e6" stroke-width=".9" fill="none"/><path d="M62 16h6v-6M62 34h8v12" stroke="#3d8bff" stroke-width="1.4" fill="none" opacity=".75"/>
      <circle cx="70" cy="60" r="6" fill="#1d2230" stroke="#8a93a6" stroke-width="1.2"/><path d="M70 60l${on ? '3 -3' : '-3 -2'}" stroke="${on ? '#ff8a3d' : '#9aa3b5'}" stroke-width="1.2" stroke-linecap="round"/><path d="M65.5 62.5a5 5 0 0 1 9 0" stroke="#3a4050" stroke-width=".8" fill="none"/></svg>`;
  }
  let dumpSel = false;
  function labView() {
    if (!G.labOk(s)) return '<div class="list">' + item('You need lab space', 'A lab only fits a warehouse unit or a farmhouse (Listings). Lab gear and basic supplies come from the lab supply store on the map; controlled precursors only from your chem contact.', `<div class="btns col">${btn('data-goto="realty"', 'Listings')}${btn('data-goto="maps:lab"', 'Store', true, 'ghost sm')}</div>`) + '</div>';
    let h = '';
    const L = s.lab, nm = (r) => G.PLUG[r].name, rot = s.tools.rotovap ? 0.8 : 1, xp = G.labXp(s);
    const outWord = (r, n) => (G.LAB.drugs[r].out === 'powder' ? `${G.grams(n * G.PILL_G)} of powder` : `${n.toLocaleString('en-US')} ${plural(G.PLUG[r].unit)}`);
    const dump = btn('data-labdump="1"', dumpSel ? 'Sure? Dump it' : 'Dump', true, dumpSel ? 'danger sm' : 'ghost sm');
    if (L) {
      const D = G.LAB.drugs[L.r];
      const steps = D.stages.map((st, i) => `<div class="lstep ${i < L.stage || L.done ? 'done' : i === L.stage ? (L.failed ? 'bad' : L.running ? 'run' : 'next') : ''}"><i>${i < L.stage || L.done ? '✓' : L.failed && i === L.stage ? '✕' : i + 1}</i><span>${st.name}</span><small>${hm(st.ms * rot)}</small></div>`).join('');
      let state = '', acts = '';
      if (L.failed) { state = `<span class="warnt">Ruined at the ${D.stages[L.stage].name.toLowerCase()} stage. The inputs are lost.</span>`; acts = btn('data-labcollect="1"', 'Clean out'); }
      else if (L.done) {
        const test = s.tools.analyzer ? `${Math.round(L.purity * 100)}% pure · ${L.toxic ? '<b class="rk rk-dangerous">Toxic: dump it</b>' : '<b class="rk rk-safe">Clean</b>'}` : '<span class="dim">untested (a lab analyzer tests it)</span>';
        state = `<b>Done:</b> ${outWord(L.r, G.labOut(L))}<br>${test}`; acts = btn('data-labcollect="1"', 'Collect') + dump;
      } else if (L.running) state = `<b>${D.stages[L.stage].name}</b> · <span data-live="lab"></span> left<div class="mb"><i class="st" data-live="labbar" style="width:${pct(1 - L.remaining / L.total)}"></i></div>`;
      else { const why = G.stageBlock(s, L.r, L.stage, L.scale), st = D.stages[L.stage], use = Object.entries(G.stageUse(L.r, L.stage, L.scale)).map(([k, q]) => `${q} ${G.INGREDIENTS[k].name}`).join(', ');
        state = `Next: <b>${st.name}</b>${use ? ` · uses ${use}` : ''}`; acts = btn('data-labnext="1"', why || `Start ${st.name.toLowerCase()} · ${hm(st.ms * rot)}`, !why) + dump; }
      h += fold('lab:batch', `${nm(L.r)} batch`, `<div class="pad labcard"><div class="labtop">${reactorSvg(L)}<div class="lsteps">${steps}</div></div><div class="lstate">${state}</div>${acts ? `<div class="btns">${acts}</div>` : ''}</div>`, true,
        `<span>${L.scale}× · ${L.done ? 'done' : L.failed ? 'ruined' : `stage ${L.stage + 1}/${D.stages.length}`}</span>`);
    }
    const drugs = Object.keys(G.LAB.drugs).filter((r) => s.unlocked[r]);
    if (!drugs.includes(qin['lab:r'])) qin['lab:r'] = drugs[0];
    const r = qin['lab:r'], max = G.labScale(s), n = Math.min(max, Math.max(1, Math.floor(+qin['lab:n'] || max)));
    if (r && !L) {
      const D = G.LAB.drugs[r], need = G.labNeeds(r, n), miss = G.labGear(s, r), why = G.labBlock(s, r, n);
      const rows = Object.entries(need).map(([k, q]) => { const have = s.ing[k] || 0, I = G.INGREDIENTS[k]; return `<div class="lneed ${have >= q ? 'ok' : 'short'}">${art(k)}<span>${I.name}<small>${I.lab === 'chem' ? 'chem contact' : 'lab supply store'}</small></span><b>${have}/${q}</b></div>`; }).join('');
      const total = D.stages.reduce((a, st) => a + st.ms, 0) * rot;
      const f = `<div class="pad prform"><div class="prrow"><span>Make</span><select data-q="lab:r">${drugs.map((d) => `<option value="${d}" ${d === r ? 'selected' : ''}>${nm(d)}</option>`).join('')}</select><select data-q="lab:n">${Array.from({ length: max }, (_, i) => i + 1).map((k) => `<option value="${k}" ${k === n ? 'selected' : ''}>${k} reactor${k > 1 ? 's' : ''}</option>`).join('')}</select></div>
        <div class="sub">→ ${outWord(r, D.yield * n)}${D.out === 'powder' ? ` (press into ${plural(G.PLUG[r].unit)})` : ', ready to sell'} · ${D.stages.length} stages, ~${hm(total)} · each stage adds heat${s.tools.hood ? ' (halved by the hood)' : ''}</div>
        <div class="lneeds">${rows}</div>${miss.length ? `<div class="sub warnt">Missing gear: ${miss.map((g) => G.TOOLS[g].name).join(', ')}</div>` : ''}
        <div class="btns">${btn('data-labgo="1"', why || 'Start batch', !why)}</div></div>`;
      h += fold('lab:new', 'New batch', f, true, `<span>${nm(r)} · ${batchWord(xp)}</span>`);
    }
    const pw = Object.keys(G.LAB.drugs).filter((d) => G.powN(s, d) > 0);
    if (pw.length) h += fold('lab:pow', 'Powder', '<div class="list">' + pw.map((d) => item(`${art('pow:' + d)}${nm(d)} powder <em>${G.grams(G.powG(s, d))}</em>`, `${s.tools.analyzer ? `${Math.round(s.pow[d].purity * 100)}% pure${s.pow[d].taint ? ' · <span class="warnt">toxic</span>' : ''}` : 'untested'}`, btn('data-goto="grow:press"', 'Press', true, 'ghost sm'))).join('') + '</div>', true, `<span>${pw.map((d) => nm(d)).join(', ')}</span>`);
    const sup = LAB_SUP.filter((k) => s.ing[k] > 0 || G.INGREDIENTS[k].lab === 'shop' || G.chemHas(s, k));
    h += fold('lab:sup', 'Supplies', '<div class="list">' + sup.map((k) => { const I = G.INGREDIENTS[k]; return item(`${art(k)}${I.name} <em>${s.ing[k] || 0}</em>`, `${plural(I.unit)} · ${I.lab === 'chem' ? `controlled, for ${nm(I.for)}` : 'lab supply store'}`, I.lab === 'chem' ? (s.chem ? btn('data-goto="msgs:@chem"', 'Text', true, 'ghost sm') : '') : btn('data-goto="maps:lab"', 'Store', true, 'ghost sm')); }).join('')
      + (s.chem ? '' : item('Precursors', `Controlled: only from a chem contact, who reaches out once you have lab space and REP ${G.CHEM.rep}.`, '', 'locked')) + '</div>', false, `<span>${sup.filter((k) => s.ing[k] > 0).length} kinds on hand</span>`);
    h += fold('lab:gear', 'Gear', '<div class="list">' + LAB_GEAR.map((t) => item(`${G.TOOLS[t].name}${t === 'reactor' && s.tools.reactor ? ` <em>${s.tools.reactor}/${G.LAB.maxReactors}</em>` : ''}`, G.TOOLS[t].desc, s.tools[t] && t !== 'reactor' ? '<span class="ok">✓</span>' : btn('data-goto="maps:lab"', 'Store', true, 'ghost sm'))).join('') + '</div>', false, `<span>${LAB_GEAR.filter((t) => s.tools[t]).length}/${LAB_GEAR.length}</span>`);
    return h;
  }
  const batchWord = (xp) => (xp ? `${xp} batch${xp > 1 ? 'es' : ''} done` : 'first batch');

  // ---- Your chem contact: controlled precursors (pinned under the plug once they reach out) ----
  const CHEM_CHAT = '@chem';
  const chemAvatar = () => `<span class="av plug chem face">${faceSvg(s.chem.name, 'chem', s.chem.sex)}</span>`;
  function chemView() {
    const C = s.chem; C.unread = false;
    let h = `<div class="chathead"><button class="back" data-chat="">‹</button>${chemAvatar()}<div class="main"><b>${C.name}</b><span class="sub">${C.phone} · <span class="tier">Chem</span></span></div></div>`;
    const items = G.chemItems(s), tr = Math.round(C.trust);
    if (!items.includes(qin.chemr)) qin.chemr = items[0];
    const menu = items.map((k) => { const I = G.INGREDIENTS[k], left = G.chemLeft(s, k); return `<button class="pm ${qin.chemr === k ? 'on' : ''}" data-chempick="${k}"><b>${art(k)}${I.name}</b><span>${money(G.chemUnit(s, k))}<small>/${I.unit}</small></span><small>for ${G.PLUG[I.for].name} · ${left > 0 ? `${left} left this month` : '<b class="out">out till refill</b>'}</small></button>`; }).join('');
    const locked = Object.keys(G.CHEM.stock).filter((k) => !G.chemHas(s, k)).map((k) => `${G.INGREDIENTS[k].name} once you sell ${G.PLUG[G.INGREDIENTS[k].for].name}`);
    const card = `<div class="plugcard"><div class="pctier"><b>Lab supplier</b><span>paid up front · refills in ${Math.max(1, Math.ceil((C.restockAt - s.now) / (24 * G.HOUR)))} days</span></div><div class="pcrow"><div class="pctrust"><span>Trust</span><div class="tbar"><i style="width:${tr}%"></i></div><b>${tr}</b></div></div>
      <div class="pmenu">${menu || '<span class="sub">Nothing you can use yet.</span>'}</div>${locked.length ? `<span class="sub pclock">🔒 ${locked.join(' · ')}</span>` : ''}</div>`;
    h += fold('chem:card', 'Precursors', card, false, `<span>${items.length} items · trust ${tr}</span>`);
    h += threadHtml(C.msgs, CHEM_CHAT);
    const acts = [];
    C.orders.forEach((o) => acts.push(`<span class="due">📦 ${o.qty} ${G.INGREDIENTS[o.item].name} · ~${Math.max(1, Math.round(o.eta / G.HOUR))}h</span>`));
    if (items.length) acts.push(`<div class="qtyrow offer"><select data-q="chemr">${items.map((k) => `<option value="${k}" ${qin.chemr === k ? 'selected' : ''}>${G.INGREDIENTS[k].name} (${s.ing[k] || 0})</option>`).join('')}</select>${qtyRow('chemo', 2, 1, 99, 1)}</div>`);
    return h + `<div class="actions">${acts.join('')}</div>`;
  }

  // ---- Shops on the map, by what the gear is for ----
  // Garage: what you own (who drives it, its bills) and the lot. Real models, roughly real prices.
  // Garage (which = 'owned') and the car dealer on the map (which = 'sale').
  // Side views of each vehicle (128×64, front to the right): shaded paint, tinted glass with pillars, door seams,
  // handles, mirrors, lights, wheel arches, tires with alloy rims; bikes with spoked wheels, chain and cranks.
  const VCOL = { bike: '#3d8bff', ebike: '#2fbf71', scooter: '#e8e2d0', rebel: '#8b1e2b', civic: '#b8bec9', f150: '#c0392b', camry: '#f2f3f5', rav4: '#4f6d8a', bmw: '#1d2c4d' };
  function vehArt(id) {
    const c = VCOL[id] || '#8a93a6', g = 'v' + id;
    const defs = `<defs><linearGradient id="${g}p" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".35" stop-color="#fff" stop-opacity=".05"/><stop offset=".7" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
      <linearGradient id="${g}g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#cfe3f5"/><stop offset=".5" stop-color="#5d7a99"/><stop offset="1" stop-color="#2a3646"/></linearGradient>
      <radialGradient id="${g}r" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#eef1f5"/><stop offset="1" stop-color="#8a93a6"/></radialGradient></defs>`;
    const wheel = (x, r) => { const cy = 58 - r; let sp = ''; for (let k = 0; k < 5; k++) { const a = (k * 72 + 18) * Math.PI / 180; sp += `<path d="M${x} ${cy}L${(x + Math.cos(a) * r * 0.55).toFixed(1)} ${(cy + Math.sin(a) * r * 0.55).toFixed(1)}" stroke="#6b7385" stroke-width="${(r * 0.16).toFixed(1)}" stroke-linecap="round"/>`; }
      return `<circle cx="${x}" cy="${cy}" r="${r + 1.8}" fill="#0c0e12"/><circle cx="${x}" cy="${cy}" r="${r}" fill="#1a1d23"/><circle cx="${x}" cy="${cy}" r="${r * 0.86}" fill="none" stroke="#2c3038" stroke-width="${(r * 0.12).toFixed(1)}"/><circle cx="${x}" cy="${cy}" r="${r * 0.62}" fill="url(#${g}r)"/>${sp}<circle cx="${x}" cy="${cy}" r="${r * 0.16}" fill="#4a5163"/>`; };
    const spoked = (x, cy, r, fat) => { let sp = ''; for (let k = 0; k < 12; k++) { const a = (k * 30) * Math.PI / 180; sp += `M${x} ${cy}L${(x + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`; }
      return `<circle cx="${x}" cy="${cy}" r="${r + (fat ? 1.6 : 1)}" fill="none" stroke="#1a1d23" stroke-width="${fat ? 4.2 : 2.6}"/><circle cx="${x}" cy="${cy}" r="${r - 0.8}" fill="none" stroke="#9aa3b5" stroke-width=".9"/><path d="${sp}" stroke="#b4bccb" stroke-width=".35"/><circle cx="${x}" cy="${cy}" r="1.6" fill="#6b7385"/>`; };
    const shadow = '<ellipse cx="64" cy="58.5" rx="58" ry="2.6" fill="rgba(0,0,0,.3)"/>';
    let d = '';
    const car = (body, glass, doors, wx, r, extra) => `<path d="${body}" fill="${c}"/><path d="${body}" fill="url(#${g}p)"/>${wx.map((x) => `<circle cx="${x}" cy="${58 - r}" r="${r + 3}" fill="#0c0e12"/>`).join('')}<path d="${glass}" fill="url(#${g}g)"/><path d="${glass}" fill="none" stroke="#1a1d23" stroke-width=".8"/>`
      + `<path d="${doors}" stroke="rgba(0,0,0,.35)" stroke-width=".6" fill="none"/>${extra}${wx.map((x) => wheel(x, r)).join('')}`;
    if (id === 'civic' || id === 'camry' || id === 'bmw') {
      const low = id === 'bmw' ? 2 : 0, long = id === 'bmw' ? 3 : 0;
      const body = `M5 49L5 41Q6 35 16 34L${38 - long} ${31 + low * 0.4}Q${48 - long} ${21 + low} 60 ${20 + low}L80 ${20 + low}Q${92 - long} ${21 + low} ${101 - long} ${31 + low * 0.4}L117 33Q123 35 123 42L123 49Z`;
      const glass = `M${43 - long} ${31 + low * 0.4}Q${50 - long} ${23.5 + low} 60 ${22.5 + low}L69.5 ${22.5 + low}L69.5 ${31 + low * 0.4}Z M73 ${22.5 + low}L80 ${22.5 + low}Q${89 - long} ${23 + low} ${97 - long} ${31 + low * 0.4}L73 ${31 + low * 0.4}Z`;
      d = car(body, glass, `M71.2 ${31 + low * 0.4}V47M${44 - long} 33V46M${99 - long} 33V45M20 34.5Q60 32 117 33.5`, [26, 101], 9,
        `<rect x="58" y="34.5" width="5" height="1.3" rx=".6" fill="rgba(0,0,0,.4)"/><rect x="86" y="34.5" width="5" height="1.3" rx=".6" fill="rgba(0,0,0,.4)"/><path d="M${97 - long} 30.5l3.4 .4-.4 2.6-3.6-.6z" fill="${c}" stroke="rgba(0,0,0,.4)" stroke-width=".4"/>`
        + `<path d="M117 36.5Q121.5 36.5 122.6 39L117.5 39.6Z" fill="#fff6d0"/><path d="M5.2 37.5H9.5V40.5H5.2Z" fill="#d22f2f"/><path d="M5 45.5H123V49H5Z" fill="rgba(0,0,0,.25)"/>`
        + (id === 'bmw' ? '<path d="M120.5 41.5h2.5v2.2h-2.5z" fill="#1a1d23"/><path d="M30 46.5h60" stroke="#b4bccb" stroke-width=".6"/>' : id === 'camry' ? '<circle cx="120" cy="44" r="1" fill="#7fb3ff"/>' : ''));
    } else if (id === 'rav4') {
      const body = 'M6 49V32Q7 19.5 16 18.5L80 18Q90 18.5 100 29.5L117 32Q123 34 123 42V49Z';
      d = car(body, 'M13 30V23.5Q14 21.5 19 21.5L42 21.5V30Z M45.5 21.5L69.5 21.5V30L45.5 30Z M73 21.5L80 21.5Q88 22 95.5 30L73 30Z', 'M43.8 21.5V47M71.2 21.5V47M98.5 32V45M8 32.5Q60 31.5 117 33', [26, 101], 10,
        '<path d="M18 17.8H76" stroke="#2a2e36" stroke-width="1.4" stroke-linecap="round"/><rect x="58" y="34" width="5" height="1.3" rx=".6" fill="rgba(0,0,0,.4)"/><rect x="86" y="34" width="5" height="1.3" rx=".6" fill="rgba(0,0,0,.4)"/><path d="M95 30l3.4 .4-.4 2.6-3.6-.6z" fill="' + c + '" stroke="rgba(0,0,0,.4)" stroke-width=".4"/>'
        + '<path d="M117 36.5Q121.5 36.5 122.6 39L117.5 39.6Z" fill="#fff6d0"/><path d="M5.2 30H8V37H5.2Z" fill="#d22f2f"/><path d="M5 44H123V49H5Z" fill="#2a2e36" opacity=".55"/>');
    } else if (id === 'f150') {
      const body = 'M4 49V33H52V30Q54 20.5 60 19.5L82 19.5Q88 20 95 30L118 32Q124 34 124 41V49Z';
      d = car(body, 'M56.5 30Q58.5 22.5 62 22.5L73.5 22.5V30Z M77 22.5L82 22.5Q87 23 91.5 30L77 30Z', 'M75.2 22.5V46M53 30V46M97 32V45M4 36.5H52M6 33V48', [24, 104], 10,
        '<path d="M4 33H52" stroke="#b4bccb" stroke-width="1.2"/><rect x="66" y="33" width="5" height="1.3" rx=".6" fill="rgba(0,0,0,.4)"/><rect x="85" y="33" width="5" height="1.3" rx=".6" fill="rgba(0,0,0,.4)"/><path d="M91 28.5h4.5v4h-4.5z" fill="#1a1d23"/>'
        + '<path d="M118 35H124V40H118Z" fill="#fff6d0"/><path d="M4 35H7V41H4Z" fill="#d22f2f"/><path d="M4 45H124V49H4Z" fill="#b4bccb" opacity=".6"/><path d="M118 41h6v4h-6z" fill="#2a2e36"/>');
    } else if (id === 'scooter') {
      const body = 'M14 48Q14 27 38 26L54 26Q58 26 58 32V42H74Q78 28 84 15L95 13.5Q93 30 112 42V48Z';
      d = `<path d="${body}" fill="${c}"/><path d="${body}" fill="url(#${g}p)"/><path d="M26 26Q38 18.5 54 21.5V26Z" fill="#2b2f38"/><path d="M58 42H74" stroke="#6b7385" stroke-width="1.4"/><path d="M84 15Q82 28 76 41" stroke="rgba(0,0,0,.18)" stroke-width=".8" fill="none"/>`
        + `<path d="M91 14L88 6M83 6H97" stroke="#4a5163" stroke-width="1.8" stroke-linecap="round"/><circle cx="92.5" cy="19" r="2.6" fill="#fff6d0" stroke="#9aa3b5" stroke-width=".6"/><path d="M14 33H18V37H14Z" fill="#d22f2f"/><path d="M95 28L101 48" stroke="#9aa3b5" stroke-width="2.2"/>`
        + `<path d="M18 36Q30 32 42 38" stroke="rgba(0,0,0,.25)" stroke-width=".8" fill="none"/>` + wheel(30, 8) + wheel(101, 8);
    } else if (id === 'rebel') {
      d = `<path d="M10 40Q18 28 36 31" stroke="${c}" stroke-width="4.5" fill="none" stroke-linecap="round"/>` + spoked(26, 46, 11, true) + spoked(101, 46, 11, true)
        + `<path d="M26 46L52 38L76 40M52 38L62 26M84 18L101 46" stroke="#2a2e36" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M84 18L101 46" stroke="#c9ced8" stroke-width="1.6"/>`
        + `<rect x="50" y="33" width="22" height="12" rx="2" fill="#4a5163"/>${[0, 1, 2, 3, 4].map((k) => `<path d="M52 ${35 + k * 2}h18" stroke="#8a93a6" stroke-width=".7"/>`).join('')}<path d="M40 49L94 47" stroke="#c9ced8" stroke-width="2.6" stroke-linecap="round"/><path d="M40 49L94 47" stroke="#fff" stroke-width=".6" opacity=".6"/>`
        + `<path d="M56 27Q66 18 82 22.5L81 29Q66 31 56 31Z" fill="${c}"/><path d="M56 27Q66 18 82 22.5L81 29Q66 31 56 31Z" fill="url(#${g}p)"/><path d="M32 30Q44 35 57 30.5L57 27.5Q44 30 32 26Z" fill="#1a1d23"/>`
        + `<path d="M82 17L88 20L92 13" stroke="#c9ced8" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="91" cy="24" r="3.4" fill="#fff6d0" stroke="#c9ced8" stroke-width="1"/><path d="M10 38h3v3h-3z" fill="#d22f2f"/>`;
    } else { // bike and e-bike
      const e = id === 'ebike', r = e ? 13 : 14;
      d = spoked(30, 44, r, e) + spoked(98, 44, r, e)
        + `<path d="M30 44L60 46L54 24ZM54 24L88 23L60 46" fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/><path d="M88 21L98 44" stroke="${c}" stroke-width="2.4"/><path d="M54 24L52 19" stroke="#4a5163" stroke-width="1.6"/>`
        + `<path d="M46 18.5Q52 16.5 59 18.5L58 20H47Z" fill="#1a1d23"/><path d="M88 21L86 14L95 13" stroke="#4a5163" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M30 44L60 46" stroke="#2a2e36" stroke-width=".8"/>`
        + `<circle cx="60" cy="46" r="3.6" fill="none" stroke="#6b7385" stroke-width="1.4"/><path d="M60 46l4 5h3" stroke="#4a5163" stroke-width="1.4" fill="none"/>`
        + (e ? `<path d="M62 41L84 27" stroke="#2a2e36" stroke-width="6" stroke-linecap="round"/><path d="M64 39.5L82 28" stroke="#4a5163" stroke-width="3" stroke-linecap="round"/><circle cx="66" cy="38" r=".9" fill="#3ddc97"/><path d="M30 30H52M30 30V44" stroke="#4a5163" stroke-width="1.4" fill="none"/><rect x="92" y="17" width="4" height="3" rx="1" fill="#fff6d0"/>` : '');
    }
    return `<span class="vart"><svg viewBox="0 0 128 64" aria-hidden="true">${defs}${shadow}${d}</svg></span>`;
  }
  const withArt = (html, id) => html.replace('<div class="main">', vehArt(id) + '<div class="main">');
  function vehiclesHtml(which) {
    const mins = (m) => ['docks', 'downtown', 'uptown'].map((d) => Math.round(G.DISTRICTS[d].tripMs * m / 60000)).join(' / ');
    const runners = s.workers.filter((w) => w.role === 'runner'), cars = s.cars || [];
    let b = '<div class="list">';
    for (const car of cars) {
      const V = G.VEHICLES[car.model], here = car.city === s.cityId, key = 'car' + car.id;
      const state = car.owed > 0 ? `<span class="warn">Off the road: owes ${money(car.owed)}</span>` : car.shop > 0 ? `<span class="warn">In the shop · ${hm(car.shop)}</span>` : '';
      const who = here ? `<select class="pick" data-cardrv="${car.id}"><option value="">Parked</option><option value="me" ${car.driver === 'me' ? 'selected' : ''}>You drive</option>${runners.map((w) => `<option value="${w.name}" ${car.driver === w.name ? 'selected' : ''}>${w.name} drives</option>`).join('')}</select>` : `<span class="dim">In ${G.CITIES[car.city].name}</span>`;
      const sell = here ? btn(`data-sellcar="${car.id}"`, sellSel === key ? `Sure? ${bmoney(G.carResale(car))}` : `Sell ${bmoney(G.carResale(car))}`, true, sellSel === key ? 'danger sm' : 'ghost sm') : '';
      b += withArt(item(`${V.name}`, `${G.carMonth(V) ? `${money(G.carMonth(V))}/mo insurance, registration & upkeep` : 'no monthly costs'}${V.mpg ? ` · ${V.mpg} mpg` : ''} · ${Math.round((V.miles + (car.driven || 0))).toLocaleString()} mi${state ? '<br>' + state : ''}<div class="carctl">${who}${sell}</div>`, ''), car.model);
    }
    if (which === 'owned' && !cars.length) return hero('🚶', 'On foot for now', `Trips take ${mins(G.FOOT.mult)} min there and back. A ride cuts that (gas each trip, plus insurance and upkeep), and a runner you hand it to gets faster too.`, btn('data-goto="maps:cars"', '🚘 Car dealer'));
    if (which === 'owned') return label('Your vehicles', `<span>${cars.length}</span>`) + b + `</div><div class="list">${item('🚘 Need a ride?', 'The car dealer on the map has bikes, scooters, motorcycles and cars.', btn('data-goto="maps:cars"', 'Dealer', true, 'ghost'))}</div>`;
    b = '<div class="list">';
    for (const id in G.VEHICLES) {
      const V = G.VEHICLES[id], why = G.buyCarBlock(s, id), key = 'buycar' + id;
      const costs = G.carMonth(V) ? `${bmoney(G.carMonth(V))}/mo` : `${bmoney(V.maint)}/mo`;
      b += withArt(item(`${V.name}`, `<span class="vfacts">⏱ ${mins(V.mult)} min · ${costs}${V.mpg ? ` · ${V.mpg} mpg` : ''}</span>${V.desc}<div class="rowctl">${btn(`data-buycar="${id}"`, buySel === key ? `Sure? ${bmoney(V.price)}` : why || `Buy ${bmoney(V.price)}`, !why, buySel === key ? 'danger sm' : 'sm')}</div>`, ''), id);
    }
    return b + '</div>';
  }
  // What each shop on the map sells, by section.
  const SHOP = {
    garden: [['Essentials', ['pot', 'soil', 'seedsnote', 'can', 'timer']], ['Lights & climate', ['light', 'fan', 'tent', 'ac', 'co2']], ['Plant care', ['hygro', 'ph', 'nutes']],
      ['Cutting', ['scissors', 'trimmer']], ['Drying & curing', ['rack', 'dehum', 'jars', 'sealer']], ['Odor control', ['filter']]],
    med: [['Pressing', ['press', 'mixer', 'stamps', 'dyes', 'testkit']], ['Fillers', ['bulk', 'binder', 'coat', 'fillnote']]],
    corner: [['Selling', ['scale', 'bags']]],
    pawn: [['Electronics', ['laptop']]],
    lab: [['Lab gear', ['reactor', 'mantle', 'vacfilter', 'hood', 'rotovap', 'oven', 'analyzer']], ['Finishing', ['capper', 'blotter', 'paper', 'caps']], ['Reagents', ['solv', 'wash', 'cat', 'chemnote']]],
  };

  const views = {
    phone: () => phoneView(),
    stash: () => stockView() + stashHtml(),
    bank: () => bankHtml(true) + billsHtml() + sideJobHtml(),
    garage: () => vehiclesHtml('owned'),
    scanner: () => heatHtml(true) + lawyerHtml(),
    log: () => activityHtml(),
    crew: () => crewView(),
    grow() {
      const press = +s.tools.press > 0 || plugStock() > 0 || (s.task && ['press', 'crush', 'mix'].includes(s.task.kind)), lab = G.labOk(s) || !!s.chem;
      if (!['pots', 'drying', 'press', 'lab'].includes(sub.grow) || (sub.grow === 'press' && !press) || (sub.grow === 'lab' && !lab)) sub.grow = 'pots';
      let h = seg('grow', [['pots', `Pots ${s.pots.filter((p) => G.plantStage(p) === 'ready' || p.state === 'dead').length ? '<i class="badge">!</i>' : ''}`], ['drying', `Drying${s.drying.length ? ` <i class="badge">${s.drying.length}</i>` : ''}`], ...(press ? [['press', 'Press']] : []), ...(lab ? [['lab', `Lab${s.lab && (s.lab.done || s.lab.failed || !s.lab.running) ? ' <i class="badge">!</i>' : ''}`]] : [])]);
      if (sub.grow === 'press') return h + pressView();
      if (sub.grow === 'lab') return h + labView();
      if (sub.grow === 'drying') {
        if (!s.drying.length) return h + `<div class="list">${empty('Nothing drying. Harvest a ready plant (Pots) and the buds hang here for ~1 day, then trim and bag them.')}</div>`;
        const why = G.taskBlock(s, 'trim', 0);
        const trimmers = s.workers.filter((w) => w.task && w.task.kind === 'trim').map((w) => w.name);
        h += label('Drying' + (trimmers.length ? ` <span class="crewl">👷 ${trimmers.join(', ')} trimming</span>` : ''), btn('data-task="trim:0"', why && why !== 'Busy' ? why : `✂️ Trim ${secs(G.actionMs(s, 'trim'))}`, !why, 'sm')) + '<div class="list">';
        // Each batch hangs on its own rack: more branches for a bigger harvest, green while wet, golden when dry.
        h += '</div><div class="racks">';
        s.drying.forEach((d, k) => {
          const prog = Math.max(0, Math.min(1, 1 - d.remaining / G.GROW.dryMs)), step = Math.round(prog * 10) / 10;
          h += `<div class="rack ${d.remaining > 0 ? '' : 'dry'}">${rackSvg(d.wet, step, k)}<div class="rinfo"><b>${G.grams(d.wet)} → ~${G.grams(d.wet / G.GROW.wetRatio)}</b><em class="gr g-${gradeKey(d.q || 1)}">${G.grade(d.q || 1)}</em></div>
            <div class="rbar"><i style="width:${Math.round(prog * 100)}%"></i></div><div class="rtime">${d.remaining > 0 ? `<span class="time" data-live="dry:${k}"></span>` : '<span class="ok">Dry ✓ ready to trim</span>'}</div></div>`;
        });
        return h + '</div>';
      }
      // Two groups: pots that need you now, then pots that are fine.
      const stuck = (p, i) => p.state === 'growing' && p.growth >= G.FLOWER_AT - 0.002 && p.growth < 1 && !G.covered(s, 'timer', i);
      const needs = (p, i) => ['ready', 'dead', 'empty', 'soil'].includes(G.plantStage(p)) || (p.state === 'growing' && p.water < 0.35) || stuck(p, i);
      const order = s.pots.map((p, i) => i), now = order.filter((i) => needs(s.pots[i], i)), fine = order.filter((i) => !needs(s.pots[i], i));
      h += label(`Pots ${s.pots.length}/${G.maxPots(s)}`, `<span>${G.base(s).name} · ~${G.GROW.yieldG} g each</span>`) + '<div class="list">';
      if (!s.pots.length) h += item('No pots yet', 'Buy pots, soil and a watering can at the garden store (Maps); seeds come from your plug', btn('data-goto="maps:garden"', 'Map'));
      else h += `<div class="pad sub">${s.pots.length ? `${now.length} need you · ${fine.length} growing fine · ` : ''}Seeds: ${s.ing.seeds || 0} regular${G.plugHas(s, 'pseeds') || s.ing.pseeds ? ` · ${s.ing.pseeds || 0} premium` : ''}${!(s.ing.seeds || s.ing.pseeds) ? ' · <a data-goto="msgs:@plug">text your plug</a>' : ''}</div>`;
      h += '</div><div class="list potgrid">';
      [...now, ...fine].forEach((i, n) => {
        const p = s.pots[i];
        if (n === now.length && now.length) h += '</div>' + fold('pots:fine', 'Growing fine', '', false, `<span>${fine.length}</span>`) + '<div class="list potgrid">';
        if (now.length && n >= now.length && !isOpen('pots:fine', false)) return; // folded
        const st = G.plantStage(p), kind = NEXT[st], why = G.taskBlock(s, kind, i);
        const txt = why && why !== 'Busy' && why !== 'Not thirsty' ? why : `${ICON[kind]} ${VERB[kind]} ${secs(G.ACTIONS[kind].ms)}`;
        // A ring around the plant fills as it grows; water and health as two small readings beside it.
        const bars = p.state === 'growing' ? `<div class="pstats"><span class="pst w" data-live="wpct:${i}"></span><span class="pst h" data-live="hpct:${i}"></span></div>` : '';
        const w = crewOn(i);
        const tag = (stuck(p, i) ? '<em class="st-dead">Needs a light timer</em>' : `<em class="st-${st}">${STAGE[st]}</em>${p.warned && p.water < 0.15 ? ' <em class="warnt">getting dry</em>' : ''}`) + (p.state === 'growing' && p.gen >= 0.9 ? ' <em class="gr g-top">Premium</em>' : '');
        const plant = p.state === 'growing' ? `<span class="gring s-${st}" data-live="gring:${i}" style="--g:${Math.round(p.growth * 360)}deg">${plantSvg(st, p.growth, p.health, p.water)}</span>`
          : `<span class="gring off s-${st}">${st === 'dead' ? plantSvg('dead', 1, 0) : POT_SVG(st === 'soil')}</span>`;
        h += item(`Pot ${i + 1} ${tag}`, `<div class="potvis">${plant}${bars}</div>`, w >= 0 ? crewTag(w) : btn(`data-task="${kind}:${i}"`, txt, !why), n < now.length && !['empty', 'soil'].includes(st) ? 'need' : '');
      });
      h += '</div>';
      if (s.pots.some((p) => p.state === 'growing')) h += '<p class="legend">Ring: growth · 💧 water · ❤️ health</p>';
      if (s.drying.length) h += `<p class="legend">${s.drying.length} batch${s.drying.length === 1 ? '' : 'es'} drying: see Drying.</p>`;
      return h;
    },
    shop: () => views.upgrades(),
    maps: () => mapsView(),
    realty: () => realtorView(),
    msgs: () => msgsView(),
  };
  // Gear and supplies for sale at a shop on the map, by section.
  function gearHtml(groups) {
      let h = '';
      if ((s.others || []).length && (groups.includes('garden') || groups.includes('med'))) h += `<p class="empty">Gear and pots go to the place you're at: <b>${G.placeName(s)}</b> (Maps to switch).</p>`;
      const tool = (id) => {
        const T = G.TOOLS[id], n = +s.tools[id] || 0, max = G.toolMax(s, id);
        if (!G.toolFits(s, id)) return item(T.name, `${money(T.cost)} · ${T.desc}${n ? `<br>${n} in storage` : ''}`, `<span class="dim">Needs ${baseFor(id).name.toLowerCase()}</span>`, 'locked');
        // Sell back used (half price), two taps.
        const sellB = n ? btn(`data-sellgear="${id}"`, sellSel === id ? 'Sure?' : `Sell ${bmoney(T.cost / 2)}`, true, sellSel === id ? 'danger sm' : 'ghost sm') : '';
        if (!T.covers && id !== 'tent') return item(T.name, `${money(T.cost)} · ${T.desc}`, n ? `<div class="btns col"><span class="ok">Owned ✓</span>${sellB}</div>` : btn(`data-tool="${id}"`, 'Buy', s.cash >= T.cost));
        const cov = T.covers ? `<br>Each covers ${T.covers} pots${T.power ? ` · power ${money(T.power)}/day while running` : ''} · ${Math.min(s.pots.length, n * T.covers)}/${s.pots.length} of your pots covered` : `<br>${n}/${max} tents fit here`;
        return item(`${T.name} <em>${n}${T.covers ? '' : '/' + max}</em>`, `${money(T.cost)} each · ${T.desc}${cov}`, `<div class="btns col">${n >= max ? '<span class="ok">Enough ✓</span>' : btn(`data-tool="${id}"`, '+1', s.cash >= T.cost)}${sellB}</div>`);
      };
      const supply = (id) => {
        const I = G.INGREDIENTS[id], p = s.prices[id];
        const have = I.unit ? `a ${I.unit} · have ${s.ing[id] || 0}` : id in G.FILLERS ? `have ${G.grams(s.ing[id] || 0)} · ${G.FILLERS[id].note}` : id === 'soil' ? `${s.ing.soil} bag${s.ing.soil === 1 ? '' : 's'} · fills 2 pots` : `have ${s.ing[id]}`;
        return item(`${art(id)}${I.name}`, `${money(p)}${id in G.FILLERS ? ' a gram' : ''} · ${have}`, id in G.FILLERS ? qtyRow(`buy:${id}`, id === 'coat' ? 1 : 25, 1, 999, 1) : qtyRow(`buy:${id}`, 1, 1, 99, 1));
      };
      const row = (id) => {
        if (id === 'pot') {
          const full = s.pots.length >= G.maxPots(s);
          const potSell = G.canSellPot(s) ? btn('data-sellgear="pot"', sellSel === 'pot' ? 'Sure?' : `Sell ${bmoney(G.GROW.potCost / 2)}`, true, sellSel === 'pot' ? 'danger sm' : 'ghost sm') : '';
          return item(`Pot <em>${s.pots.length}/${G.maxPots(s)}</em>`, `${money(G.GROW.potCost)} · 5-gallon fabric pot`, `<div class="btns col">${full ? '<span class="ok">Full</span>' : btn('data-pot="1"', '+1', s.cash >= G.GROW.potCost)}${potSell}</div>`);
        }
        if (id === 'seedsnote') return item('Seeds', "Illegal, so not sold here: your plug has them", btn('data-goto="msgs:@plug"', 'Text plug', true, 'ghost'));
        if (id === 'fillnote') return item(`${G.SEEDS.booster.name} & ${G.SEEDS.pbase.name}`, `Stronger fillers aren't sold here: your plug gets them (REP ${G.SEEDS.booster.rep} and ${G.SEEDS.pbase.rep})`, btn('data-goto="msgs:@plug"', 'Text plug', true, 'ghost'));
        if (id === 'chemnote') return item('Precursors', 'Controlled: no store sells them. Your chem contact ships them.', s.chem ? btn('data-goto="msgs:@chem"', 'Text', true, 'ghost') : `<span class="dim">REP ${G.CHEM.rep} + lab space</span>`);
        if (id in G.INGREDIENTS) return supply(id);
        return tool(id);
      };
      const later = [];
      groups.flatMap((g) => SHOP[g]).forEach(([name, ids], n) => {
        const fit = ids.filter((id) => !(id in G.TOOLS) || G.toolFits(s, id));
        later.push(...ids.filter((id) => !fit.includes(id)));
        const gear = fit.filter((id) => id in G.TOOLS), owned = gear.filter((id) => +s.tools[id] > 0).length;
        if (fit.length) h += fold(`shop:${name}`, name, '<div class="list">' + fit.map(row).join('') + '</div>', n === 0, `<span>${gear.length ? `${owned}/${gear.length} owned` : `${fit.length} items`}</span>`);
      });
      if (later.length) h += fold('shop:later', 'Needs a bigger place', '<div class="list">' + later.map(tool).join('') + '</div>', false, `<span>${later.length}</span>`);
      return h;
  }
  // Run planner: pick who you drop off to before you go. Anyone with a red flag or a rumor starts unticked.
  let plan = null;
  const flagged = (c) => (c.flags && c.flags.length) || c.rumor;
  function openPlan(d, k, who) {
    const ks = G.runCands(s, d), first = k == null ? '' : (s.clients[k] || {}).name || '';
    const fr = G.freeRunners(s); // busy yourself? a free runner goes by default
    plan = { d, first, who: who || (s.task && fr.length ? fr[0].name : 'me'), sel: ks.map((i) => s.clients[i]).filter((c) => !flagged(c)).map((c) => c.name).slice(0, G.RUN.max) };
  }
  function planView() {
    const ks = G.runCands(s, plan.d), firstK = s.clients.findIndex((c) => c.name === plan.first);
    plan.sel = plan.sel.filter((n) => ks.some((k) => s.clients[k].name === n)); // gone or taken by a runner: drop it
    const go = G.runStops(s, plan.d, firstK >= 0 && plan.sel.includes(plan.first) ? firstK : undefined, false, plan.sel), fits = new Set(go.map((k) => s.clients[k].name));
    const total = go.reduce((a, k) => { const c = s.clients[k], r = G.itemOf(c); return a + G.orderPrice(s, c.d, Math.min(c.qty, s.prod[r] || 0), r); }, 0);
    const runners = s.workers.filter((w) => w.role === 'runner');
    if (plan.who !== 'me' && !runners.some((w) => w.name === plan.who)) plan.who = 'me'; // let go or arrested
    const me = plan.who === 'me', rw = me ? null : runners.find((w) => w.name === plan.who);
    let h = `<div class="chathead"><button class="back" data-plan="close">‹</button><div class="main"><b>Plan a run</b><span class="sub">${G.districtName(s, plan.d)} · tick who ${me ? "you'll" : `${plan.who} will`} drop off to</span></div></div>`;
    if (runners.length) h += `<div class="pad whogoes"><span class="sub">Who goes</span><span class="chips">${[['me', 'You', !s.task], ...runners.map((w) => [w.name, w.name.split(' ')[0], !w.task])].map(([v, l, free]) => `<button class="chip ${plan.who === v ? 'on' : ''}" data-who="${v}">${l}${free ? '' : ' · out'}</button>`).join('')}</span></div>`;
    h += '<div class="list planlist">';
    if (!ks.length) h += empty('Nobody is waiting here anymore.');
    for (const k of ks) {
      const c = s.clients[k], on = plan.sel.includes(c.name), r = G.itemOf(c), short = on && !fits.has(c.name);
      const flags = [...(c.flags || []).map((f) => `🚩 ${f}`), c.rumor ? `🚩 Street says ${G.pro(c).he} talks to cops` : ''].filter(Boolean);
      h += `<div class="item pick ${on ? 'on' : ''} ${flagged(c) ? 'risky' : ''}" data-rsel="${c.name}"><span class="tick">${on ? '✓' : ''}</span>${avatar(c)}<div class="main"><b>${title(c)} <i class="tt ${c.bought || c.met ? 't-' + (c.tier || 'user') : ''}">${c.bought || c.met ? G.CLIENTS.tiers[c.tier || 'user'].name : 'New'}</i></b>
        <span class="sub">${G.amount(r, c.qty)} · ~${money(G.orderPrice(s, c.d, c.qty, r))} · <span data-live="client:${k}"></span> left${c.bought ? ` · ${c.bought} buy${c.bought === 1 ? '' : 's'}` : ''}</span>${flags.length ? `<span class="sub flagline">${flags.join(' · ')}</span>` : ''}${short ? '<span class="sub warn">Not enough stock (or over 5 stops): skipped</span>' : ''}</div></div>`;
    }
    h += '</div>';
    const why = me ? G.runBlock(s, plan.d) : G.sendBlock(s, plan.who, plan.d), whoK = me ? 'me' : plan.who;
    const goTxt = go.length ? `${me ? 'Go' : `Send ${plan.who.split(' ')[0]}`} · ${go.length} stop${go.length > 1 ? 's' : ''}<small>~${money(total)}${me ? '' : ` (keeps ${Math.round(G.runnerCut(s, rw) * 100)}%)`} · ${G.ride(s, me ? undefined : plan.who).icon} ${Math.round(G.runMs(s, plan.d, go.length, whoK) / 60000)} min</small>` : 'Pick at least one';
    h += `<div class="chatacts"><div class="acts">${btn('data-rungo="1"', goTxt, go.length > 0 && (!why || why === 'Nobody to deliver to'), 'big')}${why === 'Busy' ? '<span class="due">Finish what you\'re doing first, or send a runner</span>' : why === 'Out on a run' ? `<span class="due">${plan.who} is out on a run</span>` : ''}</div></div>`;
    return h;
  }
  function msgsView() {
      // A messaging app: chats (your plug pinned on top, then people asking, newest first), contacts, crew.
      const waiting = G.unreadCount(s);
      if (plan) return planView();
      if (chatSel === PLUG_CHAT) return plugView();
      if (chatSel === CHEM_CHAT && s.chem) return chemView();
      const open = chatSel && s.clients.find((c) => c.name === chatSel);
      if (open) return chatView(open, s.clients.indexOf(open));
      chatSel = '';
      if (!['chats', 'contacts'].includes(sub.msgs)) sub.msgs = 'chats';
      let h = seg('msgs', [['chats', `Chats${waiting ? ` <i class="badge">${waiting}</i>` : ''}`], ['contacts', 'Contacts']]);
      const runnerFor = (name) => s.workers.findIndex((w) => w.task && w.task.kind === 'deliver' && G.stopsOf(w.task).includes(name));
      h += '<div class="list">';
      if (sub.msgs === 'chats') {
        h += `<div class="pad selling"><span class="sub">${sellingLine()} · <a data-goto="stash">change</a></span><span class="chips"><button class="chip ${s.closed ? 'on' : ''}" data-closed="1">${s.closed ? '🔒 No new clients' : '🟢 New clients'}</button>${waiting ? '<button class="chip" data-readall="1">✓ Read all</button>' : ''}</span></div></div><div class="list">`;
        const last = (c) => (c.msgs && c.msgs.length ? c.msgs[c.msgs.length - 1] : null);
        { const P = s.plug, m = last(P), o = P.orders.length;
          h += `<div class="chat pinned ${P.unread ? 'unread' : ''}" data-chat="${PLUG_CHAT}">${plugAvatar()}<div class="main"><b>${P.name} <em>Plug</em></b><span class="sub">${m ? (m.me ? 'You: ' : '') + m.text : ''}</span></div>${o ? `<span class="due">📦 <span data-live="plug:0"></span></span>` : `<span class="time">${m ? ago(m.t) : ''}</span>`}</div>`; }
        if (s.chem) { const C = s.chem, m = last(C), o = C.orders.length;
          h += `<div class="chat pinned ${C.unread ? 'unread' : ''}" data-chat="${CHEM_CHAT}">${chemAvatar()}<div class="main"><b>${C.name} <em>Chem</em></b><span class="sub">${m ? (m.me ? 'You: ' : '') + m.text : ''}</span></div>${o ? `<span class="due">📦 ${o}</span>` : ''}</div>`; }
        if (!s.clients.length) h += empty('No one else yet. Word gets around: people will find your number.');
        const rows = s.clients.map((c, k) => [c, k]).sort((a, b) => (b[0].want > 0) - (a[0].want > 0) || (a[0].want > 0 ? a[0].want - b[0].want : ((last(b[0]) || {}).t || 0) - ((last(a[0]) || {}).t || 0)));
        let sec = '';
        for (const [c, k] of rows) {
          const m = last(c), rk = runnerFor(c.name), now = c.want > 0 || rk >= 0 ? 'Waiting on you' : 'Earlier';
          if (now !== sec) { sec = now; h += `<div class="sec">${now}</div>`;
            if (now === 'Waiting on you') { const fr = G.freeRunners(s), runs = Object.keys(G.DISTRICTS).filter((d) => G.runStops(s, d).length > 1 && (!G.runBlock(s, d) || (fr.length && !G.sendBlock(s, fr[0].name, d))));
              if (runs.length) h += `<div class="pad runs">${runs.map((d) => { const n = G.runStops(s, d).length; return btn(`data-run="${d}"`, `${G.ride(s).icon} Run · ${G.districtName(s, d)}<small>${n} stops · ${Math.round(G.runMs(s, d, n) / 60000)} min</small>`, true, 'sm'); }).join('')}</div>`; } }
          const right = rk >= 0 ? `<span class="crew">🚶 <span data-live="wtask:${rk}"></span></span>` : c.want > 0 ? `<span class="due"><span data-live="client:${k}"></span></span>` : `<span class="time">${m ? ago(m.t) : ''}</span>`;
          h += `<div class="chat swipe ${G.unread(c) ? 'unread' : ''}" data-chat="${c.name}" data-k="${k}">${avatar(c)}<div class="main"><b>${title(c)} <i class="tt ${c.bought || c.met ? 't-' + (c.tier || 'user') : ''}">${c.bought || c.met ? G.CLIENTS.tiers[c.tier || 'user'].name : 'New'}</i></b><span class="sub">${m ? (m.me ? 'You: ' : '') + m.text : ''}</span></div>${right}</div>`;
        }
      } else if (sub.msgs === 'contacts') {
        h += '</div>' + turfHtml() + '<div class="list">';
        const saved = s.clients.filter((c) => c.saved).sort((a, b) => a.name.localeCompare(b.name)), unknown = s.clients.filter((c) => !c.saved);
        if (!s.clients.length) h += empty('No contacts yet.');
        let letter = '';
        for (const c of saved) {
          const L = c.name[0].toUpperCase();
          if (L !== letter) { letter = L; h += `<div class="az">${L}</div>`; }
          h += `<div class="chat" data-chat="${c.name}">${avatar(c)}<div class="main"><b>${c.name}${(c.bought || 0) >= G.CREW.trustBuys ? ' <em>★</em>' : ''}</b><span class="sub">${c.nick ? `“${c.nick}” · ` : ''}${prefs(c)}</span></div></div>`;
        }
        if (unknown.length) {
          h += '</div>' + fold('contacts:unknown', 'Unknown numbers', '', false, `<span>${unknown.length}</span>`) + '<div class="list">';
          if (isOpen('contacts:unknown', false)) for (const c of unknown) h += `<div class="chat" data-chat="${c.name}">${avatar(c)}<div class="main"><b>${c.phone}</b><span class="sub">${c.met ? `Says ${G.pro(c).he}'s ${c.name} · save to add` : 'Never dealt with'} · ${G.districtName(s, c.d)}</span></div></div>`;
        }
        if (s.clients.length) h += `<p class="empty">Save a number once you've dealt with them and trust they're legit. Only saved contacts with ${G.CREW.trustBuys}+ buys (★) can be hired.<br>New people find you by word of mouth: about every ${G.dur(G.walkInMs(s)).replace(/ \d+s$/, '')} right now, sooner the more you sell and the higher your REP, and happy clients send friends. How many you can hold depends on your market (top of Contacts).<br>🚩 Some numbers are undercover cops: watch for red flags and block them.</p>`;
      }
      return h + '</div>';
  }
  // Your market: no fixed cap. Each neighborhood's buyers, your share against rival dealers, your service.
  function turfHtml() {
    const ds = Object.keys(G.TURF.pool).filter((d) => G.districtOpen(s, d)), sv = G.serviceOf(s);
    const svWord = sv >= 0.8 ? 'Great' : sv >= 0.6 ? 'Good' : sv >= 0.4 ? 'Slow' : 'Bad';
    const have = ds.reduce((a, d) => a + G.turfHave(s, d), 0), room = ds.reduce((a, d) => a + G.turfRoom(s, d), 0);
    const rows = ds.map((d) => { const h = G.turfHave(s, d), r = G.turfRoom(s, d), rv = G.rivalAt(s, d), over = h > r;
      return `<div class="turfrow"><div class="tn"><b>${G.districtName(s, d)}</b><small>${G.turfPool(s, d)} buyers · rivals <em class="rv rv-${G.rivalWord(rv).toLowerCase()}">${G.rivalWord(rv)}</em></small></div>
        <div class="tb"><div class="mb"><i style="width:${Math.min(100, Math.round((h / Math.max(1, r)) * 100))}%" class="${over ? 'over' : ''}"></i></div><span>${h}/${r}${over ? ' · <b class="warnt">losing clients</b>' : ''}</span></div></div>`; }).join('');
    const body = `<div class="pad turf"><div class="svc"><span>Your service</span><div class="mb"><i style="width:${Math.round(sv * 100)}%"></i></div><b>${svWord}</b></div>${rows}
      <p class="sub">Each neighborhood only has so many buyers, and rival dealers want them too. Answer fast and deliver to grow your share; leave people hanging and rivals take them. Higher REP grows it too.</p></div>`;
    return fold('msgs:turf', 'Your market', body, false, `<span>${have}/${room} clients · service ${svWord.toLowerCase()}</span>`);
  }
  // Crew app: two departments. Growers grouped by where they're working, runners by out or free. Each person is one
  // row; tap it for their ID card with their stats and controls.
  let crewOpen = '';
  function crewDoing(w, k) {
    const cl = w.task && s.clients.find((c) => c.name === w.task.client);
    if (w.task) return `${w.task.kind === 'deliver' ? 'Delivering to ' + (cl ? G.who(cl) : w.task.client) + (G.stopsOf(w.task).length > 1 ? ` +${G.stopsOf(w.task).length - 1} more` : '') : G.ACTIONS[w.task.kind].name} · <span data-live="wtask:${k}"></span>`;
    if (w.role === 'runner') return s.low ? 'Lying low with you' : `${w.runs || 0} ${w.runs === 1 ? 'delivery' : 'deliveries'} · earned ${money(w.earned || 0)}`;
    return w.shift > 0 ? (!s.tools.can && s.pots.some((p) => p.state === 'growing') ? 'Needs a watering can' : 'All caught up') : `${money(G.CREW.roles.grower.wagePerHour)}/h, not booked`;
  }
  function crewRow(w, k) {
    const runner = w.role === 'runner', open = crewOpen === w.name, R = G.CREW.roles;
    const pill = w.role === 'runner' ? (w.task ? '<span class="cst go">Out</span>' : '<span class="cst">Free</span>') : w.shift > 0 ? `<span class="cst go"><span data-live="shift:${k}"></span></span>` : '<span class="cst off">Off</span>';
    const av = avatar({ name: w.name, sex: w.sex, saved: true, met: true, tier: (s.clients.find((c) => c.name === w.name) || {}).tier || 'regular' });
    let h = `<button class="crow${open ? ' on' : ''}" data-crewopen="${w.name}" aria-expanded="${open}">${av}<span class="cmain"><b>${w.name}</b><span class="sub">${crewDoing(w, k)}</span></span>${pill}<i class="chev">${open ? '⌄' : '›'}</i></button>`;
    if (!open) return h;
    const st = runner ? [[w.runs || 0, 'deliveries'], [money(w.earned || 0), 'earned'], [`${Math.round(G.runnerCut(s, w) * 100)}%`, 'cut']]
      : [[money(R.grower.wagePerHour), 'per hour'], [w.shift > 0 ? `<span data-live="shift:${k}"></span>` : 'Off', 'shift left'], [w.task ? 'Working' : 'Idle', 'status']];
    const no = String(1000 + ((w.name.length * 7919 + k * 131) % 9000));
    const ctl = `${runner ? '' : qtyRow(`shift:${k}:${w.name}`, 4, 1, G.CREW.maxShiftH, 1)}${btn(`data-fire="${k}"`, fireSel === w.name ? 'Sure? Let go' : 'Let go', true, fireSel === w.name ? 'danger sm' : 'ghost sm')}`;
    return h + `<div class="idcard r-${w.role}"><div class="idstrip"><span>CREW ID</span><span>${R[w.role].name.toUpperCase()} · #${no}</span></div><div class="idstats">${st.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div><div class="idctl">${ctl}</div></div>`;
  }
  function crewView() {
    const R = G.CREW.roles, pc = Math.round(R.runner.cut * 100), W = s.workers.map((w, k) => [w, k]);
    if (!W.length) return hero('👥', 'No crew yet', `Saved contacts you trust (★, ${G.CREW.trustBuys}+ buys) can be hired from their chat. <b>Grower</b>: ${money(R.grower.wagePerHour)}/h for grow chores. <b>Runner</b>: delivers when you send them, for ${pc}% of each sale.`, btn('data-goto="msgs:contacts"', 'Contacts'));
    const gr = W.filter(([w]) => w.role !== 'runner'), rn = W.filter(([w]) => w.role === 'runner'), on = gr.filter(([w]) => w.shift > 0), off = gr.filter(([w]) => !(w.shift > 0)), out = rn.filter(([w]) => w.task), free = rn.filter(([w]) => !w.task);
    const group = (name, list) => (list.length ? `<div class="chead"><span>${name}</span><span>${list.length}</span></div>${list.map(([w, k]) => crewRow(w, k)).join('')}` : '');
    const canHire = s.clients.filter((c, k) => c.saved && G.canHire(s, k)).length, room = G.CREW.max - W.length;
    const hire = (what) => `<div class="chire"><span>${room <= 0 ? `Crew is full (${G.CREW.max})` : canHire ? `${canHire} trusted contact${canHire === 1 ? '' : 's'} you could hire` : `Hire contacts with ${G.CREW.trustBuys}+ buys (★)`}</span>${room > 0 ? btn('data-goto="msgs:contacts"', `Find a ${what}`, true, 'ghost sm') : ''}</div>`;
    // Growers: on shift by place, then off shift (book them all at once).
    const places = [...new Set(on.map(([w]) => w.at || s.placeId))], pname = (id) => G.placeName(G.allPlaces(s).find((P) => P.placeId === id) || s);
    let g = places.map((id) => group(`On shift · ${pname(id)}`, on.filter(([w]) => (w.at || s.placeId) === id))).join('') + group('Off shift', off);
    if (off.length > 1) g += `<div class="cbook"><span>Book all ${off.length} here<small>paid up front, they come to ${G.placeName(s)}</small></span>${qtyRow('shiftall', 4, 1, G.CREW.maxShiftH, 1)}</div>`;
    let h = `<div class="ctop"><div><b>${on.length}<small>/${gr.length}</small></b><span>growers on shift</span></div><div><b>${out.length}<small>/${rn.length}</small></b><span>runners out</span></div><div><b>${W.length}<small>/${G.CREW.max}</small></b><span>crew</span></div></div>`;
    h += fold('crew:grow', 'Growers', `<div class="list cdept d-grower">${g || empty('Nobody yet. Growers fill, plant, water, harvest and trim on their own during a paid shift.')}${hire('grower')}</div>`, true, `<span>${gr.length ? `${on.length} on shift · ${off.length} off` : 'none'}</span>`);
    h += fold('crew:run', 'Runners', `<div class="list cdept d-runner">${group('Out on a run', out) + group(s.low ? 'Lying low' : 'Free to send', free) || empty(`Nobody yet. Runners sell for you: they deliver when you send them, for ${pc}% of each sale.`)}${hire('runner')}</div>`, true, `<span>${rn.length ? `${out.length} out · ${free.length} free` : 'none'}</span>`);
    h += fold('crew:how', 'How crew works', `<div class="list"><p class="empty crewnote">Growers: type hours and book, paid up front. They work at the place you're in when you book them, and finish the job in hand when the shift ends.<br>Runners only go when you send them: Send in a client's chat, or pick who goes on a run. They keep ${pc}% of each sale; you get the rest. They stop while you lie low.</p></div>`, false);
    return h;
  }
  // Upgrades: one card each with level pips (filled = owned, hollow = this place allows, dim = needs a bigger place)
  // and what the next level changes, now → next.
  const UPIC = { stash: '🗄️', drip: '💧' };
  views.upgrades = function () {
    let h = '';
    for (const id in G.UPGRADES) {
      const u = G.UPGRADES[id], l = s.up[id] || 0, cap = G.upgradeCap(s, id), c = u.cost(l);
      const pips = Array.from({ length: u.max }, (_, k) => `<i class="${k < l ? 'on' : k < cap ? '' : 'lock'}"></i>`).join('');
      let now = '', next = '';
      if (id === 'stash') { const per = G.stashCap(s) / (1 + l); now = `${Math.round(G.stashCap(s) * 10) / 10} L`; next = `${Math.round(per * (2 + l) * 10) / 10} L`; }
      else if (id === 'drip') { const w = G.GROW.waterMs / G.HOUR; now = `${Math.round(w * Math.pow(1.5, l))} h`; next = `${Math.round(w * Math.pow(1.5, l + 1))} h`; }
      const what = { stash: 'Hidden space', drip: 'Water lasts' }[id] || '';
      const right = l >= u.max ? '<span class="maxed">Max</span>' : l >= cap ? '<span class="dim sm">Needs a bigger place</span>' : btn(`data-up="${id}"`, `Upgrade · ${money(c)}`, s.cash >= c, 'sm');
      h += `<div class="upcard"><div class="uphead"><span class="upic">${UPIC[id] || '🛠️'}</span><div class="main"><b>${u.name}</b><span class="sub">${u.desc}</span></div></div>
        <div class="uprow"><div class="pips">${pips}<span>${l}/${u.max}</span></div>${l < u.max ? `<div class="nn"><span>${what}</span><b>${now}</b><em>→</em><b class="ok">${next}</b></div>` : `<div class="nn"><span>${what}</span><b class="ok">${now}</b></div>`}</div>
        <div class="upact">${right}</div></div>`;
    }
    return h;
  };

  // Scanner › Lawyer: a monthly retainer, pick a tier from the list.
  function lawyerHtml() {
    const L = G.LAWYERS, cur = s.up.lawyer || 0;
    if (qin.lawyer == null || +qin.lawyer === cur) qin.lawyer = String(cur ? Math.min(cur + 1, L.length - 1) : 1);
    const t = +qin.lawyer, why = G.lawyerBlock(s, t);
    const opts = L.map((x, k) => `<option value="${k}" ${k === t ? 'selected' : ''}>${k ? `${x.name} · $${Math.round(x.month).toLocaleString('en-US')}/mo` : 'No lawyer'}${k === cur ? ' ✓' : ''}</option>`).join('');
    const go = t === 0 ? 'Let go' : cur ? (t > cur ? 'Upgrade' : 'Switch') : 'Hire';
    const b = `<div class="list">${cur ? item(L[cur].name, `${L[cur].desc} ${money(L[cur].month)}/mo · next bill in <span data-live="lawyerdue"></span>`, '').replace('<div class="main">', `<span class="av face lawyer">${faceSvg(L[cur].name + ' Esq', 'lawyer')}</span><div class="main">`) : ''}
      <div class="pad"><span class="sub">Each tier cools heat 2/h faster and lowers a big name's heat floor by 5. Billed every 30 days from the bank, then cash; first month paid when you hire. Can't pay and they drop you.</span><div class="qtyrow offer"><select data-q="lawyer">${opts}</select>${btn('data-lawyer="1"', why && !/^Need/.test(why) ? why : t ? `${go} ${money(L[t].month)}` : go, !why, t ? '' : 'ghost')}</div></div></div>`;
    return fold('home:lawyer', 'Lawyer', b, true, `<span>${cur ? `${L[cur].name} · ${money(L[cur].month)}/mo` : 'None'}</span>`);
  }

  // Menu sections.
  // "Selling: Weed, Xanax", or a count once the list would wrap.
  function sellingLine() {
    const on = ['weed', ...Object.keys(G.PLUG)].filter((r) => G.selling(s, r)).map((r) => (r === 'weed' ? 'Weed' : G.PLUG[r].name));
    return !on.length ? 'Selling nothing' : on.length > 3 ? `Selling ${on.length} products` : 'Selling: ' + on.join(', ');
  }
  function activityHtml() {
    const groups = { all: null, sale: ['sale'], grow: ['grow'], client: ['client'], other: ['crew', 'heat', 'news', 'base', 'system'] };
    const rows = s.log.filter((l) => !groups[sub.log] || groups[sub.log].includes(l.cat));
    return seg('log', [['all', 'All'], ['sale', lineIco('sale')], ['grow', lineIco('grow')], ['client', lineIco('client')], ['other', 'Other']])
      + (rows.length ? timeline(rows) : '<div class="list">' + empty('Nothing here yet.') + '</div>');
  }
  // Activity grouped by day, like a phone's notification history.
  function timeline(rows) {
    // The same line more than once in a day shows once (the latest), with a count.
    const count = {};
    for (const l of rows) { const key = dayName(l.t) + '|' + l.msg; count[key] = (count[key] || 0) + 1; }
    let h = '', day = ''; const shown = new Set();
    for (const l of rows) {
      const d = dayName(l.t), key = d + '|' + l.msg;
      if (shown.has(key)) continue; shown.add(key);
      if (d !== day) { h += (day ? '</div>' : '') + `<div class="tlday">${d}</div><div class="list tl">`; day = d; }
      h += `<div class="logline c-${l.cat}"><span class="li">${CAT[l.cat] || '•'}</span><span class="lm">${l.msg}${count[key] > 1 ? ` <em class="xn">×${count[key]}</em>` : ''}</span><span class="lt">${tod(l.t)}</span></div>`;
    }
    return h + '</div>';
  }
  function helpHtml() {
    const sec = (k, t, items) => fold(k, t, `<div class="list help"><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></div>`, false, `<span>${items.length}</span>`);
    return [
      sec('help:around', 'Getting around', [
        `<b>Home</b>: the Today card shows who's waiting, plants that need you and bills due. The bar at the bottom is back ◀, home ● and ☰ (settings, help).`,
        `<b>Messages</b>: clients, your plug and your chem contact. Swipe a chat right to deliver, left to mark it read.`,
        `<b>Grow</b>: pots, drying, the pill press and the Lab. <b>Stash</b>: what you have, street prices, what you're selling, the secret stash.`,
        `<b>Maps</b>: your places, the shops and the airport. <b>Listings</b>: buildings to rent or buy.`,
        `<b>Bank</b>, <b>Garage</b>, <b>Crew</b>, <b>Scanner</b> (heat, police, lawyer), <b>Upgrades</b>, <b>Activity</b>. Tap a section header to fold it.`]),
      sec('help:grow', 'Growing', [
        `<b>Steps</b>: fill a pot, plant, water (lasts ~1 day), harvest after ~7 watered days, dry 1 day, trim. About 100 g a healthy plant. 1 real hour ≈ 4 plant days.`,
        `<b>Watering</b>: a dry plant stops growing and dies after ~1 day (never while you're away). You do one chore at a time.`,
        `<b>Quality</b> (Schwag, Mids, Good, Top shelf) comes from seed genetics, plant health and drying gear. Better weed sells for more and builds REP.`,
        `<b>Gear</b> comes from the shops on the map. A light timer is needed to flower; bulky gear covers a few pots each, and bigger places fit more.`]),
      sec('help:lab', 'Pressing & the Lab', [
        `<b>Press</b> (pill press from the medical supply store): crush pills into powder, pour it in the bowl with fillers (by weight), mix, then press. An uneven bowl makes duds and hot pills: stir it a few times or get a mixer. Name a batch to save the recipe.`,
        `<b>Fillers</b>: more pills but weaker (Pressadine, Calvexa), better looking (Quellex Coat), full strength (Velorin Base) or much stronger but risky (Sorvane).`,
        `<b>Lab</b> (Grow › Lab, needs a warehouse or farmhouse): gear from Apex Scientific Supply, controlled precursors from your chem contact. Each stage runs on the real clock and adds a little heat.`,
        `<b>Batches</b> can fail or come out toxic; a fume hood and better gear help. Xanax and Adderall come out as powder to press; MDMA, LSD, meth and cocaine are ready to sell.`,
        `<b>Sick clients</b> cost REP and stay away longer; rarely someone dies (big heat). Test kits show the risk.`]),
      sec('help:sell', 'Selling', [
        `<b>Plug</b> (pinned in Messages): text an order, pay up front, it's dropped off in 2–4 h. Unlocks with REP, cheapest first: Xanax, LSD 55, Adderall 60, MDMA 65, meth 68, cocaine 72.`,
        `<b>Clients</b> text between 10 am and midnight and wait a few hours to a day. They only ask for what you're selling (switch it in Stash). Ignore them 3 times and they leave.`,
        `<b>Buyers</b>: light users, heavy users, dealers (REP 40) and wholesale (REP 70). Bigger orders pay less per gram. Keep them happy (full orders, decent quality) and light users, heavy users and dealers order a bit more every few buys, up to double their tier's biggest order. ★ marks the ones you trust.`,
        `<b>How many</b> you can keep depends on your market (Messages › Contacts): each neighborhood has so many buyers and rival dealers want them too. Answer fast to grow your share.`,
        `<b>Delivering</b> takes 40–80 min on foot there and back; a vehicle is faster but costs gas and monthly bills. <b>Runs</b> cover several people in one neighborhood (up to 5 stops).`,
        `<b>Runners</b> deliver when you send them (Send in a chat, or pick who goes on a run) for ${Math.round(G.CREW.roles.runner.cut * 100)}% of each sale. Swamped? Tap 🟢 New clients to pause new numbers.`,
        `<b>Market</b>: droughts push prices up, floods push them down, for 2–5 days (shown in Stash).`]),
      sec('help:ops', 'Your operation', [
        `<b>Places</b>: each one sets pot space, crew, what gear fits and lab space, and bills rent (or property tax if owned), power and water every 30 days.`,
        `<b>Unpaid bills</b> come out of new cash; 30 days late gets you evicted from a rental, or the power cut at a place you own.`,
        `<b>Cities</b>: more open with REP. Cash, product and supplies stay in the city you leave them in; the Bank and the Flight bag move them. Crew and REP come with you.`,
        `<b>Crew</b>: saved contacts with ${G.CREW.trustBuys}+ buys (★) can be hired. Growers do chores for $${G.CREW.roles.grower.wagePerHour}/h during a booked shift (urgent ones first, then they top up every pot); runners deliver for a cut when you send them.`,
        `<b>Broke?</b> Work a shift (Bank) or sell gear back for half.`]),
      sec('help:heat', 'Heat & cops', [
        `<b>Heat</b> comes only from busts, deaths, a big name (REP over 80), big cash deposits and Lab stages. More heat means more undercover cops among new clients.`,
        `<b>Undercover cops</b> pose as clients. You can't tell at first: 🚩 red flags only show after you've dealt with someone, and honest people (nervous ones especially) can seem off too. One or two flags could be anyone; three is a cop. Street rumors are a coin flip. Referrals are safer.`,
        `<b>Busts</b>: selling to a cop costs that deal and a fine. A runner who gets caught is arrested instead.`,
        `<b>Raids</b>: over 50 heat, police build a case on your biggest place. If it completes, they seize its plants, gear and product. The secret stash is never found.`,
        `<b>Cooling off</b>: heat drops over time, faster with a Lawyer (monthly retainer) and 3× faster while you lie low (Scanner).`]),
    ].join('');
  }


  // Money pop: when a sale lands, the cash flashes and what you actually keep (after any runner's cut) floats up.
  let lastEarned = null;
  function moneyPop() {
    const e = ((s.stats && s.stats.earned) || 0) - ((s.stats && s.stats.cuts) || 0); // your share of sales so far
    if (lastEarned !== null && e > lastEarned + 0.004 && !document.hidden) {
      const el = document.createElement('i'); el.className = 'mpop'; el.textContent = '+' + money(e - lastEarned);
      const box = $('cash').parentNode; box.appendChild(el); setTimeout(() => el.remove(), 1300);
      $('cash').classList.remove('gain'); void $('cash').offsetWidth; $('cash').classList.add('gain');
    }
    lastEarned = e;
  }
  function render() {
    moneyPop();
    $('cash').textContent = money(s.cash);
    $('bank').textContent = money(s.bank || 0);
    $('heat').textContent = Math.round(s.heat);
    $('heat').className = s.heat >= 80 ? 'hot' : s.heat >= 50 ? 'warm' : '';
    $('rep').textContent = Math.round(s.rep);
    $('heatfill').style.width = s.heat + '%';
    // Only rebuild the view when it changed: replacing buttons mid-press drops clicks.
    const html = (tab === 'phone' ? '' : appTop()) + busy() + views[tab]();
    document.body.classList.toggle('onhome', tab === 'phone');
    document.body.classList.toggle('inchat', tab === 'msgs' && (!!chatSel || !!plan));
    const f = document.activeElement, typing = f && f.dataset && f.dataset.q && f.tagName === 'INPUT' && $('view').contains(f);
    if (html !== lastHtml && !typing) { $('view').innerHTML = html; lastHtml = html; }
    trackNav();
    updateLive();
    awayView();
  }
  // "While you were away" card, shown once after time away until you close it.
  let awayShown = null;
  const roughly = (ms) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`; };
  // Away lines carry an emoji from game.js; show the matching tinted line icon instead.
  const AWAY_IC = { '💵': 'sale', '📱': 'client', '💬': 'client', '👋': 'client', '🤝': 'sale', '✂️': 'cut', '🌿': 'grow', '💧': 'drop', '🏠': 'base', '🧾': 'base', '📦': 'box', '🚨': 'heat', '👥': 'crew', '😴': 'moon' };
  const awayIc = (e) => { const k = AWAY_IC[e]; return k ? `<span class="ic ti-${k}">${lineIco(k)}</span>` : `<span class="ic">${e}</span>`; };
  function awayView() {
    const A = s.away || null;
    if (A === awayShown) return;
    awayShown = A;
    const el = $('away');
    if (!A) { el.hidden = true; el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><b>While you were away</b><span class="sub">${roughly(A.gap)} · cash ${A.net >= 0 ? '+' : ''}${money(A.net)}</span>
      <ul>${A.lines.length ? A.lines.map(([i, t]) => `<li>${awayIc(i)}<span>${t}</span></li>`).join('') : `<li>${awayIc('😴')}<span>Quiet. Nothing much happened.</span></li>`}</ul>${btn('data-away="1"', 'Got it')}</div>`;
    el.hidden = false;
  }

  const pct = (f) => Math.max(0, Math.min(100, f * 100)) + '%';
  function updateLive() {
    document.querySelectorAll('[data-live]').forEach((el) => {
      const [k, i] = el.dataset.live.split(':'), p = s.pots[+i];
      if (k === 'tasktime' && s.task) el.textContent = secs(s.task.remaining);
      else if (k === 'lab' && s.lab) el.textContent = secs(s.lab.remaining);
      else if (k === 'labbar' && s.lab && s.lab.total) el.style.width = pct(1 - s.lab.remaining / s.lab.total);
      else if (k === 'gring' && p) el.style.setProperty('--g', Math.round(Math.min(1, p.growth) * 360) + 'deg');
      else if ((k === 'wpct' || k === 'hpct') && p) { const v = k === 'wpct' ? p.water : p.health, txt = `${k === 'wpct' ? '💧' : '❤️'} ${Math.round(v * 100)}%`; if (el.textContent !== txt) el.textContent = txt; el.classList.toggle('low', v < (k === 'wpct' ? 0.25 : 0.6)); }
      else if (k === 'taskbar' && s.task) el.style.width = pct(1 - s.task.remaining / s.task.total);
      else if (k === 'wtask' && s.workers[+i] && s.workers[+i].task) el.textContent = secs(s.workers[+i].task.remaining);
      else if (k === 'client' && s.clients[+i]) el.textContent = secs(s.clients[+i].want);
      else if (k === 'dry' && s.drying[+i]) el.textContent = secs(s.drying[+i].remaining);
      else if (k === 'hhmm') { const v = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, ''); if (el.textContent !== v) el.textContent = v; }
      else if (k === 'lawyerdue') el.textContent = secs(s.lawyerDue || 0);
      else if (k === 'rentdue') el.textContent = secs(s.rent.due);
      else if (k === 'plugdebt' && s.plug.debt) el.textContent = secs(s.plug.debt.due);
      else if (k === 'plug' && s.plug.orders[+i]) el.textContent = secs(s.plug.orders[+i].eta);
      else if (k === 'shift' && s.workers[+i]) el.textContent = secs(s.workers[+i].shift);
      else if (k === 'evict') el.textContent = secs(G.EVICT_MS - s.rent.late);
      else if (p && k in p) el.style.width = pct(p[k]);
    });
  }

  // ---- Maps: a drawn map of the city you're in, with a pin for each place you can go ----
  // x/y are percent of the map. Shops sell instantly once you open them (no trip).
  const SPOTS = {
    places:  { icon: '📍', short: 'Home', x: 30, y: 44, hood: 'downtown', desc: () => `${G.allPlaces(s).filter((P) => (P.city || 'columbus') === s.cityId).length} of your places here · bills, base, go between them` },
    garden:  { icon: '🌱', short: 'Hydro', x: 40, y: 66, hood: 'downtown', name: 'Green Thumb Hydro', desc: () => 'Pots, soil, lights, climate, drying, odor control' },
    med:     { icon: '💊', short: 'Medical', x: 63, y: 32, hood: 'downtown', name: 'Westside Medical Supply', desc: () => 'Pill press, stamps, dyes, test kits, fillers' },
    corner:  { icon: '🏪', short: 'Corner', x: 15, y: 62, hood: 'docks', name: 'Corner Mart', desc: () => 'Baggies and scales' },
    lab:     { icon: '🧪', short: 'Lab supply', x: 66, y: 64, hood: 'downtown', name: 'Apex Scientific Supply', desc: () => 'Lab gear, solvents, catalysts, blotter, capsules' },
    pawn:    { icon: '💰', short: 'Pawn', x: 27, y: 84, hood: 'docks', name: 'Cash & Pawn', desc: () => 'Used laptops' },
    cars:    { icon: '🚘', short: 'Dealer', x: 83, y: 46, hood: 'uptown', name: 'Auto Sales', desc: () => 'Bikes, scooters, motorcycles and cars' },
    airport: { icon: '✈️', short: 'Airport', x: 86, y: 84, hood: '', name: 'Airport', desc: () => 'Flights to other cities, your flight bag' },
  };
  const cityShort = () => G.city(s).name.split(',')[0];
  const spotName = (id) => (id === 'places' ? 'Your places' : id === 'cars' ? `${cityShort()} Auto Sales` : id === 'airport' ? `${cityShort()} Airport` : SPOTS[id].name);
  const spotBadge = (id) => (id === 'places' && (s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0)) ? '!' : '');
  // A realistic night street map, drawn once per city (seeded, so each city keeps its own layout):
  // river with banks and a bridge, parks with trees, a street grid with building footprints,
  // avenues and freeways with casings, a rail line, airport runways, street names, compass and scale.
  const MAPC = {}, RIVERS = { columbus: 'Scioto River', atlanta: 'Chattahoochee', chicago: 'Chicago River', miami: 'Miami River', la: 'LA River', nyc: 'East River' };
  const FWYS = { columbus: [70, 71], atlanta: [20, 75], chicago: [90, 94], miami: [395, 95], la: [10, 110], nyc: [78, 278] };
  const STREETS = { columbus: ['Broad St', 'High St', 'Main St', 'Long St', '5th Ave'], atlanta: ['Peachtree St', 'Ponce de Leon', 'North Ave', 'Spring St', 'Edgewood Ave'], chicago: ['Madison St', 'State St', 'Lake St', 'Halsted St', 'Grand Ave'], miami: ['Flagler St', 'Biscayne Blvd', 'SW 8th St', 'NW 2nd Ave', 'Coral Way'], la: ['Sunset Blvd', 'Broadway', 'Olympic Blvd', 'Figueroa St', 'Wilshire Blvd'], nyc: ['Canal St', 'Broadway', 'Houston St', 'Bowery', 'Delancey St'] };
  function mapSvg() {
    const cid = s.cityId || 'columbus';
    if (!MAPC[cid]) MAPC[cid] = buildMap(cid);
    const hood = (d) => G.districtName(s, d);
    return MAPC[cid].replace('%D1', hood('docks')).replace('%D2', hood('downtown')).replace('%D3', hood('uptown'));
  }
  function buildMap(cid) {
    let seed = [...cid].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    const f = (n) => Math.round(n * 10) / 10;
    // river: centre line from the left edge, under the Riverfront, out the bottom
    const RV = [[-10, 214], [40, 212], [90, 226], [140, 238], [180, 262], [206, 300], [214, 320]];
    const riverD = 'M' + RV.map((p) => p.join(' ')).join(' L');
    const distSeg = (x, y, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - u * dx, y - ay - u * dy); };
    const nearRiver = (x, y, w) => RV.some((p, i) => i && distSeg(x, y, RV[i - 1], p) < w);
    const PARKS = [[300, 8, 96, 56], [128, 150, 30, 24], [20, 254, 60, 40]]; // x y w h
    const inRect = (x, y, [rx, ry, rw, rh], m = 0) => x > rx - m && x < rx + rw + m && y > ry - m && y < ry + rh + m;
    const AIR = [300, 220, 100, 80];
    const FH = [[-10, 113], [120, 112], [240, 113], [297, 110], [410, 104]], FV = [[297, -10], [297, 110], [298, 170], [306, 214], [326, 238]];
    const smooth = (P) => 'M' + P[0].join(' ') + P.slice(1).map((p, i) => { const q = P[i]; return ` Q${q[0]} ${q[1]} ${(q[0] + p[0]) / 2} ${(q[1] + p[1]) / 2}`; }).join('') + ` L${P[P.length - 1].join(' ')}`;
    const FWY_H = smooth(FH), FWY_V = smooth(FV);
    const nearLine = (L, x, y, w) => L.some((p, i) => i && distSeg(x, y, L[i - 1], p) < w), onFwy = (x, y) => nearLine(FH, x, y, 6) || nearLine(FV, x, y, 6);
    const blocked = (x, y) => nearRiver(x, y, 13) || PARKS.some((P) => inRect(x, y, P, 1)) || inRect(x, y, AIR, 2) || onFwy(x, y);
    // street grid: tighter downtown, looser outside
    const xs = [], ys = [];
    for (let x = 6; x < 400; x += (x > 90 && x < 290 ? 17 : 24) + Math.round(rnd() * 4)) xs.push(x);
    for (let y = 6; y < 300; y += (y > 40 && y < 210 ? 16 : 22) + Math.round(rnd() * 4)) ys.push(y);
    const near = (arr, v) => arr.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    const AX = [near(xs, 150), near(xs, 70)], AY = [near(ys, 60), near(ys, 168)];
    let streets = '', bld = '', tall = '';
    for (const x of xs.filter((x) => !AX.includes(x))) { let on = false; for (let y = 0; y <= 300; y += 4) { const ok = !nearRiver(x, y, 10) && !inRect(x, y, AIR) && !PARKS.slice(0, 1).some((P) => inRect(x, y, P)); if (ok && !on) { streets += `M${x} ${y}`; on = true; } else if (!ok && on) { streets += `V${y - 4}`; on = false; } } if (on) streets += 'V300'; }
    for (const y of ys.filter((y) => !AY.includes(y))) { let on = false; for (let x = 0; x <= 400; x += 4) { const ok = !nearRiver(x, y, 10) && !inRect(x, y, AIR) && !PARKS.slice(0, 1).some((P) => inRect(x, y, P)); if (ok && !on) { streets += `M${x} ${y}`; on = true; } else if (!ok && on) { streets += `H${x - 4}`; on = false; } } if (on) streets += 'H400'; }
    // buildings inside each block
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
      const x0 = xs[i] + 2, x1 = xs[i + 1] - 2, y0 = ys[j] + 2, y1 = ys[j + 1] - 2, core = x0 > 100 && x1 < 290 && y0 > 40 && y1 < 210;
      if (x1 - x0 < 5 || y1 - y0 < 5) continue;
      const n = core ? 2 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const w = Math.min(x1 - x0, 3 + rnd() * (core ? 9 : 7)), h = Math.min(y1 - y0, 3 + rnd() * (core ? 8 : 6));
        const bx = x0 + rnd() * (x1 - x0 - w), by = y0 + rnd() * (y1 - y0 - h);
        if (blocked(bx + w / 2, by + h / 2) || blocked(bx, by) || blocked(bx + w, by + h)) continue;
        const d = `M${f(bx)} ${f(by)}h${f(w)}v${f(h)}h${f(-w)}z`;
        if (core && rnd() < 0.45) tall += d; else bld += d;
      }
    }
    // trees in parks
    let trees = '';
    for (const [px, py, pw, ph] of PARKS) for (let k = 0; k < pw * ph / 60; k++) { const x = px + 3 + rnd() * (pw - 6), y = py + 3 + rnd() * (ph - 6); if (!nearRiver(x, y, 12)) trees += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.2 + rnd() * 1.6)}"/>`; }
    const fw = FWYS[cid] || FWYS.columbus, names = STREETS[cid] || STREETS.columbus, river = RIVERS[cid] || 'River';
    // avenues run the whole map on grid lines; Main St ends at the freeway (the park is beyond it)
    const AV = [[`M-10 ${AY[0]} H297`, names[2]], [`M${AX[0]} -10 V310`, names[1]], [`M-10 ${AY[1]} H410`, names[3]], [`M${AX[1]} -10 V310`, names[4]]];
    let bridges = '';
    for (const x of AX) { let y0 = null; for (let y = 150; y <= 310; y += 1) { const w = nearRiver(x, y, 13); if (w && y0 == null) y0 = y; if (!w && y0 != null) { bridges += `M${x} ${y0 - 2}V${y + 1}`; y0 = null; } } }
    const rw = `<g class="runway"><rect x="314" y="236" width="80" height="7" rx="1" transform="rotate(-12 354 240)"/><rect x="330" y="262" width="62" height="6" rx="1" transform="rotate(-12 361 265)"/><rect x="306" y="226" width="22" height="14" rx="2" class="term"/></g>`;
    return `<svg class="mapsvg rmap" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><radialGradient id="vig" cx=".45" cy=".42" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        ${AV.map((a, i) => `<path id="av${i}" d="${a[0]}"/>`).join('')}<path id="rvp" d="${riverD}"/></defs>
      <rect width="400" height="300" class="land"/>
      <rect x="${AIR[0]}" y="${AIR[1]}" width="${AIR[2]}" height="${AIR[3]}" class="apt"/>
      ${PARKS.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" class="park"/>`).join('')}<g class="tree">${trees}</g>
      <path class="bank" d="${riverD}"/><path class="river" d="${riverD}"/>
      <path class="st" d="${streets}"/>
      <path class="bld" d="${bld}"/><path class="bld tall" d="${tall}"/>
      ${rw}
      <path class="rail" d="M-10 196 C80 186 200 206 300 196 S380 180 410 178"/><path class="rail tie" d="M-10 196 C80 186 200 206 300 196 S380 180 410 178"/>
      ${AV.map((a) => `<path class="avc" d="${a[0]}"/>`).join('')}${AV.map((a) => `<path class="av" d="${a[0]}"/>`).join('')}
      <path class="brgc" d="${bridges}"/><path class="brg" d="${bridges}"/>
      <g filter="url(#glow)"><path class="fwc" d="${FWY_H}"/><path class="fwc" d="${FWY_V}"/><path class="fw" d="${FWY_H}"/><path class="fw" d="${FWY_V}"/><path class="ramp" d="M287 110 C287 100 297 100 297 100 M307 110 C307 120 297 120 297 120 M297 100 C307 100 307 110 307 110 M297 120 C287 120 287 110 287 110"/></g>
      <g class="shield"><rect x="196" y="105" width="16" height="11" rx="3"/><text x="204" y="113.5">${fw[0]}</text><rect x="289" y="40" width="16" height="11" rx="3"/><text x="297" y="48.5">${fw[1]}</text></g>
      ${AV.map((a, i) => (a[1] ? `<text class="sn" dy="-3"><textPath href="#av${i}" startOffset="${i === 1 ? '28%' : '62%'}">${a[1]}</textPath></text>` : '')).join('')}
      <text class="rn"><textPath href="#rvp" startOffset="8%">${river}</textPath></text>
      <text x="118" y="292" class="hl">%D1</text><text x="200" y="86" class="hl">%D2</text><text x="394" y="80" class="hl" style="text-anchor:end">%D3</text>
      <rect width="400" height="300" fill="url(#vig)" pointer-events="none"/>
      <g class="cmp" transform="translate(384 18)"><circle r="9"/><path d="M0 -7 L3 1 L0 -1 L-3 1Z" class="n"/><text y="17">N</text></g>
      <g class="scl" transform="translate(10 290)"><path d="M0 -3V0H40V-3"/><text x="44" y="0">½ mi</text></g>
    </svg>`;
  }

  function mapsView() {
    const at = sub.maps in SPOTS ? sub.maps : 'map';
    if (at === 'places') return baseHtml() + placesView();
    if (at === 'airport') return airportView();
    const STORE = { lab: ['Apex Scientific Supply', 'Lab equipment & reagents · open 7–5', '#b39ddb,#5a3f9e'], garden: ['Green Thumb Hydro', 'Indoor gardening · open 9–8', '#2fbf71,#145c38'], med: ['Westside Medical Supply', 'Lab & pharmacy supplies · open 8–6', '#4aa3ff,#1d4f8f'], corner: ['Corner Mart', 'Open 24 hours', '#ffb84d,#a2560f'], pawn: ['Cash & Pawn', 'We buy & sell · open 10–7', '#d4af37,#6b5410'], cars: [spotName('cars'), 'New & used · open 9–9', '#ff6b6b,#8f1f2a'] };
    const banner = STORE[at] ? `<div class="storefront" style="--sg:linear-gradient(135deg,${STORE[at][2]})"><span class="si">${SPOTS[at].icon}</span><div><b>${STORE[at][0]}</b><span>${STORE[at][1]}</span></div></div>` : '';
    if (at === 'cars') return banner + label('For sale', '<span>real models, about real prices</span>') + vehiclesHtml('sale');
    if (at !== 'map') return banner + gearHtml([at]);
    const pin = (id) => { const P = SPOTS[id], bd = spotBadge(id);
      return `<button class="pin ${id === 'places' ? 'home' : ''}" data-sub="maps:${id}" style="left:${P.x}%;top:${P.y}%"><span class="pi"><span class="e">${P.icon}</span>${bd ? `<i class="bd">${bd}</i>` : ''}</span><b>${P.short}</b></button>`; };
    let h = `<div class="map">${mapSvg()}${Object.keys(SPOTS).map(pin).join('')}</div>`;
    h += '<div class="list">' + Object.keys(SPOTS).map((id) => `<div class="chat spot" data-sub="maps:${id}"><span class="av spotic">${SPOTS[id].icon}</span><div class="main"><b>${spotName(id)}${spotBadge(id) ? ' <i class="badge">!</i>' : ''}</b><span class="sub">${SPOTS[id].desc()}</span></div><span class="time">${SPOTS[id].hood ? G.districtName(s, SPOTS[id].hood) : ''}</span></div>`).join('') + '</div>';
    return h;
  }

  // ---- The phone: a home screen of apps; each app is a screen with its own tabs ----
  const APPS = {
    msgs: ['Messages', '💬', '#3ddc97,#1c8f5d'], grow: ['Grow', '🌿', '#5d9a47,#2b4a1f'], stash: ['Stash', '📦', '#8a6bff,#4b35b8'], maps: ['Maps', '🗺️', '#4da3ff,#1f5fae'],
    bank: ['Bank', '🏦', '#ffb84d,#c07a14'], garage: ['Garage', '🚗', '#6b7385,#3a4050'], crew: ['Crew', '👥', '#ff7a59,#b8432a'], scanner: ['Scanner', '🚨', '#ff5d6c,#a3202e'],
    shop: ['Upgrades', '🛠️', '#2fd1c5,#148a82'], realty: ['Listings', '🏢', '#5fa8ff,#2a5fb0'], log: ['Activity', '📰', '#c9a36b,#7a5a2c'], settings: ['Settings', '⚙️', '#9aa3b5,#5a6275'],
  };
  const GRID = ['bank', 'garage', 'crew', 'scanner', 'realty', 'shop', 'log', 'settings'], DOCK = ['msgs', 'grow', 'stash', 'maps'];
  function appBadge(id) {
    if (id === 'msgs') return G.unreadCount(s) || '';
    if (id === 'grow') return s.pots.filter((p) => G.plantStage(p) === 'ready' || p.state === 'dead').length + s.drying.filter((d) => d.remaining <= 0).length || '';
    if (id === 'bank') return s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0) ? '!' : '';
    if (id === 'scanner') return G.caseLevel(s) >= 2 ? '!' : '';
    return '';
  }
  // Drawn app icons: one flat white-line style on each app's gradient (the emoji stays as a fallback in APPS).
  const GLYPH = {
    msgs: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M7 10h10M7 13.5h6"/>',
    grow: '<path d="M12 21v-8"/><path d="M12 13C12 7 16 4 21 3.5 20.5 9 17 13 12 13z"/><path d="M12 15.5C12 11 9 8.5 3.5 8 4 12.5 7 15.5 12 15.5z"/>',
    stash: '<path d="M3.5 8 12 3.5 20.5 8v8.5L12 21l-8.5-4.5z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5V21"/><path d="M7.7 5.8l8.5 4.5"/>',
    maps: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
    bank: '<path d="M3 9.5 12 4l9 5.5z"/><path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7M3 20h18M4 17.5h16"/>',
    garage: '<path d="M2.5 10 12 4l9.5 6"/><path d="M4.5 8.8V20.5M19.5 8.8V20.5M2.5 20.5h19"/><path d="M7 20.5V11.5h10v9"/><path d="M7 14h10M7 16.5h10M7 19h10"/>',
    crew: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><circle cx="17" cy="9.5" r="2.5"/><path d="M15.8 14.2c3 0 5.2 2.2 5.2 5.3"/>',
    scanner: '<path d="M7 20h10M8.5 20v-6a3.5 3.5 0 0 1 7 0v6"/><path d="M12 4v2.5M5 7l1.8 1.8M19 7l-1.8 1.8M3 13h2.2M21 13h-2.2"/>',
    shop: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    realty: '<path d="M4 21V8l7-4v17M11 21V10l9 3v8M2.5 21h19"/><path d="M6.5 10h2M6.5 13.5h2M6.5 17h2M14 15h2.5M14 18h2.5"/>',
    log: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M8 8h8M8 11.5h8M8 15h5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9"/><circle cx="12" cy="12" r="6.6"/>',
  };
  const glyph = (id) => `<svg viewBox="0 0 24 24" class="gl" aria-hidden="true">${GLYPH[id]}</svg>`;
  let leftApp = '';
  const appIcon = (id) => { const [name, ic, g] = APPS[id], bd = appBadge(id);
    return `<button class="app${id === leftApp ? ' back-in' : ''}" data-app="${id}"><span class="i" style="background:linear-gradient(145deg,${g})">${GLYPH[id] ? glyph(id) : ic}</span><span class="n">${name}</span>${bd ? `<i class="bd">${bd}</i>` : ''}</button>`; };
  function phoneView() {
    const rows = [], row = (ic, main, subt, act = '') => `<div class="trow">${ic.startsWith('<span class="av') ? ic.replace('class="av', 'class="ic av') : `<span class="ic ti-${LINE[ic] ? ic : 'x'}">${LINE[ic] ? lineIco(ic) : ic}</span>`}<div class="m"><b>${main}</b><span>${subt}</span></div>${act}</div>`;
    const go = (to, text, ghost = false, extra = '') => `<button class="act sm ${ghost ? 'ghost' : ''}" data-goto="${to}" ${extra}>${text}</button>`;
    const want = s.clients.map((c, k) => [c, k]).filter(([c]) => c.want > 0).sort((a, b) => a[0].want - b[0].want);
    want.slice(0, 3).forEach(([c, k]) => rows.push(row(avatar(c), `${c.saved ? c.name : c.phone} wants ${G.amount(G.itemOf(c), c.qty)}`, `${G.districtName(s, c.d)} · gives up in <span data-live="client:${k}"></span>`, go('msgs:chats', 'Reply', false, `data-chatgo="${c.name}"`))));
    if (want.length > 3) rows.push(row('client', `${want.length - 3} more waiting`, 'in Messages', go('msgs:chats', 'Open', true)));
    if (s.plug.unread) rows.push(row(plugAvatar(), `${s.plug.name} texted`, 'your plug', go('msgs:@plug', 'Read', true)));
    if (s.chem && s.chem.unread) rows.push(row(chemAvatar(), `${s.chem.name} texted`, 'your chem contact', go('msgs:@chem', 'Read', true)));
    const ready = s.pots.filter((p) => G.plantStage(p) === 'ready').length, dead = s.pots.filter((p) => p.state === 'dead').length;
    const thirsty = s.pots.filter((p) => p.state === 'growing' && p.water < 0.35).length, trim = s.drying.filter((d) => d.remaining <= 0).length, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    if (ready) rows.push(row('grow', `${pl(ready, 'plant')} ready`, G.placeName(s), go('grow:pots', 'Harvest')));
    if (thirsty) rows.push(row('drop', `${pl(thirsty, 'pot')} thirsty`, 'water within a day or they die', go('grow:pots', 'Water', true)));
    if (dead) rows.push(row('wilt', `${pl(dead, 'plant')} died`, 'clear the pot to use it again', go('grow:pots', 'Clear', true)));
    if (trim) rows.push(row('cut', `${pl(trim, 'batch')} dried`, 'ready to trim and bag', go('grow:drying', 'Trim')));
    if (s.plug.orders.length) rows.push(row('box', 'Plug drop-off', `${s.plug.orders.map((o) => G.goods(o.item, o.qty)).join(', ')} · in <span data-live="plug:0"></span>`));
    if (s.rent.owed) rows.push(row('warn', `You owe ${money(s.rent.owed)} in bills`, s.rent.off ? 'power and water are shut off' : 'paid from the bank, then cash', go('bank', 'Bank', true)));
    else if (s.rent.due < 3 * 24 * 3600000) rows.push(row('base', 'Bills due in <span data-live="rentdue"></span>', `${money(s.owned ? G.propertyTax(s) : G.base(s).rentMonth)} + power & water, from the bank`));
    const lv = G.caseLevel(s);
    if (lv >= 2) rows.push(row('heat', CASE_TXT[lv], `heat ${Math.round(s.heat)}`, go('scanner', 'Scanner', true)));
    if (s.low) rows.push(row('moon', 'Lying low', 'no deals; heat cools 3× faster', go('scanner', 'Scanner', true)));
    const working = s.workers.filter((w) => w.shift > 0 || (w.role === 'runner' && w.task));
    if (working.length) rows.push(row('crew', `${pl(working.length, 'crew member')} working`, working.map((w) => w.name).join(', '), go('crew', 'Crew', true)));
    const now = new Date();
    let h = `<div class="lockclock"><b data-live="hhmm">${now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '')}</b><span>${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })} · ${G.city(s).name}</span></div>`;
    h += '<div class="homefeed">';
    h += `<div class="widget"><div class="wh"><span>Today</span><span>${rows.length ? rows.length : ''}</span></div>${rows.join('') || '<div class="trow quiet">All quiet. Nothing needs you right now.</div>'}</div>`;
    h += introHtml() + '</div>'; // end of the scrolling feed: the home screen itself never scrolls
    h += `<div class="appgrid">${GRID.map(appIcon).join('')}</div>`;
    return h + `<div class="dock">${DOCK.map(appIcon).join('')}</div>`;
  }
  // Bank › Side job: a legit shift for some cash, only while you're nearly broke.
  function sideJobHtml() {
    if (s.cash + (s.bank || 0) >= 500 && !(s.task && s.task.kind === 'shift')) return '';
    const why = G.taskBlock(s, 'shift');
    return label('Side job') + '<div class="list">' + item('Work a shift', `4 h of your time · +${money(G.ACTIONS.shift.pay)}. For when you're broke.`, btn('data-task="shift:0"', why ? 'Busy' : `💼 ${hm(G.ACTIONS.shift.ms)}`, !why)) + '</div>';
  }
  // Bank › Bills: what comes out of the account each month.
  function billsHtml() {
    const amt = s.owned ? G.propertyTax(s) : G.base(s).rentMonth, L = G.LAWYERS[s.up.lawyer || 0], cars = s.cars || [];
    let h = label('Monthly bills') + '<div class="list">';
    h += item(`🏠 ${G.placeName(s)}`, `${s.owned ? 'Property tax' : 'Rent'} + power & water · ${s.rent.owed ? `<span class="warn">owes ${money(s.rent.owed)}</span>` : 'next in <span data-live="rentdue"></span>'}`, `<span class="dim">${money(amt)}</span>`);
    (s.others || []).forEach((P) => { h += item(`🏠 ${G.placeName(P)}`, P.rent.owed ? `<span class="warn">owes ${money(P.rent.owed)}</span>` : 'paid up', ''); });
    if (s.up.lawyer) h += item(`⚖️ ${L.name}`, 'next in <span data-live="lawyerdue"></span>', `<span class="dim">${money(L.month)}</span>`);
    const cm = cars.reduce((a, c) => a + G.carMonth(G.VEHICLES[c.model]), 0);
    if (cars.length) h += item(`🚗 ${cars.length} vehicle${cars.length > 1 ? 's' : ''}`, 'insurance, registration & upkeep', `<span class="dim">${money(cm)}</span>`);
    return h + '</div>';
  }
  function appTop() {
    if (tab === 'msgs' && chatSel) return '';
    const extra = tab === 'grow' || tab === 'maps' || tab === 'stash' ? `<span class="place">📍 ${G.placeName(s)}</span>` : '';
    if (tab === 'maps' && sub.maps in SPOTS) // a spot on the map: ‹ goes back to the map
      return `<div class="apptop"><button class="back" data-sub="maps:map" aria-label="Map">‹</button><h1 class="sm">${SPOTS[sub.maps].icon} ${spotName(sub.maps)}</h1>${SPOTS[sub.maps].hood ? `<span class="place">${G.districtName(s, SPOTS[sub.maps].hood)}</span>` : ''}</div>`;
    return `<div class="apptop"><button class="back" data-home="1" aria-label="Home">‹</button><h1>${APPS[tab][0]}</h1>${extra}</div>`;
  }
  function setTab(next) {
    plan = null;
    if (next === 'settings') { sub.menu = 'home'; $('menu').hidden = false; renderUpdate(); if (upd.state === 'idle' || upd.state === 'offline') checkForUpdate('manual'); return; }
    if (!views[next]) next = 'phone';
    if (next !== tab) { chatSel = ''; infoOpen = false; }
    const prevTab = tab; tab = next;
    const v = $('view');
    v.classList.remove('opening', 'homing'); void v.offsetWidth; v.classList.add(tab === 'phone' ? 'homing' : 'opening'); // restart the animation
    leftApp = tab === 'phone' && prevTab !== 'phone' ? prevTab : '';
    if (tab === 'phone') v.style.transformOrigin = '';
    v.scrollTop = 0;
  }

  // Index of a client a button points at. In an open chat, always the chat's client by name: the list can
  // change under you (someone leaves) while the screen isn't redrawn, e.g. while you type an amount.
  const ck = (v) => (chatSel ? s.clients.findIndex((c) => c.name === chatSel) : +v);
  // Folding sections open and shut.
  document.addEventListener('click', (e) => {
    const fd = e.target.closest('[data-fold]');
    if (!fd || e.target.closest('button, a, select, input')) return;
    const k = fd.dataset.fold; folds[k] = !isOpen(k, fd.dataset.def === '1');
    try { localStorage.setItem('folds', JSON.stringify(folds)); } catch (err) {}
    render(); renderUpdate();
  });
  document.addEventListener('click', (e) => {
    const pb = e.target.closest('button'), key = pb && !pb.disabled && confirmOn() ? buyKey(pb) : '';
    if (key && armed !== key) { armed = key; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = ''; render(); }, 6000); render(); return; } // first tap: confirm?
    if (armed) { const was = armed; armed = ''; clearTimeout(armTimer); if (!key) { render(); if (pb && was) { /* tapped something else: just disarm */ } } }
    const m = e.target.closest('[data-menu]');
    if (m) {
      const a = m.dataset.menu;
      if (a === 'open' && !$('menu').hidden) $('menu').hidden = true; // ☰ again closes it
      else if (a === 'open') { sub.menu = 'home'; $('menu').hidden = false; renderUpdate(); if (upd.state === 'idle' || upd.state === 'offline') checkForUpdate('manual'); }
      else if (a === 'close') $('menu').hidden = true;
      else if (a === 'check') checkForUpdate('manual');
      else if (a === 'update') applyUpdate();
      else if (a === 'buzz') { try { if (window.BurnerHaptics) (window.BurnerHaptics.test || window.BurnerHaptics.select).call(window.BurnerHaptics); else if (navigator.vibrate) navigator.vibrate(60); } catch (err) {} }
      else if (a === 'notify') { try { window.BurnerNotify.ask(); } catch (err) {} setTimeout(renderUpdate, 1500); setTimeout(renderUpdate, 5000); }
      else if (a === 'testnote') { try { window.BurnerNotify.show(1, 'Burner', 'Notifications work. Your phone will buzz when something needs you.'); } catch (err) {} }
      else if (a === 'auto') localStorage.setItem('autoUpdate', m.checked ? '1' : '0');
      else if (a === 'confirmbuy') localStorage.setItem('confirmBuy', m.checked ? '1' : '0');
      else if (a === 'erase') {
        if (!eraseSel) { eraseSel = true; renderUpdate(); setTimeout(() => { eraseSel = false; renderUpdate(); }, 4000); return; }
        wiped = true; try { localStorage.removeItem(KEY); localStorage.removeItem('burner-theme'); sessionStorage.clear(); } catch (err) {}
        location.reload();
      }
      return;
    }
    if (e.target.id === 'menu') { $('menu').hidden = true; return; } // tap outside the sheet
    const nv = e.target.closest('[data-nav]');
    if (nv) {
      try { if (window.BurnerHaptics) window.BurnerHaptics.tick(); } catch (err) {}
      if (nv.dataset.nav === 'back') goBack();
      else { $('menu').hidden = true; if (s.away) { s.away = null; } chatSel = ''; setTab('phone'); render(); save(); }
      return;
    }
    const ap = e.target.closest('[data-app],[data-home]');
    if (ap) { if (ap.dataset.app === 'maps') sub.maps = 'map'; if (ap.dataset.app) { const r = ap.getBoundingClientRect(), v = $('view').getBoundingClientRect(); $('view').style.transformOrigin = `${Math.round(r.left + r.width / 2 - v.left)}px ${Math.round(r.top + r.height / 2 - v.top)}px`; } setTab(ap.dataset.home ? 'phone' : ap.dataset.app); try { if (window.BurnerHaptics) window.BurnerHaptics.select(); } catch (err) {} render(); save(); return; }
    const sb = e.target.closest('[data-sub],[data-goto]');
    if (sb) {
      const [key, v] = (sb.dataset.sub || sb.dataset.goto).split(':');
      if (v) sub[key] = v;
      if (sb.dataset.sub && key === 'maps') $('view').scrollTop = 0; // a pin opens its place from the top
      if (sb.dataset.goto && key === 'menu') { $('menu').hidden = false; renderUpdate(); return; }
      if (sb.dataset.goto && key === 'msgs' && (v === '@plug' || v === '@chem')) { sub.msgs = 'chats'; setTab('msgs'); chatSel = v; render(); return; }
      if (sb.dataset.goto) { setTab(key); if (sb.dataset.chatgo) { chatSel = sb.dataset.chatgo; infoOpen = false; } }
      if (key === 'menu') renderUpdate(); else render();
      return;
    }
    const sg = e.target.closest('[data-sellgear]');
    if (sg) { const id = sg.dataset.sellgear; if (sellSel === id) { if (id === 'pot') G.sellPot(s); else G.sellTool(s, id); sellSel = ''; } else sellSel = id; render(); save(); return; }
    const co = e.target.closest('[data-cutoff]');
    if (co) { const c = s.clients[ck(co.dataset.cutoff)]; if (c && cutSel === c.name) { G.cutOff(s, ck(co.dataset.cutoff)); cutSel = ''; } else cutSel = c ? c.name : ''; render(); save(); return; }
    const cw = e.target.closest('[data-crewopen]');
    if (cw) { crewOpen = crewOpen === cw.dataset.crewopen ? '' : cw.dataset.crewopen; fireSel = ''; render(); return; }
    const hs = e.target.closest('[data-hiresel],[data-hire],[data-fire]');
    if (hs) {
      if (hs.dataset.hiresel) hireSel = hs.dataset.hiresel;
      else if (hs.dataset.hire) { const [k, role] = hs.dataset.hire.split(':'); G.hire(s, ck(k), role); hireSel = ''; }
      else if (hs.dataset.fire) { const w = s.workers[+hs.dataset.fire]; if (w && fireSel === w.name) { G.fire(s, +hs.dataset.fire); fireSel = ''; } else fireSel = w ? w.name : ''; }
      render(); save(); return;
    }
    const ch = e.target.closest('[data-chat],[data-info],[data-save]');
    if (ch && !e.target.closest('[data-client],[data-cutoff],[data-hire],[data-hiresel],[data-decline],[data-offer],[data-qgo],[data-q]')) {
      if (ch.dataset.info) infoOpen = !infoOpen;
      else if (ch.dataset.save) G.saveContact(s, ck(ch.dataset.save));
      else { chatSel = ch.dataset.chat; infoOpen = false; hireSel = ''; cutSel = ''; }
      render(); save(); if (ch.dataset.chat !== undefined) $('view').scrollTop = chatSel ? 1e6 : 0; return;
    }
    const al = e.target.closest('[data-alert]'); if (al) { const k = al.dataset.alert; localStorage.setItem('alert:' + k, alertOn(k) ? 'off' : 'on'); renderUpdate(); return; }
    const mn = e.target.closest("[data-selling]"); if (mn) { G.setMenu(s, mn.dataset.selling, !G.selling(s, mn.dataset.selling)); render(); save(); return; }
    const dc = e.target.closest('[data-decline]'); if (dc) { G.decline(s, ck(dc.dataset.decline)); render(); save(); $('view').scrollTop = 1e6; return; }
    const dm = e.target.closest('[data-dismiss]'); if (dm) { s.introHidden = true; render(); save(); return; }
    const fr = e.target.closest('[data-front]'); if (fr) { G.takeFront(s, fr.dataset.front === '1'); render(); save(); $('view').scrollTop = 1e6; return; }
    if (e.target.closest('[data-payplug]')) { G.payPlug(s); render(); save(); $('view').scrollTop = 1e6; return; }
    if (e.target.closest('[data-away]')) { s.away = null; save(); render(); return; }
    const pa = e.target.closest('[data-plugask]'); if (pa) { G.plugAsk(s, pa.dataset.plugask); render(); save(); $('view').scrollTop = 1e6; return; }
    const dr = e.target.closest('[data-delrec]'); if (dr) { const id = +dr.dataset.delrec; if (delSel === id) { s.recipes = s.recipes.filter((x) => x.id !== id); delSel = 0; } else delSel = id; render(); save(); return; }
    if (e.target.closest('[data-canceltask]')) { G.cancelTask(s); render(); save(); return; }
    if (e.target.closest('[data-low]')) { G.lieLow(s, !s.low); render(); save(); return; }
    if (e.target.closest('[data-stashtake]')) { G.stashTake(s, qin.stashr, +qin.stashin); render(); save(); return; }
    const qg = e.target.closest('[data-qgo]');
    if (qg) {
      const key = qg.dataset.qgo, [kind, a, b] = key.split(':'), n = +qin[key];
      if (kind === 'plug') G.plugOrder(s, a, n);
      else if (kind === 'buy') G.buy(s, a, n);
      else if (kind === 'shiftall') G.bookAll(s, n);
      else if (kind === 'shift') G.bookShift(s, s.workers.findIndex((w) => w.name === b), n);
      else if (kind === 'plugo') { G.plugOrder(s, qin.plugr, n); $('view').scrollTop = 1e6; }
      else if (kind === 'chemo') { G.chemOrder(s, qin.chemr, n); $('view').scrollTop = 1e6; }
      else if (kind === 'stashin') G.stashPut(s, qin.stashr, n);
      else if (kind === 'crush') { if (G.crush(s, a, benchN(key))) qin[key] = ''; }
      else if (kind === 'pour') { if (G.pour(s, a, benchN(key))) qin[key] = ''; }
      else if (kind === 'pressn') { if (G.startPress(s, { ...prLook(), n: benchN(key) }, (qin['pr:name'] || '').trim() || null)) { qin['pr:name'] = ''; qin[key] = ''; } }
      else if (kind === 'meas') { const rec = (s.recipes || []).find((x) => x.id === +a);
        if (rec && G.measure(s, rec.id, benchN(key))) { Object.assign(qin, { [key]: '', 'pr:stamp': rec.stamp, 'pr:color': rec.color, 'pr:shape': rec.shape }); $('view').scrollTop = 0; } }
      else if (kind === 'offer') { G.offer(s, s.clients.findIndex((c) => c.name === b), qin[`ofr:${b}`], n); $('view').scrollTop = 1e6; }
      if (['buy', 'plug', 'plugo', 'chemo', 'shift', 'shiftall', 'stashin', 'offer'].includes(kind)) qin[key] = ''; // done: empty again
      render(); save(); return;
    }
    const tv = e.target.closest('[data-travel]'); if (tv) { if (G.travel(s, +tv.dataset.travel, bag())) { qin.bagcash = ''; qin.bagn = ''; } render(); save(); return; }
    const bk = e.target.closest('[data-bank]'); if (bk) { const n = +qin.bankn; if (bk.dataset.bank === 'in') G.deposit(s, Math.min(n, s.cash)); else G.withdraw(s, Math.min(n, s.bank || 0)); render(); save(); return; }
    const lw = e.target.closest('[data-lawyer]'); if (lw) { G.hireLawyer(s, +qin.lawyer); render(); save(); return; }
    const rs = e.target.closest('[data-rsel]'); if (rs && plan) { const n = rs.dataset.rsel; plan.sel = plan.sel.includes(n) ? plan.sel.filter((x) => x !== n) : [...plan.sel, n]; render(); return; }
    const io = e.target.closest('[data-intro]'); if (io) { G.takeIntro(s, io.dataset.intro === '1'); render(); save(); return; }
    const cp = e.target.closest('[data-chempick]'); if (cp) { qin.chemr = cp.dataset.chempick; render(); return; }
    const bw = e.target.closest('[data-stir],[data-dumpbowl]');
    if (bw) { if (bw.dataset.stir) G.stir(s); else if (delSel === 'bowl') { G.dumpBowl(s); delSel = ''; } else delSel = 'bowl'; render(); save(); return; }
    const lb = e.target.closest('[data-labgo],[data-labnext],[data-labcollect],[data-labdump]');
    if (lb) { const d = lb.dataset;
      if (d.labgo) { G.startLab(s, qin['lab:r'], +qin['lab:n'] || G.labScale(s)); dumpSel = false; }
      else if (d.labnext) G.labNext(s);
      else if (d.labcollect) { G.collectLab(s); dumpSel = false; }
      else if (d.labdump) { if (dumpSel) { G.dumpLab(s); dumpSel = false; } else dumpSel = true; }
      render(); save(); return; }
    const pp = e.target.closest('[data-plugpick]'); if (pp) { qin.plugr = pp.dataset.plugpick; render(); return; }
    if (e.target.closest('[data-plan]')) { plan = null; render(); return; }
    const wg = e.target.closest('[data-who]'); if (wg && plan) { plan.who = wg.dataset.who; render(); return; }
    if (e.target.closest('[data-rungo]') && plan) { const k = s.clients.findIndex((c) => c.name === plan.first), first = k >= 0 && plan.sel.includes(plan.first) ? k : undefined;
      if (plan.who === 'me' ? G.startRun(s, plan.d, first, plan.sel) : G.sendRunner(s, plan.who, plan.d, first, plan.sel)) plan = null; render(); save(); return; }
    const sr = e.target.closest('[data-send]'); if (sr) { const [name, kk] = sr.dataset.send.split('|'), c = s.clients[ck(kk)]; if (c) G.sendRunner(s, name, c.d, ck(kk), [c.name]); render(); save(); return; }
    if (e.target.closest('[data-readall]')) { G.markAllRead(s); render(); save(); return; }
    if (e.target.closest('[data-closed]')) { G.setClosed(s, !s.closed); render(); save(); return; }
    const bc = e.target.closest('[data-buycar]'); if (bc) { const k = 'buycar' + bc.dataset.buycar; if (buySel === k) { G.buyCar(s, bc.dataset.buycar); buySel = ''; } else buySel = k; render(); save(); return; }
    const sc = e.target.closest('[data-sellcar]'); if (sc) { const k = 'car' + sc.dataset.sellcar; if (sellSel === k) { G.sellCar(s, +sc.dataset.sellcar); sellSel = ''; } else sellSel = k; render(); save(); return; }
    const bp = e.target.closest('[data-buyplace],[data-buylist]');
    if (bp) { const pl = bp.dataset.buyplace, k = pl != null ? 'own' + pl : 'L' + bp.dataset.buylist;
      if (buySel === k) { if (pl != null) G.buyPlace(s, +pl); else G.buyListing(s, +bp.dataset.buylist); buySel = ''; } else buySel = k; render(); save(); return; }
    const gp = e.target.closest('[data-goplace]'); if (gp) { G.goPlace(s, +gp.dataset.goplace); render(); save(); return; }
    const mv = e.target.closest('[data-move]'); if (mv) { G.moveTo(s, +mv.dataset.move); render(); save(); return; }
    const t = e.target.closest('[data-tab],[data-buy],[data-sell],[data-up],[data-pot],[data-tool],[data-task],[data-client],[data-run]');
    if (!t) return;
    if (t.dataset.tab) setTab(t.dataset.tab);
    else if (t.dataset.buy) { const [i, q] = t.dataset.buy.split(':'); G.buy(s, i, +q); }
    else if (t.dataset.sell) {
      const [r, d, q] = t.dataset.sell.split(':');
      G.sell(s, r, d, q === 'all' ? s.prod[r] : +q);
    }
    else if (t.dataset.up) G.buyUpgrade(s, t.dataset.up);
    else if (t.dataset.pot) G.buyPot(s);
    else if (t.dataset.tool) G.buyTool(s, t.dataset.tool);
    else if (t.dataset.task) { const [k, i] = t.dataset.task.split(':'); G.startTask(s, k, k === 'scout' ? i : +i); }
    else if (t.dataset.client) G.deliver(s, ck(t.dataset.client));
    else if (t.dataset.run) { const [d, k, who] = t.dataset.run.split(':'); openPlan(d, k === undefined || k === '' ? undefined : ck(k), who); $('view').scrollTop = 0; }
    render(); save();
  });

  // Smooth clock: the game ticks and bars/timers update every animation frame (~60/s);
  // the heavier full re-render runs 4 times a second.
  let last = Date.now(), lastRender = 0;
  function frame() {
    const now = Date.now();
    if (now - last > 5000) { s.lastSeen = s.now; G.catchUp(s, now); last = now; } // the phone paused us: catch up properly
    else if (now > last) { G.tick(s, now - last); last = now; }
    if (now - lastRender >= 250) { render(); textPop(); lastRender = now; } else updateLive();
    requestAnimationFrame(frame);
  }
  // A text comes in while you're playing: a banner at the top (tap to open the chat) and a buzz.
  // Not for the chat you already have open, and not for what piled up while you were away (that's the away card).
  let seenText = s.now, popTimer = 0;
  function textPop() {
    const fresh = [];
    const scan = (c, id) => { const ms = c.msgs || []; for (let i = ms.length - 1; i >= 0 && ms[i].t > seenText; i--) if (!ms[i].me) fresh.push({ id, c, m: ms[i] }); };
    s.clients.forEach((c) => scan(c, c.name)); if (s.plug) scan(s.plug, PLUG_CHAT); if (s.chem) scan(s.chem, CHEM_CHAT);
    if (!fresh.length) return;
    seenText = Math.min(s.now, Math.max(seenText, ...fresh.map((f) => f.m.t))); // never ahead of the game clock
    const show = fresh.filter((f) => !(tab === 'msgs' && chatSel === f.id));
    if (!show.length || document.hidden || s.away || !alertOn('client')) return;
    show.sort((a, b) => b.m.t - a.m.t);
    const f = show[0], name = f.id === PLUG_CHAT ? s.plug.name || 'Your plug' : f.id === CHEM_CHAT ? s.chem.name : (f.c.saved ? f.c.name : f.c.phone);
    const el = $('textpop'); el.hidden = false; el.dataset.pop = f.id;
    el.innerHTML = `<div class="hu"><span class="ai">💬</span></div><b>${name}</b><span>${f.m.text}</span>${show.length > 1 ? `<span class="more">+${show.length - 1}</span>` : ''}`;
    el.classList.remove('out');
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    try { if (window.BurnerHaptics) window.BurnerHaptics.select(); else if (navigator.vibrate) navigator.vibrate(25); } catch (err) {}
    clearTimeout(popTimer); popTimer = setTimeout(() => { el.classList.add('out'); popTimer = setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 230); }, 3500);
  }
  $('textpop').addEventListener('click', () => {
    const el = $('textpop'), id = el.dataset.pop; el.hidden = true;
    if (id === undefined) return;
    setTab('msgs');
    sub.msgs = 'chats'; chatSel = id; infoOpen = false; render(); save(); $('view').scrollTop = 1e6;
  });
  // Swipe a chat row: right = deliver (if you can), left = mark read. A short drag is still a tap.
  { let sw = null;
    const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
    document.addEventListener('pointerdown', (e) => { const row = e.target.closest('.chat.swipe'); if (!row || e.button > 0) return;
      const k = +row.dataset.k, c = s.clients[k]; if (!c) return;
      sw = { row, k, c, x: e.clientX, y: e.clientY, dx: 0, on: false, can: c.want > 0 && !G.deliverBlock(s, k) && !flagged(c), read: G.unread(c) }; });
    document.addEventListener('pointermove', (e) => { if (!sw) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (!sw.on) { if (Math.abs(dy) > 10) { sw = null; return; } if (Math.abs(dx) < 12) return; sw.on = true; sw.row.classList.add('dragging'); }
      sw.dx = Math.max(sw.read ? -110 : -30, Math.min(sw.can ? 110 : 30, dx));
      sw.row.style.transform = `translateX(${sw.dx}px)`;
      sw.row.dataset.sw = sw.dx > 70 ? 'deliver' : sw.dx < -70 ? 'read' : ''; });
    const end = () => { if (!sw) return; const { row, k, c, dx, on } = sw; sw = null;
      row.classList.remove('dragging'); row.style.transform = ''; delete row.dataset.sw;
      if (!on) return;
      document.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', eat, { capture: true }), 400);
      if (dx > 70) { if (G.deliver(s, k)) { try { if (window.BurnerHaptics) window.BurnerHaptics.select(); else if (navigator.vibrate) navigator.vibrate(20); } catch (err) {} } }
      else if (dx < -70) G.markRead(s, c.name);
      render(); save(); };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end); }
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
    let h = `<div class="sheet"><div class="row head"><span class="brand"><img src="logo.svg" alt=""><span><b>Burner</b><small>Build ${self.BUILD}</small></span></span><button class="xbtn" data-menu="close" aria-label="Close">✕</button></div>`

    // Android-style settings: a list of categories with icons and a one-line summary; each opens its own page.
    const page = (html) => html.replace(/^<div class="lbl fold[^>]*>.*?<\/div>/, '');
    const confirmRow = `<div class="list"><div class="pad"><label class="toggle sw"><input type="checkbox" data-menu="confirmbuy" ${confirmOn() ? 'checked' : ''}><span>Confirm before buying<small>Tap twice to buy, so a stray tap can't spend money</small></span></label></div></div>`;
    const PAGES = {
      look: ['palette', '#8a6bff', 'Appearance', `${(window.Wall && window.Wall.WALLS[window.Wall.get()]) || 'Wallpaper'} · theme and colors`, () => page(appearanceHtml())],
      play: ['game', '#2fbf71', 'Gameplay', `Confirm before buying: ${confirmOn() ? 'on' : 'off'}`, () => confirmRow],
      phone: ['phone', '#ff7a59', 'Phone', 'Vibration and notifications', () => page(phoneHtml())],
      updates: ['update', '#4da3ff', 'Updates', status + (upd.state === 'ready' ? ' •' : ''), () => `<div class="list"><div class="pad"><b>Build ${self.BUILD}</b><span class="sub">${status}</span>
        <div class="btns" style="margin:10px 0 12px">${upd.state === 'ready' ? btn('data-menu="update"', 'Update now') : ''}${btn('data-menu="check"', 'Check', true, upd.state === 'ready' ? 'ghost' : '')}</div>
        <label class="toggle sw"><input type="checkbox" data-menu="auto" ${autoOn() ? 'checked' : ''}><span>Update automatically<small>When you open the app</small></span></label></div></div>${upd.state === 'ready' ? label('Coming next') + `<div class="list"><div class="pad">${notesHtml(upd.notes, self.BUILD, upd.live) || 'No notes.'}</div></div>` : ''}`],
      new: ['star', '#ffb84d', "What's new", `Build ${self.BUILD}`, () => `<div class="list"><div class="pad">${notesHtml(self.NOTES || [], 0, self.BUILD)}</div></div>`],
      help: ['help', '#5fa8ff', 'Help', 'How the game works', () => helpHtml()],
      data: ['trash', '#ff5d6c', 'Data', 'Erase your save', () => `<div class="list"><div class="pad"><b>Erase all data</b><span class="sub">Deletes your save and color settings and starts a fresh game. This can't be undone.</span>
        <div class="btns" style="margin-top:10px">${btn('data-menu="erase"', eraseSel ? 'Tap again to erase' : 'Erase all data', true, eraseSel ? 'danger' : 'ghost')}</div></div></div>`],
    };
    if (!(sub.menu in PAGES)) sub.menu = 'home';
    if (sub.menu === 'home') {
      h += '<div class="list setlist">' + Object.entries(PAGES).map(([k, [ic, col, name, sum]]) => `<button class="setitem" data-sub="menu:${k}"><span class="sic" style="background:linear-gradient(145deg,${col},color-mix(in srgb,${col} 60%,#000))">${lineIco(ic)}</span><span class="main"><b>${name}</b><span class="sub">${sum}</span></span><i class="chev r"></i></button>`).join('') + '</div>';
    } else {
      const P = PAGES[sub.menu];
      h += `<div class="setpage"><button class="back" data-sub="menu:home">‹</button><b>${P[2]}</b></div>`;
      forceOpen = true; try { h += P[4](); } finally { forceOpen = false; }
    }
    h += '</div>';
    $('menu').innerHTML = h;
  }

  // Settings › Appearance: theme presets, accent color, "good" color (bars, profits, ready).
  // Settings › Phone: is the Android app's bridge there (vibration, notifications)? Test buttons.
  const inApp = /; wv\)/.test(navigator.userAgent) || !!window.BurnerHaptics;
  const notifyOk = () => { try { return !!window.BurnerNotify && window.BurnerNotify.allowed(); } catch (e) { return false; } };
  // Alerts while the app is closed: handed to the phone when you leave, cleared when you're back.
  const ALERTS = { client: 'Client texts', grow: 'Grow', delivery: 'Plug', job: 'Day job' };
  const alertOn = (k) => localStorage.getItem('alert:' + k) !== 'off';
  function scheduleAlerts() {
    const N = window.BurnerNotify;
    if (!N || !N.schedule) return;
    try { N.clear(); if (!notifyOk()) return; for (const e of G.upcoming(s)) if (alertOn(e.kind)) N.schedule(e.id, e.ms, e.title, e.text); } catch (err) {}
  }
  function clearAlerts() { try { if (window.BurnerNotify && window.BurnerNotify.clear) window.BurnerNotify.clear(); } catch (err) {} }
  function phoneHtml() {
    const H = window.BurnerHaptics, N = window.BurnerNotify;
    const v = H ? 1 : 0;
    const apk = 'https://github.com/WH173-0U7/Drug/releases/download/latest/Burner.apk';
    if (!inApp) return fold('menu:phone', 'Phone', `<div class="list"><div class="pad"><span class="sub">Vibration and notifications come with the Android app (APK). In a browser, the phone vibrates where the browser allows it.</span>
      <div class="btns" style="margin-top:10px">${btn('data-menu="buzz"', 'Test vibration', true, 'ghost')}</div></div></div>`);
    if (!v) return fold('menu:phone', 'Phone', `<div class="list"><div class="pad"><b>Old app version</b><span class="sub">Vibration and notifications need a newer APK. Install it over this one (your save is kept):</span>
      <div class="btns" style="margin-top:10px"><a class="act" href="${apk}">Download the latest APK</a></div></div></div>`);
    const canSchedule = !!(N && N.schedule);
    const alerts = !canSchedule ? `<span class="sub" style="margin-top:10px">Alerts for client texts, harvests, the plug and your day job need the newest APK: <a href="${apk}">download it</a> and install it over this one (your save is kept).</span>`
      : notifyOk() ? `<span class="sub" style="margin-top:10px">Notify me while the app is closed:</span><div class="chips">${Object.entries(ALERTS).map(([k, n]) => `<button class="chip ${alertOn(k) ? 'on' : ''}" data-alert="${k}">${alertOn(k) ? '✓ ' : ''}${n}</button>`).join('')}</div>` : '';
    return fold('menu:phone', 'Phone', `<div class="list"><div class="pad"><b>App connected ✓</b><span class="sub">Vibration: on · Notifications: ${notifyOk() ? 'allowed ✓' : 'not allowed'}</span>
      <div class="btns" style="margin-top:10px">${btn('data-menu="buzz"', 'Test vibration', true, 'ghost')}${N && !notifyOk() ? btn('data-menu="notify"', 'Allow notifications') : ''}${N && notifyOk() ? btn('data-menu="testnote"', 'Test notification', true, 'ghost') : ''}</div>${alerts}</div></div>`);
  }
  function appearanceHtml() {
    const T = window.Theme, cur = T.get(), P = T.PRESETS[cur.preset] || T.PRESETS.burner;
    const acc = cur.acc || P.acc, ok = cur.ok || P.ok;
    const themes = Object.entries(T.PRESETS).map(([id, t]) => `<button class="theme ${cur.preset === id ? 'on' : ''}" data-theme="preset:${id}">
      <span class="pv" style="background:${t.bg}"><i style="background:${t.panel2}"></i><i style="background:${t.ok}"></i><em style="background:${cur.preset === id ? acc : t.acc}"></em></span><span>${t.name}</span></button>`).join('');
    const swatches = (kind, val, base) => { const list = [...new Set([P[kind].toLowerCase(), ...base])]; return list.map((c) => `<button class="sw ${val.toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-theme="${kind}:${c}" aria-label="${c}"></button>`).join('')
      + `<label class="sw pick ${list.includes(val.toLowerCase()) ? '' : 'on'}" aria-label="Custom color"><input type="color" value="${val}" data-themepick="${kind}"></label>`
      + (cur[kind] ? `<button class="sw reset" data-theme="${kind}:" aria-label="Reset">↺</button>` : ''); };
    const W = window.Wall, walls = Object.entries(W.WALLS).filter(([id]) => id !== 'photo' || W.hasPhoto()).map(([id, n]) => `<button class="theme wallpick ${W.get() === id ? 'on' : ''}" data-wall="${id}"><span class="pv" data-wall="${id}"></span><span>${n}</span></button>`).join('')
      + `<label class="theme wallpick up"><input type="file" accept="image/*" data-wallup="1" hidden><span class="pv"><b>＋</b></span><span>${W.hasPhoto() ? 'New photo' : 'Upload photo'}</span></label>`;
    return fold('menu:look', 'Appearance', `<div class="list"><div class="setrow">Wallpaper<span>Home screen</span></div><div class="themes">${walls}</div><div class="setrow">Theme<span>Background and panels</span></div><div class="themes">${themes}</div>
      <div class="setrow">Accent<span>Buttons, tabs and highlights</span></div><div class="swatches">${swatches('acc', acc, T.ACCENTS)}</div>
      <div class="setrow">Good color<span>Growth bars, profits, ready</span></div><div class="swatches">${swatches('ok', ok, ['#3ddc97', '#7cf0b8', '#9ad66b', '#2ec4d6', '#6c8cff', '#ffd166'])}</div>
      <div class="pad" style="padding-top:2px"><button class="act ghost sm" data-theme="reset:">Reset colors</button></div></div>`);
  }
  // Theme taps and the custom color picker.
  document.addEventListener('click', (e) => {
    const wb = e.target.closest('button[data-wall]'); if (wb) { window.Wall.set(wb.dataset.wall); renderUpdate(); return; }
    const b = e.target.closest('[data-theme]'); if (!b) return;
    const [k, v] = b.dataset.theme.split(':');
    if (k === 'preset') window.Theme.set({ preset: v, acc: null, ok: null });
    else if (k === 'reset') window.Theme.reset();
    else window.Theme.set({ [k]: v || null });
    renderUpdate();
  });
  // Typing an amount: keep it, update its button, and don't redraw the screen under your thumb.
  document.addEventListener('input', (e) => {
    const q = e.target.dataset && e.target.dataset.q; if (!q) return;
    qin[q] = e.target.value;
    if (armed) { armed = ''; clearTimeout(armTimer); } // changed the amount: ask again
    if (q.startsWith('ofr:') || q === 'plugr' || q === 'lawyer' || q === 'bagr') { render(); return; }
    if (q === 'bankn') { const el = $('bankrisk'); if (el) el.innerHTML = bankRisk(); }
    if (q === 'bagcash' || q === 'bagn') { const el = $('bagrisk'); if (el) el.innerHTML = bagRisk(); document.querySelectorAll('[data-travel]').forEach((b) => { const id = +b.dataset.travel, P = G.allPlaces(s).find((x) => x.placeId === id), tw = P && G.travelBlock(s, id, bag()); if (P) { b.disabled = !!tw; b.textContent = tw && tw !== 'Need ' + money(G.ticket(s.cityId, P.city)) ? tw : `✈️ ${hm(G.travelMs(s.cityId, P.city))} · ${money(G.ticket(s.cityId, P.city))}`; } }); } // picked another product: its usual amount
    if (q.startsWith('pr:')) { const pv = $('prprev'); if (pv) pv.innerHTML = prPreview(); const pb = document.querySelector('[data-qgo="pressn"]'); if (pb) { const [t, ok] = qtyLabel('pressn', NaN); pb.innerHTML = t; pb.disabled = !ok; } lastHtml = busy() + views[tab](); return; }
    const b = document.querySelector(`[data-qgo="${CSS.escape(q)}"]`);
    if (b) { const [t, ok] = qtyLabel(q, +qin[q]); if (b.innerHTML !== t) b.innerHTML = t; b.disabled = !ok; }
    lastHtml = busy() + views[tab]();
  });
  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.themepick; if (!k) return;
    window.Theme.set({ [k]: e.target.value });
  });
  document.addEventListener('change', (e) => { if (e.target.dataset && e.target.dataset.themepick) renderUpdate(); });
  // Settings › Appearance › Upload photo: your own wallpaper.
  document.addEventListener('change', (e) => { if (!(e.target.dataset && e.target.dataset.wallup)) return; const f = e.target.files && e.target.files[0]; if (!f) return;
    window.Wall.upload(f).then(() => { toast('Wallpaper set'); renderUpdate(); }, (err) => toast(err.message)); });
  document.addEventListener('change', (e) => { const id = e.target.dataset && e.target.dataset.cardrv; if (id) { G.assignCar(s, +id, e.target.value); render(); save(); } });

  // ---- Android back button ----
  // The app's back button (and the browser's) goes back one step in the game instead of closing it:
  // close the menu / away card / open chat, then the previous screen, then Home; on Home it asks for a second press.
  // Works through browser history (the APK goes back in the page while it has history), so no app update is needed.
  // Leaving a screen empties its amount boxes, so nothing carries over by accident.
  function clearAmounts() { for (const k in qin) if (/^(buy:|plugo|stashin|shift:|offer:|rec:|bankn|bagcash|bagn)/.test(k)) qin[k] = ''; }
  function trackNav() {
    const loc = tab + ':' + (sub[tab] || '');
    if (loc !== navAt) {
      clearAmounts(); armed = '';
      const was = navAt.split(':')[0];
      if (tab === 'phone') navHist.length = 0; // home is the root
      else if (was && was !== tab && !navBack) { navHist.push(navAt); if (navHist.length > 30) navHist.shift(); } // apps you jumped between
      navAt = loc; navExit = 0;
    }
    navBack = false;
    // after "press back again", leave the next press to the app for a moment
    if (!navArmed && Date.now() > navExit) { try { history.pushState({ burner: 1 }, '', location.href); navArmed = true; } catch (e) {} }
  }
  // Back: close what's on top, then the app you came from, then the home screen.
  function goBack() {
    if (!$('away').hidden) { s.away = null; save(); render(); return true; }
    if (!$('menu').hidden) { if (sub.menu !== 'home') { sub.menu = 'home'; renderUpdate(); return true; } $('menu').hidden = true; return true; }
    if (!$('textpop').hidden) { $('textpop').hidden = true; }
    if (plan) { plan = null; render(); return true; }
    if (chatSel) { chatSel = ''; infoOpen = false; render(); return true; }
    if (tab === 'maps' && sub.maps in SPOTS) { navBack = true; sub.maps = 'map'; $('view').scrollTop = 0; render(); return true; } // a shop or place: back to the map
    while (navHist.length) {
      const [t, v] = navHist.pop().split(':');
      if (t === tab || !views[t]) continue;
      navBack = true; setTab(t); if (v) sub[t] = v;
      render(); save(); return true;
    }
    if (tab !== 'phone') { navBack = true; setTab('phone'); render(); save(); return true; }
    return false;
  }
  window.addEventListener('popstate', () => {
    navArmed = false;
    if (goBack()) { try { history.pushState({ burner: 1 }, '', location.href); navArmed = true; } catch (e) {} }
    else { toast('Press back again to exit'); navExit = Date.now() + 2500; } // after that, trackNav re-arms it
  });

  function toast(msg) {
    const bar = $('updbar'); bar.dataset.toast = '1'; bar.hidden = false; bar.className = 'toast'; delete bar.dataset.menu; bar.textContent = msg;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { delete bar.dataset.toast; renderUpdate(); }, 6000);
  }

  // Coming back from an update: same tab, and say what happened.
  try {
    const r = JSON.parse(sessionStorage.getItem('resume') || 'null');
    sessionStorage.removeItem('resume');
    if (r) {
      tab = { home: 'phone', clients: 'msgs', lab: 'grow', market: 'shop', street: 'msgs', upgrades: 'shop' }[r.tab] || r.tab || tab;
      if (!views[tab]) tab = 'phone';
      setTimeout(() => toast(self.BUILD > r.from ? `Updated to build ${self.BUILD} ✓` : 'Update didn\'t load yet. Close the app fully and reopen it.'), 0);
    }
  } catch (e) {}

  // Ask for notification permission once, the first time the new app opens (Android 13+ shows its own prompt).
  try { if (window.BurnerNotify && !notifyOk() && !localStorage.getItem('askedNotify')) { localStorage.setItem('askedNotify', '1'); setTimeout(() => window.BurnerNotify.ask(), 1500); } } catch (e) {}

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { save(); scheduleAlerts(); } else { clearAlerts(); G.catchUp(s, Date.now()); last = Date.now(); render(); checkForUpdate('resume'); }
  });

  // Full screen (the Android app, or an installed web app): no phone status bar above the game.
  try { if (/; wv\)/.test(navigator.userAgent) || window.BurnerHaptics || matchMedia('(display-mode: fullscreen)').matches) document.body.classList.add('immersive'); } catch (e) {}
  clearAlerts();
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  checkForUpdate('resume');
  setInterval(() => checkForUpdate('timer'), 5 * 60000);
})();
