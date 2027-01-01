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
  const cnt = (n, one) => `${n} ${n === 1 ? one : plural(one)}`;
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
  // A cola: one long bud, tapered, with bumpy edges, overlapping calyxes, small sugar leaves and pistil hairs.
  // It grows from (x, y) toward ang (0 = up); grad = its gradient id.
  function cola(x, y, len, w, ang, grad, c) {
    const n = Math.max(4, Math.round(len / (w * 0.62))), hw = (t) => w * Math.pow(Math.max(0, 1 - t * t), 0.5) * (0.72 + Math.min(0.28, t * 1.4)), f = (v) => v.toFixed(2), Y = (t) => -len * t;
    let l = `M0 ${f(w * 0.35)}Q${f(-hw(0) * 0.9)} ${f(w * 0.35)} ${f(-hw(0))} 0`, r = '', leaf = '', arc = '', hair = '';
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, bul = w * 0.34; l += `Q${f(-(hw(a) + hw(b)) / 2 - bul)} ${f(Y((a + b) / 2) - w * 0.1)} ${f(-hw(b))} ${f(Y(b))}`; r = `Q${f((hw(a) + hw(b)) / 2 + bul)} ${f(Y((a + b) / 2) - w * 0.1)} ${f(hw(a))} ${f(Y(a))}` + r;
      const m = hw((a + b) / 2), sy = Y(a) - len / n * 0.35, k = i % 2 ? 0.28 : -0.28;
      arc += `M${f(-m * 0.85)} ${f(sy)}q${f(m * 0.42)} ${f(-w * 0.62)} ${f(m * 0.85)} 0q${f(m * 0.42)} ${f(-w * 0.62)} ${f(m * 0.85)} 0`;
      if (i && i < n - 1) hair += `M${f(m * k)} ${f(sy - w * 0.1)}q${f(w * (i % 2 ? 0.55 : -0.55))} ${f(-w * 0.1)} ${f(w * (i % 2 ? 0.6 : -0.6))} ${f(-w * 0.5)}M${f(i % 2 ? -m : m)} ${f(sy)}q${f(w * (i % 2 ? -0.4 : 0.4))} 0 ${f(w * (i % 2 ? -0.55 : 0.55))} ${f(-w * 0.4)}`;
      if (i < n - 1) leaf += `M${f(-m * 0.7)} ${f(sy + w * 0.2)}q${f(-w * 0.95)} ${f(-w * 0.15)} ${f(-w * 1.25)} ${f(-w * 0.95)}q${f(w * 0.9)} ${f(w * 0.05)} ${f(w * 1.25)} ${f(w * 0.95)}zM${f(m * 0.7)} ${f(sy)}q${f(w * 0.95)} ${f(-w * 0.15)} ${f(w * 1.25)} ${f(-w * 0.95)}q${f(-w * 0.9)} ${f(w * 0.05)} ${f(-w * 1.25)} ${f(w * 0.95)}z`; }
    return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})"><path d="${leaf}" fill="${c.leaf}"/><path d="${l}Q${f(0)} ${f(-len - w * 0.7)} ${f(0)} ${f(-len)}${r}Q${f(hw(0) * 0.9)} ${f(w * 0.35)} 0 ${f(w * 0.35)}z" fill="url(#${grad})"/><path d="${arc}" stroke="${c.line}" stroke-width="${f(w * 0.13)}" fill="none" opacity=".55"/><path d="${hair}" stroke="${c.hair}" stroke-width="${f(Math.max(0.35, w * 0.14))}" fill="none" stroke-linecap="round"/>${c.frost ? `<g fill="#fff" opacity=".85">${[[-0.3, 0.2], [0.35, 0.32], [-0.1, 0.5], [0.25, 0.66], [-0.2, 0.8]].map(([dx, dy]) => `<circle cx="${f(dx * w)}" cy="${f(-len * dy)}" r="${f(w * 0.09)}"/>`).join('')}</g>` : ''}</g>`;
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
      if (!dead) { // a darker layer behind, so the plant looks bushy
        let bk = ''; for (let k = 0; k < nodes; k++) { const y = base - (H * (k + 0.85)) / (nodes + 0.4), size = 12.5 * sz * (1 - k * 0.15); bk += fanLeaf(32 - 3 * sz, y, -40 - droop + k * 5, size, sick ? '#7d8a30' : '#1f6e36', 'rgba(255,255,255,.12)', 5) + fanLeaf(32 + 3 * sz, y, 40 + droop - k * 5, size, sick ? '#7d8a30' : '#1f6e36', 'rgba(255,255,255,.12)', 5); }
        p = bk + p;
      }
      p += fanLeaf(32, top + 2, dead ? 60 : 0, 8 * sz, C[0], C[2], 5);
      if (sick) p += `<g fill="#8a5a2a" opacity=".7"><circle cx="24" cy="${base - H * 0.3}" r="1"/><circle cx="40" cy="${base - H * 0.45}" r=".9"/><circle cx="27" cy="${base - H * 0.6}" r=".8"/></g>`;
      if (st === 'flowering' || st === 'ready') {
        const ready = st === 'ready', bud = ready ? ['#efe2a0', '#b99b48', '#7f6a2c'] : ['#d8f0a4', '#86bf55', '#457a30'];
        const c = { leaf: ready ? '#6f8a3a' : '#3d9a4a', line: ready ? '#6e5820' : '#3b6b28', hair: ready ? '#d2661e' : '#fbf7ea', frost: ready };
        p = `<defs><linearGradient id="${uid}b" x1="0" x2="1"><stop offset="0" stop-color="${bud[0]}"/><stop offset=".5" stop-color="${bud[1]}"/><stop offset="1" stop-color="${bud[2]}"/></linearGradient></defs>` + p;
        const gr = ready ? 1.12 : 0.62 + (g - 0.6) * 1.05;
        for (let k = 0; k < nodes - 1; k++) { const y = base - (H * (k + 1.15)) / (nodes + 0.4), l = (9 - k * 1.2) * gr, w = 2.1 * gr, d = (8.2 - k * 1.9) * sz; p += cola(32 - d, y, l, w, -14 + k * 3, uid + 'b', c) + cola(32 + d, y - 1.5, l, w, 14 - k * 3, uid + 'b', c); }
        p += cola(32, top + 13 * gr + 1, 17 * gr, 3.5 * gr, 0, uid + 'b', c);
      }
    }
    return `<svg class="potsvg plant" viewBox="0 0 64 64" aria-hidden="true">${p}${potArt(water == null ? 0.6 : water, true)}</svg>`;
  }
  // A 5-gallon fabric pot: felt texture, stitched rim, side handles; soil on top darker when watered.
  function potArt(water, soil) {
    const wet = Math.max(0, Math.min(1, water)), sc = `rgb(${Math.round(128 - wet * 62)},${Math.round(90 - wet * 44)},${Math.round(56 - wet * 28)})`;
    return `<defs><linearGradient id="potg" x1="0" x2="1"><stop offset="0" stop-color="#4a5164"/><stop offset=".22" stop-color="#8d97ad"/><stop offset=".55" stop-color="#687187"/><stop offset="1" stop-color="#363c4b"/></linearGradient></defs>
      <path d="M15.5 48q-4 1-2.6 5.6M48.5 48q4 1 2.6 5.6" stroke="#525a6e" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M15 45.5h34q-.6 9-3 15.2-14 3-28 0-2.4-6.2-3-15.2z" fill="url(#potg)"/>
      <path d="M19 52q.8 5 2 8.5M26 53.5q.3 5 .8 8.5M38 53.5q-.3 5-.8 8.5M45 52q-.8 5-2 8.5" stroke="rgba(0,0,0,.18)" stroke-width=".8" fill="none"/><path d="M15.3 49.3q16.7 4.2 33.4 0" stroke="#c3cad8" stroke-width=".6" stroke-dasharray="1.3 1" fill="none"/><rect x="28" y="54" width="8" height="4.6" rx=".8" fill="#e9edf3"/><path d="M32 57.8c-1.6-1-1.6-2.3 0-3.2 1.6.9 1.6 2.2 0 3.2z" fill="#3d9a4a"/>
      <ellipse cx="32" cy="45.2" rx="17.3" ry="3.9" fill="#a3acbf"/><ellipse cx="32" cy="45.3" rx="16" ry="3.2" fill="${soil ? sc : '#232732'}"/>${soil ? `<g fill="rgba(0,0,0,.28)"><circle cx="24" cy="45" r=".8"/><circle cx="37" cy="44.2" r=".7"/><circle cx="42" cy="45.6" r=".6"/><circle cx="28" cy="46.2" r=".6"/></g><g fill="rgba(255,255,255,.35)"><circle cx="21" cy="45.8" r=".45"/><circle cx="33.5" cy="46.8" r=".45"/><circle cx="39.5" cy="46.5" r=".4"/></g>${wet > 0.5 ? '<ellipse cx="35" cy="45.4" rx="5" ry=".9" fill="rgba(160,200,255,.25)"/>' : ''}` : '<path d="M17 46.2q15 3.6 30 0" stroke="#454c5e" stroke-width=".8" fill="none"/>'}`;
  }
  // A drying rack: a wooden frame, clips on a line, branches hanging upside down with colas and small
  // sugar leaves, green while wet and turning golden as they dry.
  function rackSvg(wet, prog, k) {
    const n = Math.max(2, Math.min(7, Math.round(Math.sqrt(wet / 20) + 1))); // ~2 branches for a small batch, up to 7
    const mix = (a, b) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * prog)).join(',')})`;
    const b1 = mix([170, 214, 120], [222, 200, 120]), b2 = mix([70, 140, 60], [150, 122, 60]), leaf = mix([58, 140, 70], [128, 118, 66]), stem = mix([80, 130, 60], [130, 112, 70]), hair = prog > 0.6 ? '#c46a2b' : '#f0ece0';
    const gid = `rk${k}`;
    const b0 = mix([214, 240, 160], [240, 226, 160]), rc = { leaf, line: mix([52, 100, 42], [104, 82, 34]), hair, frost: prog > 0.8 };
    let g = `<defs><linearGradient id="${gid}" x1="0" x2="1"><stop offset="0" stop-color="${b0}"/><stop offset=".45" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient></defs>`;
    for (let i = 0; i < n; i++) {
      const x = 12 + (i + 0.5) * (76 / n), len = 25 + ((i * 7 + k * 3) % 9), sway = ((i + k) % 3) - 1;
      g += `<path d="M${x} 11.5V15" stroke="#c9ced8" stroke-width=".8"/><rect x="${x - 1.2}" y="10.5" width="2.4" height="3.4" rx=".6" fill="#d9a441"/><path d="M${x - 1.2} 12.2h2.4" stroke="#8a6420" stroke-width=".4"/>`
        + `<path d="M${x} 15Q${x + sway * 2} ${15 + len / 2} ${x + sway} ${15 + len}" stroke="${stem}" stroke-width="1.3" fill="none"/>`;
      for (let j = 0; j < 4; j++) { const y = 18 + j * (len / 4.4), side = j % 2 ? 1 : -1, sx = x + sway * (j / 4); g += `<path d="M${sx} ${y}l${side * 2} 2" stroke="${stem}" stroke-width=".9"/>` + cola(sx + side * 1.8, y + 1.2, 7, 1.7, 180 - side * 26, gid, rc); }
      g += cola(x + sway, 15 + len - 5, 11, 2.5, 180 + sway * 4, gid, rc);
    }
    return `<svg class="racksvg" viewBox="0 0 100 58" aria-hidden="true"><defs><linearGradient id="${gid}w" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#9a7550"/><stop offset="1" stop-color="#6b5236"/></linearGradient></defs>
      <rect x="5" y="6" width="3.4" height="52" rx="1" fill="url(#${gid}w)"/><rect x="91.6" y="6" width="3.4" height="52" rx="1" fill="url(#${gid}w)"/><rect x="3" y="7" width="94" height="3.4" rx="1.5" fill="#8a6a46"/><path d="M4 7.6h92" stroke="rgba(255,255,255,.18)" stroke-width=".6"/>
      <path d="M8 11.5h84" stroke="#c9ced8" stroke-width=".5"/>${g}</svg>`;
  }
  const POT_SVG = (soil) => `<svg class="potsvg" viewBox="0 0 64 64" aria-hidden="true"><g transform="translate(0 -10)">${potArt(0, soil)}</g></svg>`;
  const NEXT = { empty: 'fill', soil: 'plant', seedling: 'water', vegetative: 'water', flowering: 'water', ready: 'harvest', dead: 'clear' };
  // Small color icons (24×24, build 137) used inline in place of emoji, so they look the same on every phone.
  // ico.pin etc. are HTML strings sized by the text around them (.ei); emo(e) maps an emoji from game.js to one.
  // Chat bubbles keep real emoji: people type those.
  const wheelIc = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1a1d23"/><circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="#c3cad5"/>`;
  const carIc = (c, roof) => `<path d="${roof}" fill="${c}"/><path d="M1.5 17.5v-4q0-1.6 1.7-1.8L20 11.7q2.5.4 2.5 2.3v3.5z" fill="${c}"/><path d="M1.5 15.5h21v2h-21z" fill="#000" opacity=".25"/>`;
  const EI = {
    cash: '<path d="M4 8h18q1 0 1 1v9q0 1-1 1H4q-1 0-1-1V9q0-1 1-1z" fill="#1f7a40"/><rect x="1" y="5" width="20" height="11.5" rx="1.5" fill="#3fae5c"/><rect x="2.6" y="6.6" width="16.8" height="8.3" rx=".8" fill="none" stroke="#bff0cb" stroke-width=".9"/><circle cx="11" cy="10.75" r="3" fill="#d8f7df"/><path d="M12.2 9.5q-.4-.6-1.2-.6-1.2 0-1.200.9t1.200.9 1.2 1-1.200.9q-.9 0-1.3-.7M11 8.2v5.1" stroke="#1f7a40" stroke-width=".8" fill="none"/><circle cx="5" cy="10.75" r=".9" fill="#bff0cb"/><circle cx="17" cy="10.75" r=".9" fill="#bff0cb"/>',
    siren: '<path d="M12 1v2.5M3.5 4.5l2 2M20.5 4.5l-2 2M1 12h2.5M23 12h-2.5" stroke="#ffb03a" stroke-width="1.9" stroke-linecap="round"/><path d="M6 18v-5a6 6 0 0 1 12 0v5z" fill="#ee3f4e"/><path d="M12 7a6 6 0 0 1 6 6v5h-4v-5Q14 9 12 7z" fill="#a81e30" opacity=".6"/><path d="M8.3 15v-2.5q0-2 1.9-3" stroke="#ffc0c6" stroke-width="1.5" fill="none" stroke-linecap="round"/><rect x="3.5" y="17.5" width="17" height="4.5" rx="1.5" fill="#4a5262"/><path d="M5 18.8h14" stroke="#8d96a6" stroke-width="1"/>',
    news: '<path d="M18 7h3.5q1 0 1 1v10.5q0 2.5-2.5 2.5H8z" fill="#a9b3c1"/><path d="M2.5 3h15q1 0 1 1v15q0 2 1.5 2H4q-2.5 0-2.5-2.5V4q0-1 1-1z" fill="#f4f1e8"/><path d="M17.3 3q1.2 0 1.2 1v15q0 2 1.5 2-3 0-3-2.5V3z" fill="#000" opacity=".1"/><path d="M4 5.5h11.5v2.2H4z" fill="#2a2f39"/><rect x="4" y="9.5" width="5.5" height="5" fill="#4f94e0"/><path d="M4 14.5l2-2.5 1.5 1.5 1-1 1 2z" fill="#2f7a48"/><path d="M11 10.2h4.5M11 12.2h4.5M11 14.2h4.5M4 16.7h11.5M4 18.7h8" stroke="#7b8596" stroke-width="1"/>',
    cog: '<path d="M10 1h4l.6 3 2.200.9L19.4 3l2.7 2.7-1.8 2.600.9 2.1 3 .6v2l-3 .6-.9 2.2 1.8 2.5-2.7 2.7-2.6-1.8-2.200.9-.6 3h-4l-.6-3-2.2-.9L4.6 21l-2.7-2.7 1.8-2.5-.9-2.2-2.5-.6v-2l2.5-.6.9-2.1L1.9 5.7 4.6 3l2.6 1.9 2.2-.9z" fill="#8d98aa"/><path d="M12 1h2l.6 3 2.200.9L19.4 3l2.7 2.7-1.8 2.600.9 2.1 3 .6v2l-3 .6-.9 2.2 1.8 2.5-2.7 2.7-2.6-1.8-2.200.9-.6 3h-2z" fill="#5b6678" opacity=".55"/><circle cx="12" cy="12" r="5.3" fill="#dfe5ec"/><circle cx="12" cy="12" r="2.8" fill="#4a5262"/>',
    wilt: '<path d="M11 16Q10 4 15.5 4 19.5 4 19.5 9" stroke="#7d7a35" stroke-width="2.1" fill="none" stroke-linecap="round"/><path d="M19.5 7.5q4 4.5 0 10-4-5.5 0-10z" fill="#c29a3e"/><path d="M19.5 8.5v7" stroke="#7a5a18" stroke-width=".7"/><path d="M10.6 9Q3.5 6.5 2.5 13.5q7 1.5 8.1-4.5z" fill="#a5832f"/><path d="M4 12.5q3.5-.5 6-3" stroke="#6b5014" stroke-width=".7" fill="none"/><path d="M4 15h13v3H4z" fill="#d8703f"/><path d="M5.5 18h10l-1 4.5h-8z" fill="#b8552c"/>',
    palette: '<path d="M12 2Q22.5 2 22.5 11q0 5-5 5h-2.5q-2.5 0-1.5 2.5 1.3 3.5-2 3.5Q1.5 21.5 1.5 12T12 2z" fill="#d9a566"/><path d="M12 2Q22.5 2 22.5 11q0 5-5 5h-2.5q-2.5 0-1.5 2.5 1.3 3.5-2 3.5Q19 9 12 2z" fill="#a8713a" opacity=".45"/><circle cx="6.5" cy="12.5" r="2" fill="#e8433f"/><circle cx="8.7" cy="7.2" r="2" fill="#ffc53a"/><circle cx="14" cy="5.8" r="2" fill="#3fae5c"/><circle cx="18.3" cy="9.8" r="2" fill="#3a8ae8"/><circle cx="8.3" cy="17.3" r="1.8" fill="#8a5cf0"/>',
    game: '<path d="M7 6h10q5 0 6 7.500.8 6-2.2 6.5-2.300.3-4.3-4h-9q-2 4.3-4.3 4Q.2 19.5 1 13.5 2 6 7 6z" fill="#4a5568"/><path d="M12 6h5q5 0 6 7.500.8 6-2.2 6.5-2.300.3-4.3-4H12z" fill="#000" opacity=".18"/><path d="M7.5 8.3v5M5 10.8h5" stroke="#eef2f7" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="8.7" r="1.2" fill="#ffc53a"/><circle cx="19.2" cy="10.9" r="1.2" fill="#e8433f"/><circle cx="14.8" cy="10.9" r="1.2" fill="#3a8ae8"/><circle cx="17" cy="13.1" r="1.2" fill="#3fae5c"/>',
    update: '<path d="M2.5 14h4v4h11v-4h4v6q0 2-2 2h-15q-2 0-2-2z" fill="#4a5568"/><path d="M17.5 14h4v6q0 2-2 2H12v-4h5.5z" fill="#000" opacity=".16"/><path d="M9.5 2h5v7.5h4L12 16.5 5.5 9.5h4z" fill="#3a9af0"/><path d="M12 2h2.5v7.5h4L12 16.5z" fill="#1c62b0" opacity=".45"/>',
    star: '<path d="M12 1.5l3.2 6.9 7.500.9-5.5 5.2 1.4 7.5L12 18.3 5.4 22l1.4-7.5L1.3 9.3l7.5-.9z" fill="#ffc53a"/><path d="M12 1.5l3.2 6.9 7.500.9-5.5 5.2 1.4 7.5L12 18.3z" fill="#d98a12" opacity=".45"/><path d="M10.5 7l-1 2.5-2.800.4" stroke="#fff3c8" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
    help: '<circle cx="12" cy="12" r="10.5" fill="#3a8ae8"/><path d="M12 1.5a10.5 10.5 0 0 1 0 21Q18.5 18 18.5 12T12 1.5z" fill="#1c56a8" opacity=".45"/><path d="M8.8 9.2q.3-3 3.4-3 3.3 0 3.3 2.8 0 1.7-1.9 2.7-1.500.8-1.5 2.3" stroke="#fff" stroke-width="2.3" fill="none" stroke-linecap="round"/><circle cx="12.1" cy="17.6" r="1.4" fill="#fff"/>',
    pin: '<path d="M12 22.5Q4.5 14.5 4.5 9.2a7.5 7.5 0 0 1 15 0Q19.5 14.5 12 22.5z" fill="#e8433f"/><path d="M12 22.5Q19.5 14.5 19.5 9.2A7.5 7.5 0 0 0 12 1.7z" fill="#000" opacity=".14"/><circle cx="12" cy="9.2" r="3" fill="#fff"/><path d="M7 8.5q.4-3.2 3.4-4.4" stroke="#ffb3ae" stroke-width="1.3" fill="none" stroke-linecap="round"/>',
    drop: '<path d="M12 1.8Q4.8 10.5 4.8 15a7.2 7.2 0 0 0 14.4 0Q19.2 10.5 12 1.8z" fill="#3aa0ee"/><path d="M12 1.8Q19.2 10.5 19.2 15A7.2 7.2 0 0 1 12 22.2z" fill="#1f7bc9" opacity=".6"/><path d="M8 14.5a4.3 4.3 0 0 0 2.8 4.2" stroke="#d8f0ff" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
    heart: '<path d="M12 21.5Q2 14.2 2 8.3A5.3 5.3 0 0 1 12 5.8 5.3 5.3 0 0 1 22 8.3Q22 14.2 12 21.5z" fill="#ec3f55"/><path d="M12 21.5Q22 14.2 22 8.3a5.3 5.3 0 0 0-5.3-5.3Q20 9.5 12 21.5z" fill="#b8243c" opacity=".65"/><path d="M5 9q-.2-2.8 2.5-3.3" stroke="#ffc2ca" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    lock: '<path d="M7 11V7.5a5 5 0 0 1 10 0V11" stroke="#8d96a6" stroke-width="2.6" fill="none"/><rect x="4" y="10" width="16" height="12" rx="2.5" fill="#f0b43a"/><path d="M4 17.5h16v2a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 19.5z" fill="#c4861c" opacity=".6"/><circle cx="12" cy="15" r="1.7" fill="#5a3d0c"/><path d="M12 15v3.2" stroke="#5a3d0c" stroke-width="1.6" stroke-linecap="round"/>',
    box: '<path d="M2 7.5L12 3l10 4.5v10L12 22 2 17.5z" fill="#c9935a"/><path d="M12 12v10l10-4.5v-10z" fill="#9a6a3a"/><path d="M2 7.5L12 3l10 4.5L12 12z" fill="#e6bb86"/><path d="M6.7 5.4L16.8 9.9v3.6l2-.9V9L8.8 4.5z" fill="#f6e2b8"/>',
    shake: '<path d="M1 7l4.5-2 3.5 8-4.5 2.5z" fill="#2f6fd0"/><path d="M23 7l-4.5-2-3.5 8 4.5 2.5z" fill="#2f9e5f"/><path d="M6 6.5l5.5-.5 6.5 6.5-2 4.5-3.5 2.5L6 13.5z" fill="#e9b48c"/><path d="M18 6.5L12.5 6 8.5 10q1 2 3.5.5l1.5-1 5 5L20.5 12z" fill="#c98a5e"/><path d="M9.5 15.5l1.8-1.8M11.3 17.3l1.8-1.8M13.5 18.6l1.5-1.5" stroke="#a86c42" stroke-width="1.1" stroke-linecap="round"/>',
    owed: '<rect x="1.5" y="4.5" width="17" height="10.5" rx="1.5" fill="#3aa055"/><rect x="3" y="6" width="14" height="7.5" rx=".8" fill="none" stroke="#b5e8c0" stroke-width=".9"/><circle cx="10" cy="9.8" r="2.3" fill="#d3f5da"/><circle cx="17.5" cy="16.5" r="6" fill="#e0453a"/><path d="M17.5 13v6.5M14.8 17l2.7 2.8 2.7-2.8" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    warn: '<path d="M10.3 3.2q1.7-2.6 3.4 0l8.5 15q1.2 2.6-1.7 2.8H3.5Q.6 20.8 1.8 18.2z" fill="#f5b52e"/><path d="M12 2q1 .1 1.7 1.2l8.5 15q1.2 2.6-1.7 2.8H12z" fill="#d48f12" opacity=".45"/><path d="M12 8v5.5" stroke="#3a2a06" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.4" fill="#3a2a06"/>',
    house: '<path d="M16.5 3.5h3V9h-3z" fill="#9c5a45"/><path d="M4 11h16v10.5H4z" fill="#f2ead8"/><path d="M12 11h8v10.5h-8z" fill="#000" opacity=".07"/><path d="M.8 12L12 2l11.2 10-1.5 1.5L12 5l-9.7 8.5z" fill="#c8453a"/><rect x="9.8" y="14.5" width="4.4" height="7" fill="#7a4a2c"/><rect x="5.5" y="14" width="3" height="3" fill="#7fb8e6"/><rect x="15.5" y="14" width="3" height="3" fill="#7fb8e6"/>',
    plane: '<path d="M22.5 2.2q1 2.2-2 5.2l-4 4 2.5 8.8-2 1.7-4.3-7-4 3.8.3 2.8-1.3 1.2-2-3.6L2 17l1.2-1.3 2.8.3 3.8-4-7-4.3 1.7-2L13.3 8.2l4-4q3-3 5.2-2z" fill="#dfe7f0" stroke="#6b7a90" stroke-width=".7" stroke-linejoin="round"/><path d="M20.5 3.5L6.5 17.5" stroke="#3a86e0" stroke-width="1.4"/>',
    flag: '<path d="M5 2v20.5" stroke="#7b8596" stroke-width="2.2" stroke-linecap="round"/><path d="M6 3q4-1.5 7.5 0t7.5 0v10.5q-4 1.5-7.5 0T6 13.5z" fill="#e8433f"/><path d="M13.5 3q3.5 1.5 7.5 0v10.5q-4 1.5-7.5 0z" fill="#b82a2a" opacity=".6"/>',
    hat: '<path d="M4 15.5Q4 6 12 6t8 9.5z" fill="#f5b52e"/><path d="M12 6q8 0 8 9.5h-4Q16 8.5 12 6z" fill="#c98a12" opacity=".5"/><path d="M10 5h4v8h-4z" fill="#ffd978"/><rect x="1.5" y="15" width="21" height="3.5" rx="1.7" fill="#e09a1a"/>',
    walk: '<circle cx="13" cy="3.8" r="2.7" fill="#e9b48c"/><path d="M10.3 3.4Q10.5.8 13.3.8t2.6 2.6q-2.6-.8-5.6 0z" fill="#3a2a20"/><path d="M12.5 14L15 17.5 15.8 22.5M11.5 14L10 18.5 6.5 21.8" stroke="#2f4f86" stroke-width="2.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.8 8.5L12 14.5" stroke="#3a86e0" stroke-width="5" stroke-linecap="round"/><path d="M12 8.5L8 10.5 7 13.5M14 8.8L16 12l3 1.2" stroke="#5fa0f0" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    car: carIc('#e0453a', 'M5 12.2L7.8 7.3Q8.2 6.5 9.2 6.5h5.5q1.2 0 2 .9l3.5 4.8z') + '<path d="M6.8 11.7L8.7 8.1h2.8v3.6zM12.7 8.1h2l2.8 3.6h-4.8z" fill="#cfe6f7"/><path d="M21 13.5h1.5v1.5H21z" fill="#fff3b8"/>' + wheelIc(6.5, 17.5, 2.6) + wheelIc(17.5, 17.5, 2.6),
    suv: carIc('#3a78c4', 'M2.5 12.2V7.5Q2.6 5.5 4.5 5.5h9.8q1.2 0 2 .9l3.7 5.8z') + '<path d="M4.3 11.2V7.3h4.2v3.9zM9.7 7.3h4.2l2.6 3.9H9.7z" fill="#cfe6f7"/><path d="M21 13.5h1.5v1.5H21z" fill="#fff3b8"/>' + wheelIc(6.5, 17.5, 2.9) + wheelIc(17.5, 17.5, 2.9),
    truck: carIc('#c0392b', 'M10 12.2V6.8q0-1.3 1.3-1.3h3.2q1.2 0 1.9.9l3.6 5.8z') + '<path d="M11.7 11.2V7.3h2.6l2.5 3.9z" fill="#cfe6f7"/><path d="M1.5 11h8.5v1.3H1.5z" fill="#59626f"/><path d="M21 13.5h1.5v1.5H21z" fill="#fff3b8"/>' + wheelIc(6, 17.5, 2.9) + wheelIc(18, 17.5, 2.9),
    bike: '<g fill="none"><circle cx="5.5" cy="15.5" r="4.2" stroke="#59626f" stroke-width="1.7"/><circle cx="18.5" cy="15.5" r="4.2" stroke="#59626f" stroke-width="1.7"/><path d="M5.5 15.5L9 8.5h7l2.5 7M9 8.5l2.8 7H5.5M11.8 15.5L16 8.5 15.3 6" stroke="#2fae76" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><path d="M7 7.8h3.5M15.3 6h3" stroke="#59626f" stroke-width="1.9" stroke-linecap="round"/></g>',
    scooter: '<path d="M3 16.5q0-4.5 4.5-4.5h4.5l1.5 4h3L17 7h2.5l1 9.5q-2 2-4.5 2H3z" fill="#3fb8a8"/><path d="M3.5 11.5q1-2 4-1.7l4.8.2v2H3.5z" fill="#7a4326"/><path d="M15.5 5.5h4" stroke="#2a2f39" stroke-width="1.7" stroke-linecap="round"/><circle cx="19.5" cy="8" r="1.3" fill="#fff3b8"/>' + wheelIc(6, 18.5, 2.8) + wheelIc(19, 18.5, 2.8),
    moto: '<path d="M4 11q3-1 6 .5h5l2-3.5" stroke="#23272f" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M9 10.5Q11 6.8 16 7.5l.5 3.5-6 1.7z" fill="#c8303c"/><path d="M8 12h7l1 4.5H8.5z" fill="#8d96a6"/><path d="M5 17l5-3M16.5 7.5L19 17M15.5 5.5l3 .5" stroke="#59626f" stroke-width="1.7" stroke-linecap="round"/><path d="M5 18.5h9" stroke="#c3cad5" stroke-width="1.5"/><circle cx="18.3" cy="8.5" r="1.5" fill="#fff3b8"/>' + wheelIc(5, 17.5, 3.6) + wheelIc(19, 17.5, 3.6),
    cut: '<path d="M19 2.5L10 14M5 2.5L14 14" stroke="#aab3c0" stroke-width="2.6" stroke-linecap="round"/><path d="M19 2.5l-7 9M5 2.5l7 9" stroke="#eef2f7" stroke-width=".9"/><circle cx="7" cy="18" r="3.3" fill="none" stroke="#e8593a" stroke-width="2.3"/><circle cx="17" cy="18" r="3.3" fill="none" stroke="#e8593a" stroke-width="2.3"/><circle cx="12" cy="11.8" r="1.1" fill="#59626f"/>',
    flask: '<path d="M9.5 3v6.200L4.300 18.300A2 2 0 0 0 6 21.300H18A2 2 0 0 0 19.700 18.300L14.500 9.200V3z" fill="#b9d3e6" fill-opacity=".45" stroke="#9fb8cc" stroke-width="1.300" stroke-linejoin="round"/><path d="M7.300 14.500h9.400l2.300 4.100A1.300 1.300 0 0 1 17.900 20.500H6.100A1.300 1.300 0 0 1 5 18.600z" fill="#5ec8a0"/><path d="M8.300 3h7.400" stroke="#9fb8cc" stroke-width="1.800" stroke-linecap="round"/>',
    sprout: '<path d="M12 21v-9" stroke="#4f8a3a" stroke-width="2.2" stroke-linecap="round"/><path d="M12 13.5Q2.5 13.5 1.8 5 11 4.5 12 13.5z" fill="#5fb04a"/><path d="M12 11.5Q12.5 3 22 3 21.8 11.5 12 11.5z" fill="#86cf62"/><path d="M12 13.3Q8 9 4 6.8M12.3 11.3Q15.5 7.5 19.5 5" stroke="#2f6b2a" stroke-width=".9" fill="none" opacity=".6"/><path d="M4.5 22.5q7.5-4.5 15 0z" fill="#7a5638"/>',
    potted: '<path d="M12 13V8" stroke="#4f8a3a" stroke-width="1.8"/><path d="M12 11Q4 11 4 4.5 11.5 4 12 11zM12 9.5Q12.5 2.5 20 2 20 9.5 12 9.5z" fill="#66b84e"/><path d="M4.5 12.5h15v3h-15z" fill="#d8703f"/><path d="M6 15.5h12l-1.5 7h-9z" fill="#b8552c"/><path d="M12 15.5h6l-1.5 7H12z" fill="#000" opacity=".14"/>',
    timer: '<path d="M10 1h4v3h-4z" fill="#59626f"/><path d="M18.5 4.5l2 2" stroke="#59626f" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="13" r="9.3" fill="#59626f"/><circle cx="12" cy="13" r="7.3" fill="#fff"/><path d="M12 13V5.7A7.3 7.3 0 0 1 19.3 13z" fill="#ff8a5a"/><path d="M12 13V8" stroke="#2a2f39" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="13" r="1.4" fill="#2a2f39"/>',
    leaf: '<path d="M12 22.5V13" stroke="#3f7a30" stroke-width="1.6"/><g fill="#5cab45"><path d="M12 15Q8.5 8 12 1q3.5 7 0 14z"/><path d="M12 15.5Q5 11.5 4 4.5q7 3 8 11zM12 15.5Q19 11.5 20 4.5q-7 3-8 11z"/><path d="M12 16Q5.5 16.5 1 12q7-1.5 11 4zM12 16Q18.5 16.5 23 12q-7-1.5-11 4z"/><path d="M12 16.5Q8.5 20.5 4 20q3-4 8-3.5zM12 16.5q3.5 4 8 3.5-3-4-8-3.5z"/></g><path d="M12 15V4M12 15.5L6 7.5M12 15.5l6-8" stroke="#2f6b2a" stroke-width=".8"/>',
    chat: '<path d="M4 3h16q2.5 0 2.5 2.5v9Q22.5 17 20 17h-9l-6 5v-5H4q-2.5 0-2.5-2.5v-9Q1.5 3 4 3z" fill="#35c07f"/><circle cx="7.5" cy="10" r="1.5" fill="#fff"/><circle cx="12" cy="10" r="1.5" fill="#fff"/><circle cx="16.5" cy="10" r="1.5" fill="#fff"/>',
    phone: '<rect x="6" y="1" width="12" height="22" rx="2.6" fill="#2a2f39"/><rect x="7.5" y="3.5" width="9" height="15.5" rx=".8" fill="#4da3ff"/><path d="M7.5 3.5h6L7.5 13z" fill="#fff" opacity=".3"/><rect x="9.3" y="7" width="5.4" height="1.3" rx=".6" fill="#fff"/><rect x="9.3" y="9.7" width="3.6" height="1.3" rx=".6" fill="#fff"/><path d="M10.5 21h3" stroke="#8d96a6" stroke-width="1.2" stroke-linecap="round"/>',
    pill: '<g transform="rotate(-42 12 12)"><path d="M12 7H6.5a5 5 0 0 0 0 10H12z" fill="#e8433f"/><path d="M12 7h5.5a5 5 0 0 1 0 10H12z" fill="#f4efe2"/><path d="M12 14h9.8a5 5 0 0 1-4.3 3H6.5a5 5 0 0 1-4.3-3z" fill="#000" opacity=".14"/><path d="M6 9.2h12" stroke="#fff" stroke-width="1.3" opacity=".75" stroke-linecap="round"/></g>',
    crush: '<path d="M13 12L19.5 1.8q2.5.2 2.8 2.4L16 13z" fill="#cfd6df" stroke="#7b8596" stroke-width=".7"/><path d="M2 11h20q0 7-5 9.5l1 2H6l1-2Q2 18 2 11z" fill="#9aa4b4"/><path d="M12 11h10q0 7-5 9.5l1 2h-6z" fill="#000" opacity=".13"/><ellipse cx="12" cy="11" rx="10" ry="2.5" fill="#dfe5ec"/><ellipse cx="11" cy="11.2" rx="7" ry="1.5" fill="#fbf7ea"/>',
    mix: '<path d="M2 11h20q0 9-7 10.5H9Q2 20 2 11z" fill="#8fb4e0"/><path d="M12 11h10q0 9-7 10.5h-3z" fill="#000" opacity=".13"/><ellipse cx="12" cy="11" rx="10" ry="2.6" fill="#e3eefa"/><path d="M5 11q3.5-2.5 7 0t7 0" stroke="#fff" stroke-width="1.8" fill="none"/><path d="M13 11.5L19.5 2" stroke="#b8834e" stroke-width="2.5" stroke-linecap="round"/>',
    trash: '<path d="M9 2.5h6v2H9z" fill="#59626f"/><rect x="3" y="4" width="18" height="3" rx="1.3" fill="#8d96a6"/><path d="M4.5 8h15l-1.3 13q-.2 1.7-2 1.7H7.8q-1.8 0-2-1.7z" fill="#aab3c0"/><path d="M12 8h7.5l-1.3 13q-.2 1.7-2 1.7H12z" fill="#000" opacity=".12"/><path d="M8.8 10.5l.5 9.5M12 10.5V20M15.2 10.5l-.5 9.5" stroke="#59626f" stroke-width="1.3" stroke-linecap="round"/>',
    find: '<path d="M15.5 15.5L21.5 21.5" stroke="#8a5a34" stroke-width="3.6" stroke-linecap="round"/><circle cx="10" cy="10" r="7.3" fill="#bfe0f5" stroke="#59626f" stroke-width="2.2"/><path d="M5.8 9.5q.5-3.5 4-4" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
    work: '<path d="M8.5 6V4.5Q8.5 3 10 3h4q1.5 0 1.5 1.5V6" stroke="#59402a" stroke-width="1.8" fill="none"/><rect x="1.5" y="6" width="21" height="15" rx="2.5" fill="#a06a3c"/><path d="M1.5 13h21v5.5q0 2.5-2.5 2.5H4q-2.5 0-2.5-2.5z" fill="#7d4f2a"/><rect x="10" y="11.5" width="4" height="3.5" rx=".8" fill="#f0c45a"/>',
    sick: '<circle cx="12" cy="12" r="10.3" fill="#a8cc4a"/><path d="M12 1.7a10.3 10.3 0 0 1 0 20.6Q18 17 18 11T12 1.7z" fill="#7a9e28" opacity=".45"/><path d="M6.5 8.5l3 1.3M17.5 8.5l-3 1.3" stroke="#44590f" stroke-width="1.6" stroke-linecap="round"/><circle cx="8.5" cy="11.5" r="1.3" fill="#2f3d0a"/><circle cx="15.5" cy="11.5" r="1.3" fill="#2f3d0a"/><path d="M7.5 17q1.5-1.7 3 0t3 0 3 0" stroke="#2f3d0a" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    on: '<circle cx="12" cy="12" r="8.5" fill="#2fc07a"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Q17 16 17 11.5T12 3.5z" fill="#1a8a52" opacity=".5"/><path d="M7 10.5q.6-3 3.5-3.7" stroke="#c6ffe0" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    law: '<path d="M12 3v18M6 21.5h12" stroke="#b8842a" stroke-width="2" stroke-linecap="round"/><path d="M3.5 6.5Q8 6.5 12 4.5q4 2 8.5 2" stroke="#d9a441" stroke-width="1.9" fill="none" stroke-linecap="round"/><path d="M4.5 6.5L1.5 14h6zM19.5 6.5l-3 7.5h6z" fill="none" stroke="#8d96a6" stroke-width=".9"/><path d="M1 14h7q-.5 3.5-3.5 3.5T1 14zM16 14h7q-.5 3.5-3.5 3.5T16 14z" fill="#e8b84e"/>',
    crew: '<circle cx="16.5" cy="8" r="3.3" fill="#c98a5e"/><path d="M11 21q0-8 5.5-8t6 8z" fill="#2f9e5f"/><circle cx="8.5" cy="7.5" r="4" fill="#e9b48c"/><path d="M4.5 7q.2-4 4-4t4 4q-4-1.8-8 0z" fill="#4a3020"/><path d="M1 21.5Q1 13 8.5 13t7.5 8.5z" fill="#3a78d0"/>',
    moon: '<path d="M20.5 15.5A9.5 9.5 0 1 1 9.5 2.5a8 8 0 0 0 11 13z" fill="#f2cf5a"/><path d="M20.5 15.5A9.5 9.5 0 0 1 4 17.5q8 3 16.5-2z" fill="#c9962a" opacity=".6"/><path d="M15 4h4l-4 4.5h4" stroke="#9fb4d6" stroke-width="1.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>',
    store: '<path d="M3 10h18v11.5H3z" fill="#f2ead8"/><rect x="5" y="13" width="7" height="5.5" fill="#7fb8e6"/><rect x="14" y="13" width="5" height="8.5" fill="#59626f"/><path d="M2.5 3h19L23 9.5H1z" fill="#e8433f"/><path d="M6.3 3h3.8l-.6 6.5H5zM13.9 3h3.8L19 9.5h-4.5z" fill="#fff"/><path d="M1 9.5h4.4q-.3 2.5-2.2 2.5T1 9.5zM9.8 9.5h4.4Q14 12 12 12t-2.2-2.5zM18.6 9.5H23Q22.7 12 20.8 12t-2.2-2.5z" fill="#c62f2c"/><path d="M5.4 9.5h4.4Q9.5 12 7.6 12T5.4 9.5zM14.2 9.5h4.4q-.3 2.5-2.2 2.5t-2.2-2.5z" fill="#e6e0d2"/>',
    lab: '<path d="M9 2h6v6.5l6 10.7q1.5 3-1.5 3h-15q-3 0-1.5-3L9 8.5z" fill="#dcecf7" stroke="#7b93a8" stroke-width="1"/><path d="M6.6 13.5h10.8l3.2 5.9q1 2-1 2H4.4q-2 0-1-2z" fill="#9a6fe8"/><circle cx="9.5" cy="17.5" r="1.2" fill="#e0d0ff"/><circle cx="14" cy="16" r=".9" fill="#e0d0ff"/><circle cx="13.3" cy="19.2" r="1" fill="#e0d0ff"/><path d="M8 1.8h8" stroke="#59626f" stroke-width="1.9" stroke-linecap="round"/>',
    money: '<path d="M8.5 6L6.5 1.8q2.7 1.3 5.5 0t5.5 0L15.5 6z" fill="#c9a25a"/><path d="M8.5 7h7Q22 12 22 17.3q0 5-5 5H7q-5 0-5-5Q2 12 8.5 7z" fill="#d9b36a"/><path d="M12 7h3.5Q22 12 22 17.3q0 5-5 5h-5z" fill="#a87c34" opacity=".45"/><rect x="7.8" y="5.5" width="8.4" height="2" rx="1" fill="#8a5a2a"/><path d="M14.7 12.3q-1-1.2-2.7-1.2-2.6 0-2.6 1.9 0 1.6 2.6 2t2.7 2.1q0 1.9-2.7 1.9-1.9 0-2.9-1.3M12 9.8v10.5" stroke="#4a3210" stroke-width="1.5" fill="none" stroke-linecap="round"/>',
  };
  const ico = {}; for (const k in EI) ico[k] = `<svg class="ei" viewBox="0 0 24 24" aria-hidden="true">${EI[k]}</svg>`;
  const EMO = { '🚶': 'walk', '🚲': 'bike', '🛵': 'scooter', '🏍️': 'moto', '🚗': 'car', '🚘': 'car', '🚙': 'suv', '🛻': 'truck', '😴': 'moon' };
  const emo = (e) => ico[EMO[e]] || e;
  const ICON = { press: ico.pill, crush: ico.crush, mix: ico.mix, fill: ico.potted, plant: ico.sprout, water: ico.drop, harvest: ico.cut, trim: ico.cut, clear: ico.trash, scout: ico.find, deliver: ico.walk, browse: ico.phone, shift: ico.work, travel: ico.plane };
  const VERB = { press: 'Press', crush: 'Crush', mix: 'Mix', fill: 'Fill', plant: 'Plant', water: 'Water', harvest: 'Harvest', trim: 'Trim', clear: 'Clear', scout: 'Find', browse: 'Browse', shift: 'Work' };
  const sub = { msgs: 'chats', shop: 'dealing', menu: 'home', log: 'all', grow: 'pots', maps: 'map' }; // sub-tab per screen
  let hireSel = '', fireSel = '', cutSel = '', sellSel = '', delSel = 0; // open Hire options / pending 'Let go' confirm (no browser dialogs: the Android app can't show them)
  // Which crew member (index) is working on pot i at this place, if any (pot numbers repeat at your other places).
  const crewOn = (i) => s.workers.findIndex((w) => w.task && w.task.at === s.placeId && w.task.pot === i && w.task.kind !== 'deliver' && w.task.kind !== 'trim');
  const crewTag = (k) => `<span class="crew">${ico.hat} ${s.workers[k].name} · ${G.ACTIONS[s.workers[k].task.kind].name.split(' ')[0]} <span data-live="wtask:${k}"></span></span>`;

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
  const btn = (attr, text, ok = true, cls = '') => (ok && armed && attr === armed ? payBtns(attr, cls) || `<button class="act danger ${cls.replace(/\bghost\b/, '')}" ${attr}>Confirm · ${text}</button>` : `<button class="act ${cls}" ${attr} ${ok ? '' : 'disabled'}>${text}</button>`);
  const BUY_ATTRS = ['data-refill', 'data-newnum', 'data-tool', 'data-pot', 'data-up', 'data-lawyer', 'data-move', 'data-travel', 'data-qgo', 'data-front', 'data-bank', 'data-bail', 'data-buycar', 'data-buyplace', 'data-buylist'];
  const BIG_BUYS = /^data-(buycar|buyplace|buylist)=/; // always ask twice, whatever the setting
  function buyKey(el) { // the button's attr as btn() wrote it, if it spends money
    const a = BUY_ATTRS.find((x) => el.hasAttribute(x)); if (!a) return '';
    const v = el.getAttribute(a);
    if (a === 'data-qgo' && !/^(buy|plug|plugo|shift):?/.test(v)) return ''; // pressing, stashing: not a purchase
    if (a === 'data-front' && v !== '1') return '';
    if (a === 'data-bank') return ''; // moving your own money
    return `${a}="${v}"`;
  }
  // What a purchase button costs, if you can pick how to pay. null = cash only (your suppliers and crew) or free.
  function costOf(key) {
    const m = key.match(/^data-(\w+)="(.*)"$/); if (!m) return null;
    const [, a, v] = m, L = s.listings || [], P = a === 'buyplace' && G.allPlaces(s).find((x) => x.placeId === +v), J = a === 'bail' && G.allJail(s).find((x) => x.name === v), q = v.split(':');
    const far = a === 'travel' && G.allPlaces(s).find((x) => x.placeId === +v);
    const c = a === 'refill' ? G.refillCost(s, v) : a === 'newnum' ? G.PHONE.change : a === 'tool' ? G.TOOLS[v].cost : a === 'pot' ? G.GROW.potCost : a === 'up' ? G.UPGRADES[v].cost(s.up[v]) : a === 'lawyer' ? (G.LAWYERS[+qin.lawyer] || {}).month : a === 'move' ? L[v] && G.moveIn(L[v]) : a === 'buylist' ? L[v] && G.buyTotal(L[v].price || G.BASES[L[v].type].price)
      : a === 'buyplace' ? P && G.buyTotal(G.placePrice(P)) : a === 'buycar' ? G.VEHICLES[v].price : a === 'bail' ? J && J.bail : a === 'travel' ? far && G.ticket(s.cityId, far.city || 'columbus') : a === 'qgo' && q[0] === 'buy' ? s.prices[q[1]] * +qin[v] : 0;
    return c > 0 ? c : null;
  }
  const payOpts = (key, c) => G.payOptions(s, c, /^data-travel/.test(key) ? +qin.bagcash || 0 : 0);
  // The second tap: Cash or Bank (or just Confirm, saying what it comes out of, when there's nothing to pick).
  function payBtns(attr, cls) {
    const c = costOf(attr); if (c == null) return '';
    const o = payOpts(attr, c), k = cls.replace(/\b(ghost|danger)\b/g, ''), amt = Number.isInteger(c) && c >= 1000 ? bmoney(c) : money(c);
    if (o.length === 1) return `<button class="act danger ${k}" ${attr} data-pay="${o[0]}">Confirm<small>${amt} · ${o[0] === 'both' ? 'cash + bank' : o[0]}</small></button>`;
    return `<span class="paypick">${o.map((h) => `<button class="act danger ${k}" ${attr} data-pay="${h}" aria-label="Pay ${amt} with ${h}">${h === 'cash' ? 'Cash' : 'Bank'}<small>${amt}</small></button>`).join('')}</span>`;
  }
  // Paying: how you pay when you buy, and what bills come out of first (Bank app and Settings › Gameplay).
  const PAY_TXT = { ask: 'Ask', cash: 'Cash', bank: 'Bank', hand: 'By hand', auto: 'Auto' };
  const payRows = () => [['buy', 'Buying things', 'Ask lets you pick each time', ['ask', 'cash', 'bank']], ['bills', 'Bills, gas and repairs', 'Paid on their own, from this first', ['cash', 'bank']], ['restock', 'Refills and baggies', 'Auto buys more when you run out', ['hand', 'auto']]].map(([k, t, d, o]) => `<div class="payrow"><span class="main"><b>${t}</b><span class="sub">${d}</span></span><span class="seg payseg">${o.map((v) => `<button class="${s.pay[k] === v ? 'on' : ''}" data-payset="${k}:${v}">${PAY_TXT[v]}</button>`).join('')}</span></div>`).join('') + '<p class="empty paynote">If one is short, the other covers it. Your suppliers and crew only take cash.</p>';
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
  // Which color icon (EI) stands for each kind of thing in Activity, the Today card, the away summary and Settings.
  const LINE = { sale: 'cash', grow: 'sprout', client: 'chat', crew: 'crew', heat: 'siren', news: 'news', base: 'house', system: 'cog', drop: 'drop', wilt: 'wilt', flask: 'flask', cut: 'cut', box: 'box', warn: 'warn', moon: 'moon', palette: 'palette', game: 'game', phone: 'phone', update: 'update', star: 'star', help: 'help', trash: 'trash' };
  const lineIco = (k) => ico[LINE[k] || 'news'].replace('class="ei"', 'class="ei lico"');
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
  let chatSel = '', infoOpen = false; // which chat is open; whether its contact page is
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
  // Who's bringing this client their order right now (you or a runner), or null.
  const carrier = (c) => {
    const has = (t) => t && t.kind === 'deliver' && G.stopsOf(t).includes(c.name);
    if (has(s.task)) return { by: '', name: 'You', live: 'tasktime', icon: emo(G.ride(s).icon) };
    const i = s.workers.findIndex((w) => has(w.task)); if (i < 0) return null;
    return { by: s.workers[i].name, name: s.workers[i].name, live: `wtask:${i}`, icon: emo(G.ride(s, s.workers[i].name).icon) };
  };
  const title = (c) => (c.saved ? `${c.name}${c.nick ? ` <em>“${c.nick}”</em>` : ''}` : c.phone);
  const prefs = (c) => (c.items || [G.itemOf(c)]).map((r) => G.amount(r, (c.usual || {})[r] || c.qty)).join(' or ');
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  // Typed amounts: a number box and one button. qin keeps what you typed between redraws.
  const qin = {};
  function qtyLabel(key, n) {
    const [kind, a, b] = key.split(':'), ok = Number.isFinite(n) && n > 0;
    if (kind === 'plug') { const c = ok && Number.isInteger(n) && n <= G.plugMaxFor(s, a) ? G.plugCost(s, a, n) : 0; return [c ? `Order<small>${money(c)}</small>` : 'Order', !!c && s.cash >= c]; }
    if (kind === 'buy') { const c = ok && Number.isInteger(n) ? s.prices[a] * n : 0; return [c ? `Buy<small>${money(c)}</small>` : 'Buy', !!c && G.funds(s) >= c]; }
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
    return `<div class="qtyrow"><input class="qty" type="number" inputmode="${step < 1 ? 'decimal' : 'numeric'}" min="${min}" max="${max}" step="${step}" value="${qin[key]}" placeholder="${def}" data-q="${key}">${btn(`data-qgo="${key}"`, t, ok, t === ASK_G ? 'ghost' : cls)}</div>`;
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
  // Chats: the header opens the contact page (stats live there, not above the first text).
  const chatHead = (av, name, sub, flags = 0) => `<div class="chathead"><button class="back" data-chat="">‹</button><div class="who" data-info="1">${av}<div class="main"><b>${name}</b><span class="sub">${sub}</span></div></div><button class="info ${flags ? 'fl' : ''}" data-info="1" aria-label="Contact info">i${flags ? `<em>${flags}</em>` : ''}</button></div>`;
  const factGrid = (rows) => `<div class="facts">${rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>`;
  const contactPage = (av, name, sub, body) => `<div class="chathead"><button class="back" data-info="1">‹</button><div class="main"><b>Contact</b></div></div><div class="contact"><div class="ctop">${av}<b>${name}</b><span class="sub">${sub}</span></div>${body}</div>`;
  const trustBar = (tr) => `<div class="pctrust"><span>Trust</span><div class="tbar"><i style="width:${tr}%"></i></div><b>${tr}</b></div>`;
  const refillIn = (P) => cnt(Math.max(1, Math.ceil((P.restockAt - s.now) / (24 * G.HOUR))), 'day');
  function plugView() {
    const P = s.plug; P.unread = false;
    // Today's menu sits right above the order box: tap an item to put it in there.
    const goodsList = [...Object.keys(G.PLUG), ...Object.keys(G.SEEDS)].filter((r) => G.plugHas(s, r));
    if (!goodsList.includes(qin.plugr)) qin.plugr = goodsList[0];
    const have = (r) => (G.FILLERS[r] ? G.grams(s.ing[r] || 0) : (G.SEEDS[r] ? s.ing[r] : G.total(s, r)) || 0), nm = (r) => (G.PLUG[r] || G.SEEDS[r]).name, tr = Math.round(G.plugTrust(s));
    const unitOf = (r) => (G.PLUG[r] ? G.PLUG[r].unit : G.SEEDS[r] && G.SEEDS[r].filler ? 'g' : 'seed');
    const menu = goodsList.map((r) => { const m = (s.market || {})[r]; return `<button class="pm ${qin.plugr === r ? 'on' : ''}" data-plugpick="${r}"><b>${art(r)}${nm(r)}</b><span>${money(G.plugCost(s, r, 1))}<small>/${unitOf(r)}</small>${m ? ` <em class="mk ${m.kind}">${m.kind === 'drought' ? '↑' : '↓'}</em>` : ''}</span><small>${G.STOCK[r] ? (G.stockLeft(s, r) > 0 ? `${G.stockLeft(s, r)} left this month` : '<b class="out">out till refill</b>') : `you have ${have(r)}`}</small></button>`; }).join('');
    const locked = Object.keys(G.PLUG).filter((r) => !G.plugHas(s, r)).map((r) => `${G.PLUG[r].name} at REP ${G.PLUG[r].rep}`);
    const pname = `${P.name}${P.nick ? ` <em>“${P.nick}”</em>` : ''}`, mood = `<span class="mood m-${G.plugMood(s).toLowerCase()}">${G.plugMood(s)}</span>`;
    if (infoOpen) return contactPage(plugAvatar(), pname, `${P.phone} · <span class="tier">Plug</span> · ${mood}`, `<div class="profile">${trustBar(tr)}${factGrid([['Supplier', G.supTier(s).name], ['Refills in', refillIn(P)], ['Smallest order', G.supTier(s).min > 1 ? `${G.supTier(s).min}` : 'Any'], ['On the way', P.orders.length ? cnt(P.orders.length, 'order') : 'Nothing'], ['You owe', P.debt ? money(P.debt.amount) : 'Nothing']])}</div>${locked.length ? `<div class="profile"><p class="who">Not on the menu yet</p>${locked.map((x) => `<span class="sub lk">${ico.lock} ${x}</span>`).join('')}</div>` : ''}`);
    let h = chatHead(plugAvatar(), pname, `${P.phone} · <span class="tier">Plug</span> · ${mood}`);
    h += threadHtml(P.msgs, PLUG_CHAT);
    const acts = [];
    P.orders.forEach((o, k) => acts.push(`<span class="due">${ico.box} ${G.goods(o.item, o.qty)} · <span data-live="plug:${k}"></span></span>`));
    if (P.intro) acts.push(`<div class="intro-offer"><span>${ico.shake} Meet a ${G.TIERS[P.intro].name.toLowerCase()}: ~${G.TIERS[P.intro].stock}× stock, ${Math.round((1 - G.TIERS[P.intro].price) * 100)}% cheaper, ${G.TIERS[P.intro].min}+ per order. ${P.name.split(' ')[0]} is out of the picture after.</span><div class="btns">${btn('data-intro="1"', 'Put me on')}${btn('data-intro="0"', 'Not yet', true, 'ghost')}</div></div>`);
    if (P.front) acts.push(`<div class="btns">${btn('data-front="1"', `Take the front · owe ${money(P.front.cost)}`)}${btn('data-front="0"', 'Nah', true, 'ghost')}</div>`);
    if (P.debt) acts.push(`<span class="due ${P.debt.due <= 0 ? 'late' : ''}">${ico.owed} You owe ${money(P.debt.amount)} · ${P.cut ? "cut off till it's paid" : P.debt.due > 0 ? 'due in <span data-live="plugdebt"></span>' : 'late'}</span>`,
      btn('data-payplug="1"', s.cash >= P.debt.amount ? `Pay back ${money(P.debt.amount)}` : s.cash > 0 ? `Pay ${money(s.cash)} of it` : 'No cash', s.cash > 0));
    acts.push(`<div class="plugcard">${fold('plug:card', "Today's menu", `<div class="pmenu">${menu}</div>`, false, `<span>${cnt(goodsList.length, 'item')} · refills in ${refillIn(P)}</span>`)}</div>`);
    acts.push(`<div class="chips quick">${btn('data-plugask="menu"', 'What you got?', true, 'ghost sm')}${btn('data-plugask="deals"', 'Any deals?', true, 'ghost sm')}</div>`);
    acts.push(`<div class="qtyrow offer"><select data-q="plugr">${goodsList.map((r) => `<option value="${r}" ${qin.plugr === r ? 'selected' : ''}>${nm(r)} (${have(r)})</option>`).join('')}</select>${qtyRow('plugo', G.PLUG[qin.plugr] ? Math.max(10, G.supTier(s).min) : 10, 1, G.plugMaxFor(s, qin.plugr), 1)}</div>`);
    return h + `<div class="actions">${acts.join('')}</div>`;
  }
  function chatView(c, k) {
    if (G.unread(c)) c.readAt = s.now; // opening it reads it
    const r = G.itemOf(c), have = G.haveFor(s, c), q = r === 'weed' ? Math.round(Math.min(c.qty, have) * 10) / 10 : Math.min(c.qty, Math.floor(have));
    const rk = s.workers.findIndex((w) => w.task && w.task.kind === 'deliver' && G.stopsOf(w.task).includes(c.name));
    const trusted = (c.bought || 0) >= G.CREW.trustBuys, amt = (n) => (r === 'weed' ? G.grams(n) : n);
    // Profile: what you know about them.
    const got = Object.entries(c.got || {}).map(([x, n]) => G.amount(x, n)).join(', ') || 'nothing yet';
    const habit = (() => { const r = G.itemOf(c), cap = G.orderCap(c, r), u = (c.usual || {})[r] || c.qty; return !cap ? 'Steady' : u >= cap ? 'At their max' : `Growing, up to ${G.amount(r, cap)}`; })();
    const facts = [['Prefers', prefs(c)], ['Order size', habit], ...(c.met ? [['Vibe', G.VIBES[G.vibeOf(c)].name]] : []), ['Known since', when(c.since || s.now)], ['Orders', c.bought || 0], ['Spent', money(c.spent || 0)], ['Bought', got],
      ['Last deal', c.last ? ago(c.last) : 'never'], ['Ignored', `${c.missed || 0} of the last ${G.CLIENTS.maxMisses}`], ['Told no', `${c.turned || 0} time${c.turned === 1 ? '' : 's'}`], ['Referred', `${c.refs || 0} friend${c.refs === 1 ? '' : 's'}`]];
    if (c.vouch) facts.push(['Vouched by', (s.clients.find((x) => x.name === c.vouch) || { name: c.vouch }).saved ? c.vouch : 'a friend']);
    const flags = [...(c.flags || []).map((f) => `${ico.flag} ${f}`), c.rumor ? `${ico.flag} Street says ${G.pro(c).he} talks to cops` : ''].filter(Boolean);
    const csub = `<span class="tier t-${c.tier || 'user'}">${G.CLIENTS.tiers[c.tier || 'user'].name}</span> · ${G.districtName(s, c.d)}`;
    if (infoOpen) return contactPage(avatar(c), title(c), `${c.saved ? c.phone + ' · ' : ''}${csub}`, (flags.length ? `<div class="profile flags"><p class="who">Red flags</p>${flags.map((f) => `<span class="flag">${f}</span>`).join('')}</div>` : '')
      + `<div class="profile">${c.met ? (c.saved ? '' : `<p class="who">Says ${G.pro(c).his} name is <b>${c.name}</b>${c.nick ? `, goes by “${c.nick}”` : ''}</p>`) : '<p class="who dim">You don\'t know who this is yet.</p>'}${factGrid(facts)}</div>`);
    let h = chatHead(avatar(c), title(c), csub, flags.length);
    // The thread.
    h += threadHtml(c.msgs, c.name);
    // What you can do.
    const full = G.fullOnly(c), short = q < c.qty, acts = [];
    // More than one kind of what they want (or it's all kept back)? Pick what they get.
    if (c.want > 0 && r !== 'weed' && !carrier(c)) {
      const ks = G.kinds(s, r).filter((L) => L.n >= 1), cur = G.kindFor(s, c);
      if (ks.length > 1 || (ks.length && !cur)) acts.push(`<div class="kindpick"><span class="sub">${cur ? 'They get' : "You're keeping these back. Give one anyway?"}</span><span class="chips">${ks.map((L) => `<button class="chip ${cur && cur.key === L.key ? 'on' : ''}" data-pickkind="${k}:${L.key}">${pillChip(L.brand || G.PRESS.real[r])}${G.kindName(s, L)} ${Math.round(L.purity * 100)}% <em>${Math.floor(L.n)}</em></button>`).join('')}</span></div>`);
    }
    const mine = s.task && s.task.kind === 'deliver' && G.stopsOf(s.task).includes(c.name), trip = G.tripMs(c, s), rideIcon = emo(G.ride(s).icon);
    if (rk >= 0) acts.push(`<span class="crew">${emo(G.ride(s, s.workers[rk].name).icon)} ${s.workers[rk].name} is on the way · <span data-live="wtask:${rk}"></span></span>`);
    else if (mine) acts.push(`<span class="crew">${rideIcon} You're on the way · <span data-live="tasktime"></span></span>`);
    else if (c.want > 0 && q > 0 && s.low) acts.push(btn('data-goto="phone"', 'Lying low · no deals', false, 'big'));
    else if (c.want > 0 && q > 0) {
      const why = G.deliverBlock(s, k), how = trip ? `${rideIcon} ${Math.round(trip / 60000)} min` : ico.box + ' ship';
      acts.push(full && short ? btn(`data-client="${k}"`, `Need ${amt(c.qty)} (have ${amt(q)})`, false, 'big')
        : why === 'Need baggies' ? btn('data-goto="maps:corner"', 'Need baggies<small>get some at Corner Mart</small>', true, 'big') : btn(`data-client="${k}"`, why === 'Busy' ? `Busy · finish what you're doing` : `${trip ? 'Deliver' : 'Send'} ${short ? amt(q) : G.amount(r, c.qty)}<small>${money(G.clientPrice(s, c, q))} · ${how}</small>`, !why, 'big'));
      const run = trip && !why ? G.runStops(s, c.d, k) : [];
      if (run.length > 1) acts.push(btn(`data-run="${c.d}:${k}"`, `Run: ${run.length} stops<small>+${run.length - 1} nearby · ${rideIcon} ${Math.round(G.runMs(s, c.d, run.length) / 60000)} min</small>`, true));
      const free = trip && !(full && short) && why !== 'Need baggies' ? G.freeRunners(s) : [];
      if (free.length === 1) acts.push(btn(`data-send="${free[0].name}|${k}"`, `Send ${free[0].name.split(' ')[0]}<small>keeps ${Math.round(G.runnerCut(s, free[0]) * 100)}% · ${emo(G.ride(s, free[0].name).icon)} ${Math.round(G.runMs(s, c.d, 1, free[0].name) / 60000)} min</small>`, true));
      else if (free.length > 1) acts.push(btn(`data-run="${c.d}:${k}:${free[0].name}"`, `Send a runner<small>${free.length} free · pick who</small>`, true));
    }
    if (c.want > 0 && rk < 0 && !mine) {
      if (flags.length && trip && !s.low && G.freeRunners(s).length && !(full && short) && q > 0) acts.push(`<span class="due fall">Worried it's a cop? Send a runner: they'd go to jail instead of you (bail ${money(G.bailFor(G.clientPrice(s, c, q), G.freeRunners(s)[0].arrests || 0))}).</span>`);
      // Don't have it? Say so, or offer something else you've got (once per request).
      const alt = ['weed', ...Object.keys(G.PLUG)].filter((x) => G.canOffer(s, k, x));
      if (alt.length) {
        const pk = `ofr:${c.name}`; if (!alt.includes(qin[pk])) qin[pk] = alt[0];
        acts.push(`<div class="qtyrow offer"><select data-q="${pk}">${alt.map((x) => `<option value="${x}" ${qin[pk] === x ? 'selected' : ''}>${x === 'weed' ? 'Weed (g)' : G.PLUG[x].name}</option>`).join('')}</select>${qtyRow(`offer:${k}:${c.name}`, G.offerAmount(c, qin[pk]), qin[pk] === 'weed' ? 0.5 : 1, 1000, qin[pk] === 'weed' ? 0.5 : 1, 'ghost')}</div>`);
      }
      acts.unshift(`<span class="due wait">Waiting · <span data-live="client:${k}"></span> left</span>`);
      acts.push(btn(`data-decline="${k}"`, "I'm out", true, 'ghost'));
    }
    if (c.met && !c.saved) acts.push(btn(`data-save="${k}"`, 'Save contact', true, 'ghost'));
    if (trusted && c.saved) acts.push(G.canHire(s, k) ? (hireSel === c.name ? `<div class="btns">${btn(`data-hire="${k}:grower"`, `Grower · ${money(G.CREW.roles.grower.wagePerHour)}/h`)}${btn(`data-hire="${k}:runner"`, `Runner · ${Math.round(G.CREW.roles.runner.cut * 100)}% cut`)}</div>` : btn(`data-hiresel="${c.name}"`, 'Hire', true, 'ghost')) : '<span class="dim">★ Trusted</span>');
    acts.push(btn(`data-cutoff="${k}"`, cutSel === c.name ? 'Sure? Block' : 'Block', true, cutSel === c.name ? 'danger' : 'ghost'));
    return h + `<div class="actions">${acts.join('')}</div>`;
  }
  const plugStock = () => Object.keys(G.PLUG).reduce((a, r) => a + G.total(s, r), 0);
  // Every kind of every drug you have as pick-list ids ('xanax', 'xanax#r3'), and their names. extra = ids from the secret stash.
  const kindIds = (extra = []) => ['weed', ...Object.keys(G.PLUG).flatMap((r) => { const own = [...G.kinds(s, r).map((L) => L.key), ...(G.PRESS.drugs.includes(r) && G.powG(s, r) > 0 ? ['pow'] : [])].map((k) => G.rkOf(r, k)); return [...own, ...extra.filter((x) => G.baseOf(x) === r && !own.includes(x))]; })];
  function kindNm(rk) {
    if (rk === 'weed') return 'Weed';
    if (G.isPow(rk)) return powName(G.baseOf(rk));
    const r = G.baseOf(rk), key = G.kindKey(rk), q = (s.stashQ || {})[rk], L = G.lotOf(s, rk) || { key, brand: q && q.brand }, solo = key === 'o' && G.kinds(s, r).every((x) => x.key === 'o') && !Object.keys(s.stash || {}).some((x) => x !== r && G.baseOf(x) === r && !G.isPow(x));
    return G.PLUG[r].name + (solo ? '' : ` · ${G.kindName(s, L)}`);
  }
  function baseHtml() {
    const B = G.base(s), next = G.BASES[(s.base || 0) + 1];
    let h = fold('home:base', 'Your base', `<div class="list"><div class="pad"><b>${ico.house} ${B.name}</b><span class="sub">${B.desc}</span>
      <div class="stats"><div><b>${s.pots.length}/${G.maxPots(s)}</b><span>pots</span></div><div><b>${s.workers.length}</b><span>crew</span></div>
      <div><b>${bmoney(G.powerPerDay(s) * 30 + G.waterPerDay(s) * 30)}</b><span>utilities/mo</span></div><div><b>${bmoney(s.owned ? G.propertyTax(s) : B.rentMonth)}</b><span>${s.owned ? 'property tax / mo' : 'rent / mo'}</span></div></div>
      <div class="rentline ${s.rent.owed ? 'late' : ''}">${s.rent.owed ? `${ico.warn} You owe <b>${money(s.rent.owed)}</b> in bills. Paid from the bank or cash as it comes in. ${s.rent.off ? '<b>Power and water are shut off</b> until it is.' : `${s.owned ? 'Power and water cut' : 'Evicted'} in <span data-live="evict"></span> if it isn't.`}`
        : `${(s.others || []).some((P) => P.rent.owed > 0) ? ico.warn + ' One of your other places owes bills (Maps).<br>' : ''}Bills are monthly (real clock). Next: <b>${money(s.owned ? G.propertyTax(s) : B.rentMonth)}</b> ${s.owned ? 'property tax' : 'rent'} + <b>${money(s.rent.power)}</b> power + <b>${money(s.rent.water || 0)}</b> water so far, due in <span data-live="rentdue"></span>`}</div></div></div>`, !!s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0), `<span>${B.name}${(s.others || []).length ? ` · ${s.others.length + 1} places` : ''}${s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0) ? ' · ' + ico.warn + ' bills owed' : ''}</span>`);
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
        [ico.potted, 'Buy a pot', 'Green Thumb Hydro on the map sells pots. Your shack fits 2.', s.pots.length > 0, 'maps:garden', 'Hydro'],
        [ico.cut, 'Get a watering can and scissors', 'Also at the hydro store: one waters, the other harvests and trims.', s.tools.can && s.tools.scissors, 'maps:garden', 'Hydro'],
        [ico.timer, 'Buy a light timer', "Plants can't flower without one. Each covers 4 pots.", s.tools.timer > 0, 'maps:garden', 'Hydro'],
        [ico.sprout, 'Soil, then seeds from your plug', 'Soil at the hydro store; text your plug (pinned in Messages) for seeds.', (s.ing.soil > 0 && (s.ing.seeds > 0 || s.ing.pseeds > 0)) || grew, 'msgs:@plug', 'Plug'],
        [ico.drop, 'Fill a pot, plant and water it', 'In Grow: fill with soil, plant a seed, then keep it watered.', s.pots.some((p) => p.state === 'growing' && (p.water > 0 || p.growth > 0)) || s.drying.length || s.stats.grown > 0, 'grow', 'Grow'],
        [ico.leaf, 'Harvest, dry and trim', 'About a week of watered growth, a day drying, then trim it into weed you can sell.', s.stats.grown > 0, 'grow', 'Grow'],
        [ico.chat, 'Sell your starter 5 g', "Clients text you. Open a chat and deliver: that's your first sale.", s.stats.earned > 0, 'msgs', 'Messages'],
      ];
      const done = steps.filter((x) => x[3]).length, todo = steps.filter((x) => !x[3]);
      const welcome = done ? '' : `<div class="ob welcome"><span class="obi">${ico.phone}</span><b>Welcome to your burner</b><span>You start with <b>${money(200)}</b>, a run-down shack with room for <b>2 pots</b>, <b>5 g of weed</b> to sell while your first plants grow, and no gear. Your plug sells you seeds, and Xanax to resell meanwhile; more as your REP grows.</span><small>Swipe for your first steps →</small></div>`;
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
    const ch = ['03', '07', '12', '19'][Math.min(3, lv)], mhz = ['460.25', '460.375', '460.5', '460.625'][Math.min(3, lv)];
    const gauge = bare ? `<div class="gauge scanner lv${Math.min(3, lv)}"><div class="scantop"><span class="ant"></span><span class="led"></span><span class="brand">PD SCANNER</span><span class="grill"></span></div>
      <svg viewBox="0 0 200 116"><defs><linearGradient id="hg" x1="0" x2="1"><stop offset="0" stop-color="#3ddc97"/><stop offset=".55" stop-color="#ffb84d"/><stop offset="1" stop-color="#ff5d6c"/></linearGradient></defs>
      <path d="M22 100 A78 78 0 0 1 178 100" class="gtrack"/><path d="M22 100 A78 78 0 0 1 178 100" class="gfill" stroke="url(#hg)" pathLength="100" stroke-dasharray="${hv.toFixed(1)} 100"/>
      ${Array.from({ length: 21 }, (_, k) => { const a = Math.PI * (1 - k / 20), big = k % 5 === 0, r1 = 64, r2 = big ? 56 : 60; return `<line x1="${(100 + r1 * Math.cos(a)).toFixed(1)}" y1="${(100 - r1 * Math.sin(a)).toFixed(1)}" x2="${(100 + r2 * Math.cos(a)).toFixed(1)}" y2="${(100 - r2 * Math.sin(a)).toFixed(1)}" class="gtick${big ? ' big' : ''}"/>`; }).join('')}${[0, 25, 50, 75, 100].map((v) => { const a = Math.PI * (1 - v / 100), end = v % 100 === 0; return `<text x="${(100 + (end ? 60 : 45) * Math.cos(a)).toFixed(1)}" y="${(end ? 112 : 102.5 - 45 * Math.sin(a)).toFixed(1)}" class="glab">${v}</text>`; }).join('')}
      <line x1="100" y1="100" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" class="needle"/><circle cx="100" cy="100" r="7" class="hub"/><circle cx="100" cy="100" r="2.4" class="hubdot"/></svg>
      <div class="gnum"><b>${Math.round(s.heat)}</b><span>heat · ${hv > 70 ? 'hot' : hv > 50 ? 'watched' : hv > 25 ? 'noticed' : 'quiet'}</span></div>
      <div class="lcd"><div class="lrow"><span>CH ${ch}</span><span>${mhz} MHz</span><span class="sig">${'▮'.repeat(1 + Math.min(3, lv))}${'▯'.repeat(3 - Math.min(3, lv))}</span></div><div class="radio"><i></i>${RADIO[Math.min(3, lv)]}</div></div></div>` : '';
    const b = gauge + `<div class="list"><div class="pad">${bare ? '' : `<div class="bar thin heat"><i style="width:${Math.round(s.heat)}%"></i></div>`}
      <span class="sub">Heat ${Math.round(s.heat)}/100 · Police: <b>${CASE_TXT[lv]}</b>${hot ? ' (a case builds while heat is over 50)' : lv ? ' (going cold)' : ''}.<br>
      Busts only cost the deal and a fine. Raids hit your place when a case is complete; your secret stash is never found. Heat comes from busts, deaths, a big name (REP over 80) and big cash deposits; a Lawyer cools it faster.</span></div>
      ${item(s.low ? 'Lying low' : 'Lie low', s.low ? 'No deals at all (you or runners). Heat cools 3× faster. Clients still text; they\'ll wait or move on.' : 'Stop dealing for a while: heat cools 3× faster.', `<button class="chip ${s.low ? 'on' : ''}" data-low="1">${s.low ? '✓ On' : 'Off'}</button>`)}
      ${numberRow()}</div>`;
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
    const b = (bare ? bankCard() : '') + `<div class="list"><div class="pad"><span class="sub">Reach it from any city. Cash, product and supplies stay in the city you leave them in.</span>
      <div class="qtyrow offer"><input class="qty" style="min-width:7.5em" type="number" inputmode="decimal" min="1" step="1" value="${qin.bankn}" placeholder="Amount" data-q="bankn">${btn('data-bank="in"', 'Deposit', s.cash > 0, 'ghost')}${btn('data-bank="out"', 'Withdraw', (s.bank || 0) > 0, 'ghost')}</div><span class="sub" id="bankrisk">${bankRisk()}</span></div></div>`;
    if (bare) return b;
    return fold('home:bank', 'Bank', b, false, `<span>${money(s.bank || 0)}</span>`);
  }
  // Stash › Secret stash: a hiding spot measured in liters.
  function stashHtml() {
    const cap = G.stashCap(s), used = G.stashUsed(s), st = s.stash || {};
    const nm = (r) => (r === 'cash' ? 'Cash' : kindNm(r)), amt = (r, n) => (r === 'cash' ? money(n) : G.isPow(r) ? G.grams(n) : G.amount(r, n)), fine = (r) => r === 'weed' || G.isPow(r);
    const list = ['cash', ...kindIds(Object.keys(st))].filter((r) => st[r] > 0 || (r === 'cash' ? s.cash : (G.lotOf(s, r) || { n: 0 }).n) > 0);
    if (!list.includes(qin.stashr)) qin.stashr = list[0] || 'cash';
    const r = qin.stashr, inside = Object.keys(st).filter((k) => st[k] > 0);
    let b = `<div class="list"><div class="pad"><div class="bar thin"><i style="width:${Math.min(100, used / cap * 100)}%"></i></div>
      <span class="sub">${used.toFixed(2)} of ${cap} L. Safe from busts and raids; can't be sold or spent until you take it out (bills use the bank, then cash on hand).<br>100 g weed ≈ 2 L · 1,000 pills ≈ 0.5 L · $10k ≈ 0.55 L</span></div>`;
    b += inside.map((k) => item(`${nm(k)} <em>${amt(k, st[k])}</em>`, `${G.stashL(k, st[k]).toFixed(2)} L`, '')).join('');
    if (list.length) b += `<div class="pad"><div class="qtyrow offer stashrow ${list.some((k) => k.includes('#')) ? 'kinds' : ''}"><select data-q="stashr">${list.map((k) => `<option value="${k}" ${k === r ? 'selected' : ''}>${nm(k)}</option>`).join('')}</select>${qtyRow('stashin', r === 'cash' ? 100 : 10, fine(r) ? 0.1 : 1, 1e7, fine(r) ? 0.1 : 1)}${btn('data-stashtake="1"', 'Take', !!st[r], 'ghost')}</div></div>`;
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
      const crew = G.crewIn(s, P.city).filter((w) => (w.at || s.placeId) === P.placeId).length, why = G.goBlock(s, P.placeId);
      const bits = [`${P.pots.length}/${info.max} pots`, grow ? `${grow} growing${ready ? ` (${ready} ready)` : ''}` : '', P.drying.length ? `${P.drying.length} drying` : '', crew ? `${crew} crew` : '', P.owned ? `<b>Owned</b> · tax ${money(G.propertyTax(P))}/mo` : `rent ${money(info.rent)}/mo${P.deposit ? ` · ${money(P.deposit)} deposit` : ''}`].filter(Boolean).join(' · ');
      const warn = P.rent.off ? `<br><span class="warn">${ico.warn} Power and water shut off: owes ${money(P.rent.owed)}</span>` : P.rent.owed ? `<br><span class="warn">${ico.warn} owes ${money(P.rent.owed)} in bills</span>` : '';
      const bw = G.buyPlaceBlock(s, P.placeId);
      const buy = P.owned || bw === 'Pay what you owe first' ? '' : btn(`data-buyplace="${P.placeId}"`, `Buy ${bmoney(G.buyTotal(G.placePrice(P)))}`, !bw, 'ghost sm');
      const far = (P.city || 'columbus') !== s.cityId, tw = far ? G.travelBlock(s, P.placeId, bag()) : '';
      const go = here ? '<span class="ok">Here</span>' : far ? btn(`data-travel="${P.placeId}"`, tw && tw !== 'Need ' + money(G.ticket(s.cityId, P.city)) ? tw : `${ico.plane} ${hm(G.travelMs(s.cityId, P.city))} · ${money(G.ticket(s.cityId, P.city))}`, !tw, 'ghost') : btn(`data-goplace="${P.placeId}"`, whyShort(why) || 'Go', !why, 'ghost');
      // Moving out: the first tap says what you get back and what you lose.
      const out = !here && !P.owned && !G.moveOutBlock(s, P.placeId), sure = out && sellSel === 'out' + P.placeId, M = G.moveOutPlan(P), lose = [grow ? cnt(grow, 'plant') : '', P.drying.length ? `${P.drying.length} drying` : '', P.lab ? 'the lab batch' : '', P.up && (P.up.drip || P.up.stash) ? 'its upgrades' : ''].filter(Boolean).join(', ');
      const mv = out ? btn(`data-moveout="${P.placeId}"`, sure ? 'Sure?' : 'Move out', true, sure ? 'danger sm' : 'ghost sm') : '';
      const say = sure ? `<br><span class="warnt">${M.dep ? `You get ${money(M.back)} back.` : 'No deposit on this lease.'}${lose ? ` You lose ${lose}.` : ''} Gear and stash come with you.</span>` : '';
      h += item(`${here ? ico.pin + ' ' : ''}${G.placeName(P)}`, (multiCity ? `${G.CITIES[P.city || 'columbus'].name} · ` : '') + bits + warn + say, buy ? `<div class="btns col">${go}${buy}${mv}</div>` : go).replace('<div class="main">', bldArt(P.base || 0, (P.prop && P.prop.lid) || 'p' + P.placeId) + '<div class="main">');
    });
    h += '</div>';
    return h;
  }
  // Maps › Airport: the flight bag and the cities.
  function airportView() {
    let h = '';
    if (G.allPlaces(s).some((P) => (P.city || 'columbus') !== s.cityId)) { // what you take on the plane (everything else stays here)
      const can = kindIds().filter((r) => G.lotOf(s, r).n > 0);
      if (!can.includes(qin.bagr)) qin.bagr = can[0] || 'weed';
      if (qin.bagcash === undefined) qin.bagcash = ''; if (qin.bagn === undefined) qin.bagn = '';
      const nm = kindNm, B = bag();
      let b = `<div class="list"><div class="pad"><span class="sub">Cash, product and supplies you don't pack stay here. Up to ${money(G.CARRY.safeCash)} cash is safe; more can get seized at the airport. You can pack up to ${G.CARRY.cap.weed} g of weed or ${G.CARRY.cap.unit} pills (${G.carryCap('xanax#pow')} g as powder), but security may find it (a bust).</span>
        <div class="qtyrow offer"><span class="dim">Cash</span><input class="qty" type="number" inputmode="decimal" min="0" step="100" value="${qin.bagcash}" placeholder="0" data-q="bagcash"></div>`;
      if (can.length) b += `<div class="qtyrow offer"><select data-q="bagr">${can.map((k) => `<option value="${k}" ${k === qin.bagr ? 'selected' : ''}>${nm(k)} (${G.isPow(k) ? G.grams(G.lotOf(s, k).n) : G.amount(k, G.lotOf(s, k).n)})</option>`).join('')}</select><input class="qty" type="number" inputmode="decimal" min="0" step="${qin.bagr === 'weed' || G.isPow(qin.bagr) ? 0.1 : 1}" value="${qin.bagn}" placeholder="0" data-q="bagn"></div>`;
      b += `<span class="sub" id="bagrisk">${bagRisk()}</span></div></div>`;
      const far = G.allPlaces(s).filter((P) => (P.city || 'columbus') !== s.cityId);
      h += label('Flights', `<span>to your places</span>`) + '<div class="list">' + far.map((P) => { const tw = G.travelBlock(s, P.placeId, bag()), fare = G.ticket(s.cityId, P.city);
        return item(`${G.placeName(P)} <em>${G.CITIES[P.city].name}</em>`, 'one way; what you pack goes with you', btn(`data-travel="${P.placeId}"`, tw && tw !== 'Need ' + money(fare) ? tw : `${ico.plane} ${hm(G.travelMs(s.cityId, P.city))} · ${money(fare)}`, !tw, 'sm')); }).join('') + '</div>';
      h += fold('home:bag', 'Flight bag', b, true, `<span>${[B.cash > 0 ? money(B.cash) : '', B.n > 0 ? G.amount(B.r, B.n) : ''].filter(Boolean).join(' · ') || 'empty'}</span>`);
    }
    { // Cities: what each one is like, and when it opens up
      const lvl = (x) => (x < 0.95 ? 'low' : x <= 1.05 ? 'avg' : x <= 1.5 ? 'high' : 'very high');
      let b = '<div class="list">';
      for (const id in G.CITIES) {
        const C = G.CITIES[id], n = G.allPlaces(s).filter((P) => (P.city || 'columbus') === id).length, ok = G.cityOpen(s, id);
        const st = id !== s.cityId && s.cities && s.cities[id] && s.cities[id].prod ? G.cityStock(s, id) : null, left = st ? [st.cash > 0 ? money(st.cash) : '', st.weed > 0 ? G.grams(st.weed) : '', st.goods.length > 2 ? `${st.goods.length} other products` : st.goods.join(', '), G.crewIn(s, id).length ? `${G.crewIn(s, id).length} crew` : ''].filter(Boolean).join(' · ') : '';
        b += item(`${id === s.cityId ? ico.pin + ' ' : ''}${C.name}`, `Rent ${lvl(C.rent)} · weed ${lvl(C.weed)} · pills ${lvl(C.pills)} · police ${lvl(C.risk)}${left ? `<br>Left there: ${left}` : ''}`,
          id === s.cityId ? '<span class="ok">Here</span>' : `<span class="dim cityr">${n ? cnt(n, 'place') : ok ? 'Open' : `REP ${C.rep}`}<small>${ico.plane} ${hm(G.travelMs(s.cityId, id))}</small></span>`, ok ? '' : 'locked');
      }
      b += `<p class="empty">To expand, rent or buy a building in another city (Listings app), then fly over. Each city has its own clients, plug, police and crew; while you're away its clients don't hear from you.</p></div>`;
      h += fold('home:cities', 'Cities', b, true, `<span>${G.city(s).name}</span>`);
    }
    return h;
  }
  // The Listings app: buildings to rent or buy (the only place listings show up).
  // A listing photo (120×90), seeded by the building's id so each one keeps its look: sky (day, sunset, overcast or
  // evening), a hazy skyline or hills, the street, then the building at an angle: a lit front and a shaded side
  // wall, with its own colors and details. type: 0 shack, 1 apartment, 2 house, 3 warehouse, 4 farmhouse.
  const DRAWN = {}, once = (k, fn) => DRAWN[k] || (DRAWN[k] = fn()); // big drawings are built once and reused (the screen re-renders often)
  const bldArt = (type, id) => once('b' + type + ':' + id, () => drawBld(type, id));
  function drawBld(type, id) {
    let h = 7; for (const ch of String(id) + '#' + type) h = Math.imul(h ^ ch.charCodeAt(0), 2654435761) >>> 0;
    const gid = 'sk' + String(id).replace(/\W/g, '_') + type;
    const R = () => { h = (h + 0x6d2b79f5) >>> 0; let x = Math.imul(h ^ (h >>> 15), 1 | h); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }, pick = (a) => a[Math.floor(R() * a.length)], f = (v) => +v.toFixed(1);
    const skyK = pick([0, 0, 0, 1, 1, 2, 3]), eve = skyK === 3, rural = type === 4, lot = type === 3 || type === 0;
    const sky = [['#4f90d6', '#a8cdf0', '#e4f0fa'], ['#6a6fae', '#f0946a', '#ffd9a0'], ['#8493a8', '#b5c0ce', '#dfe5ec'], ['#141c3c', '#3a3f74', '#b2688a']][skyK];
    const dk = (c, k = 0.3) => mixc(c, eve ? '#101838' : '#1c2436', k), lt = (c, k = 0.2) => mixc(c, skyK === 1 ? '#ffdca8' : '#ffffff', k), wall = (c) => (eve ? mixc(c, '#1a2348', 0.38) : c);
    const poly = (pts, fill, x = '') => `<path d="M${pts.map((q) => q.map(f).join(' ')).join('L')}z" fill="${fill}" ${x}/>`, line = (q, c, w, x = '') => `<path d="${q}" stroke="${c}" stroke-width="${w}" fill="none" ${x}/>`, rect = (x, y, w, hh, fill, e = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(hh)}" fill="${fill}" ${e}/>`;
    const litP = eve ? 0.6 : skyK === 1 ? 0.35 : 0.12;
    // A window: frame, glass with a reflection or warm light, curtains, a sill with its shadow.
    const win = (x, y, w, hh, o = {}) => { const lit = R() < (o.lit == null ? litP : o.lit), tr = o.trim || '#efeae0', cur = R() < 0.55;
      return rect(x - 0.7, y - 0.7, w + 1.4, hh + 1.4, wall(tr)) + rect(x, y, w, hh, lit ? '#ffd982' : `url(#${gid}w)`) + (cur ? poly([[x, y], [x + w * 0.32, y], [x + w * 0.2, y + hh], [x, y + hh]], lit ? '#fff0c4' : '#dfe6ee', 'opacity=".75"') + poly([[x + w, y], [x + w * 0.68, y], [x + w * 0.8, y + hh], [x + w, y + hh]], lit ? '#fff0c4' : '#dfe6ee', 'opacity=".75"') : lit ? '' : poly([[x + w * 0.15, y + hh], [x + w * 0.6, y], [x + w * 0.85, y], [x + w * 0.4, y + hh]], '#fff', 'opacity=".28"'))
        + line(`M${f(x + w / 2)} ${f(y)}v${f(hh)}${hh > 5 ? `M${f(x)} ${f(y + hh / 2)}h${f(w)}` : ''}`, wall(tr), 0.5) + rect(x - 1.1, y + hh + 0.6, w + 2.2, 0.9, wall('#d8d2c5')) + rect(x - 0.9, y + hh + 1.5, w + 1.8, 0.6, '#000', 'opacity=".18"'); };
    // Side-wall windows, squeezed by the angle.
    const sideWin = (x, y, w, hh, dy) => { const lit = R() < litP; return poly([[x, y], [x + w, y + dy], [x + w, y + hh + dy * 0.6], [x, y + hh]], lit ? '#f0c060' : dk('#8fb0d0', 0.35), `stroke="${dk(wall('#cfc9bc'), 0.3)}" stroke-width=".5"`); };
    const tree = (x, y, r) => { const g = eve ? ['#1f4436', '#2b5a44', '#3b7053'] : skyK === 1 ? ['#3f6a34', '#5c8a3c', '#8aa84a'] : ['#2f6b38', '#43874a', '#6cab5c'];
      const blob = (dx, dy, k, c) => `<circle cx="${f(x + dx * r)}" cy="${f(y + dy * r)}" r="${f(r * k)}" fill="${c}"/>`; return `<ellipse cx="${f(x + r * 0.3)}" cy="${f(y + r * 1.75)}" rx="${f(r * 1.1)}" ry="${f(r * 0.2)}" fill="#000" opacity=".22"/>` + line(`M${x} ${f(y + r * 1.75)}V${f(y)}M${x} ${f(y + r * 0.7)}l${f(-r * 0.4)} ${f(-r * 0.5)}M${x} ${f(y + r * 0.6)}l${f(r * 0.4)} ${f(-r * 0.5)}`, eve ? '#2a2230' : '#5c4127', f(r * 0.24)) + blob(0.25, 0.25, 0.75, g[0]) + blob(-0.5, 0.2, 0.65, g[0]) + blob(0.05, -0.2, 0.8, g[1]) + blob(-0.4, -0.15, 0.55, g[1]) + blob(-0.2, -0.5, 0.42, g[2]) + blob(0.35, -0.35, 0.3, g[2]); };
    const bush = (x, y, r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f(r * 0.75)}" fill="${wall('#3a7a42')}"/><ellipse cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.3)}" rx="${f(r * 0.55)}" ry="${f(r * 0.4)}" fill="${wall('#5fa055')}"/>`;
    const cloud = (x, y, k, o) => `<g fill="#fff" opacity="${o}" transform="translate(${f(x)} ${f(y)}) scale(${k})"><ellipse rx="13" ry="2.8"/><circle cx="-5" cy="-1.6" r="3.3"/><circle cx="0" cy="-3" r="4.3"/><circle cx="5.5" cy="-1.5" r="3"/></g>`;
    // Sky
    let d = `<rect width="120" height="90" fill="url(#${gid})"/>`;
    if (skyK === 1) d += `<circle cx="99" cy="44" r="34" fill="url(#${gid}s)"/><circle cx="99" cy="46" r="6" fill="#fff0c0"/>` + cloud(28, 20, 0.9, 0.35) + cloud(80, 14, 0.7, 0.3);
    else if (eve) d += `<g fill="#fff">${Array.from({ length: 14 }, () => `<circle cx="${f(R() * 120)}" cy="${f(R() * 30)}" r="${f(0.2 + R() * 0.35)}" opacity=".85"/>`).join('')}</g><circle cx="103" cy="13" r="4.5" fill="#f4f0dc"/><circle cx="101.2" cy="12" r="4" fill="#1c2548"/>`;
    else d += cloud(18 + R() * 20, 14 + R() * 6, 1, skyK === 2 ? 0.55 : 0.9) + cloud(88 + R() * 18, 10 + R() * 10, 0.8, skyK === 2 ? 0.55 : 0.85) + (skyK === 2 ? cloud(58, 20, 1.6, 0.4) : '');
    // Far away: skyline in two hazy layers, or hills and tree lines
    if (rural) d += `<path d="M0 55Q22 45 48 52T92 48T120 53V66H0z" fill="${wall('#a3bf8a')}" opacity=".85"/><path d="M0 59Q34 52 66 57T120 55V66H0z" fill="${wall('#86aa66')}"/>` + Array.from({ length: 16 }, (_, k) => `<circle cx="${f(k * 8 + R() * 4)}" cy="${f(58 - R() * 1.5)}" r="${f(1.6 + R() * 1.4)}" fill="${wall('#5f8a4c')}"/>`).join('');
    else for (const [c, lo, hi, o] of [[mixc(sky[1], '#5f7390', 0.35), 16, 34, 0.55], [mixc(sky[1], '#4a5c78', 0.6), 8, 20, 0.7]]) { let x = -3, q = ''; while (x < 120) { const w = 5 + R() * 9, hh = lo + R() * (hi - lo); q += rect(x, 64 - hh, w, hh, c); if (eve || R() < 0.35) q += `<path d="M${f(x + 1.2)} ${f(66 - hh)}h${f(w - 2.4)}M${f(x + 1.2)} ${f(69 - hh)}h${f(w - 2.4)}M${f(x + 1.2)} ${f(72 - hh)}h${f(w - 2.4)}" stroke="${eve ? '#ffd982' : '#fff'}" stroke-width=".7" stroke-dasharray=".8 1.4" opacity="${eve ? 0.8 : 0.35}"/>`; x += w + R() * 1.5; } d += `<g opacity="${o}">${q}</g>`; }
    // Ground, sidewalk (in perspective) and street
    const gr = rural ? '#8fb055' : type === 3 ? '#8d939c' : type === 0 ? '#9a8a66' : '#62924c';
    d += rect(0, 61.5, 120, 11, `url(#${gid}l)`) + (type === 3 ? '' : `<g stroke="${wall(lt(gr, 0.15))}" stroke-width=".5" opacity=".8">${Array.from({ length: 26 }, () => { const x = f(R() * 120), y = f(64 + R() * 7.5); return `<path d="M${x} ${y}l-.6-1.4M${x} ${y}l.6-1.4"/>`; }).join('')}</g>`);
    const curb = rural ? '' : rect(0, 72, 120, 4.6, wall('#c6c8cc')) + `<path d="M0 72h120" stroke="${wall('#e9eaec')}" stroke-width=".7"/>` + Array.from({ length: 9 }, (_, k) => line(`M${k * 15 + 3} 72L${k * 15 - 1 + (k - 4) * 0.8} 76.6`, wall('#a4a7ad'), 0.5)).join('') + rect(0, 76.6, 120, 1.6, wall('#92969d'));
    const road = rect(0, rural ? 76 : 78.2, 120, 14, rural ? wall('#a8916a') : `url(#${gid}r)`) + (rural ? `<path d="M0 80Q60 78.5 120 80M0 86Q60 84.5 120 86" stroke="${wall('#8a7450')}" stroke-width="1.2" fill="none"/>` : `<path d="M0 85.2h120" stroke="#e6c95a" stroke-width="1" stroke-dasharray="9 6"/>`);
    const cast = (x0, x1, y) => `<path d="M${x0} ${y}H${x1}L${x1 + 9} ${y + 4.5}H${x0 + 7}z" fill="#000" opacity=".26"/>`;
    // A parked car, small.
    const pcar = (x, y, c) => `<ellipse cx="${x + 9}" cy="${y + 6.6}" rx="10" ry="1" fill="#000" opacity=".35"/><path d="M${x} ${y + 5.5}v-2.2q.4-1.2 3-1.5l2.5-2.3q3.5-.8 7 0l2.3 2.3q3 .4 3.4 1.8v1.9z" fill="${wall(c)}"/><path d="M${x + 4.2} ${y + 1.8}l1.9-1.6h2.7v1.6zM${x + 9.6} ${y + 1.8}v-1.6h2.4l1.7 1.6z" fill="#1d2733"/><circle cx="${x + 4.2}" cy="${y + 5.6}" r="1.5" fill="#14161b" stroke="#9aa3b1" stroke-width=".5"/><circle cx="${x + 14}" cy="${y + 5.6}" r="1.5" fill="#14161b" stroke="#9aa3b1" stroke-width=".5"/>`;
    if (type === 1) { // apartment block: brick with a cornice, fire escape or balconies, AC units, a stoop and an awning
      const c = wall(pick(['#a4553f', '#8f5243', '#b57f58', '#7b8590', '#c0a888'])), sd = dk(c, 0.42), x0 = 20, w = 62, top = 11, sx = 98, cols = 5, bal = R() < 0.4;
      d += cast(x0, sx, 63) + poly([[x0 + w, top], [sx, top + 6], [sx, 62], [x0 + w, 63.5]], sd) + rect(x0, top, w, 52.5, c) + rect(x0, top, w, 52.5, `url(#${gid}b)`) + rect(x0, top, w, 52.5, `url(#${gid}v)`);
      for (let r = 0; r < 4; r++) { const y = top + 5 + r * 11; for (let k = 0; k < 2; k++) d += sideWin(x0 + w + 3 + k * 6.6, y + 1.2 + k * 1.6, 3.6, 6 - k * 0.5, 0.9); }
      for (let r = 0; r < 4; r++) for (let k = 0; k < cols; k++) { const x = x0 + 5 + k * 11.6, y = top + 4.5 + r * 11.6; if (r === 3 && k === 2) continue; d += win(x, y, 5.6, 7) + rect(x - 0.9, y - 2, 7.4, 1.2, lt(c, 0.28)) + (!bal && R() < 0.22 ? rect(x + 0.5, y + 4.4, 4.6, 3, wall('#dcdfe4')) + line(`M${f(x + 1)} ${f(y + 5.4)}h3.6M${f(x + 1)} ${f(y + 6.4)}h3.6`, '#8f97a4', 0.35) : ''); }
      if (bal) d += [0, 1, 2].map((r) => [0, 3].map((k) => { const x = x0 + 3 + k * 11.6, y = top + 10.5 + r * 11.6; return rect(x, y + 2.6, 21, 1.1, dk('#b8bcc4', 0.1)) + line(`M${f(x)} ${f(y - 1)}h21`, '#20242c', 0.8) + line(Array.from({ length: 11 }, (_, q) => `M${f(x + 0.4 + q * 2)} ${f(y - 1)}v3.7`).join(''), '#20242c', 0.4) + (R() < 0.6 ? bush(f(x + 4 + R() * 12), f(y + 1), 1.8) : ''); }).join('')).join('');
      else d += `<g opacity=".95">${[0, 1, 2].map((r) => { const y = top + 13.4 + r * 11.6; return line(`M${x0 + 38} ${f(y)}h19M${x0 + 38} ${f(y - 3.4)}h19`, '#1b1f26', 0.8) + line(Array.from({ length: 10 }, (_, q) => `M${x0 + 38 + q * 2.1} ${f(y - 3.4)}v3.4`).join(''), '#1b1f26', 0.35) + (r < 2 ? line(`M${x0 + 41} ${f(y)}l12 11.6M${x0 + 43} ${f(y)}l12 11.6`, '#1b1f26', 0.6) : line(`M${x0 + 42} ${f(y)}v6M${x0 + 44} ${f(y)}v6`, '#1b1f26', 0.5)); }).join('')}</g>`;
      d += rect(x0 - 2, top - 3, w + 4, 4, lt(c, 0.35)) + poly([[x0 + w + 2, top - 3], [sx + 1, top + 3.4], [sx + 1, top + 6.6], [x0 + w + 2, top + 1]], dk(c, 0.2)) + line(Array.from({ length: 15 }, (_, k) => `M${x0 + k * 4.3} ${top - 1}v2`).join(''), dk(c, 0.3), 0.9) + rect(x0, top + 1, w, 1, '#000', 'opacity=".2"');
      if (R() < 0.6) d += line(`M${x0 + 11} ${top - 3}v-3M${x0 + 19} ${top - 3}v-3M${x0 + 15} ${top - 3}v-3`, '#2c2420', 0.8) + rect(x0 + 9.5, top - 10.5, 11, 5.5, wall('#7a5638')) + line(`M${x0 + 9.5} ${top - 8.8}h11M${x0 + 9.5} ${top - 6.7}h11`, '#3a2a1c', 0.5) + poly([[x0 + 8.8, top - 10.3], [x0 + 15, top - 13.4], [x0 + 21.2, top - 10.3]], wall('#5a4030'));
      const aw = pick(['#2f5fae', '#2b7348', '#96302a']), dx = x0 + 26;
      d += rect(dx, 50.5, 10.5, 13, '#23262d') + rect(dx + 1, 51.6, 3.9, 11.4, eve ? '#ffd982' : '#9fbdd8') + rect(dx + 5.6, 51.6, 3.9, 11.4, eve ? '#f6c868' : '#86a6c4') + poly([[dx - 2, 51], [dx - 0.4, 47.2], [dx + 10.9, 47.2], [dx + 12.5, 51]], wall(aw)) + poly([[dx - 2, 51], [dx + 12.5, 51], [dx + 12.5, 52], [dx - 2, 52]], wall(lt(aw, 0.3))) + poly([[dx - 1.5, 63], [dx + 12, 63], [dx + 13, 65], [dx - 2.5, 65]], wall('#b9bbc0')) + poly([[dx - 2.5, 65], [dx + 13, 65], [dx + 14, 67], [dx - 3.5, 67]], wall('#a3a6ac'));
      d += bush(x0 + 6, 64, 3) + bush(x0 + 14, 64.3, 2.4) + bush(x0 + 52, 64.2, 3) + tree(9, 54, 6.5) + tree(110, 55, 6) + curb + road + (R() < 0.7 ? pcar(pick([8, 62, 88]), 76.5, pick(['#3b6ea8', '#b23a32', '#d9dde3', '#2d333d'])) : '');
    } else if (type === 2) { // house: a gabled wing, the main roof, a porch, an attached garage and driveway
      const c = wall(pick(['#efe9dc', '#a9c0d4', '#dccb92', '#a5b89a', '#d2a58e', '#8d99a8'])), roof = wall(pick(['#4d3b36', '#3a404c', '#6a3e34', '#54524e'])), door = wall(pick(['#8a2c2c', '#234a7a', '#2c5a3c', '#d0902a'])), white = wall('#f6f4ee'), sid = (x, y, w, hh) => line(Array.from({ length: Math.floor(hh / 2.2) }, (_, k) => `M${f(x)} ${f(y + 2.2 + k * 2.2)}h${f(w)}`).join(''), '#000', 0.5, 'opacity=".1"');
      const shing = (x0, x1, y0, y1, sk) => line(Array.from({ length: Math.floor((y1 - y0) / 2.3) }, (_, k) => { const y = y0 + 2.3 + k * 2.3, q = (y - y0) / (y1 - y0); return `M${f(x0 - sk * q)} ${f(y)}H${f(x1 + sk * q)}`; }).join(''), '#000', 0.6, 'opacity=".2"');
      d += cast(20, 108, 63) + rect(63, 16, 6.5, 13, wall('#9c5a45')) + rect(63, 16, 6.5, 13, `url(#${gid}b)`) + rect(62.2, 14.8, 8.1, 1.9, wall('#6b3c30'));
      d += poly([[46, 24], [84, 24], [91, 39], [46, 39]], roof) + shing(46, 84, 24, 39, 0) + poly([[46, 24], [84, 24], [85, 25.6], [46, 25.6]], '#fff', 'opacity=".18"') + rect(46, 39, 42, 24, c) + sid(46, 39, 42, 24) + rect(46, 39, 42, 3, '#000', 'opacity=".2"');
      d += rect(86, 45, 21, 18, mixc(c, '#000000', 0.08)) + sid(86, 45, 21, 18) + poly([[84.5, 45.5], [89, 38.5], [104.5, 38.5], [109, 45.5]], mixc(roof, '#000000', 0.1)) + shing(89, 104.5, 38.5, 45.5, 4) + rect(89.5, 49, 14, 14, white) + line('M89.5 52.5h14M89.5 56h14M89.5 59.5h14M93 49v14M96.5 49v14M100 49v14', '#a9aeb8', 0.5) + rect(90, 49.5, 13, 2.6, eve ? '#ffd982' : '#7f9cb8', 'opacity=".85"');
      d += poly([[20, 38], [35, 18], [50, 38], [50, 63], [20, 63]], lt(c, 0.12)) + sid(24, 34, 22, 4) + sid(20, 38, 30, 24) + poly([[17, 40.5], [35, 16], [53, 40.5], [50.8, 41.5], [35, 20], [19.2, 41.5]], roof) + line('M19.2 41.5L35 20L50.8 41.5', white, 1.1) + (R() < 0.5 ? `<circle cx="35" cy="29" r="2.6" fill="${eve ? '#ffd982' : '#7f9cb8'}" stroke="${white}" stroke-width="1"/>` : rect(32.6, 26.5, 4.8, 5, white) + line('M33 28h4M33 29.4h4M33 30.8h4', '#a9aeb8', 0.5));
      d += rect(25.6, 43.5, 2.6, 11.5, door) + rect(41.8, 43.5, 2.6, 11.5, door) + win(29.5, 44, 11, 10.5, { trim: '#fbfaf6' }) + rect(28.5, 56, 13, 1.6, wall('#7a5638')) + `<g fill="${pick(['#e05a7a', '#f0c040', '#e8e2f6'])}">${[30, 32.5, 35, 37.5, 40].map((x) => `<circle cx="${x}" cy="55.6" r="1"/>`).join('')}</g>`;
      d += poly([[50, 44], [53, 40.8], [84, 40.8], [87, 44]], mixc(roof, '#ffffff', 0.08)) + rect(50, 44, 37, 1.1, white) + rect(50.5, 45, 36, 2, '#000', 'opacity=".2"') + rect(58.5, 48.5, 7, 13.5, white) + rect(59.4, 49.4, 5.2, 12.6, door) + rect(60.2, 50.4, 3.6, 3.4, eve ? '#ffd982' : '#cfe0f0') + '<circle cx="63.6" cy="56.5" r=".6" fill="#e8c45a"/>' + win(71, 49, 9, 7.5, { trim: '#fbfaf6' }) + (eve ? '<circle cx="56.5" cy="50" r="3.5" fill="#ffd982" opacity=".35"/>' : '') + rect(56, 49.2, 1.2, 1.8, '#ffe6a0');
      d += line('M52 45V62M68 45V62M85 45V62', white, 1.3) + line('M68 57.5H85M68 61H85', white, 0.7) + line(Array.from({ length: 7 }, (_, k) => `M${70 + k * 2.2} 57.5V61`).join(''), white, 0.5) + rect(50, 62, 37, 1.6, wall('#b9b2a4')) + poly([[57.5, 63.6], [66.5, 63.6], [67.5, 65.2], [56.5, 65.2]], wall('#c9c4b8')) + poly([[57, 65.2], [67, 65.2], [72, 72], [55, 72]], wall('#cfccc4')) + poly([[89, 63], [104, 63], [111, 72], [90, 72]], wall('#a7aab0'));
      d += bush(24, 63, 3) + bush(30.5, 63.5, 2.4) + bush(46.5, 63.5, 2.8) + bush(74, 65, 2.2) + bush(80, 65, 2.2) + tree(9, 52, 8) + (R() < 0.5 ? tree(115, 53, 6) : '') + curb + road + rect(83, 66, 0.9, 6, wall('#5c4127')) + `<path d="M81 66.5v-2q0-1.5 2.4-1.5t2.4 1.5v2z" fill="${wall('#2f5fae')}"/>` + (R() < 0.6 ? pcar(90.5, 62.5, pick(['#b23a32', '#3b6ea8', '#d9dde3', '#2d333d'])) : '');
    } else if (type === 3) { // warehouse: ribbed metal, loading docks, a sign, roof vents, lamps, a parked trailer, a fence
      const c = wall(pick(['#8f9aa8', '#b0a78f', '#7189a0', '#a3705a', '#7f8f7c'])), sd = dk(c, 0.4), trim = wall(pick(['#c0392b', '#2f5fae', '#e0a030', '#2c313b']));
      d += cast(6, 114, 63) + poly([[92, 26], [116, 33], [116, 61], [92, 63.5]], sd) + line(Array.from({ length: 9 }, (_, k) => `M${94.5 + k * 2.6} ${f(27 + k * 0.75)}V${f(63 - k * 0.25)}`).join(''), '#000', 0.6, 'opacity=".25"') + poly([[4, 26], [48, 17.5], [92, 26], [116, 33], [72, 22.5], [48, 17.5]], wall('#59626f'));
      d += poly([[5, 27], [48, 18.5], [91, 27], [91, 63.5], [5, 63.5]], c) + line(Array.from({ length: 33 }, (_, k) => { const x = 7 + k * 2.6; return `M${f(x)} ${f(27.6 - (43 - Math.abs(48 - x)) * 0.198)}V63.5`; }).join(''), '#000', 0.6, 'opacity=".14"') + poly([[5, 27], [48, 18.5], [91, 27], [91, 63.5], [5, 63.5]], `url(#${gid}v)`) + line('M3.5 27.2L48 18.2L92.5 27.2', trim, 2) + line('M92.5 27.2L117 34', dk(trim, 0.35), 1.8);
      d += [26, 66].map((x) => rect(x, 17 + Math.abs(48 - x) * 0.05, 5, 4, wall('#aab2be')) + poly([[x - 0.8, 17.6], [x + 2.5, 15], [x + 5.8, 17.6]], wall('#7c8594'))).join('');
      d += rect(33, 27.5, 30, 7, wall('#1b2029')) + rect(33, 27.5, 30, 7, 'none', `stroke="${wall('#e8ecf1')}" stroke-width=".6"`) + `<text x="48" y="32.7" font-size="4.6" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#f0c860">UNIT ${1 + Math.floor(R() * 40)}</text>`;
      const tr = R() < 0.6 ? pick([0, 1]) : -1;
      d += [30, 51, 72].map((x, k) => { const open = R() < 0.3, hh = open ? 9 : 21; return rect(x - 1.4, 39, 17.8, 24.5, wall('#2a2f39')) + rect(x, 40.4, 15, 21, open ? '#12151b' : wall('#d5d9df')) + (open ? rect(x + 2, 53, 5, 8.4, wall('#a5804e')) + rect(x + 8, 55.5, 5, 5.9, wall('#b98d5a')) : '') + rect(x, 40.4, 15, hh, wall('#d5d9df')) + line(Array.from({ length: Math.floor(hh / 2.6) }, (_, q) => `M${x} ${f(43 + q * 2.6)}h15`).join(''), '#8b94a3', 0.6) + rect(x - 2, 61.4, 19, 2.4, '#1b1f27') + rect(x - 2, 58, 1.6, 4, '#e0a030') + rect(x + 15.4, 58, 1.6, 4, '#e0a030') + rect(x + 5.5, 36, 4, 1.4, '#3a4050') + (eve ? poly([[x + 6, 37.4], [x + 9, 37.4], [x + 16, 60], [x - 1, 60]], '#ffe6a0', 'opacity=".22"') : '') + rect(x + 6, 37.2, 3, 0.8, '#ffe6a0') + (tr === k ? rect(x + 0.5, 44, 14, 17.5, wall('#f2f3f5')) + line(`M${x + 7.5} 44v17.5`, '#9aa3b1', 0.6) + rect(x + 0.5, 61.5, 14, 1.4, '#b23a32') + `<circle cx="${x + 3}" cy="65" r="2" fill="#14161b"/><circle cx="${x + 12}" cy="65" r="2" fill="#14161b"/>` : ''); }).join('');
      d += rect(12, 47.5, 8.5, 16, wall('#2a2f39')) + rect(13, 48.5, 6.5, 15, wall('#6f7b8c')) + rect(14.2, 50, 4.1, 4, eve ? '#ffd982' : '#9fbdd8') + win(10, 38, 13, 5, { trim: '#cfd5dd' });
      d += line(Array.from({ length: 32 }, (_, k) => `M${k * 4} 66l4 6M${k * 4 + 4} 66l-4 6`).join(''), '#c5cbd5', 0.35, 'opacity=".7"') + line('M0 66h120M10 65v7.5M42 65v7.5M74 65v7.5M106 65v7.5', wall('#9aa3b1'), 0.8) + curb + road;
    } else if (type === 4) { // farm: a white farmhouse with a porch, a gambrel barn, a silo, crop rows and a rail fence
      const hc = wall(pick(['#f2eee2', '#dfe6ea', '#e6d9b8'])), red = wall(pick(['#a8352b', '#93302a', '#7c5a44'])), rf = wall('#4a4f5a'), white = wall('#f6f4ee');
      d += line(Array.from({ length: 11 }, (_, k) => `M${60 + (k - 5) * 5} 62L${60 + (k - 5) * 19} 76`).join(''), wall('#6f9040'), 1.4, 'opacity=".7"') + cast(8, 42, 63) + cast(54, 104, 63);
      d += rect(97, 22, 11, 41, wall('#c3cad4')) + rect(97, 22, 11, 41, `url(#${gid}y)`) + `<path d="M97 22q5.5-8 11 0z" fill="${wall('#8f99a8')}"/>` + line(Array.from({ length: 7 }, (_, k) => `M97 ${27 + k * 5.2}h11`).join(''), '#6f7a8b', 0.5) + line('M106 23V62', '#5b6474', 0.6);
      d += poly([[82, 41], [96, 44], [96, 61.5], [82, 63.5]], dk(red, 0.4)) + poly([[68, 21], [84, 25], [91, 32], [96.5, 44], [82, 41], [78, 30]], dk(rf, 0.1)) + poly([[54, 41], [58, 29.5], [68, 21.5], [78, 29.5], [82, 41], [82, 63.5], [54, 63.5]], red) + line(Array.from({ length: 9 }, (_, k) => `M${56.5 + k * 2.9} ${f(30 + Math.abs(4 - k) * 2)}V63.5`).join(''), '#000', 0.6, 'opacity=".18"') + line('M53 42L57.3 29L68 20.5L78.7 29L83 42', white, 1.3)
        + rect(60, 46, 16, 17.5, white) + rect(61.2, 47.2, 6.4, 16.3, red) + rect(68.4, 47.2, 6.4, 16.3, red) + line('M61.2 47.2L67.6 63.5M67.6 47.2L61.2 63.5M68.4 47.2L74.8 63.5M74.8 47.2L68.4 63.5', white, 0.9) + rect(64.5, 31, 7, 6.5, white) + rect(65.4, 31.9, 5.2, 4.7, '#241a16') + line('M68 24.5v4', white, 0.7);
      d += poly([[34, 39], [44, 41.5], [44, 61.5], [34, 63.5]], dk(hc, 0.3)) + sideWin(37, 45, 3.4, 5.5, 0.6) + poly([[22, 24], [32, 27], [45.5, 42], [35.5, 39.5]], dk(rf, 0.15)) + poly([[10, 39], [22, 25], [34, 39], [34, 63.5], [10, 63.5]], hc) + line(Array.from({ length: 11 }, (_, k) => `M10 ${41 + k * 2.1}h24`).join(''), '#000', 0.45, 'opacity=".1"') + line('M8 40.5L22 24L36 40.5', rf, 2) + win(19.5, 32, 5, 5.5, { trim: '#fbfaf6' }) + win(12.5, 42.5, 4.4, 5.5, { trim: '#fbfaf6' }) + win(27, 42.5, 4.4, 5.5, { trim: '#fbfaf6' })
        + poly([[6.5, 52], [9, 49.5], [35, 49.5], [37.5, 52]], rf) + rect(8, 52, 28, 1.8, '#000', 'opacity=".22"') + rect(19.6, 54, 4.8, 9.5, wall('#7a2f2a')) + line('M8 52V63M15 52V63M29 52V63M36 52V63', white, 1) + line('M8 59.5H18M26 59.5H36', white, 0.6) + rect(7, 63, 30, 1.4, wall('#b9b2a4')) + (eve ? '<circle cx="26.5" cy="55" r="3" fill="#ffd982" opacity=".5"/>' : '');
      d += tree(48, 53, 5.5) + (R() < 0.6 ? tree(114, 54, 5) : '') + [30, 40, 88].map((x) => `<ellipse cx="${x + 60 > 120 ? x : x}" cy="69.5" rx="3.2" ry="2.6" fill="${wall('#d9b860')}"/><ellipse cx="${x - 0.8}" cy="69.5" rx="2" ry="2.3" fill="none" stroke="${wall('#a88a3a')}" stroke-width=".5"/>`).slice(0, 1 + Math.floor(R() * 3)).join('') + road + line('M0 72.5h120M0 75.3h120', white, 0.9) + line(Array.from({ length: 11 }, (_, k) => `M${3 + k * 11.5} 71v6`).join(''), white, 1.3);
    } else { // shack: weathered planks or rusty tin, a patched roof with a stovepipe, a boarded window, junk in the yard
      const tin = R() < 0.45, c = wall(tin ? '#8f8a84' : pick(['#8a6a4a', '#7a6c5c', '#9a7a54', '#6f7f78'])), sd = dk(c, 0.42), x0 = 28 + Math.round(R() * 6), w = 44, xr = x0 + w, top = 40;
      const rf = wall(pick(['#767b84', '#8a5a40', '#5d6660']));
      d += cast(x0, xr + 16, 63) + poly([[xr, top], [xr + 17, top + 3.5], [xr + 17, 61], [xr, 63.5]], sd) + line(Array.from({ length: 5 }, (_, k) => `M${xr + 3 + k * 3.1} ${f(top + 0.6 + k * 0.6)}V${f(63 - k * 0.4)}`).join(''), '#000', 0.6, 'opacity=".3"') + sideWin(xr + 6, 47, 5, 5.5, 0.9) + rect(x0, top, w, 23.5, c) + line(Array.from({ length: tin ? 21 : 12 }, (_, k) => `M${f(x0 + (k + 1) * (tin ? 2.05 : 3.5))} ${top}V63.5`).join(''), '#000', tin ? 0.7 : 0.6, `opacity="${tin ? 0.18 : 0.32}"`);
      d += `<g fill="${wall('#a3572f')}" opacity=".5">${Array.from({ length: 6 }, () => `<ellipse cx="${f(x0 + 3 + R() * (w - 6))}" cy="${f(46 + R() * 15)}" rx="${f(1 + R() * 2.4)}" ry="${f(0.8 + R() * 2)}"/>`).join('')}</g>` + rect(x0, top, w, 2.4, '#000', 'opacity=".3"');
      d += rect(xr - 11, 26, 3, 9, wall('#4b515c')) + rect(xr - 11.8, 25, 4.6, 1.6, wall('#363b45')) + `<g fill="#fff" opacity=".35"><circle cx="${xr - 9}" cy="22" r="1.8"/><circle cx="${xr - 7}" cy="18.5" r="2.4"/><circle cx="${xr - 4}" cy="14.5" r="3"/></g>` + poly([[x0 - 4, top + 1.5], [x0 + 5, 30.5], [xr + 8, 31.5], [xr + 3, top + 1.5]], rf) + poly([[xr + 3, top + 1.5], [xr + 8, 31.5], [xr + 20, top + 4]], dk(rf, 0.35)) + line(Array.from({ length: 14 }, (_, k) => `M${f(x0 + 7 + k * 3.2)} ${f(30.7 + k * 0.05)}L${f(x0 - 1 + k * 3.55)} ${top + 1}`).join(''), '#000', 0.6, 'opacity=".22"') + poly([[x0 + 9, 33.5], [x0 + 20, 33.8], [x0 + 18, 38.6], [x0 + 6, 38.2]], wall(pick(['#9a5a3a', '#4a7a9a', '#a8a29a'])), 'opacity=".9"') + line(`M${x0 - 4} ${top + 1.5}H${xr + 3}`, '#000', 0.9, 'opacity=".45"');
      d += poly([[x0 + 8, 46.4], [x0 + 17, 46], [x0 + 17, 63.5], [x0 + 8, 63.5]], '#2a211a') + poly([[x0 + 8.8, 47.2], [x0 + 16.2, 46.8], [x0 + 15.8, 63.5], [x0 + 8.8, 63.5]], wall('#6b4c34')) + line(`M${x0 + 11.2} 47v16.5M${x0 + 13.6} 47v16.5`, '#000', 0.5, 'opacity=".35"') + line(`M${x0 + 9} 51h7M${x0 + 9} 59h7`, wall('#4a3322'), 1.1) + `<circle cx="${x0 + 14.8}" cy="55.5" r=".7" fill="#d9c070"/>` + win(x0 + 25, 47, 11, 8, { trim: '#a08a6a', lit: eve ? 1 : 0.2 }) + poly([[x0 + 23.5, 48], [x0 + 38, 52.6], [x0 + 37.6, 54.4], [x0 + 23.1, 49.8]], wall('#9a7a54')) + (R() < 0.5 ? poly([[x0 + 23.5, 54], [x0 + 38, 47.6], [x0 + 38.6, 49.2], [x0 + 24, 55.8]], wall('#84673f')) : '');
      d += [x0 + 2, x0 + 20, x0 + 38].map((x) => rect(x, 62.4, 6, 2.6, wall('#9aa0a8'))).join('') + rect(xr + 21, 56.5, 6, 8.5, wall(pick(['#2f5fae', '#96302a', '#3a7a42']))) + line(`M${xr + 21} 59.3h6M${xr + 21} 62.3h6`, '#000', 0.5, 'opacity=".4"') + `<ellipse cx="${xr + 24}" cy="56.5" rx="3" ry=".9" fill="#1b1f27"/>` + [[x0 - 9, 66, 2.8], [x0 - 4.5, 67, 2.4]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r}" fill="#1b1e24"/><ellipse cx="${x}" cy="${y}" rx="${f(r * 0.5)}" ry="${f(r * 0.5)}" fill="${wall('#8a7a58')}"/>`).join('') + `<g stroke="${wall('#6f8f3e')}" stroke-width=".8">${[x0 - 1, x0 + 21, xr + 1, xr + 18, xr + 30, 6, 13].map((x) => `<path d="M${x} 65l-1.5-4.5M${x} 65l1.5-4M${x} 65v-5"/>`).join('')}</g>` + tree(9, 50, 8) + (R() < 0.5 ? tree(114, 55, 5.5) : '') + curb + road;
    }
    if (eve) d += '<rect width="120" height="90" fill="#121a40" opacity=".14"/>';
    const gs = (n, a) => `<linearGradient id="${gid}${n}" x1="0" y1="0" x2="${n === 'w' ? 0.6 : n === 'y' ? 1 : 0}" y2="${n === 'y' ? 0 : 1}">${a.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('')}</linearGradient>`;
    return `<span class="bart"><svg viewBox="0 0 120 90" aria-hidden="true"><defs>${gs('', [[0, sky[0]], [0.5, sky[1]], [0.78, sky[2]]])}${gs('w', [[0, eve ? '#3c4a70' : '#b8d2e8'], [0.55, eve ? '#232d4c' : '#6f93b4'], [1, eve ? '#1a2138' : '#40607e']])}${gs('l', [[0, wall(mixc(gr, '#000000', 0.18))], [1, wall(lt(gr, 0.12))]])}${gs('r', [[0, wall('#50555f')], [1, wall('#33373f')]])}${gs('v', [[0, skyK === 1 ? '#ffd9a0' : '#fff', 0.14], [0.5, '#fff', 0], [1, '#000', 0.2]])}${gs('y', [[0, '#fff', 0.35], [0.4, '#fff', 0], [1, '#000', 0.35]])}<radialGradient id="${gid}s"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".9"/><stop offset="1" stop-color="#ffb070" stop-opacity="0"/></radialGradient>
      <pattern id="${gid}b" width="4" height="2.4" patternUnits="userSpaceOnUse"><path d="M0 .1h4M0 1.3h4M1 0v1.2M3 1.2v1.2" stroke="#000" stroke-opacity=".17" stroke-width=".3"/></pattern></defs>${d}</svg></span>`;
  }
  function realtorView() {
    let h = '';
    G.refreshListings(s);
    const open = Object.keys(G.CITIES).filter((c) => G.cityOpen(s, c));
    if (!open.includes(qin.bcity)) qin.bcity = s.cityId;
    if (open.length > 1) h += `<div class="citypick"><div class="qtyrow offer"><select data-q="bcity">${open.map((c) => `<option value="${c}" ${c === qin.bcity ? 'selected' : ''}>${G.CITIES[c].name}${c === s.cityId ? ' (here)' : ''}</option>`).join('')}</select></div></div>`;
    const list = s.listings.map((L, k) => [L, k]).filter(([L]) => L.city === qin.bcity).sort((a, b) => (b[0].id === listSel) - (a[0].id === listSel)); // the one you tapped on the map first
    h += label('On the market', `<span>${list.length} building${list.length === 1 ? '' : 's'}</span>`) + '<div class="list">';
    if (!list.length) h += empty('You have every building here. Give one up and it goes back on the market.');
    list.forEach(([L, k]) => {
      const T = G.BASES[L.type], why = G.moveBlock(s, k), bw = G.buyBlock(s, k), price = L.price || T.price;
      const extra = [T.lab ? 'lab space' : '', T.tools ? '' : 'fits all equipment'].filter(Boolean).join(' · ');
      const rent = btn(`data-move="${k}"`, why && why !== 'Need ' + money(G.moveIn(L)) ? why : `Rent ${bmoney(G.moveIn(L))}`, !why, 'sm');
      const buy = btn(`data-buylist="${k}"`, `Buy ${bmoney(G.buyTotal(price))}`, !bw, 'ghost sm');
      h += item(L.name, `${G.districtName2(L.city, G.lidHood(s, L.id))} · ${L.pots} pots · crew ${L.crew}${extra ? ' · ' + extra : ''}<br>Rent ${bmoney(L.rentMonth)}/mo · or buy (tax ${bmoney(price * G.TAX_YEAR / 12)}/mo)<div class="rowctl">${rent}${buy}</div>`, '', L.id === listSel ? 'picked' : '').replace('<div class="main">', bldArt(L.type, L.id) + '<div class="main">');
    });
    h += '</div><p class="empty">The rent price covers move-in, the first month and a deposit (one month, back when you move out; a raid costs you it). The buy price includes 3% closing costs. A new place is added to the ones you have; buying swaps rent for property tax (1.5% of the price a year).</p>';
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
  // lab reagents (made-up names, one kind of container each) and finishing supplies.
  const SH = '<ellipse cx="32" cy="57" rx="19" ry="3.2" fill="rgba(0,0,0,.28)"/>'; // ground shadow
  const svg64 = (body) => `<svg viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
  // Letters that always fit: the text is squeezed to maxw whatever font the phone has.
  const fitTxt = (x, y, size, txt, maxw, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="${fill}" textLength="${Math.min(maxw, String(txt).length * size * 0.66).toFixed(1)}" lengthAdjust="spacingAndGlyphs" ${extra}>${txt}</text>`;
  // Something pressed into a pill: a dark upper edge, a light lower edge, then the sunken face.
  const pressed = (shape, w, col) => `<g transform="translate(0 ${w})" fill="#fff" stroke="#fff" opacity=".8">${shape}</g><g transform="translate(0 ${-w})" fill="${mixc(col, '#10131c', 0.62)}" stroke="${mixc(col, '#10131c', 0.62)}">${shape}</g><g fill="${mixc(col, '#10131c', 0.24)}" stroke="${mixc(col, '#10131c', 0.24)}">${shape}</g>`;
  // A round tablet seen at an angle: a thick rim, a beveled face with specks, a score line or pressed logo.
  function tablet(cx, cy, r, face, rim, mark, id, score = true, logo = '') {
    const ry = r * 0.64, th = r * 0.36, dk = mixc(rim, '#000000', 0.25), f = (v) => +v.toFixed(1);
    const specks = [[-0.5, -0.3], [0.45, -0.45], [0.6, 0.2], [-0.2, 0.55], [-0.65, 0.2], [0.2, 0.65], [0.05, -0.7], [0.35, 0.05]].map(([a, b]) => `<circle cx="${f(cx + a * r)}" cy="${f(cy + b * ry)}" r=".45"/>`).join('');
    return `<defs>${lgr(id + 'r', [[0, dk], [0.22, face], [0.5, rim], [1, dk]])}<radialGradient id="${id}" cx=".34" cy=".25" r=".95"><stop offset="0" stop-color="${mixc(face, '#ffffff', 0.62)}"/><stop offset=".5" stop-color="${face}"/><stop offset="1" stop-color="${mixc(face, rim, 0.75)}"/></radialGradient></defs>
      <ellipse cx="${f(cx + 1.5)}" cy="${f(cy + th + 1.6)}" rx="${f(r + 0.6)}" ry="${f(ry)}" fill="#000" opacity=".22"/><path d="M${cx - r} ${cy}v${f(th)}a${r} ${f(ry)} 0 0 0 ${2 * r} 0v${f(-th)}z" fill="url(#${id}r)"/><ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${f(ry)}" fill="${mixc(face, '#ffffff', 0.4)}"/><ellipse cx="${cx}" cy="${f(cy + 0.4)}" rx="${f(r - 1.3)}" ry="${f(ry - 1)}" fill="url(#${id})"/><g fill="${dk}" opacity=".3">${specks}</g>
      ${score ? pressed(`<path d="M${f(cx - r + 2.6)} ${cy}H${f(cx + r - 2.6)}" stroke-width="1.1" fill="none"/>`, 0.6, face) : ''}${mark ? pressed(`<text x="${cx}" y="${f(cy - ry * 0.24)}" font-size="${f(r * 0.5)}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" stroke="none">${mark}</text>`, 0.4, face) : ''}${logo ? `<g transform="translate(${cx} ${cy}) scale(${f(r * 0.55) / 10} ${f(ry * 0.55) / 10})">${pressed(logo, 0.9, face)}</g>` : ''}
      <path d="M${f(cx - r * 0.78)} ${f(cy - ry * 0.35)}A${f(r * 0.9)} ${f(ry * 0.86)} 0 0 1 ${f(cx + r * 0.1)} ${f(cy - ry * 0.86)}" stroke="#fff" stroke-width="1.3" stroke-linecap="round" fill="none" opacity=".75"/>`;
  }
  // A capsule: a colored cap over a clear body with powder showing, a seam and a long shine.
  const capsule = (x, y, rot, a, id) => `<g transform="translate(${x} ${y}) rotate(${rot})"><defs>${lgr(id, [[0, '#fff', 0.5], [0.3, '#fff', 0.05], [0.55, '#000', 0], [1, '#000', 0.38]], 1)}</defs>
    <rect x="-6" y="-3.5" width="31" height="11.5" rx="5.7" fill="#000" opacity=".22"/><path d="M8 -5.5h10a5.5 5.5 0 0 1 0 11H8z" fill="#e8eef6"/><path d="M10 -4h8a4 4 0 0 1 0 8h-8z" fill="#f2e6cc"/><g fill="#c9b78f"><circle cx="13" cy="1.5" r=".5"/><circle cx="16" cy="-1" r=".5"/><circle cx="18" cy="1.8" r=".5"/><circle cx="14.5" cy="-2.2" r=".4"/></g><path d="M0 -6h11v12H0a6 6 0 0 1 0-12z" fill="${a}"/><path d="M0 -6h11v12H0a6 6 0 0 1 0-12z" fill="url(#${id})"/><path d="M11 -5.5h7a5.5 5.5 0 0 1 0 11h-7z" fill="url(#${id})"/>
    <path d="M11 -6v12" stroke="#000" stroke-opacity=".3" stroke-width=".8"/><path d="M8.7 -5.9v11.8" stroke="#fff" stroke-opacity=".35" stroke-width=".7"/><path d="M-2 -3.2H19" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".85"/></g>`;
  // A scored bar at an angle: four beveled segments with letters pressed in. (x, y) = its left end, middle.
  const barPill = (x, y, rot, face, rim, marks, id) => `<g transform="translate(${x} ${y}) rotate(${rot})"><defs>${lgr(id, [[0, mixc(face, '#ffffff', 0.7)], [0.55, face], [1, mixc(face, rim, 0.6)]], 1)}</defs><rect x="1" y="-3" width="50" height="13" rx="5" fill="#000" opacity=".22"/><rect x="0" y="-4" width="50" height="12.5" rx="5" fill="${mixc(rim, '#000000', 0.18)}"/><rect x="0" y="-4.5" width="50" height="11.5" rx="5" fill="${rim}"/><rect x="0" y="-6.5" width="50" height="12" rx="5" fill="url(#${id})"/><rect x=".6" y="-5.9" width="48.8" height="10.8" rx="4.6" fill="none" stroke="#fff" stroke-width=".7" opacity=".8"/>${[12.5, 25, 37.5].map((k) => `<path d="M${k - 1} -6.5h2l-.4 12.5h-1.2z" fill="${rim}"/><path d="M${k + 1} -6.3v11.6" stroke="#fff" stroke-width=".7"/><path d="M${k - 1} -6.3v11.6" stroke="#000" stroke-opacity=".22" stroke-width=".6"/>`).join('')}${marks.map((m, k) => pressed(`<text x="${6.4 + k * 12.4}" y="1.5" font-size="5.4" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" stroke="none">${m}</text>`, 0.4, face)).join('')}<path d="M4 -4.6H11M15 -4.6h8M27.5 -4.6h8" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".95"/></g>`;
  // Pill logos (24×24 art centered on 0,0), pressed into tablets.
  const LOGO = {
    star: '<path d="M0-9.5l2.7 6.2 6.700.6-5 4.4 1.5 6.6L0 4.9l-5.9 3.4 1.5-6.6-5-4.4 6.7-.6z" stroke="none"/>',
    crown: '<path d="M-8.5-4.5l4.5 4L0-7l4 6.5 4.5-4L7 5H-7zM-7 6.3H7v2H-7z" stroke="none"/>',
    bolt: '<path d="M2.5-9.5L-6 1.5h5L-2.5 9.5 6-1.5H1z" stroke="none"/>',
    heart: '<path d="M0 8.5Q-8.5 2-8.5-3A4.5 4.5 0 0 1 0-5 4.5 4.5 0 0 1 8.5-3Q8.5 2 0 8.5z" stroke="none"/>',
    skull: '<path fill-rule="evenodd" d="M0-9q8 0 8 7.5 0 4-3.2 5.5V8h-2.3V5.8h-1.3V8h-2.4V5.8h-1.3V8h-2.3V4Q-8 2.5-8-1.5-8-9 0-9zM-3.4-3.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6zM3.4-3.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6z" stroke="none"/>',
    clover: '<circle cx="0" cy="-4.6" r="4" stroke="none"/><circle cx="-4.5" cy="1.2" r="4" stroke="none"/><circle cx="4.5" cy="1.2" r="4" stroke="none"/><path d="M-1-1H1L2.8 9H-2.8z" stroke="none"/>',
    diamond: '<path d="M0-9.5L7 0 0 9.5-7 0z" stroke="none"/>',
  };
  // A container label band.
  const tag = (x, y, w, h, bg, txt, fg = '#1d2230') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${bg}"/>${fitTxt(x + w / 2, +(y + h / 2 + Math.min(5.8, h * 0.6) * 0.35).toFixed(1), Math.min(5.8, h * 0.6), txt, w - 4.5, fg)}`;
  const glassHi = (x, y, h) => `<path d="M${x} ${y}v${h}" stroke="rgba(255,255,255,.55)" stroke-width="2" stroke-linecap="round"/>`;
  const lgr = (id, stops, v) => `<linearGradient id="${id}" x1="0" y1="0" ${v ? 'x2="0" y2="1"' : 'x2="1" y2="0"'}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;
  // A zip bag seen from the front: clear film with a red seal, creases and shine; inner = what's in it.
  const zipBag = (inner, id) => `${SH}<defs>${lgr(id, [[0, '#fff', 0.34], [0.18, '#fff', 0.08], [0.7, '#fff', 0.04], [1, '#fff', 0.3]])}<clipPath id="${id}c"><path d="M14.5 17h35l2 34q.2 4-4 4.3-15.5 1.2-31 0-4.2-.3-4-4.3z"/></clipPath></defs>
    <path d="M14.5 10h35l2 41q.2 4-4 4.3-15.5 1.2-31 0-4.2-.3-4-4.3z" fill="rgba(200,216,235,.22)"/><g clip-path="url(#${id}c)">${inner}</g>
    <path d="M14.5 10h35l2 41q.2 4-4 4.3-15.5 1.2-31 0-4.2-.3-4-4.3z" fill="url(#${id})" stroke="rgba(255,255,255,.7)" stroke-width=".9"/><path d="M14.4 13.5h35.2" stroke="#e8505a" stroke-width="2"/><path d="M14.4 12.7h35.2" stroke="#ffb0b4" stroke-width=".5"/><path d="M14.4 16h35.2" stroke="rgba(255,255,255,.45)" stroke-width=".6"/>
    <path d="M18 20q1.5 13-.5 28M46.5 19q-2 6-.5 12" stroke="rgba(255,255,255,.6)" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M22 20l5 5M42 21l-4 6M40 50l6 3" stroke="rgba(255,255,255,.28)" stroke-width=".8"/>`;
  // A cannabis seed: a small teardrop with dark tiger stripes and a seam.
  const cseed = (x, y, r, k, id) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})"><path d="M0-10.5C5-7.5 7.2-2.5 7 2 6.7 7 3.5 9.8 0 9.8S-6.7 7-7 2C-7.2-2.5-5-7.5 0-10.5z" fill="url(#${id})" stroke="rgba(0,0,0,.35)" stroke-width=".6"/><g stroke="#33241a" stroke-width="1" fill="none" stroke-linecap="round" opacity=".75"><path d="M-4.5-4q1.5 2-.5 4.5t1 4.5M-1-7.5q1.8 2.5 0 5M-1.5 1q2 2.5 0 5.5M3-5q-1.5 2.5.5 4.5t-.5 5M5.5 1q-1 2 0 3.5"/></g><path d="M5-6.5Q8 0 4.8 7.5" stroke="rgba(0,0,0,.3)" stroke-width=".8" fill="none"/><ellipse cx="-2.6" cy="-4" rx="1.5" ry="2.8" fill="#fff" opacity=".38" transform="rotate(20 -2.6 -4)"/></g>`;
  // Loose powder: a heap with soft shading, lumps and grains.
  const heap = (c, id) => `<defs>${lgr(id, [[0, '#fff', 0.35], [0.45, '#fff', 0], [1, '#000', 0.2]], 1)}</defs><path d="M11 60V41q6-6 13-4.5 6 1.3 10-2 6-4 11-.5 5 3.3 9 3V60z" fill="${c}"/><path d="M11 60V41q6-6 13-4.5 6 1.3 10-2 6-4 11-.5 5 3.3 9 3V60z" fill="url(#${id})"/><g fill="rgba(0,0,0,.09)"><path d="M18 44q4-3 8-.5-3 3-8 .5zM33 41q5-3.5 9-.5-4 3-9 .5zM24 51q5-2.5 9 0-4 2.5-9 0zM39 49q3-2 6 0-3 2-6 0z"/></g><g fill="rgba(255,255,255,.75)"><circle cx="21" cy="39.5" r=".7"/><circle cx="29" cy="41" r=".6"/><circle cx="37" cy="36.5" r=".8"/><circle cx="44" cy="40" r=".6"/><circle cx="26" cy="47" r=".6"/><circle cx="41" cy="46" r=".7"/></g>`;
  const ART = {
    weed: (() => {
      const cal = [[32, 12, 5, 0], [27.5, 16, 5.5, -30], [36.5, 16, 5.5, 30], [32, 19, 6, 6], [23.5, 22, 6, -40], [40.5, 22, 6, 40], [28.5, 25, 6.5, -16], [35.5, 25.5, 6.5, 18], [20.5, 29, 6, -52], [43.5, 29, 6, 52], [25, 32, 6.5, -30], [32, 32, 7, 4], [39, 32, 6.5, 30], [18.5, 37, 6.5, -58], [45.5, 37, 6.5, 58], [28, 39, 7, -14], [36, 39, 7, 16], [22.5, 43, 6.5, -40], [41.5, 43, 6.5, 40], [32, 46, 7, 0], [27, 49, 5.5, -24], [37, 49, 5.5, 24]];
      return svg64(`<defs><radialGradient id="aw1" cx=".38" cy=".25" r=".85"><stop offset="0" stop-color="#d3ea8c"/><stop offset=".45" stop-color="#86b84a"/><stop offset="1" stop-color="#3a6623"/></radialGradient>${lgr('aw2', [[0, '#4d9440'], [1, '#1f4d1f']], 1)}</defs>${SH}
      <g fill="url(#aw2)" stroke="#1c4119" stroke-width=".5"><path d="M20 41Q9 39 5 31q9 0 16 5zM44 41q11-2 15-10-9 0-16 5z"/><path d="M19 32Q10 26 9 17q8 3 13 10zM45 32q9-6 10-15-8 3-13 10z"/><path d="M27 17q-5-5-4-11 6 3 8 9zM37 17q5-5 4-11-6 3-8 9z"/><path d="M26 47q-8 5-14 3 5-6 13-7zM38 47q8 5 14 3-5-6-13-7z"/></g>
      <path d="M32 50v8" stroke="#7c9a45" stroke-width="3" stroke-linecap="round"/>${cal.map(([x, y, r, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M0 ${-r}C${r * 1.25} ${-r * 0.9} ${r * 1.2} ${r} 0 ${r}C${-r * 1.2} ${r} ${-r * 1.25} ${-r * 0.9} 0 ${-r}z" fill="url(#aw1)" stroke="#33601f" stroke-width=".4" stroke-opacity=".7"/><path d="M${-r * 0.45} ${-r * 0.3}Q0 ${-r * 0.75} ${r * 0.45} ${-r * 0.3}" stroke="#eaf7b8" stroke-width=".6" fill="none" opacity=".6"/></g>`).join('')}
      <g fill="url(#aw2)" stroke="#1c4119" stroke-width=".4">${[[27, 21, -50, 1], [38, 23, 55, 1], [23, 35, -70, 1.1], [42, 35, 70, 1.1], [30, 34, -25, 0.9], [36, 34, 30, 0.9], [27, 46, -60, 1], [38, 45, 60, 1]].map(([x, y, a, k]) => `<path transform="translate(${x} ${y}) rotate(${a}) scale(${k})" d="M0 0Q-2-4 0-9 2-4 0 0z"/>`).join('')}</g>
      <g fill="none" stroke="#ee8a30" stroke-width="1.3" stroke-linecap="round"><path d="M30 12q-4 0-5-4M36 13q3-2 5-1M25 28q-4 1-6-2M40 27q3 2 6 0M28 36q-3-2-6 0M37 35q3-3 6-1M33 28q-1-3 2-5M30 48q-4 2-7 0M39 47q3 2 6-1M33 43q3-1 4-4M31 10q-3-1-3-4M34 9q2-2 4-1M22 20q-3 0-4-3M42 20q3-1 3-4M29 24q-2-2-1-4M36 24q3 0 3-3M18 29q-3 1-4-1M46 29q3 1 4-1M31 32q-2-2 0-4M24 35q-3 0-3-3M41 35q3-1 3-3M32 42q3-1 3-4M27 45q-3 1-4-1M38 47q3 1 4-1"/></g>
      <g fill="#fff" opacity=".85">${[[30, 13], [35, 16], [25, 22], [39, 22], [31, 21], [21, 28], [43, 29], [28, 30], [36, 32], [32, 35], [23, 38], [41, 39], [30, 43], [36, 45], [19, 34], [46, 34]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".65"/>`).join('')}</g>`); })(),
    xanax: svg64(`${SH}${barPill(9, 45, -14, '#f1f3f7', '#b4bcc9', ['XA', 'NA', 'X', '2'], 'ax1')}${barPill(5, 21, 14, '#f7f9fc', '#b9c1ce', ['XA', 'NA', 'X', '2'], 'ax2')}`),
    adderall: svg64(`${SH}${tablet(44, 23, 13, '#ff9a3d', '#c4640f', '', 'aa3')}${tablet(19, 27, 14, '#ffa04a', '#c4640f', 'dp', 'aa1')}${tablet(38, 42, 15, '#ffa654', '#c4640f', '30', 'aa2')}`),
    mdma: svg64(`${SH}${tablet(45, 20, 12, '#5fd0c8', '#23857f', '', 'am3', false, LOGO.heart)}${tablet(23, 29, 17, '#ff83c8', '#b23a80', '', 'am1', false, LOGO.star)}${capsule(30, 50, -16, '#7b5cff', 'am2')}`),
    lsd: svg64((() => { // a perforated blotter sheet: rainbow sunburst with an eye, one tab torn off
      const P = Array.from({ length: 16 }, (_, k) => { const a = (k * Math.PI) / 8, b = a + Math.PI / 16, w = a - Math.PI / 16, q = (z) => `${(27 + Math.cos(z) * 40).toFixed(1)} ${(27 + Math.sin(z) * 40).toFixed(1)}`; return `<path d="M27 27L${q(w)}L${q(b)}z" fill="${['#ff4f8b', '#ffb52e', '#36c9b4', '#7a5cff'][k % 4]}"/>`; }).join('');
      const holes = [0, 1, 2, 3, 4].map((a) => Array.from({ length: 25 }, (_, k) => `<circle cx="${3 + a * 12}" cy="${3 + k * 2}" r=".62"/><circle cx="${3 + k * 2}" cy="${3 + a * 12}" r=".62"/>`).join('')).join('');
      const art = `<rect x="3" y="3" width="48" height="48" fill="#ffd9ec"/>${P}<circle cx="27" cy="27" r="17" fill="#2a1a5e" opacity=".28"/><circle cx="27" cy="27" r="14.5" fill="#ffe37a"/><circle cx="27" cy="27" r="12.5" fill="#ff7a45"/><circle cx="27" cy="27" r="10.5" fill="#ffd94f"/><path d="M17 27q10-9.5 20 0-10 9.5-20 0z" fill="#fff" stroke="#2a1a5e" stroke-width="1"/><circle cx="27" cy="27" r="4.3" fill="#36b9d8"/><circle cx="27" cy="27" r="2.2" fill="#1a1036"/><circle cx="28.3" cy="25.6" r=".9" fill="#fff"/>`;
      return `<defs>${lgr('alg', [[0, '#fff', 0.35], [0.45, '#fff', 0], [1, '#000', 0.25]], 1)}<mask id="alm"><rect x="3" y="3" width="48" height="48" fill="#fff"/><g fill="#000">${holes}</g><path d="M39 39h13v13H39z" fill="#000"/></mask><mask id="aln"><path d="M39.6 39.6h10.8v10.8H39.6z" fill="#fff"/><g fill="#000">${holes}</g></mask></defs>${SH}
      <g transform="translate(3 6) rotate(-7 27 27)"><path d="M4.5 5H53v36H41v12H4.5z" fill="#000" opacity=".28"/><g mask="url(#alm)">${art}<rect x="3" y="3" width="48" height="48" fill="url(#alg)"/></g></g><g transform="translate(9 11) rotate(9 45 45)"><path d="M40.5 41h11v11h-11z" fill="#000" opacity=".3"/><g mask="url(#aln)">${art}</g></g>`;
    })()),
    cocaine: svg64(`<defs>${lgr('ack', [[0, '#f3dca4'], [0.5, '#d9b56c'], [1, '#b98f45']], 1)}${lgr('acs', [[0, '#a87c36'], [1, '#6f4e1c']], 1)}${lgr('acp', [[0, '#fff'], [0.6, '#f1f3f7'], [1, '#c5ccd8']], 1)}</defs>${SH}
      <path d="M5 21L35 11L58 22L28 34z" fill="url(#ack)"/><path d="M5 21L28 34V49L5 35z" fill="url(#acs)"/><path d="M28 34L58 22V36L28 49z" fill="#c69a4c"/><path d="M28 34L58 22V36L28 49z" fill="#000" opacity=".12"/>
      <path d="M17 17L40.5 29V44L46 41.7V26.7L22.5 15.2z" fill="#f7ecd0" opacity=".55"/><path d="M5 27.5L28 41L58 28.5" stroke="#f7ecd0" stroke-width="2.6" fill="none" opacity=".45"/><path d="M5 21L28 34L58 22M28 34V49" stroke="#fff3cf" stroke-width=".9" fill="none" opacity=".8"/><path d="M11 21.5l8 4.5M12 25l9 6M50 27l5-2M33 14l8 3.5" stroke="#7d5a22" stroke-width=".7" opacity=".55"/>
      <g transform="matrix(.52 .27 -.6 .24 26 22.5)"><circle r="10.5" fill="none" stroke="#9a2a22" stroke-width="1.6"/><g fill="#9a2a22" transform="scale(.8)">${LOGO.star}</g></g>
      <path d="M12 55q4-9 12-9 3-5 9-4 4-3 9 1 6 0 8 5 5 1 7 7-22 4-45 0z" fill="url(#acp)"/><path d="M17 53q6-5 11-3t9-2 9 2 7 2" stroke="#aab3c2" stroke-width=".8" fill="none" opacity=".7"/><g fill="#fff"><circle cx="25" cy="48.5" r=".9"/><circle cx="34" cy="45" r=".9"/><circle cx="43" cy="48" r=".8"/><circle cx="9" cy="55.5" r=".9"/><circle cx="60" cy="54" r=".8"/><circle cx="6" cy="53" r=".6"/></g>`),
    meth: svg64(zipBag(`<defs>${lgr('ame', [[0, '#fff'], [0.5, '#c5ebfa'], [1, '#7fc0dc']], 1)}</defs>` + [[20, 50, 8, -18], [31, 52, 9, 8], [43, 50, 8, 26], [25, 42, 8, 32], [37, 43, 9, -14], [46, 41, 6, 10], [18, 40, 5, -6], [31, 34, 7, 16], [41, 34, 5, -30]].map(([x, y, r, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M${-r} ${-r * 0.25}L${-r * 0.35} ${-r * 0.62}L${r * 0.75} ${-r * 0.42}L${r} ${r * 0.12}L${r * 0.3} ${r * 0.6}L${-r * 0.75} ${r * 0.45}z" fill="url(#ame)" stroke="#6fb3d0" stroke-width=".5" stroke-linejoin="round"/><path d="M${-r} ${-r * 0.25}L${-r * 0.1} ${-r * 0.05}L${r} ${r * 0.12}M${-r * 0.1} ${-r * 0.05}L${r * 0.3} ${r * 0.6}M${-r * 0.1} ${-r * 0.05}L${-r * 0.35} ${-r * 0.62}" stroke="#fff" stroke-width=".6" fill="none" opacity=".9"/></g>`).join(''), 'amb')),
    seeds: svg64(`<defs><radialGradient id="as1" cx=".35" cy=".28" r=".85"><stop offset="0" stop-color="#d9c29a"/><stop offset=".55" stop-color="#9a7c55"/><stop offset="1" stop-color="#5e452c"/></radialGradient></defs>${SH}${cseed(20, 40, -38, 1, 'as1')}${cseed(43, 38, 30, 1.05, 'as1')}${cseed(32, 24, 8, 0.95, 'as1')}${cseed(32, 48, 82, 0.95, 'as1')}`),
    pseeds: svg64(`<defs><radialGradient id="ap1" cx=".35" cy=".28" r=".85"><stop offset="0" stop-color="#ffe9a6"/><stop offset=".55" stop-color="#c79a3c"/><stop offset="1" stop-color="#7a5715"/></radialGradient></defs><ellipse cx="32" cy="52" rx="24" ry="6" fill="#5a2a6e"/><ellipse cx="32" cy="50.5" rx="24" ry="6" fill="#7d3f96"/><ellipse cx="32" cy="50" rx="19" ry="4" fill="#5a2a6e" opacity=".5"/>${cseed(21, 36, -28, 1.15, 'ap1')}${cseed(42, 36, 26, 1.15, 'ap1')}<path d="M50 8l1.8 4.7L56.5 14.5l-4.7 1.8L50 21l-1.8-4.7-4.7-1.8 4.7-1.8zM14 13l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="#ffe27a"/>`),
    baggie: svg64(`${SH}<defs>${lgr('abg', [[0, '#fff'], [1, '#b9d6ea']], 1)}</defs><g transform="rotate(-9 26 36)"><rect x="9" y="16" width="29" height="37" rx="2.5" fill="#9fc3da" opacity=".75"/></g><g transform="rotate(7 38 36)"><rect x="21" y="13" width="31" height="41" rx="2.5" fill="url(#abg)" opacity=".92"/><rect x="21" y="13" width="31" height="6" rx="2" fill="#d8423f"/><path d="M21 21.5h31" stroke="#6f9db9" stroke-width="1"/><path d="M26 27l3 20M45 25l-2 12" stroke="#fff" stroke-width="2" opacity=".8" stroke-linecap="round"/></g>`),
    soil: svg64(`${SH}<defs>${lgr('aso', [[0, '#3a2413'], [0.2, '#8a5f3a'], [0.5, '#74492a'], [1, '#3d2613']])}</defs><path d="M12.5 19q2-5 1-8 9 2.5 18.5 1.5T50.5 11q-1 3 1 8 3.5 17 .5 34-1 3-5 3-15 1.2-30 0-4 0-5-3-3-17 .5-34z" fill="url(#aso)"/><path d="M13.5 11q9 2.5 18.5 1.5T50.5 11q-.6 2.5 0 5-9 2-18.5 1.8T13.3 16q.8-2.5.2-5z" fill="#2c1a0d"/><path d="M14 15.5q9 2.5 18 2.3t18-2.3" stroke="#c9a27a" stroke-width=".8" stroke-dasharray="1.6 1.2" fill="none"/>
      <path d="M16 23q3 13 .5 29M48 23q-3 12-.5 28M21 53q4-3 5-1M42 53q-3-3-5-1" stroke="rgba(0,0,0,.28)" stroke-width="1" fill="none"/><rect x="19" y="24" width="26" height="22" rx="3" fill="#f1e8d0"/><rect x="19" y="24" width="26" height="6.5" rx="3" fill="#3d8a45"/><text x="32" y="29" font-size="4.8" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="#fff">SOIL MIX</text><path d="M32 45v-7M32 40q-6 .5-7-5.5 6-.3 7 5.5zM32 38q.5-6 7-6-.5 6.5-7 6z" fill="#4caf50" stroke="#2e7d38" stroke-width=".8"/><path d="M18 21q2 12 .8 24" stroke="rgba(255,255,255,.22)" stroke-width="2" fill="none" stroke-linecap="round"/>`),
  };
  // Drug powder in a zip bag (tinted by drug).
  const POW_COL = { xanax: '#f4f6fa', adderall: '#ffd9ae', mdma: '#efe1c8', lsd: '#efe6ff', meth: '#dff1f8', cocaine: '#fbfbfd' };
  function powArt(r) { return svg64(zipBag(heap(POW_COL[r] || '#f2f2f2', 'ahp' + r), 'apz' + r)); }
  // Fillers: each in its own container, colored by what it is.
  const FILL_COL = { bulk: ['#e8e2d4', 'Pressadine'], binder: ['#cfe3f7', 'Calvexa'], coat: ['#f7d6ea', 'Quellex'], booster: ['#ffcf6e', 'Sorvane'], pbase: ['#d9f2df', 'Velorin'] };
  function tubArt(k) {
    const [c, n] = FILL_COL[k], N = n.toUpperCase();
    // bulk: a paper sack, folded shut · binder: a wide pharmacy jar · coat: a shaker tin · booster: a tiny amber vial
    // with a hazard label · pbase: a foil pouch
    if (k === 'bulk') return svg64(`${SH}<defs>${lgr('afs', [[0, '#b9ad93'], [0.25, '#f3ecdb'], [0.6, '#e2d8c0'], [1, '#a5987b']])}</defs><path d="M14 18h36q2 18 1 35-19 3.5-38 0-1-17 1-35z" fill="url(#afs)"/><path d="M13.5 12h37l-.5 8q-18 2-36 0z" fill="#cfc4a9"/><path d="M13.7 16.5q18 2 36.6 0" stroke="#8d8164" stroke-width=".8" fill="none"/><path d="M20 12v8M44 12v8" stroke="#8d8164" stroke-width=".6"/><path d="M17 24q2 13 0 27M47 24q-2 12 0 27" stroke="rgba(0,0,0,.13)" stroke-width="1.2" fill="none"/>${tag(17.5, 27, 29, 11, '#5b6478', N, '#fff')}<path d="M21 42.5h22M24 46h16" stroke="#a5987b" stroke-width="1.2"/>`);
    if (k === 'binder') return svg64(`${SH}<defs>${lgr('afb', [[0, '#c9d6e6'], [0.25, '#fff'], [0.7, '#eef3f9'], [1, '#a9b9cc']])}${lgr('afc', [[0, '#1f4f8f'], [0.3, '#4f94e0'], [1, '#17407a']])}</defs><path d="M14 23q-1.5 2-1.5 5v23q0 4.5 5 4.5h29q5 0 5-4.5V28q0-3-1.5-5z" fill="url(#afb)"/><rect x="13" y="12" width="38" height="11.5" rx="2.5" fill="url(#afc)"/><path d="${Array.from({ length: 12 }, (_, i) => `M${15.5 + i * 3} 14v7.5`).join('')}" stroke="rgba(0,0,0,.22)" stroke-width=".9"/><path d="M12.5 31h39v15h-39z" fill="${c}"/>${tag(15, 33.5, 34, 10, '#2f6fb8', N, '#fff')}${glassHi(17.5, 26.5, 2.5)}${glassHi(17.5, 48.5, 3)}`);
    if (k === 'coat') return svg64(`${SH}<defs>${lgr('afq', [[0, '#b0578a'], [0.28, '#ffd6ea'], [0.6, '#f0a3cc'], [1, '#8e3a69']])}${lgr('afr', [[0, '#8a93a6'], [0.3, '#fff'], [0.7, '#c3cbd8'], [1, '#6b7385']])}</defs><path d="M17 23h30v29q0 3.5-15 3.5T17 52z" fill="url(#afq)"/><path d="M16 14q0-4 16-4t16 4v9q0 2.5-16 2.5T16 23z" fill="url(#afr)"/><ellipse cx="32" cy="13.5" rx="16" ry="4" fill="#eef1f6" stroke="#8a93a6" stroke-width=".6"/><g fill="#4a5163">${[[25, 13], [29, 11.8], [33, 13.2], [37, 12], [29.5, 14.8], [35.5, 15.2], [40, 13.8]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1" ry=".55"/>`).join('')}</g>${tag(17.5, 31, 29, 12, '#fff', N, '#a02a68')}<path d="M20 27v1.5M20 45.5v5.5" stroke="#fff" stroke-opacity=".6" stroke-width="1.8" stroke-linecap="round"/><path d="M50 26l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2zM11 38l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="#ffd9ee"/>`);
    if (k === 'booster') return svg64(`${SH}<defs>${lgr('afo', [[0, '#8a4d0c'], [0.28, '#f0a73c'], [0.65, '#c87a1a'], [1, '#6e3a06']])}</defs><path d="M24 22q-5 3-5 8v22q0 4 4 4h18q4 0 4-4V30q0-5-5-8z" fill="url(#afo)"/><path d="M20.5 41h23v10.5q0 3-3 3h-17q-3 0-3-3z" fill="${c}" opacity=".75"/><path d="M23 9h18v12.5H23z" fill="#e9edf3"/><path d="M23 9h18v3.5H23z" fill="#c0392b"/><path d="${Array.from({ length: 6 }, (_, i) => `M${25 + i * 2.8} 13.5v7`).join('')}" stroke="#aab2c1" stroke-width=".8"/><path d="M19 27.5h26v15H19z" fill="#fff6dc"/><path d="M32 28.2l4.2 7.2h-8.4z" fill="#ffb02e" stroke="#1d2230" stroke-width=".7" stroke-linejoin="round"/><path d="M32 30.5v2.5M32 34v.6" stroke="#1d2230" stroke-width=".9"/>${fitTxt(32, 41, 4.6, N, 21, '#1d2230')}${glassHi(22.5, 45, 7)}`);
    return svg64(`${SH}<defs>${lgr('afp', [[0, '#5d8f70'], [0.2, '#d9f7e4'], [0.45, '#8fd0a8'], [0.75, '#c4eed3'], [1, '#4f7d61']])}</defs><path d="M13 9h38l-1 7 2 37q-20 4-40 0l2-37z" fill="url(#afp)"/><path d="M13 9h38l-.7 5H13.7z" fill="#3f7a57"/><path d="M14 11.5h36" stroke="#a8e0bd" stroke-width=".7" stroke-dasharray="1.5 1"/><path d="M50 11l3-1.5M50 14l3 1" stroke="#3f7a57" stroke-width="1"/><path d="M17 18q4 3 3 8M47 18q-4 4-3 9M17 50q5-5 9-3M47 50q-5-4-8-2" stroke="rgba(255,255,255,.55)" stroke-width="1.1" fill="none"/><rect x="16" y="26" width="32" height="18" rx="3" fill="#fff"/><path d="M16 29q0-3 3-3h26q3 0 3 3v2H16z" fill="#1f8a55"/>${fitTxt(32, 38.5, 5.8, N, 26, '#14402a')}<text x="32" y="42.5" font-size="3" text-anchor="middle" font-family="Arial,sans-serif" fill="#4b6b59">BASE</text>`);
  }
  // Lab reagents and supplies: invented names, each in its own kind of container.
  const hazard = (x, y, r) => `<path d="M${x} ${y - r}l${r} ${r}-${r} ${r}-${r}-${r}z" fill="#ffb92e" stroke="#1d2230" stroke-width=".8" stroke-linejoin="round"/><path d="M${x} ${y - r * 0.45}v${r * 0.55}M${x} ${y + r * 0.42}v.1" stroke="#1d2230" stroke-width="1.2" stroke-linecap="round"/>`;
  const LAB_ART = {
    // a plastic jerry can
    solv: () => svg64(`${SH}<defs>${lgr('als', [[0, '#b9c6d6'], [0.2, '#fdfeff'], [0.65, '#dfe8f2'], [1, '#8fa0b5']])}</defs><path d="M12 25q0-4 4-6l10-5h11V9h12v7q4 2 4 6v29q0 4-4 4H16q-4 0-4-4z" fill="url(#als)"/><path d="M17 24.5q0-1.5 2-2.5l8-4h7v5.5H22.5q-1.5 0-1.5 1.5v3H17z" fill="#59677a"/><path d="M18.3 24.5q0-1 1.5-1.7l7.5-3.7" stroke="#1d2430" stroke-width="1" fill="none" opacity=".6"/><rect x="36" y="6" width="14" height="7.5" rx="1.5" fill="#2563c4"/><path d="M38.5 7v5.5M41.5 7v5.5M44.5 7v5.5M47.5 7v5.5" stroke="#8fb8f5" stroke-width="1"/><path d="M13 41h39.5v10q0 3.5-3.5 3.5H16.5q-3.5 0-3.5-3.5z" fill="#6fa8e8" opacity=".3"/><path d="M13 41q10-1.5 20 0t19.5 0" stroke="#6fa8e8" stroke-width=".8" fill="none"/><rect x="17" y="31" width="31" height="19" rx="2" fill="#fff"/><rect x="17" y="31" width="31" height="8" rx="2" fill="#2563c4"/>${fitTxt(32.5, 37.2, 5.8, 'DRAVEX', 26, '#fff')}${hazard(23.5, 44.5, 4)}<path d="M30.5 42.5h14M30.5 45h14M30.5 47.5h9" stroke="#93a0b3" stroke-width="1"/>${glassHi(14.7, 30, 20)}`),
    // a squeeze bottle with a bent spout
    wash: () => svg64(`${SH}<defs>${lgr('alw', [[0, '#a9bccb'], [0.22, '#fff'], [0.6, '#e6eef5'], [1, '#8ea3b5']])}</defs><path d="M30 14V7Q30 3.5 34 4L51 12.5" stroke="#dfe7ef" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 13V7Q30 4 33.7 4.7L50.5 13" stroke="#8ea3b5" stroke-width=".7" fill="none"/><path d="M52.5 15.5q-1.5 2.3-1.5 3.3a1.5 1.5 0 0 0 3 0q0-1-1.5-3.3z" fill="#4fc4b8"/><path d="M22 13h16v7H22z" fill="#e0523f"/><path d="M24.5 13.5v6M27.5 13.5v6M30.5 13.5v6M33.5 13.5v6M36.5 13.5v6" stroke="#8f2a1c" stroke-width=".8"/><path d="M21 20h18q7 3 7 9v22q0 4-4 4H18q-4 0-4-4V29q0-6 7-9z" fill="url(#alw)"/><path d="M14.5 34h31v17q0 3.5-3.5 3.5H18q-3.5 0-3.5-3.5z" fill="#4fc4b8" opacity=".5"/><ellipse cx="30" cy="34" rx="15.5" ry="1.8" fill="#a5ebe3"/><path d="M30 20V50" stroke="#fff" stroke-width="1.4" opacity=".6"/><rect x="15.5" y="37.5" width="29" height="11" rx="1.5" fill="#fff"/><rect x="15.5" y="37.5" width="4" height="11" rx="1.5" fill="#0f8a7c"/>${fitTxt(32.3, 45, 5.6, 'KELMOR', 22, '#0b6257')}${glassHi(18.5, 26, 7)}`),
    cat: () => svg64(`${SH}<path d="M18 22h28v32H18z" fill="#8a4a12"/><path d="M18 22h28v32H18z" fill="url(#acj)"/><defs><linearGradient id="acj" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".3" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
      <rect x="19" y="10" width="26" height="12" rx="2" fill="#e4e8ee"/><path d="M19 12q0-2 2-2h22q2 0 2 2v2H19z" fill="#fff"/><path d="M22 14.5v6.5M25.3 14.5v6.5M28.6 14.5v6.5M32 14.5v6.5M35.4 14.5v6.5M38.7 14.5v6.5M42 14.5v6.5" stroke="#a7b0bf" stroke-width=".9"/>${tag(21, 32, 22, 12, '#f3e6c8', 'TIROCENE')}<path d="M23 25v5M23 46.5v5" stroke="rgba(255,255,255,.35)" stroke-width="2"/>`),
    // Pyrazene-B: a sealed steel drum
    drum: () => svg64(`${SH}<defs>${lgr('ald', [[0, '#143a7a'], [0.22, '#5f9df2'], [0.55, '#2f6fd0'], [1, '#102d60']])}</defs><path d="M12 14v38q0 4 20 4t20-4V14z" fill="url(#ald)"/>${[25, 39, 52].map((y) => `<path d="M12 ${y}q0 3.7 20 3.7T52 ${y}" stroke="#0e2a5c" stroke-width="2.2" fill="none"/><path d="M12 ${y - 1.4}q0 3.7 20 3.7T52 ${y - 1.4}" stroke="#a5caff" stroke-width=".8" fill="none"/>`).join('')}<ellipse cx="32" cy="13.5" rx="20" ry="4.8" fill="#3f7bdb"/><ellipse cx="32" cy="13.5" rx="20" ry="4.8" fill="none" stroke="#b5d3ff" stroke-width="1.1"/><ellipse cx="32" cy="14" rx="16.5" ry="3.4" fill="#1f4f9e"/><ellipse cx="40" cy="14" rx="3" ry="1.2" fill="#d9dfe8"/><ellipse cx="25" cy="13.3" rx="1.6" ry=".7" fill="#d9dfe8"/><rect x="19" y="29.5" width="26" height="15" rx="1.5" fill="#fff"/>${hazard(25.5, 37, 4.6)}${fitTxt(37.5, 39.2, 6.5, 'P-B', 12, '#143a7a')}`),
    // Phenoryl-A: a lidded pail with a wire handle
    pail: () => svg64(`${SH}<defs>${lgr('all', [[0, '#8a3a12'], [0.22, '#ff9d68'], [0.55, '#e06a32'], [1, '#742c0a']])}${lgr('alk', [[0, '#8a93a3'], [0.3, '#fff'], [0.65, '#c3cbd6'], [1, '#6b7485']])}</defs><path d="M12 20Q10 2 32 2T52 20" stroke="#8a93a3" stroke-width="1.7" fill="none"/><path d="M27 1.2h10v3H27z" fill="#2a2f39"/><path d="M12 21h40l-3.5 31q-.5 4-16.5 4t-16.5-4z" fill="url(#all)"/><path d="M10 15q0-4 22-4t22 4v5q0 3.5-22 3.5T10 20z" fill="url(#alk)"/><ellipse cx="32" cy="15" rx="22" ry="4.3" fill="#eef1f5"/><ellipse cx="32" cy="15.3" rx="17.5" ry="3" fill="#c9d0da"/><path d="M16 17.5v4M22 18.7v4M28 19.2v4M36 19.2v4M42 18.7v4M48 17.5v4" stroke="#59626f" stroke-width=".9"/><circle cx="12.5" cy="22" r="1.8" fill="#59626f"/><circle cx="51.5" cy="22" r="1.8" fill="#59626f"/><path d="M15 29h34l-2 18H17z" fill="#fff"/><path d="M15 29h34l-.5 4H15.5z" fill="#742c0a"/>${hazard(24, 40, 4.8)}${fitTxt(37.5, 42.3, 6.8, 'P-A', 13, '#742c0a')}`),
    // Lumeryl-M: an amber glass bottle with a finger ring
    jug: () => svg64(`${SH}<defs>${lgr('alj', [[0, '#3a1c06'], [0.2, '#b0672a'], [0.5, '#7d4414'], [1, '#2e1504']])}</defs><path d="M25 15h14v6q0 3 6 6.5 5 3.5 5 9V50q0 5-5 5H19q-5 0-5-5V36.5q0-5.5 5-9 6-3.5 6-6.5z" fill="url(#alj)"/><path d="M39 18q8-1 8 5t-6 4" stroke="#7d4414" stroke-width="2.6" fill="none"/><path d="M15 41h34v9q0 4-4 4H19q-4 0-4-4z" fill="#d0409a" opacity=".28"/><rect x="23.5" y="5" width="17" height="10.5" rx="1.8" fill="#23272f"/><path d="M26.5 6.5v8M29.5 6.5v8M32.5 6.5v8M35.5 6.5v8M38 6.5v8" stroke="#59626f" stroke-width=".9"/><rect x="14.5" y="34" width="35" height="16" fill="#fff3fa"/><path d="M14.5 34h35v3.2h-35z" fill="#b2368a"/>${hazard(22.5, 43.5, 4.3)}${fitTxt(37, 45.8, 6.8, 'L-M', 14, '#7d1f5e')}<path d="M18.5 31.5q1-2.5 4-4.3" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".7"/><path d="M17 52.5h6" stroke="#fff" stroke-width="1" opacity=".35"/>`),
    // Ferrocyl-T: a brushed metal flask
    flask: () => svg64(`${SH}<defs>${lgr('alf', [[0, '#5f6a7a'], [0.2, '#fafbfc'], [0.45, '#b9c2ce'], [0.7, '#dfe4ea'], [1, '#535d6c']])}</defs><path d="M27 13h10v5q0 3 5 5.5 5 2.5 5 7.5v20q0 4-4 4H21q-4 0-4-4V31q0-5 5-7.5 5-2.5 5-5.5z" fill="url(#alf)"/><path d="M19 27.5q13 3 26 0M27 18.5q5 1.5 10 0" stroke="#59626f" stroke-width=".7" fill="none"/><rect x="25" y="5" width="14" height="8.5" rx="1.6" fill="#1f7a56"/><path d="M27.5 6.3v6M30.5 6.3v6M33.5 6.3v6M36.5 6.3v6" stroke="#6fdcae" stroke-width=".9"/><path d="M27 13.5h10v1.8H27z" fill="#e0453a"/><rect x="17" y="32" width="30" height="16" fill="#1f7a56"/><path d="M17 32h30M17 48h30" stroke="#9ff0cc" stroke-width=".9"/>${hazard(24.5, 40, 4.5)}${fitTxt(37.5, 42.3, 6.6, 'F-T', 12, '#fff')}<path d="M20 25.5V31M20 49.5v3" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".9"/>`),
    // Calixine-L: sealed vials in a padded case
    vials: () => svg64(`${SH}<path d="M6 34h52v18q0 4-4 4H10q-4 0-4-4z" fill="#23272f"/><path d="M6 34h52v6H6z" fill="#3a414d"/><path d="M9 45h46M9 50h46" stroke="#14171c" stroke-width="1.2"/><path d="M26 42h12v5H26z" fill="#c9d0da"/><path d="M28 44.5h8" stroke="#59626f" stroke-width="1"/>${[14, 32, 50].map((x, k) => `<g transform="translate(${x} ${k === 1 ? 0 : 3})"><ellipse cx="0" cy="${k === 1 ? 35 : 32}" rx="7" ry="2" fill="#0c0e12"/><path d="M-5.5 13h11v${k === 1 ? 22 : 19}h-11z" fill="#dcd6f5" opacity=".55"/><path d="M-5.5 21h11v${k === 1 ? 14 : 11}h-11z" fill="#8a62f0"/><ellipse cx="0" cy="21" rx="5.5" ry="1.4" fill="#c0a6ff"/><path d="M-3.5 11v22" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".8"/><path d="M-6.3 5.5h12.6v7H-6.3z" fill="#b9c2ce"/><path d="M-6.3 5.5h12.6v2.5H-6.3z" fill="#eef1f5"/><path d="M-4 8.5v3.5M0 8.5v3.5M4 8.5v3.5" stroke="#7b8596" stroke-width=".8"/>${k === 1 ? `<rect x="-5.5" y="23.5" width="11" height="7" fill="#fff"/>${fitTxt(0, 28.7, 4.8, 'C-L', 8.5, '#4a2aa0')}` : ''}</g>`).join('')}`),
    // Andeva Base: a nailed wooden crate with straw
    crate: () => svg64(`${SH}<path d="M7 22L32 13L57 22L32 32z" fill="#4a3018"/><path d="M12 22q4-5 8-3 3-5 8-2 4-5 8-1 5-3 8 1 5-1 8 5L32 30z" fill="#e6c878"/><path d="M15 21l5-4M22 22l3-7M29 23l1-8M36 23l3-7M43 22l5-4M26 26l-4-5M38 26l4-5" stroke="#b08a3a" stroke-width=".9" stroke-linecap="round"/><path d="M7 22L32 32V57L7 45z" fill="#a87440"/><path d="M57 22L32 32V57L57 45z" fill="#7f5228"/><path d="M7 29.7L32 40.3L57 29.7M7 37.4L32 48.6L57 37.4" stroke="#4a2c10" stroke-width="1.2" fill="none"/><path d="M7 22l4 1.6v23.3L7 45zM28 30.4l4 1.6v25l-4-1.9zM57 22l-4 1.6v23.3l4-1.9zM36 30.4L32 32v25l4-1.9z" fill="#c9935a"/><path d="M36 30.4L32 32v25l4-1.9zM57 22l-4 1.6v23.3l4-1.9z" fill="#000" opacity=".2"/><path d="M7 22L32 32L57 22" stroke="#e8bd86" stroke-width="1.1" fill="none"/>${[[9, 26], [9, 42], [30, 35], [30, 52]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".7" fill="#3a2410"/>`).join('')}<g transform="matrix(1 .43 0 1 11.5 28.5)">${fitTxt(8, 11.5, 5.2, 'ANDEVA', 14.5, '#3a1e08')}</g><g transform="matrix(1 -.43 0 1 36.5 36)">${hazard(8, 8, 4.6)}</g>`),
    paper: () => svg64(`${SH}${[0, 1, 2].map((i) => `<rect x="${12 + i * 2}" y="${30 - i * 7}" width="38" height="24" fill="${i === 2 ? '#fbf6e8' : '#eee5cf'}" stroke="#d8cdb0" stroke-width=".6" transform="rotate(${-8 + i * 4} 32 40)"/>`).join('')}
      <path d="M22 18v24M30 17v24M38 16v24M16 26h36M16 34h36" stroke="#d1c39d" stroke-width=".6" stroke-dasharray="1 1.4" transform="rotate(0 32 40)"/>`),
    caps: () => svg64(`${SH}<path d="M12 30h40v24H12z" fill="#e9edf3"/><path d="M12 30h40l-4-8H16z" fill="#f6f8fb"/>${tag(16, 40, 32, 9, '#7b5cff', '100 CAPS', '#fff')}${capsule(20, 22, -18, '#ff7a59', 'ac1')}${capsule(30, 26, 12, '#7b5cff', 'ac2')}`),
  };
  const PRE = { prex: 'drum', prea: 'pail', prem: 'jug', prmt: 'flask', prel: 'vials', prec: 'crate' };
  function artSvg(r) {
    if (ART[r]) return ART[r];
    if (String(r).startsWith('pow:')) return powArt(r.slice(4));
    if (FILL_COL[r]) return tubArt(r);
    if (PRE[r]) return LAB_ART[PRE[r]]();
    if (LAB_ART[r]) return LAB_ART[r]();
    return '';
  }
  const ARTC = {};
  const art = (r) => { const h = ARTC[r] || (ARTC[r] = artSvg(r)); return h ? `<span class="art">${h}</span>` : ''; };
  // Gear art (build 137): a 64×64 drawing for every tool, upgrade and the pot. gearArt(id) returns the thumbnail used
  // in the shops, the press and lab gear lists and Upgrades; supplies fall back to their product art.
  // $m/$h = metal (vertical/horizontal), $d = dark plastic, $w = white plastic, $g = glass, $b = blue body.
  const GDEFS = (k) => [['m', 0, 1, '#f4f6f9', '#a3adbc', '#5f6a7c'], ['h', 1, 0, '#6b7688', '#f1f4f8', '#717c8e'], ['d', 0, 1, '#5a6373', '#363d4a', '#1d222b'], ['w', 0, 1, '#ffffff', '#e3e8ef', '#a9b3c1'], ['g', 1, 1, '#e6f4fc', '#a9cfe4', '#6fa0bd'], ['b', 0, 1, '#6fa8f0', '#2f6fd0', '#1a4488']]
    .map(([n, x, y, a, b, c]) => `<linearGradient id="gr_${k}_${n}" x1="0" y1="0" x2="${x}" y2="${y}"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join('');
  const scr = (x, y, w, h, txt, fg = '#3ddc97') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#0c1512" stroke="#0a0d11" stroke-width=".8"/><text x="${x + w / 2}" y="${y + h * 0.74}" font-size="${h * 0.68}" text-anchor="middle" font-family="monospace" font-weight="700" fill="${fg}">${txt}</text>`;
  const led = (x, y, c = '#3ddc97') => `<circle cx="${x}" cy="${y}" r="2.6" fill="${c}" opacity=".3"/><circle cx="${x}" cy="${y}" r="1.3" fill="${c}"/>`;
  const reps = (n, fn) => Array.from({ length: n }, (_, k) => fn(k)).join('');
  const GEAR = {
    pot: () => `<path d="M12 22H52L48 55Q47.5 58 44 58H20Q16.5 58 16 55z" fill="#4a505c"/><path d="M12 22H24L25 58H20Q16.5 58 16 55z" fill="#fff" opacity=".1"/><path d="M40 22H52L48 55Q47.5 58 44 58H39z" fill="#000" opacity=".22"/><ellipse cx="32" cy="22" rx="20.5" ry="6.5" fill="#666e7c"/><ellipse cx="32" cy="22.5" rx="17.5" ry="4.8" fill="#2a2622"/><path d="M13 30Q32 37 51 30" stroke="#7a8290" stroke-width="1" fill="none" stroke-dasharray="2 1.4"/><path d="M11 30q-5 1-4.5 6.5t6 4M53 30q5 1 4.5 6.5t-6 4" stroke="#3a404b" stroke-width="3" fill="none"/>${tag(24, 42, 16, 8, '#e8ecf1', '5 GAL')}`,
    can: () => `<path d="M46 28L60 15" stroke="#1f7a52" stroke-width="5"/><path d="M55.5 11L63 19" stroke="#2fae76" stroke-width="4.5" stroke-linecap="round"/><path d="M14 26H48L51 55Q51 58 48 58H16Q13 58 13 55z" fill="#2fae76"/><path d="M14 26H24L22 58H16Q13 58 13 55z" fill="#fff" opacity=".28"/><path d="M41 26H48L51 55Q51 58 48 58H42z" fill="#000" opacity=".2"/><ellipse cx="31" cy="26" rx="17" ry="4" fill="#1c6b48"/><path d="M14 26q17-4 34 0" stroke="#7fe0b0" stroke-width="1.2" fill="none"/><path d="M18 25Q16 8 31 8T45 25" stroke="#258f60" stroke-width="4" fill="none"/><path d="M18.5 20Q19 9.5 31 9.2" stroke="#8fe8bd" stroke-width="1.2" fill="none"/><path d="M58 24v4M61.5 22v4M62 29v3" stroke="#6fc4f5" stroke-width="1.6" stroke-linecap="round"/><path d="M15 42Q32 46 50 42" stroke="#1c6b48" stroke-width="1" fill="none" opacity=".6"/>`,
    scissors: () => `<path d="M31 32L55 8Q58 12 54 17L36 37z" fill="url(#$m)" stroke="#5f6a7c" stroke-width=".6"/><path d="M33 32L9 8Q6 12 10 17L28 37z" fill="url(#$m)" stroke="#5f6a7c" stroke-width=".6"/><path d="M54 9L35 29M10 9L29 29" stroke="#fff" stroke-width=".9"/><circle cx="18" cy="48" r="8" fill="none" stroke="#e0552f" stroke-width="5"/><circle cx="46" cy="48" r="8" fill="none" stroke="#e0552f" stroke-width="5"/><path d="M12 43q3-5 8-3.5M40 43q3-5 8-3.5" stroke="#ffb59a" stroke-width="1.5" fill="none" stroke-linecap="round"/><path d="M23 42L32 32M41 42L32 32" stroke="#c4431f" stroke-width="5"/><circle cx="32" cy="32" r="3" fill="url(#$m)" stroke="#4a5160" stroke-width=".8"/>`,
    scale: () => `<path d="M10 34H54L58 52Q58 57 53 57H11Q6 57 6 52z" fill="url(#$d)"/><path d="M10 34H54L55 38H9z" fill="#8d96a6"/><rect x="14" y="26" width="36" height="8" rx="2" fill="url(#$m)"/><ellipse cx="32" cy="26" rx="20" ry="4.5" fill="#dfe5ec" stroke="#8d96a6" stroke-width=".8"/><path d="M26 24l3-5 4 2 4-3 2 6q-6 3-13 0z" fill="#6da243"/><path d="M29 21l2 2M35 20l1 3" stroke="#d99a4a" stroke-width=".8"/>${scr(14, 42, 24, 10, '3.5g')}<rect x="42" y="43" width="5" height="3.5" rx="1" fill="#e05a4a"/><rect x="49" y="43" width="5" height="3.5" rx="1" fill="#aab3c0"/><rect x="42" y="48.5" width="12" height="3" rx="1" fill="#6b7484"/>`,
    laptop: () => `<path d="M12 12Q12 9 15 9H49Q52 9 52 12V42H12z" fill="#2a2f39"/><rect x="14.5" y="11.5" width="35" height="28" fill="#0d1a2c"/><path d="M14.5 11.5H36L22 39.5H14.5z" fill="#fff" opacity=".06"/><path d="M32 15l9 3.5v6.5q0 7-9 10.5-9-3.5-9-10.5v-6.5z" fill="#2f8f5f" stroke="#7fe8b8" stroke-width="1"/><rect x="28" y="24" width="8" height="6.5" rx="1" fill="#eafff4"/><path d="M29.5 24v-2q0-2.5 2.5-2.5t2.5 2.5v2" stroke="#eafff4" stroke-width="1.3" fill="none"/><path d="M7 42H57L62 54Q62 57 59 57H5Q2 57 2 54z" fill="url(#$m)"/><path d="M12 44.5H52L54.5 50H9.5z" fill="#3a414d"/><path d="M12 46.3h40M11 48.2h42" stroke="#6b7484" stroke-width=".5"/><path d="M26 51.5H38L39 54.5H25z" fill="#b9c1cc"/>`,
    press: () => `<rect x="10" y="52" width="44" height="6" rx="1.5" fill="#2b323e"/><path d="M14 52V20Q14 15 19 15H45Q50 15 50 20V52H43V24H21V52z" fill="url(#$b)"/><path d="M15.5 51V21Q15.5 17 19 17" stroke="#b9d6ff" stroke-width="1.2" fill="none"/><rect x="28" y="8" width="8" height="20" rx="1" fill="url(#$h)"/><path d="M8 7L56 7" stroke="#59626f" stroke-width="3.5" stroke-linecap="round"/><circle cx="8" cy="7" r="4" fill="#e0453a"/><circle cx="56" cy="7" r="4" fill="#e0453a"/><circle cx="7" cy="6" r="1.3" fill="#ffc4bd"/><circle cx="55" cy="6" r="1.3" fill="#ffc4bd"/><rect x="24" y="28" width="16" height="5" rx="1" fill="#4a5262"/><rect x="29" y="33" width="6" height="6" fill="url(#$h)"/><rect x="23" y="43" width="18" height="9" rx="1" fill="url(#$m)"/><ellipse cx="32" cy="43" rx="5" ry="1.6" fill="#4a5262"/><ellipse cx="32" cy="42" rx="3.6" ry="1.3" fill="#f4f0e4"/>${reps(3, (k) => `<ellipse cx="${46 + k * 3}" cy="${51 - (k % 2) * 1.5}" rx="2.8" ry="1.5" fill="#f4f0e4" stroke="#b9b3a0" stroke-width=".4"/>`)}`,
    mixer: () => `<path d="M8 52H50Q56 52 56 56V58H8z" fill="#a82c3a"/><path d="M42 52Q50 44 47 24H56Q60 40 54 53z" fill="#c23646"/><path d="M14 12Q14 7 20 7H50Q58 7 58 16T50 26H26Q14 24 14 12z" fill="#d6404f"/><path d="M17 10.5Q18 9 21 9H50" stroke="#ff9aa4" stroke-width="1.6" fill="none" stroke-linecap="round"/><rect x="12" y="13" width="5" height="7" rx="1" fill="url(#$m)"/><circle cx="50" cy="16" r="2.6" fill="url(#$m)"/><path d="M26 25V32" stroke="#8d96a6" stroke-width="3"/><path d="M26 31Q18 36 21 44M26 31Q34 36 31 44M26 31V45" stroke="#c9d0d9" stroke-width="1.3" fill="none"/><path d="M8 34H42Q42 52 32 52H18Q8 52 8 34z" fill="url(#$h)"/><path d="M8 34H42" stroke="#fff" stroke-width="1.6"/><path d="M11 38H39Q38 40 25 40T11 38z" fill="#f1ece0"/>`,
    stamps: () => `<rect x="5" y="30" width="54" height="27" rx="3" fill="#5a4030"/><rect x="5" y="30" width="54" height="6" rx="3" fill="#7c5a42"/><rect x="8.5" y="37" width="47" height="17" rx="1.5" fill="#2e2119"/>${[['M', 15], ['★', 32], ['♛', 49]].map(([t, x]) => `<circle cx="${x}" cy="45.5" r="6.5" fill="url(#$m)" stroke="#4a5160" stroke-width=".7"/><circle cx="${x}" cy="45.5" r="4.8" fill="none" stroke="#6b7484" stroke-width=".6"/><text x="${x}" y="48.3" font-size="7.5" font-weight="700" text-anchor="middle" font-family="Arial,sans-serif" fill="#3a414d">${t}</text>`).join('')}<g transform="rotate(18 40 16)"><rect x="35" y="5" width="10" height="16" rx="1.5" fill="url(#$h)"/><rect x="33" y="19" width="14" height="6" rx="1" fill="#4a5160"/><path d="M36.5 7v12" stroke="#fff" stroke-width="1" opacity=".8"/></g><ellipse cx="17" cy="22" rx="8" ry="4.6" fill="#c9d6ea"/><ellipse cx="17" cy="20.5" rx="8" ry="4.6" fill="#eef3fa"/><text x="17" y="22.8" font-size="6" font-weight="700" text-anchor="middle" font-family="Arial,sans-serif" fill="#93a5c2">♛</text>`,
    dyes: () => `${[['#e0453a', 8, '#ff9a90'], ['#f0b52e', 25, '#ffe08a'], ['#2f7be0', 42, '#9cc6ff']].map(([c, x, l], k) => `<rect x="${x + 4}" y="${9 + (k % 2) * 4}" width="6" height="7" rx="1.5" fill="#2a2f39"/><path d="M${x} ${22 + (k % 2) * 4}Q${x} ${16 + (k % 2) * 4} ${x + 5} ${16 + (k % 2) * 4}H${x + 9}Q${x + 14} ${16 + (k % 2) * 4} ${x + 14} ${22 + (k % 2) * 4}V50Q${x + 14} 53 ${x + 11} 53H${x + 3}Q${x} 53 ${x} 50z" fill="${c}"/><path d="M${x + 2.5} 24V48" stroke="${l}" stroke-width="2" stroke-linecap="round" opacity=".9"/><rect x="${x}" y="33" width="14" height="10" fill="#fff" opacity=".9"/><path d="M${x + 2.5} 36h9M${x + 2.5} 39.5h6" stroke="${c}" stroke-width="1.2"/>`).join('')}<ellipse cx="17" cy="57" rx="6" ry="2.6" fill="#e0453a"/><ellipse cx="33" cy="58" rx="6" ry="2.6" fill="#f0b52e"/><ellipse cx="49" cy="57" rx="6" ry="2.6" fill="#2f7be0"/><path d="M13 56q3-1.4 6-.6M29 57q3-1.4 6-.6M45 56q3-1.4 6-.6" stroke="#fff" stroke-width=".9" fill="none" opacity=".8"/>`,
    testkit: () => `<path d="M6 24H58V54Q58 57 55 57H9Q6 57 6 54z" fill="#f1f4f8"/><path d="M6 24H58V33H6z" fill="#2f9e8f"/><path d="M6 45H58V54Q58 57 55 57H9Q6 57 6 54z" fill="#000" opacity=".1"/><text x="32" y="31" font-size="6.5" font-weight="700" text-anchor="middle" font-family="Arial,sans-serif" fill="#fff">TEST</text>${[['#8a4fd0', 14], ['#e0852f', 25], ['#2f9e4f', 36]].map(([c, x]) => `<rect x="${x - 3}" y="6" width="6" height="4" rx="1" fill="#2a2f39"/><path d="M${x - 3.5} 10h7v13h-7z" fill="url(#$g)"/><path d="M${x - 3.5} 15h7v8h-7z" fill="${c}" opacity=".85"/><path d="M${x - 2} 11v10" stroke="#fff" stroke-width="1" opacity=".8"/>`).join('')}<path d="M46 6h7v17h-7z" fill="#fff" stroke="#a9b3c1" stroke-width=".7"/><path d="M47.5 10h4M47.5 13h4" stroke="#e0453a" stroke-width="1.4"/>${[['#8a4fd0', 14], ['#e0852f', 23], ['#e8d23a', 32], ['#2f9e4f', 41], ['#2f6fd0', 50]].map(([c, x]) => `<rect x="${x - 3.5}" y="37" width="7" height="6" rx="1" fill="${c}"/>`).join('')}<path d="M12 49h26M12 52.5h18" stroke="#a9b3c1" stroke-width="1.3"/>`,
    reactor: () => `<path d="M10 58V6M54 58V6M10 58H54" stroke="url(#$h)" stroke-width="3" stroke-linecap="round"/><path d="M10 6H54M10 20H18M46 20H54" stroke="#8d96a6" stroke-width="2.2"/><rect x="26" y="2" width="12" height="9" rx="2" fill="url(#$b)"/><path d="M32 11V44" stroke="#8d96a6" stroke-width="1.6"/><path d="M22 13H42V18L48 24V42Q48 52 32 53Q16 52 16 42V24L22 18z" fill="url(#$g)" opacity=".7"/><path d="M16.5 33H47.5V42Q47 51.5 32 52.5Q17 51.5 16.5 42z" fill="#e8b04a" opacity=".85"/><ellipse cx="32" cy="33" rx="15.5" ry="2.6" fill="#ffd98a"/><path d="M32 45l-7-2v4zM32 45l7-2v4z" fill="#dfe5ec"/><path d="M20 24V42" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".8"/><path d="M22 13H42V18L48 24V42Q48 52 32 53Q16 52 16 42V24L22 18z" fill="none" stroke="#7fa6bd" stroke-width="1"/><rect x="20" y="11" width="24" height="3.5" rx="1.5" fill="#59626f"/><path d="M32 53V58" stroke="#59626f" stroke-width="3"/><circle cx="27" cy="39" r="1.2" fill="#fff" opacity=".7"/><circle cx="38" cy="37" r="1.5" fill="#fff" opacity=".6"/>`,
    mantle: () => `<path d="M8 34H56L54 54Q53.5 58 49 58H15Q10.5 58 10 54z" fill="url(#$w)"/><path d="M8 34H56" stroke="#8d96a6" stroke-width="1.5"/><ellipse cx="32" cy="34" rx="24" ry="6" fill="#59626f"/><ellipse cx="32" cy="34.5" rx="20" ry="4.5" fill="#d8501f"/><ellipse cx="32" cy="35" rx="15" ry="3" fill="#ffb04a"/><path d="M27 5H37V15Q48 19 48 28Q47 37 32 37.5Q17 37 16 28Q16 19 27 15z" fill="url(#$g)" opacity=".78" stroke="#7fa6bd" stroke-width="1"/><path d="M17 27H47Q46 36.5 32 37Q18 36.5 17 27z" fill="#f0a83e" opacity=".75"/><path d="M21 27Q21 20 27 18" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/><rect x="25" y="3" width="14" height="3.5" rx="1.5" fill="#a9cfe4"/><circle cx="20" cy="49" r="4.5" fill="#2a2f39"/><path d="M20 49L22.5 45.5" stroke="#fff" stroke-width="1.3"/>${scr(29, 44.5, 17, 8.5, 'HEAT', '#ff8a4a')}${led(50.5, 48.5, '#ff6a3a')}`,
    vacfilter: () => `<path d="M22 32H42L55 54Q56 58 52 58H12Q8 58 9 54z" fill="url(#$g)" opacity=".8" stroke="#7fa6bd" stroke-width="1"/><path d="M15.5 45H48.5L54 54.5Q54.5 57 52 57H12Q9.5 57 10 54.5z" fill="#8fc4e8" opacity=".85"/><path d="M24 35L14 53" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".85"/><path d="M42 37h9q5 0 5-5v-8" stroke="#b8552f" stroke-width="3.5" fill="none"/><path d="M42 36.2h9q4 0 4-5" stroke="#e89a78" stroke-width="1" fill="none"/><rect x="25" y="26" width="14" height="7" rx="1.5" fill="#2f343d"/><path d="M12 8H52L46 21Q44 26 38 26H26Q20 26 18 21z" fill="url(#$w)" stroke="#a9b3c1" stroke-width=".8"/><ellipse cx="32" cy="8.5" rx="20" ry="4.5" fill="#cdd5de"/><ellipse cx="32" cy="9" rx="16.5" ry="3.2" fill="#f7f3e6"/>${[[24, 9], [29, 7.8], [35, 9.5], [40, 8.3], [32, 10.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="#b9b096"/>`).join('')}`,
    hood: () => `<rect x="5" y="5" width="54" height="53" rx="2" fill="url(#$w)"/><rect x="9" y="17" width="46" height="26" fill="#17202c"/><path d="M9 36H55V43H9z" fill="#3a4656"/><rect x="24" y="0" width="16" height="6" fill="url(#$h)"/><path d="M12 9.5H52M12 12.5H52" stroke="#8d96a6" stroke-width="1.2"/><path d="M14 17l-3 19h42l-3-19z" fill="#ffe9a8" opacity=".14"/><path d="M20 27h4v4l4 7q0 2-2 2h-8q-2 0-2-2l4-7z" fill="#6fd0a0" opacity=".9"/><rect x="34" y="28" width="6" height="12" rx="1" fill="#e08a4a"/><rect x="43" y="31" width="5" height="9" rx="1" fill="#6fa8f0"/><path d="M22 25q-3-3 0-5t0-4M37 26q-3-3 0-5t0-4" stroke="#cfe0ee" stroke-width="1.2" fill="none" opacity=".6"/><path d="M9 17H55V29H9z" fill="#bfe0f2" opacity=".25"/><rect x="9" y="28" width="46" height="2" fill="#aab3c0"/><path d="M13 27L22 18" stroke="#fff" stroke-width="1.5" opacity=".5"/><path d="M32 46V58" stroke="#a9b3c1" stroke-width="1"/><rect x="28" y="50" width="2" height="4" rx=".8" fill="#6b7484"/><rect x="34" y="50" width="2" height="4" rx=".8" fill="#6b7484"/>${led(51, 48)}`,
    rotovap: () => `<rect x="4" y="53" width="56" height="5" rx="1.5" fill="#3a414d"/><path d="M34 53V14" stroke="url(#$h)" stroke-width="4"/><path d="M28 22L46 14L49 20L31 28z" fill="url(#$w)" stroke="#8d96a6" stroke-width=".7"/><path d="M43 7h8v24h-8z" fill="url(#$g)" opacity=".85" stroke="#7fa6bd" stroke-width=".8"/>${reps(6, (k) => `<path d="M44 ${10 + k * 3.4}q3 3 6 0" stroke="#4f8fb5" stroke-width="1.1" fill="none"/>`)}<path d="M47 31V38" stroke="#a9cfe4" stroke-width="2.5"/><circle cx="48" cy="45" r="7" fill="url(#$g)" opacity=".85" stroke="#7fa6bd" stroke-width=".8"/><path d="M41.5 47.5a7 7 0 0 0 13 0z" fill="#e8b04a"/><path d="M29 25L22 32" stroke="#a9cfe4" stroke-width="3.5"/><path d="M4 40H30V51Q30 53 28 53H6Q4 53 4 51z" fill="url(#$m)"/><ellipse cx="17" cy="40" rx="13" ry="3" fill="#7fc4ea"/><circle cx="17" cy="37" r="8" fill="url(#$g)" opacity=".85" stroke="#7fa6bd" stroke-width=".8"/><path d="M9.5 39.5a8 8 0 0 0 15 0z" fill="#d9822f"/><path d="M13 32.5q2-2 4.5-1.7" stroke="#fff" stroke-width="1.5" fill="none" stroke-linecap="round"/>${scr(8, 45, 13, 6, 'ON', '#6fe0ff')}`,
    oven: () => `<rect x="5" y="8" width="54" height="48" rx="3" fill="url(#$w)"/><rect x="9" y="12" width="35" height="40" rx="2.5" fill="#4a5262"/><rect x="12" y="15" width="29" height="34" rx="2" fill="#1a2029"/><path d="M12 25H41M12 36H41" stroke="#8d96a6" stroke-width="1.5"/><path d="M15 25q4-5 9-3t10 1.5 4 1.5zM15 36q5-5 10-2.5t11 .5l2 2z" fill="#f3efe3"/><path d="M14 47L36 17H41L19 47z" fill="#fff" opacity=".12"/><path d="M12 15H41V22H12z" fill="#ffb04a" opacity=".12"/><rect x="45.5" y="26" width="3" height="13" rx="1.5" fill="url(#$h)"/><circle cx="53" cy="17" r="4" fill="#fff" stroke="#59626f" stroke-width="1"/><path d="M53 17L51 14.5" stroke="#e0453a" stroke-width="1"/>${scr(49.2, 44, 8.5, 5.5, 'ON', '#ff8a4a')}${led(53, 27)}<path d="M9 56v3M55 56v3" stroke="#3a414d" stroke-width="4"/>`,
    analyzer: () => `<path d="M4 24Q4 21 7 21H40Q43 21 43 24V56H4z" fill="url(#$w)"/><rect x="8" y="26" width="17" height="13" rx="1.5" fill="#2a3340"/><circle cx="16.5" cy="32.5" r="4.6" fill="#59626f"/>${reps(6, (k) => `<circle cx="${(16.5 + 3 * Math.cos(k * 1.047)).toFixed(1)}" cy="${(32.5 + 3 * Math.sin(k * 1.047)).toFixed(1)}" r=".9" fill="#ffd98a"/>`)}<path d="M8 44h31M8 47.5h31M8 51h31" stroke="#a9b3c1" stroke-width="1.2"/><path d="M29 27h10M29 30.5h10M29 34h7" stroke="#8d96a6" stroke-width="1.2"/>${led(37, 38)}<rect x="28" y="5" width="33" height="24" rx="2" fill="#2a2f39"/><rect x="30.5" y="7.5" width="28" height="19" fill="#0c1a24"/><path d="M32 24H57" stroke="#3f5a6b" stroke-width=".8"/><path d="M32 23.5l4-.5 2-3 1.5 3 3.5 0 2-13 2.3 13 3-.5 1.5-5 1.5 5h3" stroke="#3ddc97" stroke-width="1.3" fill="none" stroke-linejoin="round"/><path d="M44.5 29V34M39 35H51" stroke="#59626f" stroke-width="2.5"/><rect x="46" y="40" width="15" height="16" rx="1.5" fill="#dfe5ec" stroke="#8d96a6" stroke-width=".7"/><path d="M48.5 44h10M48.5 47h10M48.5 50h6" stroke="#6b7484" stroke-width="1"/>`,
    capper: () => `<path d="M6 34L14 22H50L58 34V54Q58 57 55 57H9Q6 57 6 54z" fill="url(#$w)"/><path d="M6 34L14 22H50L58 34z" fill="#cfe0f2"/>${reps(3, (r) => reps(7, (k) => `<ellipse cx="${(17 - r * 2.2 + k * (5 + r * 0.72)).toFixed(1)}" cy="${25 + r * 3.3}" rx="${1.7 + r * 0.2}" ry="${1.1 + r * 0.15}" fill="${(r + k) % 3 ? '#e06fa0' : '#51617a'}"/>`))}<path d="M6 34H58" stroke="#8d96a6" stroke-width="1"/><rect x="11" y="40" width="42" height="11" rx="2" fill="#e8edf3" stroke="#b9c2ce" stroke-width=".7"/>${[[18, '#e06fa0'], [32, '#8a6fe0'], [46, '#e06fa0']].map(([x, c]) => `<rect x="${x - 6}" y="43" width="12" height="5" rx="2.5" fill="#fff" stroke="#a9b3c1" stroke-width=".5"/><path d="M${x} 43h3.5a2.5 2.5 0 0 1 0 5H${x}z" fill="${c}"/><path d="M${x - 4} 44.3h8" stroke="#fff" stroke-width=".9" opacity=".8"/>`).join('')}<path d="M22 6H42L38 16V20H26V16z" fill="url(#$m)"/><path d="M24.5 8H39.5L38 11H26z" fill="#fbf6e8"/>`,
    blotter: () => `<path d="M8 20L44 12L54 48L18 57z" fill="#fff"/><path d="M8 20L44 12L54 48L18 57z" fill="none" stroke="#c9d0d9" stroke-width=".7"/><g transform="matrix(.36 -.08 .1 .37 8 20)">${reps(5, (r) => reps(5, (k) => `<rect x="${k * 20}" y="${r * 20}" width="19" height="19" fill="${['#ffd24a', '#ff7aa8', '#6fc4f5', '#8fe0a0', '#c79af5'][(r + k) % 5]}"/><circle cx="${k * 20 + 9.5}" cy="${r * 20 + 9.5}" r="5" fill="#fff" opacity=".65"/>`))}</g><g transform="rotate(35 48 18)"><rect x="45" y="18" width="6" height="18" rx="1" fill="url(#$g)" stroke="#7fa6bd" stroke-width=".5"/><path d="M45 26h6v10h-6z" fill="#8f6fe0" opacity=".7"/><path d="M46.5 36h3l-1.5 8z" fill="#cfe0ee"/><path d="M44 18Q43 5 48 4T52 18z" fill="#3a414d"/><path d="M45.5 14Q45 7 47.5 6" stroke="#8d96a6" stroke-width="1" fill="none"/></g>`,
    timer: () => `<rect x="12" y="6" width="40" height="52" rx="5" fill="url(#$w)" stroke="#a9b3c1" stroke-width=".7"/><circle cx="32" cy="25" r="15.5" fill="#2a2f39"/>${reps(24, (k) => { const a = k * 15 * Math.PI / 180, on = k > 5 && k < 18; return `<path d="M${(32 + Math.cos(a) * 11.5).toFixed(1)} ${(25 + Math.sin(a) * 11.5).toFixed(1)}L${(32 + Math.cos(a) * 14).toFixed(1)} ${(25 + Math.sin(a) * 14).toFixed(1)}" stroke="${on ? '#ffd24a' : '#6b7484'}" stroke-width="1.8"/>`; })}<circle cx="32" cy="25" r="9.5" fill="#f4f6f9"/><path d="M32 25V18.5M32 25L36.5 27.5" stroke="#2a2f39" stroke-width="1.7" stroke-linecap="round"/><circle cx="32" cy="25" r="1.4" fill="#e0453a"/><rect x="21" y="44" width="22" height="11" rx="5" fill="#cfd6df"/><path d="M27.5 47v4.5M36.5 47v4.5" stroke="#2a2f39" stroke-width="2" stroke-linecap="round"/><circle cx="32" cy="52" r="1.2" fill="#2a2f39"/>${led(47, 44, '#ffb04a')}`,
    light: () => `<path d="M12 20L30 5M52 20L34 5" stroke="#aab3c0" stroke-width="1"/><path d="M29 5h6" stroke="#59626f" stroke-width="2.5" stroke-linecap="round"/><path d="M8 28L0 60H64L56 28z" fill="#ff7ae0" opacity=".16"/><path d="M14 28L10 60H54L50 28z" fill="#fff0c0" opacity=".3"/><path d="M8 18H56L60 26H4z" fill="url(#$m)"/>${reps(9, (k) => `<path d="M${12 + k * 5} 18.5l-.6 7" stroke="#59626f" stroke-width=".8"/>`)}<path d="M4 26H60V30H4z" fill="#2a2f39"/>${reps(12, (k) => `<rect x="${6.5 + k * 4.4}" y="27" width="2.8" height="2.2" rx=".6" fill="${['#ff5a8a', '#fff6d0', '#8a7aff'][k % 3]}"/>`)}<path d="M32 58V49" stroke="#4f8a3a" stroke-width="1.8"/><path d="M32 53Q23 53 21 45Q30 45 32 53zM32 51Q41 51 43 43Q34 43 32 51z" fill="#66b04a"/><path d="M32 50q-3-5 0-9 3 4 0 9z" fill="#8fd06a"/>`,
    fan: () => `<path d="M32 42V52" stroke="#59626f" stroke-width="4"/><path d="M20 51H44Q47 51 47 54V57H17V54Q17 51 20 51z" fill="url(#$d)"/><path d="M44 53h9v5" stroke="#3a414d" stroke-width="3" fill="none"/><circle cx="32" cy="24" r="21" fill="#dfe7ef" opacity=".55"/>${reps(4, (k) => `<path d="M32 24Q${[44, 36, 20, 28][k]} ${[10, 38, 38, 10][k]} ${[50, 46, 14, 18][k]} ${[22, 36, 26, 12][k]}Q${[42, 40, 22, 24][k]} ${[28, 28, 20, 20][k]} 32 24z" fill="${k % 2 ? '#4f8fd8' : '#6fa8f0'}"/>`)}<circle cx="32" cy="24" r="21" fill="none" stroke="#59626f" stroke-width="2.2"/><circle cx="32" cy="24" r="14.5" fill="none" stroke="#7b8596" stroke-width=".9"/><circle cx="32" cy="24" r="8.5" fill="none" stroke="#7b8596" stroke-width=".9"/>${reps(12, (k) => `<path d="M32 24L${(32 + 20.5 * Math.cos(k * Math.PI / 6)).toFixed(1)} ${(24 + 20.5 * Math.sin(k * Math.PI / 6)).toFixed(1)}" stroke="#7b8596" stroke-width=".8"/>`)}<circle cx="32" cy="24" r="4.2" fill="url(#$d)"/><path d="M17 13A19 19 0 0 1 30 5" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
    hygro: () => `<path d="M8 46Q32 40 56 46V56Q56 59 53 59H11Q8 59 8 56z" fill="#4a3424"/><path d="M8 46Q32 40 56 46Q32 51 8 46z" fill="#6b4c34"/>${[[15, 50], [24, 54], [42, 52], [50, 55], [34, 56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="#8a6a4a"/>`).join('')}<path d="M27.5 32V52M36.5 32V52" stroke="url(#$h)" stroke-width="2.4" stroke-linecap="round"/><path d="M16 7Q16 4 19 4H45Q48 4 48 7V24Q48 33 32 34Q16 33 16 24z" fill="#2f9e5f"/><path d="M18 7Q18 6 19.5 6H44" stroke="#9ff0c0" stroke-width="1.2" fill="none"/><path d="M20 23A12.5 12.5 0 0 1 44 23z" fill="#fff"/><path d="M21.5 22A10.5 10.5 0 0 1 26.5 13.5" stroke="#e0453a" stroke-width="3" fill="none"/><path d="M27.5 13A10.5 10.5 0 0 1 36.5 13" stroke="#3aa655" stroke-width="3" fill="none"/><path d="M37.5 13.5A10.5 10.5 0 0 1 42.5 22" stroke="#2f7be0" stroke-width="3" fill="none"/><path d="M32 23L35.5 14.5" stroke="#2a2f39" stroke-width="1.5" stroke-linecap="round"/><circle cx="32" cy="23" r="1.7" fill="#2a2f39"/><path d="M27 28h10" stroke="#bff5d6" stroke-width="1.5"/>`,
    ph: () => `<path d="M34 34H60L57 55Q56.5 58 53 58H41Q37.5 58 37 55z" fill="url(#$g)" opacity=".75" stroke="#7fa6bd" stroke-width="1"/><path d="M35.3 42H58.7L57 55Q56.5 57.3 53 57.3H41Q37.7 57.3 37 55z" fill="#a8e070" opacity=".85"/><g transform="rotate(20 28 28)"><rect x="18" y="0" width="17" height="42" rx="6" fill="#f0b52e"/><rect x="18" y="0" width="6" height="42" rx="3" fill="#fff" opacity=".35"/><rect x="21" y="7" width="11" height="9" rx="1" fill="#17241c"/><text x="26.5" y="14" font-size="6.5" text-anchor="middle" font-family="monospace" font-weight="700" fill="#8ff0b0">6.2</text><circle cx="26.5" cy="21.5" r="2.3" fill="#2a2f39"/><path d="M23 28h7M23 31h7M23 34h7" stroke="#b07a10" stroke-width="1"/><path d="M20 42H33L30 48H23z" fill="#2a2f39"/><rect x="24.3" y="48" width="4.4" height="9" rx="2" fill="url(#$g)" stroke="#59626f" stroke-width=".5"/></g><path d="M35.3 42H58.7" stroke="#d2f5a8" stroke-width="1"/>`,
    nutes: () => `${[['#2f9e4f', 5, 'GROW', '#8fe0a0'], ['#c23a7a', 24, 'BLOOM', '#ff9ac8'], ['#2f6fd0', 43, 'MICRO', '#9cc6ff']].map(([c, x, t, l], k) => `<rect x="${x + 4.5}" y="${k === 1 ? 5 : 11}" width="7" height="6" rx="1.2" fill="#23272f"/><path d="M${x} ${k === 1 ? 19 : 25}Q${x} ${k === 1 ? 11 : 17} ${x + 5} ${k === 1 ? 11 : 17}H${x + 11}Q${x + 16} ${k === 1 ? 11 : 17} ${x + 16} ${k === 1 ? 19 : 25}V54Q${x + 16} 57 ${x + 13} 57H${x + 3}Q${x} 57 ${x} 54z" fill="${c}"/><path d="M${x + 2.5} ${k === 1 ? 20 : 26}V53" stroke="${l}" stroke-width="2" stroke-linecap="round"/><path d="M${x + 13} ${k === 1 ? 16 : 22}V56" stroke="#000" stroke-width="3" opacity=".14"/>${tag(x, 32, 16, 13, '#f7f9fb', t)}<path d="M${x + 8} 36.5q-3-2 0-3.5 3 1.5 0 3.5z" fill="${c}"/>`).join('')}`,
    tent: () => `<path d="M8 12L16 6H60V50L52 58H8z" fill="#1f242d"/><path d="M52 12L60 6V50L52 58z" fill="#14181f"/><path d="M8 12L16 6H60L52 12z" fill="#3a424f"/><path d="M12 16H48V54H12z" fill="#aab4c2"/><path d="M12 16H48V54H12z" fill="#ffd0f0" opacity=".45"/><path d="M14 16H46V19H14z" fill="#fff6d0"/><path d="M12 48H48V54H12z" fill="#7b8596"/>${[20, 40].map((x) => `<path d="M${x - 4.5} 46H${x + 4.5}L${x + 3.5} 53H${x - 3.5}z" fill="#3a414d"/><path d="M${x} 46V32" stroke="#4f8a3a" stroke-width="1.5"/><path d="M${x} 44Q${x - 8} 43 ${x - 8} 37Q${x - 2} 37 ${x} 44zM${x} 44Q${x + 8} 43 ${x + 8} 37Q${x + 2} 37 ${x} 44zM${x} 38Q${x - 6} 37 ${x - 6} 31Q${x - 1} 32 ${x} 38zM${x} 38Q${x + 6} 37 ${x + 6} 31Q${x + 1} 32 ${x} 38zM${x} 34q-3-4 0-8 3 4 0 8z" fill="#4f9a3f"/>`).join('')}<path d="M12 16Q18 34 11 54H8V12H12z" fill="#2c333f"/><path d="M48 16Q42 34 49 54H52V12H48z" fill="#2c333f"/><path d="M12.5 17Q17.5 34 11.5 53" stroke="#6b7484" stroke-width=".9" stroke-dasharray="1.2 .8" fill="none"/><circle cx="56" cy="16" r="2.6" fill="#59626f"/>`,
    ac: () => `<path d="M46 12Q58 10 58 20V34" stroke="#cfd6df" stroke-width="7" fill="none"/><path d="M46 12Q58 10 58 20V34" stroke="#8d96a6" stroke-width="7" fill="none" stroke-dasharray="1 2.4"/><rect x="10" y="6" width="38" height="49" rx="4" fill="url(#$w)" stroke="#a9b3c1" stroke-width=".7"/><rect x="14" y="10" width="30" height="10" rx="1.5" fill="#3a4454"/>${reps(4, (k) => `<path d="M15.5 ${12 + k * 2.2}H42.5" stroke="#8d96a6" stroke-width=".9"/>`)}${scr(15, 24, 15, 8.5, '68°', '#6fe0ff')}<circle cx="38" cy="28" r="3.5" fill="#dfe5ec" stroke="#8d96a6" stroke-width=".8"/><path d="M38 28v-2.8" stroke="#e0453a" stroke-width="1.2"/>${reps(5, (k) => `<path d="M16 ${38 + k * 3}H42" stroke="#b9c2ce" stroke-width="1.3"/>`)}<circle cx="16" cy="57" r="2.5" fill="#2a2f39"/><circle cx="42" cy="57" r="2.5" fill="#2a2f39"/><g stroke="#6fc4f5" stroke-width="1.3" stroke-linecap="round"><path d="M4 11v8M.5 13l7 4M7.5 13l-7 4"/></g>`,
    co2: () => `<path d="M12 20Q12 11 22 11T32 20V54Q32 58 28 58H16Q12 58 12 54z" fill="url(#$m)"/><path d="M12 20Q12 11 22 11T32 20V54Q32 58 28 58H16Q12 58 12 54z" fill="#2f9e4f" opacity=".72"/><path d="M15.5 21V53" stroke="#d6ffe2" stroke-width="2.2" stroke-linecap="round" opacity=".8"/><rect x="12" y="30" width="20" height="12" fill="#f7f9fb"/><text x="22" y="39" font-size="8" font-weight="800" text-anchor="middle" font-family="Arial,sans-serif" fill="#1f6b38">CO₂</text><rect x="19.5" y="5" width="5" height="7" fill="url(#$h)"/><path d="M15 5.5H29" stroke="#2a2f39" stroke-width="3" stroke-linecap="round"/><path d="M24.5 9H31" stroke="#c9a24a" stroke-width="3"/><circle cx="35" cy="9" r="5" fill="#fff" stroke="#59626f" stroke-width="1.2"/><path d="M35 9L37.5 6.5" stroke="#e0453a" stroke-width="1.1"/><path d="M35 14V22Q35 27 41 27" stroke="#3a414d" stroke-width="1.8" fill="none"/><rect x="38" y="22" width="22" height="32" rx="2.5" fill="url(#$d)"/>${scr(41, 26, 16, 8, '1200')}${led(43, 40)}${led(49, 40, '#ffb04a')}<rect x="41" y="45" width="16" height="4" rx="1" fill="#59626f"/>`,
    rack: () => `<path d="M8 58V8M56 58V8" stroke="#9a7550" stroke-width="3.5" stroke-linecap="round"/><path d="M7.2 57V9M55.2 57V9" stroke="#d0aa80" stroke-width="1"/><path d="M5 9H59" stroke="#8a6644" stroke-width="3.5" stroke-linecap="round"/><path d="M8 33H56" stroke="#c9ced8" stroke-width="1"/>${[[16, 11], [27, 11], [38, 11], [49, 11], [21, 34], [32, 34], [43, 34]].map(([x, y]) => `<path d="M${x} ${y}V${y + 17}" stroke="#7a8a48" stroke-width="1.3"/><path d="M${x} ${y + 20}q-5.5-3-4-9 .5-4 4-6 3.5 2 4 6 1.5 6-4 9z" fill="#7a9a4a"/><path d="M${x} ${y + 19}q-3-3-2.5-7 .5-3 2.5-5z" fill="#a8c46a"/><path d="M${x + 1.5} ${y + 9}l1.2 1M${x - 1.5} ${y + 13}l-1.3.8M${x + 1} ${y + 15}l1.5.6" stroke="#d98a4a" stroke-width=".8"/>`).join('')}`,
    dehum: () => `<rect x="13" y="6" width="38" height="50" rx="5" fill="url(#$w)" stroke="#a9b3c1" stroke-width=".7"/><rect x="17" y="10" width="30" height="8" rx="2" fill="#2a3340"/>${scr(19, 11, 12, 6, '50%', '#6fe0ff')}${led(39, 14)}${reps(6, (k) => `<path d="M18 ${23 + k * 2.7}H46" stroke="#a9b3c1" stroke-width="1.3"/>`)}<path d="M17 40H47V52Q47 53.5 45.5 53.5H18.5Q17 53.5 17 52z" fill="#cfe6f5" stroke="#8db0c6" stroke-width=".8"/><path d="M17.5 46Q25 43.5 32 46T46.5 46V52Q46.5 53 45.5 53H18.5Q17.5 53 17.5 52z" fill="#4fa8e0"/><path d="M32 41.5h0M8 22q-3 4.5-3 6.5a3 3 0 0 0 6 0q0-2-3-6.5zM57 32q-2.5 4-2.5 5.7a2.5 2.5 0 0 0 5 0q0-1.7-2.5-5.7z" fill="#6fc4f5"/><path d="M18 56v3M46 56v3" stroke="#3a414d" stroke-width="4"/>`,
    jars: () => `${[[22, 14, 1], [2, 26, 0.8], [38, 26, 0.8]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M2 12Q2 8 5 7H25Q28 8 28 12V38Q28 42 24 42H6Q2 42 2 38z" fill="url(#$g)" opacity=".6" stroke="#7fa6bd" stroke-width="1"/>${[[8, 34], [15, 36], [22, 34], [10, 27], [18, 28], [23, 26], [14, 21], [20, 20]].map(([a, b], q) => `<ellipse cx="${a}" cy="${b}" rx="5" ry="4.5" fill="${q % 2 ? '#6da243' : '#84b554'}"/><path d="M${a - 2} ${b - 1.5}l1.5.8M${a + 1} ${b + 1}l1.5-.6" stroke="#e0954a" stroke-width=".9"/>`).join('')}<path d="M5.5 13V36" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".85"/><rect x="3" y="1" width="24" height="7" rx="1.8" fill="#c99a3a"/><path d="M4 3H26" stroke="#ffe6a0" stroke-width="1.2"/><path d="M4 5.5H26" stroke="#8a641c" stroke-width=".7"/></g>`).join('')}`,
    sealer: () => `<path d="M6 24Q6 18 12 18H52Q58 18 58 24V36H6z" fill="url(#$d)"/><path d="M9 23Q9 20 12.5 20H51" stroke="#aab3c0" stroke-width="1.2" fill="none"/><rect x="11" y="24" width="13" height="7" rx="1.5" fill="#59626f"/>${led(15, 27.5)}${led(20, 27.5, '#e0453a')}<rect x="28" y="25" width="25" height="4.5" rx="1.5" fill="#1a1e26"/><path d="M4 36H60V40H4z" fill="url(#$m)"/><path d="M10 40H54L56 60H8z" fill="#dfeaf2" opacity=".85"/><path d="M10 40H54" stroke="#8db0c6" stroke-width="2"/><path d="M9.5 44.5H54.5" stroke="#8db0c6" stroke-width="1" stroke-dasharray="2 1"/>${[[21, 53], [29, 51], [37, 53], [44, 51.5], [26, 56], [35, 57], [42, 57]].map(([x, y], q) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="3.6" fill="${q % 2 ? '#6da243' : '#84b554'}"/>`).join('')}<path d="M13 47L12 57" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
    trimmer: () => `<path d="M16 40L10 58M48 40L54 58" stroke="#59626f" stroke-width="3.5" stroke-linecap="round"/><path d="M10 28Q10 42 32 42T54 28z" fill="url(#$h)"/><ellipse cx="32" cy="28" rx="22" ry="8" fill="#dfe5ec" stroke="#59626f" stroke-width="1"/><ellipse cx="32" cy="28.5" rx="18" ry="6" fill="#59626f"/>${reps(9, (k) => `<path d="M${16 + k * 4} ${24.5 + Math.abs(4 - k) * 0.4}V${32.5 - Math.abs(4 - k) * 0.4}" stroke="#aab3c0" stroke-width="1"/>`)}<path d="M32 28L20 25L18 28zM32 28L44 31L46 28z" fill="#f4f6f9" stroke="#8d96a6" stroke-width=".4"/>${[[25, 24], [38, 25], [32, 22], [29, 29]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="3.4" fill="#7fb04f"/><path d="M${x - 1.5} ${y - 1}l1.5 1" stroke="#e0954a" stroke-width=".8"/>`).join('')}<path d="M54 24V12H60" stroke="#59626f" stroke-width="2.5" fill="none"/><circle cx="59" cy="11" r="3.5" fill="#e0453a"/><path d="M24 48l3 3M32 47l-1 5M39 48l-3 4M28 55l3-1M36 56l-3-1" stroke="#5f9a3f" stroke-width="1.7" stroke-linecap="round"/>`,
    filter: () => `<path d="M8 18H40Q44 18 44 22V52Q44 56 40 56H8Q4 56 4 52V22Q4 18 8 18z" fill="#59626f"/>${reps(9, (r) => reps(9, (k) => `<circle cx="${7 + k * 4.25 + (r % 2) * 2}" cy="${22 + r * 3.9}" r="1.15" fill="#1d222b"/>`))}<path d="M8 19V55" stroke="#fff" stroke-width="3.5" opacity=".18"/><path d="M39 19V55" stroke="#000" stroke-width="7" opacity=".2"/><rect x="2" y="15" width="44" height="5" rx="2" fill="url(#$m)"/><rect x="2" y="54" width="44" height="5" rx="2" fill="url(#$m)"/><path d="M14 15V11H34V15z" fill="#8d96a6"/><path d="M24 11Q24 4 34 4H44" stroke="#cfd6df" stroke-width="8" fill="none"/><path d="M24 11Q24 4 34 4H44" stroke="#8d96a6" stroke-width="8" fill="none" stroke-dasharray="1 2.2"/><circle cx="51" cy="8" r="8" fill="url(#$d)"/><circle cx="51" cy="8" r="5.5" fill="#14181f"/>${reps(5, (k) => `<path d="M51 8L${(51 + 5 * Math.cos(k * 1.257)).toFixed(1)} ${(8 + 5 * Math.sin(k * 1.257)).toFixed(1)}" stroke="#8d96a6" stroke-width="1.8"/>`)}<path d="M52 26q4 3 0 6t0 6M58 28q4 3 0 6t0 6" stroke="#6fd0a0" stroke-width="1.7" fill="none" stroke-linecap="round"/>`,
    stash: () => `<rect x="8" y="8" width="48" height="48" rx="4" fill="url(#$d)"/><rect x="12" y="12" width="40" height="40" rx="2.5" fill="#4a5262" stroke="#1d222b" stroke-width="1"/><path d="M13.5 50V15Q13.5 13.5 15 13.5H50" stroke="#aab3c0" stroke-width="1" fill="none"/><circle cx="30" cy="32" r="10.5" fill="url(#$m)" stroke="#2a2f39" stroke-width="1"/>${reps(12, (k) => `<path d="M${(30 + 8 * Math.cos(k * 0.5236)).toFixed(1)} ${(32 + 8 * Math.sin(k * 0.5236)).toFixed(1)}L${(30 + 9.8 * Math.cos(k * 0.5236)).toFixed(1)} ${(32 + 9.8 * Math.sin(k * 0.5236)).toFixed(1)}" stroke="#2a2f39" stroke-width=".9"/>`)}<circle cx="30" cy="32" r="5" fill="url(#$d)"/><path d="M30 32V27.5" stroke="#ffd24a" stroke-width="1.3"/><path d="M46 25V39" stroke="url(#$h)" stroke-width="3" stroke-linecap="round"/><path d="M8 19h3v7H8zM8 38h3v7H8z" fill="#8d96a6"/><path d="M14 56v3M50 56v3" stroke="#1d222b" stroke-width="5"/>`,
    drip: () => `<path d="M2 16H62" stroke="#2a2f39" stroke-width="5"/><path d="M2 14.8H62" stroke="#6b7484" stroke-width="1.2"/>${[14, 32, 50].map((x) => `<rect x="${x - 3}" y="12" width="6" height="8" rx="1.5" fill="#e08a2f"/><path d="M${x} 20V26" stroke="#2a2f39" stroke-width="2.2"/><path d="M${x} 28q-3 4.5-3 6.5a3 3 0 0 0 6 0q0-2-3-6.5z" fill="#4fb0f0"/><path d="M${x - 1.5} 34.5a1.5 1.5 0 0 0 1 1.5" stroke="#fff" stroke-width=".8" fill="none"/>`).join('')}<path d="M4 50Q32 44 60 50V57Q60 59 58 59H6Q4 59 4 57z" fill="#4a3424"/><path d="M4 50Q32 44 60 50Q32 54 4 50z" fill="#6b4c34"/>${[23, 41].map((x) => `<path d="M${x} 49V41" stroke="#4f8a3a" stroke-width="1.7"/><path d="M${x} 45Q${x - 7} 45 ${x - 7} 38Q${x - 1} 39 ${x} 45zM${x} 43Q${x + 7} 43 ${x + 7} 36Q${x + 1} 37 ${x} 43z" fill="#66b04a"/>`).join('')}`,
  };
  const gearArt = (id) => { const k = 'g:' + id; if (!(k in ARTC)) ARTC[k] = GEAR[id] ? svg64(`<defs>${GDEFS(id)}</defs><ellipse cx="32" cy="59" rx="24" ry="2.6" fill="#000" opacity=".2"/>` + GEAR[id]().replace(/url\(#\$/g, `url(#gr_${id}_`)) : artSvg(id); return ARTC[k] ? `<span class="gth">${ARTC[k]}</span>` : ''; };
  const withGear = (id, html) => html.replace('<div class="main">', () => gearArt(id) + '<div class="main">');
  function stockView() {
    const each = (r, L) => G.withKind(s, r, L.key, () => street(r)), worth = (r) => (r === 'weed' ? (s.prod.weed || 0) * street(r) : G.kinds(s, r).reduce((a, L) => a + L.n * each(r, L), 0));
    const shown = ['weed', ...Object.keys(G.PLUG).filter((r) => G.plugHas(s, r) || G.total(s, r) > 0)];
    const total = shown.reduce((a, r) => a + worth(r), 0);
    let h = `<div class="stashtotal"><span>Worth on the street</span><b>~${money(total)}</b></div><div class="tiles">`;
    const tile = (r, name, qty, sub, extra = '', wide = false) => `<div class="tile ${wide ? 'wide' : ''} ${G.selling(s, r) ? 'on' : ''} ${(r === 'weed' ? s.prod.weed : G.total(s, r)) > 0 ? '' : 'none'}">${art(r)}${wide ? '' : mtag(r)}<div class="tn"><b>${name}</b><em>${qty}</em></div><div class="tv ${worth(r) > 0 ? '' : 'out'}">${worth(r) > 0 ? `~${money(worth(r))}` : 'Out of stock'}${wide ? mtag(r) : ''}</div><div class="ts">${sub}${wide ? '' : extra}</div>${wide ? extra : ''}${sellBtn(r)}</div>`;
    const q = s.purity.weed;
    h += tile('weed', 'Weed', s.prod.weed > 0 ? G.grams(s.prod.weed) : '0', !(s.prod.weed > 0) ? `~${money(street('weed'))}/g` : `~${money(street('weed'))}/g · <em class="gr g-${gradeKey(q)}">${G.grade(q)}</em> ${Math.round(q * 100)}%`);
    const locked = [];
    for (const r in G.PLUG) {
      const ks = G.kinds(s, r), L = ks[0];
      if (!G.plugHas(s, r) && !L) { locked.push(r); continue; }
      const P = G.PLUG[r];
      const q = (L) => `${Math.round(L.purity * 100)}%${G.PRESS.drugs.includes(r) ? ` · look ${Math.round(L.look * 100)}%` : ''}${L.key !== 'o' && s.tools.testkit ? ` · ${G.riskWord(L.taint || 0)}` : ''}`;
      if (ks.length > 1 || (L && !L.on)) { // each kind on its own row: sell it or keep it back
        const rows = ks.map((L) => `<div class="krow">${G.PRESS.drugs.includes(r) ? pillChip(L.brand || G.PRESS.real[r]) : ''}<span class="kn"><b>${G.kindName(s, L)}</b><span>${q(L)} · ~${money(each(r, L))}</span></span><em>${Math.floor(L.n).toLocaleString('en-US')}</em><button class="chip ${L.on ? 'on' : ''}" data-keep="${r}:${L.key}">${L.on ? '✓ Sell' : 'Keep'}</button></div>`).join('');
        h += tile(r, P.name, Math.floor(G.total(s, r)).toLocaleString('en-US'), `<span class="nw">plug ${money(G.plugUnit(s, r))}</span> · ${ks.some((L) => L.on) ? 'clients get the top one first' : '<span class="warnt">all kept back: clients get none</span>'}`, `<div class="krows">${rows}</div>`, true);
        continue;
      }
      const pressed = L && L.key !== 'o' ? `<br>${L.brand ? pillChip(L.brand) + ' ' : ''}${G.kindName(s, L)} ${q(L)}` : '';
      h += tile(r, P.name, Math.floor(G.total(s, r)).toLocaleString('en-US'), `<span class="nw">~${money(street(r))} a ${P.unit}</span> · <span class="nw">plug ${money(G.plugUnit(s, r))}</span>`, pressed);
    }
    h += '</div>';
    const stock = h;
    h = fold('stock:drugs', 'Drugs', stock, true, '<span>clients only ask for what you\'re selling</span>');
    // Powder: yours like any product, but it has to be pressed before anyone buys it
    const pw = G.PRESS.drugs.filter((r) => G.powG(s, r) > 0);
    if (pw.length) h += fold('stock:pow', 'Powder', '<div class="list">' + pw.map((r) => { const P = s.pow[r], n = G.pillsIn({ parts: { [r]: G.powG(s, r) } });
      return item(`${art('pow:' + r)}${powName(r)} <em>${G.grams(G.powG(s, r))}</em>`, `${Math.round(P.purity * 100)}% strength · ${s.tools.testkit || s.tools.analyzer ? G.riskWord(P.taint || 0) : 'untested'} · makes ${cnt(n, G.PLUG[r].unit)}`,
        s.tools.press ? btn('data-goto="grow:press"', 'Press', true, 'ghost sm') : btn('data-goto="maps:med"', 'Get a press', true, 'ghost sm')); }).join('') + '</div>', true, "<span>can't be sold until it's pressed</span>");
    let sd = '<div class="list">';
    for (const r in G.SEEDS) {
      const S = G.SEEDS[r];
      if (S.filler) continue;
      sd += G.plugHas(s, r) || s.ing[r] ? item(`${art(r)}${S.name} <em>${s.ing[r] || 0}</em>`, `${S.desc} Plug ${money(G.plugUnit(s, r))} each.`, '')
        : item(`${ico.lock} ${S.name}`, `${S.desc} Your plug gets them at REP ${S.rep} (you: ${Math.round(s.rep)}).`, '', 'locked');
    }
    h += fold('stock:seeds', 'Seeds', sd + '</div>', true, `<span>${(s.ing.seeds || 0) + (s.ing.pseeds || 0)} on hand</span> ` + btn('data-goto="msgs:@plug"', 'Text plug', true, 'ghost sm'));
    if (locked.length) h += fold('stock:locked', 'Not yet', '<div class="list">'
      + locked.sort((a, b) => G.PLUG[a].rep - G.PLUG[b].rep).map((r) => item(`${ico.lock} ${G.PLUG[r].name}`, `${G.PLUG[r].desc} Unlocks at REP ${G.PLUG[r].rep} (you: ${Math.round(s.rep)}).`, '', 'locked')).join('') + '</div>',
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
  // Bench amounts: an empty box means "all of it" (for pouring drug powder: all that fits). Fillers need a weight.
  const ASK_G = 'Type grams'; // no weight yet: tapping it puts you in the box
  const busyWord = () => ({ crush: 'Crushing…', mix: 'Mixing…', press: 'Pressing…' }[s.task && s.task.kind] || 'Busy');
  const benchDef = { crush: (r) => Math.min(500, Math.floor((G.lotOf(s, r) || { n: 0 }).n)), pour: (k) => { if (!G.PRESS.drugs.includes(k)) return 0; const w = G.powG(s, k), room = Math.round((G.PRESS.bowl - G.bowlG(s.bowl)) * 100) / 100; return room > 0 ? Math.min(w, room) : w; }, pressn: () => Math.min(G.PRESS.max, G.pillsIn(s.bowl)), meas: (id) => { const rec = (s.recipes || []).find((x) => x.id === +id); return rec ? Math.min(100, Math.floor(G.powG(s, rec.r) * 10) / 10) : 0; } };
  function benchN(key) { const [kind, a] = key.split(':'), v = qin[key]; return v === '' || v == null ? benchDef[kind](a) : +v; }
  function benchLabel(kind, a, n) {
    if (s.task) return [busyWord(), false];
    if (kind === 'crush') { const why = G.crushBlock(s, a, n); return [why || `Crush ${n}<small>→ ${G.grams(n * G.PILL_G)}</small>`, !why]; }
    if (kind === 'pour') { const why = G.pourBlock(s, a, n); return !n ? [ASK_G, true] : [why || `Pour<small>→ ${cnt(Math.floor((G.bowlG(s.bowl) + n) / G.PILL_G + 1e-6), 'pill')}</small>`, !why]; }
    if (kind === 'meas') { const rec = (s.recipes || []).find((x) => x.id === +a), why = rec ? G.measureBlock(s, rec, n) : 'Gone'; return [why || `Measure<small>→ ${cnt(Math.floor(Object.values(G.recipeParts(rec, n)).reduce((x, y) => x + y, 0) / G.PILL_G + 1e-6), 'pill')}</small>`, !why]; }
    const why = G.pressBlock(s, { n }), named = (qin['pr:name'] || '').trim();
    return [why || `${named ? 'Press & save' : 'Press'} ${n}<small>${secs(G.ACTIONS.press.ms + n * G.PRESS.msPerPill)}</small>`, !why];
  }
  // A drawn pill: shape, dye, logo pressed in, with a bit of light and shadow so it reads as a tablet.
  function pillSvg(d, k = 0) {
    const c = PILL_COLORS[d.color] || PILL_COLORS.white, sh = d.shape || 'round', id = 'pg' + k, rim = mixc(c, '#1c2030', 0.38), dk = mixc(c, '#10131c', 0.6);
    const real = d.stamp === 'copy', logo = LOGO[d.stamp], shape = (gr, x) => (sh === 'bar' ? `<rect x="${3 + gr}" y="${20 + gr}" width="${58 - 2 * gr}" height="${23 - 2 * gr}" rx="${8 - gr * 0.8}" ${x}/>` : sh === 'oval' ? `<ellipse cx="32" cy="31" rx="${28 - gr}" ry="${17.5 - gr}" ${x}/>` : `<circle cx="32" cy="30" r="${25 - gr}" ${x}/>`);
    const word = (x, y, size, txt) => pressed(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" stroke="none">${txt}</text>`, 0.6, c);
    // real imprint: letters like the pharmacy pill's; own logo: pressed in the middle (a bar gets one per half); none: a score line
    const face = sh === 'bar' ? [17.5, 32, 46.5].map((x) => `<path d="M${x - 1.3} 20.5h2.6v22h-2.6z" fill="${rim}" opacity=".8"/><path d="M${x + 1.5} 21v21" stroke="#fff" stroke-width=".9" opacity=".75"/>`).join('') + (real ? ['XA', 'NA', 'X', '2'].map((m, q) => word(10.6 + q * 14.3, 34, 7.2, m)).join('') : logo ? [10.3, 53.7].map((x) => `<g transform="translate(${x} 31.5) scale(.5)">${pressed(logo, 1.3, c)}</g>`).join('') : '')
      : real ? pressed(`<path d="M${sh === 'oval' ? 7 : 10} 31H${sh === 'oval' ? 57 : 54}" stroke-width="1.5" fill="none"/>`, 0.8, c) + word(32, sh === 'oval' ? 26.5 : 25.5, sh === 'oval' ? 10 : 13, '30') + (sh === 'oval' ? '' : word(32, 45, 11, 'dp'))
      : logo ? `<g transform="translate(32 ${sh === 'oval' ? 31 : 30}) scale(${sh === 'oval' ? 1.15 : 1.45})">${pressed(logo, 0.7, c)}</g>` : pressed(`<path d="M${sh === 'oval' ? '32 16V46' : '10 30H54'}" stroke-width="1.7" fill="none"/>`, 0.9, c);
    const specks = [[14, 27], [22, 38], [27, 24], [39, 40], [44, 26], [51, 34], [35, 34], [18, 33], [47, 38], [30, 41]].map(([x, y], q) => `<circle cx="${x}" cy="${y}" r="${q % 3 ? 0.5 : 0.7}"/>`).join('');
    return `<svg viewBox="0 0 64 64" class="pillsvg" aria-hidden="true"><defs><radialGradient id="${id}" cx=".34" cy=".22" r=".95"><stop offset="0" stop-color="${mixc(c, '#ffffff', 0.72)}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${mixc(c, '#1c2030', 0.2)}"/></radialGradient>${lgr(id + 'r', [[0, dk], [0.25, mixc(c, '#ffffff', 0.15)], [0.55, rim], [1, dk]])}</defs>
      <g transform="translate(1.5 7.5)">${shape(0, 'fill="#000" opacity=".3"')}</g><g transform="translate(0 5)">${shape(0, `fill="url(#${id}r)"`)}</g><g transform="translate(0 2.5)">${shape(0, `fill="url(#${id}r)"`)}</g>${shape(0, `fill="${mixc(c, '#ffffff', 0.5)}"`)}${shape(1.8, `fill="url(#${id})"`)}<g fill="${dk}" opacity=".22">${specks}</g>${face}
      <path d="${sh === 'bar' ? 'M10 23.2H54' : sh === 'oval' ? 'M9 26Q15 17 30 16.3' : 'M12.5 23Q17 11.5 29 8.8'}" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".7"/></svg>`;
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
    return `<div class="prbig">${art}<div class="prstats"><div class="prout"><b>${P.out}</b> pill${P.out === 1 ? '' : 's'} in the bowl</div>${prBar('Strength', P.strength, 'st')}${prBar('Look', P.look, 'lk')}<div class="prm"><span>Risk</span>${risk}</div></div></div>`;
  }
  const powName = (k) => (G.FILLERS[k] ? G.fillerName(k) : `${G.PLUG[k].name} powder`);
  function pressView() {
    if (!s.tools.press) return '<div class="list">' + item('You need a pill press', 'Crush pills into powder, blend it with fillers and press more pills with your own logo and color. The medical supply store on the map has one.', btn('data-goto="maps:med"', 'Map')) + '</div>';
    const B = s.bowl, g = G.bowlG(B), mw = G.mixBlock(s), drugs = G.PRESS.drugs, mixer = !!s.tools.mixer;
    const sel = (key, opts, on = true) => `<select data-q="${key}" ${on ? '' : 'disabled'}>${opts.map(([v, t]) => `<option value="${v}" ${(qin[key] || opts[0][0]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const row = (k, name, sub, q) => `<div class="prrow"><span>${art(k)}<i class="prn">${name}<small>${sub}</small></i></span>${q}</div>`;
    const step = (n, name, note) => `<div class="prstep"><i>${n}</i><b>${name}</b><small>${note}</small></div>`;
    let f = `<div class="pad prform"><div class="benchrow">${benchSvg()}<div class="prstats">${g ? `<div class="prout"><b>${G.grams(g)}</b> in the bowl</div>${prBar('Mixed', B.even, 'st', EVEN_WORD(B.even))}<div class="parts">${Object.keys(B.parts).map((k) => `<span><i style="background:${BENCH_COL[k]}"></i>${powName(k)} <b>${G.grams(B.parts[k])}</b></span>`).join('')}</div>` : '<div class="prout"><b>Empty bowl</b></div><span class="dim">Crush pills into powder, then pour it in with your fillers.</span>'}</div></div>`;
    const cr = drugs.flatMap((r) => G.kinds(s, r).filter((L) => L.n >= 1).map((L) => G.rkOf(r, L.key)));
    f += step(1, 'Crush', 'pills become loose powder');
    for (const r of cr) f += row(G.baseOf(r), (G.lotOf(s, r).brand ? pillChip(G.lotOf(s, r).brand) : '') + kindNm(r), `${cnt(Math.floor(G.lotOf(s, r).n), G.PLUG[G.baseOf(r)].unit)} · ${Math.round(G.lotOf(s, r).purity * 100)}%`, qtyRow(`crush:${r}`, benchDef.crush(r), 1, 500, 1));
    if (!cr.length) f += '<div class="sub">No pills to crush. Order Xanax or Adderall from your plug.</div>';
    const pw = [...drugs.filter((r) => G.powG(s, r) > 0), ...Object.keys(G.FILLERS).filter((k) => s.ing[k] > 0)];
    f += step(2, 'Pour', "by weight; it can't come back out");
    for (const k of pw) f += row(G.FILLERS[k] ? k : 'pow:' + k, powName(k), `${G.grams(G.FILLERS[k] ? s.ing[k] : G.powG(s, k))}${G.FILLERS[k] ? ` · ${G.FILLERS[k].tag}` : ''}`, qtyRow(`pour:${k}`, benchDef.pour(k) || 'g', 0, 500, 0.1));
    if (B && B.r && pw.some((k) => drugs.includes(k) && k !== B.r)) f += `<div class="sub">One drug at a time: press the ${G.PLUG[B.r].name} or empty the bowl first.</div>`;
    if (!Object.keys(G.FILLERS).some((k) => s.ing[k] > 0)) f += '<div class="sub">No fillers: <a data-goto="maps:med">the medical supply store</a> or your plug.</div>';
    f += step(3, 'Mix', mixer ? 'the mixer blends it in one go' : 'by hand: a few stirs, never perfect') + `<div class="btns">${btn('data-stir="1"', mw === 'Mixed' ? 'Mixed ✓' : mw === 'Busy' ? busyWord() : mw ? 'Nothing to mix' : mixer ? 'Run the mixer' : B && B.stirs ? 'Stir again' : 'Stir', !mw)}${g ? btn('data-dumpbowl="1"', delSel === 'bowl' ? 'Sure? Throw out' : 'Empty bowl', !s.task, delSel === 'bowl' ? 'danger sm' : 'ghost sm') : ''}</div>`;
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
      const safety = rec.sick ? `<span class="warnt">${ico.sick} ${rec.sick} got sick</span>` : G.proven(rec) ? '<em class="gr g-top">Proven ✓</em>' : `${rec.sold}/${G.PRESS.provenSold} sold, nobody sick yet`;
      rl += item(`${pillChip(rec)} ${rec.name}`, `Per 10 g of ${G.PLUG[rec.r].name} powder: ${mix}<br>${rec.pills} made · ${safety}`, `<div class="btns col">${qtyRow(`meas:${rec.id}`, 'g', 0.5, 500, 0.5)}${btn(`data-delrec="${rec.id}"`, delSel === rec.id ? 'Sure?' : 'Delete', true, delSel === rec.id ? 'danger sm' : 'ghost sm')}</div>`);
    }
    h += fold('press:recipes', 'Recipes', rl + '</div>', recs.length > 0, `<span>${recs.length} saved${recs.filter(G.proven).length ? ` · ${recs.filter(G.proven).length} proven` : ''}</span>`);
    const kit = ['mixer', 'stamps', 'dyes', 'testkit'].filter((t) => s.tools[t]).length;
    h += fold('press:gear', 'Gear', '<div class="list">' + ['press', 'mixer', 'stamps', 'dyes', 'testkit'].map((t) => withGear(t, item(G.TOOLS[t].name, G.TOOLS[t].desc, s.tools[t] ? '<span class="ok">✓</span>' : btn('data-goto="maps:med"', 'Map', true, 'ghost sm')))).join('') + '</div>', false, `<span>press + ${kit}/4</span>`);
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
    const sy = 58, lvl = L ? 10 + Math.min(1, (L.stage + (on ? 0.5 : 0)) / G.LAB.drugs[L.r].stages.length) * 20 : 0, top = 66 - lvl;
    const vessel = 'M26 30h28v4c6 3 9 9 9 16 0 10-9 17-23 17S17 60 17 50c0-7 3-13 9-16z';
    return `<svg viewBox="0 0 80 80" class="reactor ${on ? 'on' : ''}" aria-hidden="true"><defs>
      <linearGradient id="rgl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".25" stop-color="#fff" stop-opacity=".05"/><stop offset=".8" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#fff" stop-opacity=".2"/></linearGradient>
      <linearGradient id="rliq" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity=".6"/></linearGradient>
      <radialGradient id="rman" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="${on ? '#ff8a3d' : '#5a6070'}"/><stop offset="1" stop-color="${on ? '#8a2a10' : '#2a2f3a'}"/></radialGradient>
      <clipPath id="rclip"><path d="${vessel}"/></clipPath></defs>
      <linearGradient id="rmt" x1="0" x2="1"><stop offset="0" stop-color="#6b7385"/><stop offset=".35" stop-color="#dfe4ec"/><stop offset="1" stop-color="#5a6274"/></linearGradient><rect x="6" y="4" width="3" height="72" rx="1.2" fill="url(#rmt)"/><rect x="3" y="73.5" width="74" height="4.5" rx="2" fill="#5b6478"/><path d="M4.5 74.3h71" stroke="#aab2c1" stroke-width=".7" stroke-linecap="round"/><path d="M9 18h14M9 34h18" stroke="#8a93a6" stroke-width="2.2"/><rect x="21" y="15.5" width="5" height="5" rx="1" fill="#5a6274"/><rect x="25" y="31.5" width="4" height="5" rx="1" fill="#5a6274"/>
      <rect x="31" y="6" width="18" height="11" rx="2" fill="#3a4050"/><rect x="33" y="8" width="6" height="3" rx="1" fill="${on ? '#3ddc97' : '#6b7385'}"/><path d="M40 17v40" stroke="#b4bccb" stroke-width="1.6"/>
      <path d="M29 25.5h22v4.5H29z" fill="#8a93a6"/><path d="M29 26.5h22" stroke="#dfe4ec" stroke-width=".7"/><path d="M33 26.5V46" stroke="#e9edf3" stroke-width="1.3"/><path d="M33 ${on ? 34 : 41}V46" stroke="#e05a4a" stroke-width=".8"/><path d="M33 26V17" stroke="#e9edf3" stroke-width="1.6"/>
      <path d="M16 54c0 11 10 18 24 18s24-7 24-18v-3H16z" fill="url(#rman)"/><path d="M16 51h48" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/>
      ${L ? `<rect x="14" y="${top}" width="52" height="${lvl + 6}" fill="url(#rliq)" clip-path="url(#rclip)"/><path d="M14 ${top}q6 -1.6 12 0t12 0 12 0 12 0" stroke="rgba(255,255,255,.45)" stroke-width=".8" fill="none" clip-path="url(#rclip)"/>` : ''}
      <path d="M40 ${sy}l-7.5 -1.8v3.6zM40 ${sy}l7.5 -1.8v3.6z" fill="#b4bccb" stroke-linejoin="round" stroke="#b4bccb" stroke-width="1.2" ${L ? '' : 'opacity=".5"'}/>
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
    const sup = LAB_SUP.filter((k) => s.ing[k] > 0 || G.INGREDIENTS[k].lab === 'shop' || G.chemHas(s, k));
    h += fold('lab:sup', 'Supplies', '<div class="list">' + sup.map((k) => { const I = G.INGREDIENTS[k]; return item(`${art(k)}${I.name} <em>${s.ing[k] || 0}</em>`, `${plural(I.unit)} · ${I.lab === 'chem' ? `controlled, for ${nm(I.for)}` : 'lab supply store'}`, I.lab === 'chem' ? (s.chem ? btn('data-goto="msgs:@chem"', 'Text', true, 'ghost sm') : '') : btn('data-goto="maps:lab"', 'Store', true, 'ghost sm')); }).join('')
      + (s.chem ? '' : item('Precursors', `Controlled: only from a chem contact, who reaches out once you have lab space and REP ${G.CHEM.rep}.`, '', 'locked')) + '</div>', false, `<span>${cnt(sup.filter((k) => s.ing[k] > 0).length, 'kind')} on hand</span>`);
    h += fold('lab:gear', 'Gear', '<div class="list">' + LAB_GEAR.map((t) => withGear(t, item(`${G.TOOLS[t].name}${t === 'reactor' && s.tools.reactor ? ` <em>${s.tools.reactor}/${G.LAB.maxReactors}</em>` : ''}`, G.TOOLS[t].desc, s.tools[t] && t !== 'reactor' ? '<span class="ok">✓</span>' : btn('data-goto="maps:lab"', 'Store', true, 'ghost sm')))).join('') + '</div>', false, `<span>${LAB_GEAR.filter((t) => s.tools[t]).length}/${LAB_GEAR.length}</span>`);
    return h;
  }
  const batchWord = (xp) => (xp ? `${xp} batch${xp > 1 ? 'es' : ''} done` : 'first batch');

  // ---- Your chem contact: controlled precursors (pinned under the plug once they reach out) ----
  const CHEM_CHAT = '@chem';
  const chemAvatar = () => `<span class="av plug chem face">${faceSvg(s.chem.name, 'chem', s.chem.sex)}</span>`;
  function chemView() {
    const C = s.chem; C.unread = false;
    const items = G.chemItems(s), tr = Math.round(C.trust);
    if (!items.includes(qin.chemr)) qin.chemr = items[0];
    const menu = items.map((k) => { const I = G.INGREDIENTS[k], left = G.chemLeft(s, k); return `<button class="pm ${qin.chemr === k ? 'on' : ''}" data-chempick="${k}"><b>${art(k)}${I.name}</b><span>${money(G.chemUnit(s, k))}<small>/${I.unit}</small></span><small>for ${G.PLUG[I.for].name}${left > 0 ? ` · ${left} left this month` : '<b class="out">out till refill</b>'}</small></button>`; }).join('');
    const locked = Object.keys(G.CHEM.stock).filter((k) => !G.chemHas(s, k)).map((k) => `${G.INGREDIENTS[k].name} once you sell ${G.PLUG[G.INGREDIENTS[k].for].name}`);
    if (infoOpen) return contactPage(chemAvatar(), C.name, `${C.phone} · <span class="tier">Chem</span>`, `<div class="profile">${trustBar(tr)}${factGrid([['Supplier', 'Lab supplier'], ['Refills in', refillIn(C)], ['Payment', 'Up front'], ['On the way', C.orders.length ? cnt(C.orders.length, 'order') : 'Nothing']])}</div>${locked.length ? `<div class="profile"><p class="who">Not on the menu yet</p>${locked.map((x) => `<span class="sub lk">${ico.lock} ${x}</span>`).join('')}</div>` : ''}`);
    let h = chatHead(chemAvatar(), C.name, `${C.phone} · <span class="tier">Chem</span>`);
    h += threadHtml(C.msgs, CHEM_CHAT);
    const acts = [];
    C.orders.forEach((o) => acts.push(`<span class="due">${ico.box} ${o.qty} ${G.INGREDIENTS[o.item].name} · ~${Math.max(1, Math.round(o.eta / G.HOUR))}h</span>`));
    acts.push(`<div class="plugcard">${fold('chem:card', 'Precursors', `<div class="pmenu">${menu || '<span class="sub">Nothing you can use yet.</span>'}</div>`, false, `<span>${cnt(items.length, 'item')} · refills in ${refillIn(C)}</span>`)}</div>`);
    if (items.length) acts.push(`<div class="qtyrow offer"><select data-q="chemr">${items.map((k) => `<option value="${k}" ${qin.chemr === k ? 'selected' : ''}>${G.INGREDIENTS[k].name} (${s.ing[k] || 0})</option>`).join('')}</select>${qtyRow('chemo', 2, 1, 99, 1)}</div>`);
    return h + `<div class="actions">${acts.join('')}</div>`;
  }

  // ---- Shops on the map, by what the gear is for ----
  // Garage: what you own (who drives it, its bills) and the lot. Real models, roughly real prices.
  // Garage (which = 'owned') and the car dealer on the map (which = 'sale').
  // Side views of each vehicle (128×64, front to the right, ground at y 57), each drawn to its real model's
  // proportions: wheelbase, overhangs, roofline and window shape. .vart gives them a light studio backdrop.
  const VCOL = { bike: '#2f7be0', ebike: '#23a566', scooter: '#f0e6cf', rebel: '#9c1f30', civic: '#aab2bf', f150: '#b8352a', camry: '#eef0f3', rav4: '#4c6c8c', bmw: '#22396b' };
  const vehArt = (id) => once('v:' + id, () => drawVeh(id));
  function drawVeh(id) {
    const c = VCOL[id] || '#8a93a6', g = 'v' + id, cd = mixc(c, '#000000', 0.45), cl = mixc(c, '#ffffff', 0.45), f = (v) => v.toFixed(1);
    const defs = `<defs><linearGradient id="${g}p" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".12"/><stop offset=".48" stop-color="#000" stop-opacity=".02"/><stop offset=".55" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
      <linearGradient id="${g}g" x1="0" x2=".5" y1="0" y2="1"><stop offset="0" stop-color="#9db4c8"/><stop offset=".45" stop-color="#3f5163"/><stop offset="1" stop-color="#18212b"/></linearGradient>
      <radialGradient id="${g}r" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fbfcfd"/><stop offset=".6" stop-color="#b6bfcc"/><stop offset="1" stop-color="#737d8f"/></radialGradient>
      <linearGradient id="${g}m" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f4f6f9"/><stop offset=".5" stop-color="#9aa4b4"/><stop offset="1" stop-color="#5b6577"/></linearGradient></defs>`;
    // An alloy wheel: tire with a light sidewall edge, brake disc behind, n split spokes, center cap.
    const wheel = (x, r, n = 5, dark) => { const cy = 57 - r, R = r * 0.7; let sp = ''; for (let k = 0; k < n; k++) for (const da of [-0.17, 0.17]) { const a = (k * 2 * Math.PI) / n - Math.PI / 2; sp += `M${f(x + Math.cos(a) * r * 0.12)} ${f(cy + Math.sin(a) * r * 0.12)}L${f(x + Math.cos(a + da) * R * 0.95)} ${f(cy + Math.sin(a + da) * R * 0.95)}`; }
      return `<circle cx="${x}" cy="${cy}" r="${r}" fill="#17191e"/><circle cx="${x}" cy="${cy}" r="${f(r * 0.92)}" fill="none" stroke="#343943" stroke-width=".7"/><circle cx="${x}" cy="${cy}" r="${f(R)}" fill="#2a2f39"/><circle cx="${x}" cy="${cy}" r="${f(R * 0.62)}" fill="#6e7686"/><path d="${sp}" stroke="${dark ? '#4a5160' : `url(#${g}r)`}" stroke-width="${f(r * (n > 5 ? 0.13 : 0.17))}" stroke-linecap="round"/><path d="${sp}" stroke="${dark ? '#8b94a5' : '#dfe4ea'}" stroke-width="${f(r * 0.1)}" stroke-linecap="round"/><circle cx="${x}" cy="${cy}" r="${f(R)}" fill="none" stroke="${dark ? '#5b6474' : '#d5dbe3'}" stroke-width=".8"/><circle cx="${x}" cy="${cy}" r="${f(r * 0.15)}" fill="#e8ecf1" stroke="#5b6577" stroke-width=".4"/>`; };
    // A spoked wheel; w = tire width.
    const spoked = (x, cy, r, w, n = 14) => { let sp = ''; for (let k = 0; k < n; k++) { const a = (k * 2 * Math.PI) / n; sp += `M${x} ${cy}L${f(x + Math.cos(a) * r)} ${f(cy + Math.sin(a) * r)}`; }
      return `<circle cx="${x}" cy="${cy}" r="${r - w / 2}" fill="none" stroke="#17191e" stroke-width="${w}"/><circle cx="${x}" cy="${cy}" r="${f(r - w * 0.3)}" fill="none" stroke="#3b404b" stroke-width=".4"/><path d="${sp.replace(/L/g, 'L')}" stroke="#8d96a6" stroke-width=".35" clip-path="url(#${g}w${x})"/><clipPath id="${g}w${x}"><circle cx="${x}" cy="${cy}" r="${r - w}"/></clipPath><circle cx="${x}" cy="${cy}" r="${f(r - w - 0.4)}" fill="none" stroke="#c3cad5" stroke-width="1.1"/><circle cx="${x}" cy="${cy}" r="1.7" fill="#7b8596" stroke="#3b4250" stroke-width=".4"/>`; };
    // A car from its parts: body outline, glass, pillars, seams, lights. wx = axles, r = tire radius.
    const car = (o) => `<clipPath id="${g}c"><path d="${o.body}"/></clipPath><path d="M${o.wx[0] - 4} 50H${o.wx[1] + 4}V54H${o.wx[0] - 4}z" fill="#101216"/><path d="${o.body}" fill="${c}"/><g clip-path="url(#${g}c)"><path d="${o.body}" fill="url(#${g}p)"/><path d="${o.crease}" stroke="${cl}" stroke-width="1" fill="none" opacity=".75"/><path d="${o.crease}" transform="translate(0 1.1)" stroke="${cd}" stroke-width=".8" fill="none" opacity=".55"/>${o.low ? `<path d="${o.low}" fill="${cl}" opacity=".22"/>` : ''}${o.clad || ''}${o.wx.map((x) => `<circle cx="${x}" cy="${57 - o.r}" r="${o.r + 2}" fill="#0b0d11"/>`).join('')}</g>
      <path d="${o.glass}" fill="url(#${g}g)" stroke="${o.trim || '#14171c'}" stroke-width="1" stroke-linejoin="round"/><path d="${o.shine}" fill="#fff" opacity=".22"/><path d="${o.pillars}" stroke="#14171c" stroke-width="1.7" fill="none"/>
      <path d="${o.seams}" stroke="${cd}" stroke-width=".6" fill="none" opacity=".85"/>${o.handles.map(([x, y]) => `<rect x="${x}" y="${y}" width="5" height="1.2" rx=".6" fill="${cl}" stroke="${cd}" stroke-width=".35"/>`).join('')}${o.extra}<path d="${o.body}" fill="none" stroke="${cd}" stroke-width=".6" opacity=".8"/>${o.wx.map((x) => wheel(x, o.r, o.spokes, o.darkRim)).join('')}`;
    const head = (d) => `<path d="${d}" fill="#f4f8fc" stroke="#59636f" stroke-width=".5"/>`, tail = (d) => `<path d="${d}" fill="#c81e28" stroke="#6d0d14" stroke-width=".4"/>`, mirror = (x, y) => `<path d="M${x} ${y}q3.5-1 4.5 1.2l-.4 1.9h-3.8z" fill="${c}" stroke="${cd}" stroke-width=".5"/>`;
    const shadow = (a, b) => `<ellipse cx="${(a + b) / 2}" cy="57.3" rx="${(b - a) / 2}" ry="2.2" fill="#1a2330" opacity=".38"/>`;
    let d = '';
    if (id === 'civic') {
      d = shadow(6, 122) + car({ body: 'M8.5 50.5Q6.8 46 7.3 41.5Q7.6 36.5 10 35L21 33.2Q36 23.6 52 22.5Q66 21.7 76.5 25.2Q84.5 28.2 92.5 33.8Q108 35 115.5 38.6Q120.3 41 120.8 46L120.3 50.2Q119.8 52.3 117 52.5H11Q9 52.5 8.5 50.5z',
        crease: 'M8 39.5Q40 36.6 92 37.8T119 42', low: 'M24 47Q60 43.5 96 47.5Q60 49 24 47z', glass: 'M27 33.3Q39 25.6 53 24.7Q66 24 74.5 27.2Q81 29.9 86.8 34.2Q58 34.8 27 33.3z', shine: 'M44 27Q50 25.3 55 25.2L49 33.8H37z', pillars: 'M57.5 24.5L58.5 34.4M37.5 27.2L39.5 33.8', seams: 'M58.8 34.5Q59.6 44 58 50M86.5 34.5Q89 42 87 48.5M39 34Q37.5 38 41 41.5', handles: [[50, 37.2], [77, 37.7]], wx: [32, 98.5], r: 8.6, spokes: 5,
        extra: mirror(82.5, 31.8) + head('M107 38.3Q114 38.2 119 41.8L110 41.6z') + tail('M7.5 38.2L16 36.3L15 39.2L10.5 39.8L10 42.5H7.3z') + '<path d="M113 46.5L120.6 46L120.2 49.5L114 49.7z" fill="#14171c"/><path d="M41 51.2H89" stroke="#14171c" stroke-width="1.4"/><path d="M13 33.4L20 31.8" stroke="#14171c" stroke-width=".8"/>' });
    } else if (id === 'camry') {
      d = shadow(5, 123) + car({ body: 'M7 50Q5.6 45.5 6 41Q6.3 36 9 34.6L25 33Q38 23.8 53 22.6Q68 21.7 78 25Q86.5 28.4 93.5 33.3Q109 34.3 117 38Q121.6 40.4 122 46L121.5 50Q121 52.3 118 52.5H10Q7.5 52.5 7 50z',
        crease: 'M6.5 40Q24 36.2 60 37.6T120 41.5', low: 'M22 47.5Q62 43.5 97 48Q60 49.5 22 47.5z', glass: 'M30 32.9Q41 25.8 54 24.8Q67.5 24 76 27Q82.5 29.6 88 33.5Q60 34.4 30 32.9z', trim: '#c9d0d9', shine: 'M45 27.2Q51 25.4 56 25.3L50 33.4H38z', pillars: 'M59 24.6L60 33.9M40.5 27.2L42 33.3', seams: 'M60.3 34Q61 44 59.5 50M88 34Q90.5 42 88.5 48.5M41 33.5Q39 38 42 41.5', handles: [[51.5, 36.7], [79, 37.2]], wx: [31, 99], r: 8.7, spokes: 7,
        extra: mirror(83.5, 31.2) + head('M108 37.3Q115.5 37.6 120.3 41.6Q114 42 107 39.6z') + tail('M6.2 37.5Q11 35.6 17.5 35.2L16.5 38.8Q11 39.4 6 41.5z') + '<path d="M113.5 44.5L121.8 43.8L121.5 49.5L115 50z" fill="#14171c"/><path d="M115 46.2h6.7M115.2 47.9h6.4" stroke="#6b7484" stroke-width=".5"/><path d="M41 51.3H89" stroke="#aeb6c2" stroke-width="1"/><path d="M9 45.5l5 1.5" stroke="#7a8392" stroke-width=".7"/>' });
    } else if (id === 'bmw') {
      d = shadow(6, 122) + car({ body: 'M8 50Q6.6 45.5 7 41Q7.4 36.2 10 35L21 33.6Q33 25 47.5 23.5Q61 22.5 70.5 25.6Q79 28.8 85.5 33.6Q105 34.5 115 37.6Q120.3 39.5 120.9 44.5L120.5 50.2Q120 52.3 117 52.5H11Q8.5 52.5 8 50z',
        crease: 'M8 38.2Q50 35.5 88 37.2T119 41', low: 'M22 47.5Q60 43.7 95 48Q58 49.2 22 47.5z', glass: 'M25.5 33.5Q30 32 34 28.7Q41 25.8 48.5 25.3Q60.5 24.5 68.5 27.5Q75 30.2 80 34Q54 34.7 25.5 33.5z', trim: '#c9d0d9', shine: 'M41 27.4Q47 25.9 51.5 25.8L46 33.9H34z', pillars: 'M53.5 25L54.5 34.4M35.5 28L38.5 34', seams: 'M54.8 34.5Q55.5 44 54 50M80.5 34.5Q83.5 42 81.5 48.5M37.5 34Q36 38 39 41', handles: [[46, 37], [71.5, 37.3]], wx: [31, 101], r: 8.9, spokes: 10,
        extra: mirror(76, 31.7) + head('M108.5 37.4Q115 38 118.5 40.2L117 42.2L109.5 41z') + '<circle cx="113" cy="39.7" r="1" fill="none" stroke="#4aa3ff" stroke-width=".5"/><circle cx="116" cy="40.5" r=".8" fill="none" stroke="#4aa3ff" stroke-width=".5"/>' + tail('M7.2 38L17.5 36.2L17 39.6L10.5 40.5V42.5H7z') + '<path d="M118.3 40.5q2.6.6 2.5 4.5l-1.8.2z" fill="#14171c" stroke="#c9d0d9" stroke-width=".5"/><path d="M112 46.8L120.6 46.2L120.3 49.8L113.5 50z" fill="#0b0d11"/><path d="M89.5 41.5l4-1.2" stroke="#c9d0d9" stroke-width=".8"/><path d="M40 51.3H91" stroke="#0b0d11" stroke-width="1.2"/>' });
    } else if (id === 'rav4') {
      d = shadow(6, 122) + car({ body: 'M8 50V35Q8.2 24 15 20.5Q24 17.3 45 17L66 17.2Q74 17.8 80 21.5Q86.5 26 91.5 30.5L112 32.8Q119.5 34.5 120.5 41L120.8 49.5Q120.5 52 117.5 52H11Q8 52 8 50z',
        crease: 'M8 35.5L60 33.6L118 36', low: 'M24 44.5L60 41.5L96 44.5L60 46.5z', glass: 'M14 30.5Q14.8 23.6 18.5 22.2Q28 19.8 46 19.6L65 19.8Q72 20.2 77 23.3Q82 26.5 86.5 31L30 31.3L22 27.5z', shine: 'M37 20.2H49L42 31.2H29z', pillars: 'M51 19.7V31.2M28 21.2L31 31.2', seams: 'M51.5 31.3V49M86.8 31.3Q88.5 40 86.5 46M29 31.5Q27.5 36 33 40', handles: [[43, 34.6], [77, 34.8]], wx: [31.5, 97.5], r: 9.8, spokes: 5, darkRim: true,
        clad: '<path d="M0 46.5H128V60H0z" fill="#23272f"/><path d="M17.5 48L21 38.5L27 34.7H37L43 38.5L46.5 48zM83.5 48L87 38.5L93 34.7H103L109 38.5L112.5 48z" fill="#23272f"/>',
        extra: mirror(81.5, 28.2) + '<path d="M20 17.6L24 15.7H62L66 17" stroke="#23272f" stroke-width="1.3" fill="none"/>' + head('M107 34.2L118 36.5L119 39L108.5 37.3z') + tail('M8 30.5L15.5 31.5V35.5L8 36.5z') + '<path d="M113.5 39.5L120.2 40.5V45H114.5z" fill="#14171c"/><path d="M114.5 41.5h5.8M114.7 43.3h5.6" stroke="#59636f" stroke-width=".5"/><path d="M112 48.5h8.5v2h-8z" fill="#aeb6c2"/><path d="M14.5 19.8L11.5 18.8" stroke="#23272f" stroke-width="1.2"/>' });
    } else if (id === 'f150') {
      d = shadow(4, 125) + car({ body: 'M5 49V31.8H51.5L52 22Q52.5 17.3 57 16.8Q70 15.8 80 17Q84 17.6 86.5 20.5L94 29.3L116 30.5Q122 31.2 122.6 36L123 48.5Q123 50.5 120.5 50.5H7Q5 50.5 5 49z',
        crease: 'M5 36.5H52L120 35.5', low: 'M22 44Q60 41 98 44Q60 46.5 22 44z', glass: 'M55 28.5V21.5Q55.2 19.6 57.5 19.4Q70 18.5 78.5 19.5Q81.5 20 83.5 22.5L88.5 28.8z', shine: 'M60 19.5H67L63 28.6H56z', pillars: 'M70.5 19L71 28.8', seams: 'M51.8 31V49M71.5 29V48M90 30.5Q91.5 38 89.5 46.5M54.5 29Q53.5 40 55 45', handles: [[62, 32.2], [80, 32.2]], wx: [25, 101], r: 10, spokes: 6,
        clad: '<path d="M0 46.8H128V60H0z" fill="#8c96a5" opacity=".9"/><path d="M0 46.8H128" stroke="#dfe4ea" stroke-width=".6"/>',
        extra: '<path d="M4.6 30.4H51.8V32.2H4.6z" fill="#23272f"/><path d="M85.5 26.2h5.3v4.2h-4.6z" fill="#23272f" stroke="#59636f" stroke-width=".4"/>' + head('M115.5 32L122 33V38.5H116.5z') + '<path d="M118.5 32.5v6" stroke="#f0a73c" stroke-width="1"/>' + tail('M5 33.5H8.8V41H5z') + '<path d="M117.5 39.5H122.9V44.5H118z" fill="#14171c"/><path d="M118 41.2h5M118 42.9h5" stroke="#8c96a5" stroke-width=".5"/><path d="M36 49.8H90" stroke="#14171c" stroke-width="1.8"/><path d="M1.8 47.5H8V50.5H2.5z" fill="#aeb6c2" stroke="#59636f" stroke-width=".4"/><path d="M114 46.8H125V50.6H115z" fill="#c9d0d9" stroke="#59636f" stroke-width=".4"/><text x="29" y="41.5" font-size="4" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" fill="' + cd + '" opacity=".55" letter-spacing="1">4×4</text>' });
    } else if (id === 'scooter') { // retro step-through scooter
      const body = 'M24 43Q21.5 33 28 28.5Q33 26.3 45 26.5L60 27.2Q64 28 63.5 33Q63 40 66 43.5L80 44Q84.5 40 86 31L88.5 17Q92 15 95.5 17L93 32Q91.5 43 84.5 48.5H62Q56 48.5 53 44.5Q46 36 37 36.5Q29 37.5 27.5 44z';
      d = shadow(20, 110) + `<path d="M30 45L52 47" stroke="#4a5160" stroke-width="3.2" stroke-linecap="round"/><path d="M44 49L25 51.5" stroke="url(#${g}m)" stroke-width="3" stroke-linecap="round"/><path d="M92 20L99.5 47" stroke="url(#${g}m)" stroke-width="2.4"/>` + wheel(38, 9.5, 5) + wheel(99.5, 9.5, 5)
        + `<path d="${body}" fill="${c}"/><path d="${body}" fill="url(#${g}p)"/><path d="${body}" fill="none" stroke="#a89a78" stroke-width=".7"/><path d="M88.3 41Q90 34.8 98.5 34.8Q107.5 35 110.5 42Q105 38.5 99 39Q92.5 39.2 88.3 41z" fill="${c}" stroke="#a89a78" stroke-width=".7"/>`
        + `<path d="M27 27.3Q29 21.8 38 22.3Q49 24.6 61 23.2Q64.5 24.5 63 27.6Q45 28.5 27 27.3z" fill="#8a4a2a"/><path d="M29 25.3Q32 23 38 23.5Q49 25.7 60 24.5" stroke="#c98a5e" stroke-width=".8" fill="none"/><path d="M25 31Q34 29.5 44 31.5T60 35" stroke="#7fc4bd" stroke-width="2.2" fill="none"/><path d="M66 43.8H81" stroke="#2a2f39" stroke-width="1.6"/><path d="M86.5 32L89.3 18.5" stroke="#fff" stroke-width="1.1" opacity=".7"/>`
        + `<path d="M86 16.5Q86.5 11.5 92 11.3Q97.5 11.8 97.8 17z" fill="${c}" stroke="#a89a78" stroke-width=".7"/><path d="M80.5 12.8L89 13" stroke="#2a2f39" stroke-width="2.2" stroke-linecap="round"/><path d="M88 12L84.5 5" stroke="#8d96a6" stroke-width=".9"/><ellipse cx="84" cy="4.5" rx="3" ry="2.2" fill="#3b4250" stroke="#c3cad5" stroke-width=".7"/><circle cx="96.3" cy="15" r="2.9" fill="#fff8dc" stroke="#aeb6c2" stroke-width=".9"/>` + tail('M22.6 32.5Q25.5 31.5 27 32.5L26 36.5L22.8 37z') + '<path d="M20 26.5H28M22 26.5L24.5 30" stroke="#8d96a6" stroke-width="1" fill="none"/>';
    } else if (id === 'rebel') { // low bobber cruiser: fat tires, trapezoid tank, exposed twin, blacked-out frame
      d = shadow(12, 118) + spoked(30, 45, 12, 5, 10) + spoked(100, 45, 12, 4.6, 10)
        + `<path d="M15.8 40Q19 30.5 30 30Q37 30 41.5 34L39 36Q35 33.2 30 33.2Q21.5 33.5 18 41z" fill="#23272f"/><path d="M30 45L56 43" stroke="#2a2f39" stroke-width="3" stroke-linecap="round"/><path d="M33 43L40.5 29.5" stroke="url(#${g}m)" stroke-width="2.2"/><path d="M34 41.2L39.8 31" stroke="#23272f" stroke-width="3.2" stroke-dasharray=".9 .8"/>`
        + `<path d="M40 30L60 31L82 20M58 31L54 47H74L83 24" stroke="#23272f" stroke-width="2.2" fill="none" stroke-linejoin="round"/>`
        + `<path d="M56 45Q55 38 60 37H76Q79 40 77 47L73 50H60z" fill="#4a5160"/><path d="M62 28.5H75L77.5 38H61z" fill="#5b6474"/>${[0, 1, 2, 3].map((k) => `<path d="M61.5 ${30 + k * 2.1}H76.5" stroke="#c3cad5" stroke-width=".7"/>`).join('')}<circle cx="63.5" cy="43.5" r="3.7" fill="url(#${g}m)" stroke="#2a2f39" stroke-width=".6"/><circle cx="72" cy="44" r="2.7" fill="#2a2f39" stroke="#8d96a6" stroke-width=".6"/>`
        + `<path d="M75 36Q82 38 79 45Q76 49.5 66 50L34 51.5" stroke="#8d96a6" stroke-width="2.2" fill="none"/><path d="M50 50.7L26 52.5" stroke="#23272f" stroke-width="4.4" stroke-linecap="round"/><path d="M48 49.6L27 51.2" stroke="#7b8596" stroke-width=".8"/>`
        + `<path d="M56.5 27Q60 20.5 70 18.5L84 18.2Q86.5 21 84.5 25L62 30Q57 30 56.5 27z" fill="${c}"/><path d="M56.5 27Q60 20.5 70 18.5L84 18.2Q86.5 21 84.5 25L62 30Q57 30 56.5 27z" fill="url(#${g}p)" stroke="${cd}" stroke-width=".6"/><path d="M61 24.5Q66 20.6 81 19.8" stroke="#fff" stroke-width="1" opacity=".6" fill="none"/><path d="M66 24.8h11" stroke="#f4f6f9" stroke-width="1.2" opacity=".85"/>`
        + `<path d="M36 28.3Q44 30.8 50 28.5Q54.5 25.6 58 27L59 30.5Q50 33 37 31.3z" fill="#17191e"/><path d="M38 29Q45 31 51 28.8" stroke="#5b6474" stroke-width=".7" fill="none"/>`
        + `<path d="M86.5 15L100 45" stroke="#17191e" stroke-width="3.6"/><path d="M88.5 19.5L94 32" stroke="url(#${g}m)" stroke-width="2.6"/><path d="M85.5 40Q88 32 100 31.5Q107 31.8 110 36.5Q104 34.5 99 35.2Q91 36 85.5 40z" fill="#23272f"/><path d="M87 15.5L83 9.5L76.5 9" stroke="#17191e" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M84 10L81 4.5" stroke="#8d96a6" stroke-width=".8"/><ellipse cx="80.5" cy="4" rx="2.8" ry="1.9" fill="#23272f"/><circle cx="92" cy="17.5" r="4" fill="#23272f"/><path d="M93 13.7a4 4 0 0 1 0 7.6z" fill="#fff8dc" stroke="#c3cad5" stroke-width=".5"/>` + tail('M15 37.5h3.2v3H14.6z');
    } else { // bike and e-bike
      const e = id === 'ebike', w = e ? 3.6 : 2, r = e ? 16 : 16.5, cy = 57 - r, tube = (q, sw) => `<path d="${q}" stroke="${cd}" stroke-width="${sw + 0.8}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${q}" stroke="${c}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${q}" stroke="#fff" stroke-width="${f(sw * 0.28)}" fill="none" opacity=".5" transform="translate(-.3 -.5)"/>`;
      d = shadow(18, 112) + spoked(37, cy, r, w, 18) + spoked(92, cy, r, w, 18)
        + (e ? `<path d="M20 38Q22 23.5 37 23Q50 23.5 53.5 36M76 35Q80 23 92 23Q104 23.5 108.5 34" stroke="#2a2f39" stroke-width="1.5" fill="none"/><path d="M24 21.5H51M27 21.5L36 40M46 21.5L38 40" stroke="#4a5160" stroke-width="1.3" fill="none"/>` : '')
        + tube(`M37 ${cy}L58 43`, 1.7) + tube(`M37 ${cy}L52 21`, 1.5) + tube(e ? 'M58 43L51.5 19M53.5 27L82 20.5' : 'M58 43L51.5 18.5M52.3 21.5L81.5 18.5', 2.5) + tube('M58 43L82.5 23.5', e ? 3.4 : 2.7) + tube('M81 15.5L83 24', 3) + tube(`M83 24Q85 32 92 ${cy}`, 2)
        + `<path d="M37 ${cy - 1.8}L58 40M37 ${cy + 1.8}L58 46" stroke="#3b4250" stroke-width=".7" stroke-dasharray="1.2 .5"/><circle cx="58" cy="43" r="${e ? 4.6 : 4.2}" fill="none" stroke="#3b4250" stroke-width="1.3"/><circle cx="58" cy="43" r="${e ? 3.4 : 1.6}" fill="${e ? '#2a2f39' : '#8d96a6'}"/><path d="M58 43L62.5 50.5M58 43L53.5 35.5" stroke="#5b6474" stroke-width="1.5" stroke-linecap="round"/><path d="M60 51H65.5M51 35H56" stroke="#17191e" stroke-width="1.8" stroke-linecap="round"/><circle cx="37" cy="${cy}" r="${e ? 3.6 : 2.5}" fill="${e ? '#3b4250' : '#8d96a6'}" stroke="#23272f" stroke-width=".5"/>`
        + `<path d="M51.5 19L50.3 13.5" stroke="url(#${g}m)" stroke-width="1.6"/><path d="M42.5 12.5Q44 10.8 50 11.8L58.5 12.3Q59 13.8 55 14L49 14.6Q43.5 14.8 42.5 12.5z" fill="#17191e"/><path d="M81 15.5L79.8 10.5" stroke="#4a5160" stroke-width="1.8"/><path d="${e ? 'M79.8 10.5Q77 8.5 71.5 9.5' : 'M79.8 10.5Q83 8.8 86 9.6L88 12Q87 14 84 13.7'}" stroke="#23272f" stroke-width="1.7" fill="none" stroke-linecap="round"/>`
        + (e ? `<path d="M61.5 38.2L77.5 25.4" stroke="#17191e" stroke-width="6.6" stroke-linecap="round"/><path d="M62.5 36.5L76.5 25.4" stroke="#5b6474" stroke-width="1.3" stroke-linecap="round"/><circle cx="64.5" cy="37.3" r=".9" fill="#3ddc97"/><path d="M84.5 16.5h4.2v3.8h-4.2z" fill="#23272f"/><path d="M88.3 16.5h1.2v3.8h-1.2z" fill="#fff8dc"/><rect x="77" y="7" width="3.6" height="2.4" rx=".6" fill="#23272f" stroke="#3ddc97" stroke-width=".4"/>` + tail('M21.5 20.3h2.8v2.8h-2.8z')
          : `<path d="M52.3 21.5L81.5 18.5" stroke="#fff" stroke-width=".9" stroke-dasharray="9 40" stroke-dashoffset="-10"/><path d="M62 38L69 32.5" stroke="#c3cad5" stroke-width="3" stroke-linecap="round"/><path d="M80 11Q88 16 90 33" stroke="#23272f" stroke-width=".5" fill="none"/>`);
    }
    return `<span class="vart"><svg viewBox="0 0 128 64" aria-hidden="true">${defs}${d}</svg></span>`;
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
    if (which === 'owned' && !cars.length) return hero(ico.walk, 'On foot for now', `Trips take ${mins(G.FOOT.mult)} min there and back. A ride cuts that (gas each trip, plus insurance and upkeep), and a runner you hand it to gets faster too.`, btn('data-goto="maps:cars"', ico.car + ' Car dealer'));
    if (which === 'owned') return label('Your vehicles', `<span>${cars.length}</span>`) + b + `</div><div class="list">${item(ico.car + ' Need a ride?', 'The car dealer on the map has bikes, scooters, motorcycles and cars.', btn('data-goto="maps:cars"', 'Dealer', true, 'ghost'))}</div>`;
    b = '<div class="list">';
    for (const id in G.VEHICLES) {
      const V = G.VEHICLES[id], why = G.buyCarBlock(s, id);
      const costs = G.carMonth(V) ? `${bmoney(G.carMonth(V))}/mo` : `${bmoney(V.maint)}/mo`;
      b += withArt(item(`${V.name}`, `<span class="vfacts">${ico.timer} ${mins(V.mult)} min · ${costs}${V.mpg ? ` · ${V.mpg} mpg` : ''}</span>${V.desc}<div class="rowctl">${btn(`data-buycar="${id}"`, why || `Buy ${bmoney(V.price)}`, !why, 'sm')}</div>`, ''), id);
    }
    return b + '</div>';
  }
  // What each shop on the map sells, by section.
  const SHOP = {
    garden: [['Essentials', ['pot', 'soil', 'seedsnote', 'can', 'timer']], ['Lights & climate', ['light', 'fan', 'tent', 'ac', 'co2']], ['Plant care', ['hygro', 'ph', 'nutes']],
      ['Cutting', ['scissors', 'trimmer']], ['Drying & curing', ['rack', 'dehum', 'jars', 'sealer']], ['Odor control', ['filter']]],
    med: [['Pressing', ['press', 'mixer', 'stamps', 'dyes', 'testkit']], ['Fillers', ['bulk', 'binder', 'coat', 'fillnote']]],
    corner: [['Selling', ['baggie', 'scale']]],
    pawn: [['Electronics', ['laptop']]],
    lab: [['Lab gear', ['reactor', 'mantle', 'vacfilter', 'hood', 'rotovap', 'oven', 'analyzer']], ['Finishing', ['capper', 'blotter', 'paper', 'caps']], ['Reagents', ['solv', 'wash', 'cat', 'chemnote']]],
  };

  const views = {
    phone: () => phoneView(),
    stash: () => stockView() + stashHtml(),
    bank: () => bankHtml(true) + fold('bank:pay', 'Paying', `<div class="list">${payRows()}</div>`, false, `<span>${s.pay.buy === 'ask' ? 'ask each time' : 'buy with ' + s.pay.buy} · bills from ${s.pay.bills}</span>`) + billsHtml() + sideJobHtml(),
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
        const trimmers = s.workers.filter((w) => w.task && w.task.kind === 'trim' && w.task.at === s.placeId).map((w) => w.name);
        h += label('Drying' + (trimmers.length ? ` <span class="crewl">${ico.hat} ${trimmers.join(', ')} trimming</span>` : ''), btn('data-task="trim:0"', why && why !== 'Busy' ? why : `${ico.cut} Trim ${secs(G.actionMs(s, 'trim'))}`, !why, 'sm')) + '<div class="list">';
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
      const stuck = (p, i) => stuckPot(s, p, i);
      const needs = (p, i) => ['ready', 'dead', 'empty', 'soil'].includes(G.plantStage(p)) || (p.state === 'growing' && p.water < 0.35) || stuck(p, i);
      const order = s.pots.map((p, i) => i), now = order.filter((i) => needs(s.pots[i], i)), fine = order.filter((i) => !needs(s.pots[i], i));
      h += label(`Pots ${s.pots.length}/${G.maxPots(s)}`, `<span>~${G.GROW.yieldG} g each</span>`) + '<div class="list">';
      if (!s.pots.length) h += item('No pots yet', 'Buy pots, soil and a watering can at the garden store (Maps); seeds come from your plug', btn('data-goto="maps:garden"', 'Map'));
      else h += `<div class="pad sub">${s.pots.length ? `${s.rent.off ? `<span class="warnt">Power and water are shut off: nothing grows until <a data-goto="bank">your bills</a> are paid.</span><br>` : ''}${now.length} need you · ${fine.length} ${s.rent.off ? 'waiting for power' : 'growing fine'} · ` : ''}Seeds: ${s.ing.seeds || 0} regular${G.plugHas(s, 'pseeds') || s.ing.pseeds ? ` · ${s.ing.pseeds || 0} premium` : ''}${!(s.ing.seeds || s.ing.pseeds) ? ' · <a data-goto="msgs:@plug">text your plug</a>' : ''}</div>`;
      h += '</div><div class="list potgrid">';
      [...now, ...fine].forEach((i, n) => {
        const p = s.pots[i];
        if (n === now.length && now.length) h += '</div>' + fold('pots:fine', s.rent.off ? 'Waiting for power' : 'Growing fine', '', false, `<span>${fine.length}</span>`) + '<div class="list potgrid">';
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
      if (s.pots.some((p) => p.state === 'growing')) h += '<p class="legend">Ring: growth · ' + ico.drop + ' water · ' + ico.heart + ' health</p>';
      return h;
    },
    shop: () => views.upgrades(),
    maps: () => mapsView(),
    realty: () => realtorView(),
    msgs: () => msgsView(),
  };
  // Gear that runs out: what's left and a refill button (shops).
  function refillBit(id) {
    const L = G.leftOf(s, id), why = G.refillBlock(s, id), pct = L > 0 && L < 0.01 ? 1 : Math.round(L * 100);
    return { txt: `<br><span class="${L <= 0 ? 'warn' : L < 0.2 ? 'warnt' : ''}">${L <= 0 ? 'Empty: does nothing until refilled' : `${pct}% left`}</span>`, btn: why === 'Full' ? '' : btn(`data-refill="${id}"`, `${G.REFILL[id].verb} ${money(G.refillCost(s, id))}`, !why, 'sm') };
  }
  // Gear and supplies for sale at a shop on the map, by section.
  function gearHtml(groups) {
      let h = '';
      if ((s.others || []).length && (groups.includes('garden') || groups.includes('med'))) h += `<p class="empty tight">Gear and pots go to the place you're at: ${placeChip()}</p>`;
      const inTown = (id) => ['scale', 'laptop', 'sealer'].includes(id) && G.townHas(s, id); // one per city is enough
      const tool = (id) => {
        const T = G.TOOLS[id], n = +s.tools[id] || 0, max = G.toolMax(s, id), town = !n && inTown(id);
        if (!G.toolFits(s, id)) return item(T.name, `${money(T.cost)} · ${T.desc}${n ? `<br>${n} in storage` : ''}`, `<span class="dim">Needs ${baseFor(id).name.toLowerCase()}</span>`, 'locked');
        // Sell back used (half price), two taps.
        const inUse = n ? G.sellToolBlock(s, id) : '';
        const sellB = inUse ? `<span class="dim">${inUse}</span>` : n ? btn(`data-sellgear="${id}"`, sellSel === id ? 'Sure?' : `Sell ${bmoney(T.cost / 2)}`, true, sellSel === id ? 'danger sm' : 'ghost sm') : '';
        const fill = G.REFILL[id] && n ? refillBit(id) : null;
        if (!T.covers && id !== 'tent') return item(T.name, `${money(T.cost)} · ${T.desc}`, town ? '<span class="ok">In town ✓</span>' : n ? `<div class="btns col"><span class="ok">Owned ✓</span>${sellB}</div>` : btn(`data-tool="${id}"`, 'Buy', G.funds(s) >= T.cost));
        const cov = T.covers ? `<br>Each covers ${T.covers} pots${T.power ? ` · power ${money(T.power)}/day while running` : ''} · ${Math.min(s.pots.length, n * T.covers)}/${s.pots.length} of your pots covered${fill ? fill.txt : ''}` : `<br>${n}/${max} tents fit here`;
        return item(`${T.name} <em>${n}${T.covers ? '' : '/' + max}</em>`, `${money(T.cost)} each · ${T.desc}${cov}`, `<div class="btns col">${n >= max ? '<span class="ok">Enough ✓</span>' : btn(`data-tool="${id}"`, '+1', G.funds(s) >= T.cost)}${fill ? fill.btn : ''}${sellB}</div>`);
      };
      const supply = (id) => {
        const I = G.INGREDIENTS[id], p = s.prices[id];
        const have = I.unit ? `a ${I.unit} · have ${s.ing[id] || 0}` : id in G.FILLERS ? `have ${G.grams(s.ing[id] || 0)} · ${G.FILLERS[id].note}` : id === 'baggie' ? `have ${s.ing.baggie || 0} · every order needs at least one, big ones more` : id === 'soil' ? `${s.ing.soil} bag${s.ing.soil === 1 ? '' : 's'} · fills 2 pots` : `have ${s.ing[id]}`;
        return item(I.name, `${money(p)}${id in G.FILLERS ? ' a gram' : ''} · ${have}`, id in G.FILLERS ? qtyRow(`buy:${id}`, id === 'coat' ? 1 : 25, 1, 999, 1) : id === 'baggie' ? qtyRow('buy:baggie', 100, 1, 999, 1) : qtyRow(`buy:${id}`, 1, 1, 99, 1));
      };
      const plain = (id) => {
        if (id === 'pot') {
          const full = s.pots.length >= G.maxPots(s);
          const potSell = G.canSellPot(s) ? btn('data-sellgear="pot"', sellSel === 'pot' ? 'Sure?' : `Sell ${bmoney(G.GROW.potCost / 2)}`, true, sellSel === 'pot' ? 'danger sm' : 'ghost sm') : '';
          return item(`Pot <em>${s.pots.length}/${G.maxPots(s)}</em>`, `${money(G.GROW.potCost)} · 5-gallon fabric pot`, `<div class="btns col">${full ? '<span class="ok">Full</span>' : btn('data-pot="1"', '+1', G.funds(s) >= G.GROW.potCost)}${potSell}</div>`);
        }
        if (id === 'seedsnote') return item('Seeds', "Illegal, so not sold here: your plug has them", btn('data-goto="msgs:@plug"', 'Text plug', true, 'ghost'));
        if (id === 'fillnote') return item(`${G.SEEDS.booster.name} & ${G.SEEDS.pbase.name}`, `Stronger fillers aren't sold here: your plug gets them (REP ${G.SEEDS.booster.rep} and ${G.SEEDS.pbase.rep})`, btn('data-goto="msgs:@plug"', 'Text plug', true, 'ghost'));
        if (id === 'chemnote') return item('Precursors', 'Controlled: no store sells them. Your chem contact ships them.', s.chem ? btn('data-goto="msgs:@chem"', 'Text', true, 'ghost') : `<span class="dim">REP ${G.CHEM.rep} + lab space</span>`);
        if (id in G.INGREDIENTS) return supply(id);
        return tool(id);
      };
      const row = (id) => withGear({ seedsnote: 'seeds', fillnote: 'booster', chemnote: 'prex' }[id] || id, plain(id));
      const later = [];
      groups.flatMap((g) => SHOP[g]).forEach(([name, ids], n) => {
        const fit = ids.filter((id) => !(id in G.TOOLS) || G.toolFits(s, id));
        later.push(...ids.filter((id) => !fit.includes(id)));
        const gear = fit.filter((id) => id in G.TOOLS), owned = gear.filter((id) => +s.tools[id] > 0 || inTown(id)).length;
        if (fit.length) h += fold(`shop:${name}`, name, '<div class="list">' + fit.map(row).join('') + '</div>', n === 0, `<span>${gear.length ? `${owned}/${gear.length} owned` : cnt(fit.length, 'item')}</span>`);
      });
      if (later.length) h += fold('shop:later', 'Needs a bigger place', '<div class="list">' + later.map(row).join('') + '</div>', false, `<span>${later.length}</span>`);
      return h;
  }
  // Run planner: pick who you drop off to before you go. Anyone with a red flag or a rumor starts unticked.
  let plan = null;
  const flagged = (c) => (c.flags && c.flags.length) || c.rumor;
  function openPlan(d, k, who) {
    const ks = G.runCands(s, d), first = k == null ? '' : (s.clients[k] || {}).name || '';
    const fr = G.freeRunners(s); // busy yourself? a free runner goes by default
    const c0 = s.clients[k], decoy = who && who !== 'me' && c0 && flagged(c0); // sending a runner to someone you suspect: just them, nobody else's order at risk
    plan = { d, first, who: who || (s.task && fr.length ? fr[0].name : 'me'), sel: decoy ? [first] : ks.map((i) => s.clients[i]).filter((c) => !flagged(c)).map((c) => c.name).slice(0, G.RUN.max) };
  }
  function planView() {
    const ks = G.runCands(s, plan.d), firstK = s.clients.findIndex((c) => c.name === plan.first);
    plan.sel = plan.sel.filter((n) => ks.some((k) => s.clients[k].name === n)); // gone or taken by a runner: drop it
    const go = G.runStops(s, plan.d, firstK >= 0 && plan.sel.includes(plan.first) ? firstK : undefined, false, plan.sel), fits = new Set(go.map((k) => s.clients[k].name));
    const total = go.reduce((a, k) => { const c = s.clients[k], r = G.itemOf(c); return a + G.clientPrice(s, c, Math.min(c.qty, G.haveFor(s, c))); }, 0);
    const runners = s.workers.filter((w) => w.role === 'runner');
    if (plan.who !== 'me' && !runners.some((w) => w.name === plan.who)) plan.who = 'me'; // let go or arrested
    const me = plan.who === 'me', rw = me ? null : runners.find((w) => w.name === plan.who);
    let h = `<div class="chathead"><button class="back" data-plan="close">‹</button><div class="main"><b>Plan a run</b><span class="sub">${G.districtName(s, plan.d)} · tick who ${me ? "you'll" : `${plan.who} will`} drop off to</span></div></div>`;
    if (runners.length) h += `<div class="pad whogoes"><span class="sub">Who goes</span><span class="chips">${[['me', 'You', !s.task], ...runners.map((w) => [w.name, w.name.split(' ')[0], !w.task])].map(([v, l, free]) => `<button class="chip ${plan.who === v ? 'on' : ''}" data-who="${v}">${l}${free ? '' : ' · out'}</button>`).join('')}</span></div>`;
    h += '<div class="list planlist">';
    if (!ks.length) h += empty('Nobody is waiting here anymore.');
    for (const k of ks) {
      const c = s.clients[k], on = plan.sel.includes(c.name), r = G.itemOf(c), short = on && !fits.has(c.name);
      const flags = [...(c.flags || []).map((f) => `${ico.flag} ${f}`), c.rumor ? `${ico.flag} Street says ${G.pro(c).he} talks to cops` : ''].filter(Boolean);
      h += `<div class="item pick ${on ? 'on' : ''} ${flagged(c) ? 'risky' : ''}" data-rsel="${c.name}"><span class="tick">${on ? '✓' : ''}</span>${avatar(c)}<div class="main"><b class="nm"><span>${title(c)}</span> <i class="tt ${c.bought || c.met ? 't-' + (c.tier || 'user') : ''}">${c.bought || c.met ? G.CLIENTS.tiers[c.tier || 'user'].name.replace(' user', '') : 'New'}</i></b>
        <span class="sub">${G.amount(r, c.qty)}${r !== 'weed' && G.kinds(s, r).length > 1 && G.kindFor(s, c) ? ` (${G.kindName(s, G.kindFor(s, c))})` : ''} · ~${money(G.clientPrice(s, c, c.qty))} · <span data-live="client:${k}"></span> left${c.bought ? ` · ${c.bought} buy${c.bought === 1 ? '' : 's'}` : ''}</span>${flags.length ? `<span class="sub flagline">${flags.join(' · ')}</span>` : ''}${short ? '<span class="sub warn">Not enough stock or baggies (or over 5 stops): skipped</span>' : ''}</div></div>`;
    }
    h += '</div>';
    const why = me ? G.runBlock(s, plan.d) : G.sendBlock(s, plan.who, plan.d), whoK = me ? 'me' : plan.who;
    const goTxt = go.length ? `${me ? 'Go' : `Send ${plan.who.split(' ')[0]}`} · ${go.length} stop${go.length > 1 ? 's' : ''}<small>~${money(total)}${me ? '' : ` (keeps ${Math.round(G.runnerCut(s, rw) * 100)}%)`} · ${emo(G.ride(s, me ? undefined : plan.who).icon)} ${Math.round(G.runMs(s, plan.d, go.length, whoK) / 60000)} min</small>` : why === 'Need baggies' ? why : 'Pick at least one';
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
      h += '<div class="list">';
      if (sub.msgs === 'chats') {
        h += `<div class="pad selling"><span class="sub">${sellingLine()} · <a data-goto="stash">change</a></span><span class="chips"><button class="chip ${s.closed ? 'on' : ''}" data-closed="1">${s.closed ? ico.lock + ' No new clients' : ico.on + ' New clients'}</button>${waiting ? '<button class="chip" data-readall="1">✓ Read all</button>' : ''}</span></div></div><div class="list">`;
        const last = (c) => (c.msgs && c.msgs.length ? c.msgs[c.msgs.length - 1] : null);
        { const P = s.plug, m = last(P), o = P.orders.length;
          h += `<div class="chat pinned ${P.unread ? 'unread' : ''}" data-chat="${PLUG_CHAT}">${plugAvatar()}<div class="main"><b>${P.name} <em>Plug</em></b><span class="sub">${m ? (m.me ? 'You: ' : '') + m.text : ''}</span></div>${o ? `<span class="due">${ico.box} <span data-live="plug:0"></span></span>` : `<span class="time">${m ? ago(m.t) : ''}</span>`}</div>`; }
        if (s.chem) { const C = s.chem, m = last(C), o = C.orders.length;
          h += `<div class="chat pinned ${C.unread ? 'unread' : ''}" data-chat="${CHEM_CHAT}">${chemAvatar()}<div class="main"><b>${C.name} <em>Chem</em></b><span class="sub">${m ? (m.me ? 'You: ' : '') + m.text : ''}</span></div>${o ? `<span class="due">${ico.box} ${o}</span>` : ''}</div>`; }
        if (!s.clients.length) h += empty('No one else yet. Word gets around: people will find your number.');
        const grp = (c) => (carrier(c) ? 1 : c.want > 0 ? 0 : 2); // waiting on you, on the way, earlier
        const rows = s.clients.map((c, k) => [c, k]).sort((a, b) => grp(a[0]) - grp(b[0]) || (a[0].want > 0 ? a[0].want - b[0].want : ((last(b[0]) || {}).t || 0) - ((last(a[0]) || {}).t || 0)));
        let sec = '';
        for (const [c, k] of rows) {
          const m = last(c), cr = carrier(c), now = ['Waiting on you', 'On the way', 'Earlier'][grp(c)];
          if (now !== sec) { sec = now; h += `<div class="sec">${now}</div>`;
            if (now === 'Waiting on you') { const fr = G.freeRunners(s), runs = Object.keys(G.DISTRICTS).filter((d) => G.runStops(s, d).length > 1 && (!G.runBlock(s, d) || (fr.length && !G.sendBlock(s, fr[0].name, d))));
              if (runs.length) h += `<div class="pad runs">${runs.map((d) => { const n = G.runStops(s, d).length; return btn(`data-run="${d}"`, `${emo(G.ride(s).icon)} Run · ${G.districtName(s, d)}<small>${n} stops · ${Math.round(G.runMs(s, d, n) / 60000)} min</small>`, true, 'sm'); }).join('')}</div>`; } }
          const right = cr ? `<span class="crew">${cr.icon} <span data-live="${cr.live}"></span></span>` : c.want > 0 ? `<span class="due"><span data-live="cwait:${k}"></span></span>` : `<span class="time">${m ? ago(m.t) : ''}</span>`;
          h += `<div class="chat swipe ${G.unread(c) ? 'unread' : ''}" data-chat="${c.name}" data-k="${k}">${avatar(c)}<div class="main"><b class="nm"><span>${title(c)}</span> <i class="tt ${c.bought || c.met ? 't-' + (c.tier || 'user') : ''}">${c.bought || c.met ? G.CLIENTS.tiers[c.tier || 'user'].name.replace(' user', '') : 'New'}</i></b><span class="sub">${cr ? `${cr.by ? `${cr.by} is` : "You're"} bringing ${c.met || c.saved ? G.pro(c).his : 'their'} ${G.amount(G.itemOf(c), c.qty)}` : m ? (m.me ? 'You: ' : '') + m.text : ''}</span></div>${right}</div>`;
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
        if (s.clients.length) h += `<p class="empty">Save a number once you've dealt with them and trust they're legit. Only saved contacts with ${G.CREW.trustBuys}+ buys (★) can be hired.<br>New people find you by word of mouth: about every ${G.dur(G.walkInMs(s)).replace(/ \d+s$/, '')} right now, sooner the more you sell and the higher your REP, and happy clients send friends. How many you can hold depends on your market (top of Contacts).<br>${ico.flag} Some numbers are undercover cops: watch for red flags and block them.</p>`;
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
  const placeOf = (id) => { const n = G.placeName(G.allPlaces(s).find((P) => P.placeId === id) || s); return n[0].toLowerCase() + n.slice(1); };
  const growWork = (P) => { const w = placeWork(P); return workText({ ready: w.ready, dry: w.dry, dead: w.dead, trim: w.trim }); }; // only what a grower does
  // With more than one place in town: what each one still needs and who's on it. Places in another city need their own grower.
  function coverHtml(on) {
    const P = G.allPlaces(s), town = P.filter((p) => inCity(p) && (p.pots.length || p.drying.length)).sort((a, b) => a.placeId - b.placeId);
    const far = [...new Set(P.filter((p) => !inCity(p) && growWork(p) && !G.crewIn(s, p.city).some((w) => w.role === 'grower' && w.shift > 0)).map((p) => p.city || 'columbus'))];
    if (town.length < 2 && !far.length) return '';
    return `<div class="chead"><span>Places they cover</span></div>` + town.map((p) => { const at = on.filter(([w]) => (w.at || s.placeId) === p.placeId), here = at.filter(([w]) => !(w.task && w.task.kind === 'drive')).length, way = at.length - here, todo = growWork(p), nm = G.placeName(p);
      return `<div class="cover"><span>${nm}<small>${[here ? `${here} there` : '', way ? `${way} on the way` : ''].filter(Boolean).join(' · ') || 'nobody there'}</small></span><b class="${todo ? 'warnt' : 'ok'}">${todo || 'Looked after'}</b></div>`; }).join('')
      + far.map((c) => `<div class="cover"><span>${G.CITIES[c].name.split(',')[0]}<small>growers stay in their city: book one there</small></span><b class="warnt">Needs a grower</b></div>`).join('');
  }
  function crewDoing(w, k) {
    const cl = w.task && s.clients.find((c) => c.name === w.task.client);
    if (w.task) return `${w.task.kind === 'deliver' ? 'Delivering to ' + (cl ? G.who(cl) : w.task.client) + (G.stopsOf(w.task).length > 1 ? ` +${G.stopsOf(w.task).length - 1} more` : '') : w.task.kind === 'drive' ? 'Heading to the ' + placeOf(w.at) : G.ACTIONS[w.task.kind].name} · <span data-live="wtask:${k}"></span>`;
    if (w.role === 'runner') return s.low ? 'Lying low with you' : `${w.runs || 0} ${w.runs === 1 ? 'delivery' : 'deliveries'} · earned ${money(w.earned || 0)}`;
    return w.shift > 0 ? (G.growerNeeds(s) ? `<span class="warnt">Waiting: needs ${G.growerNeeds(s)}</span>` : w.shift <= G.ACTIONS.drive.ms && G.allPlaces(s).some((P) => inCity(P) && P.placeId !== w.at && growWork(P)) ? '<span class="warnt">Not enough shift left to get to the next place</span>' : 'All caught up') : `${money(G.CREW.roles.grower.wagePerHour)}/h, not booked`;
  }
  const crewAv = (w) => avatar({ name: w.name, sex: w.sex, saved: true, met: true, tier: 'regular' });
  // Arrested runners: what bail costs, how long until they take a plea, bail them out or leave them.
  function jailRow(J, i) {
    const why = G.bailBlock(s, J.name), sure = fireSel === J.name;
    return `<div class="crow jailed">${crewAv(J)}<span class="cmain"><b>${J.name}</b><span class="sub">${J.arrests > 1 ? `arrested ${J.arrests} times · ` : ''}<span data-live="jail:${i}"></span> left</span></span><span class="jbtns">${btn(`data-bail="${J.name}"`, why || `Bail ${money(J.bail)}`, !why, 'sm')}${btn(`data-leavejail="${J.name}"`, sure ? 'Sure?' : 'Leave', true, sure ? 'danger sm' : 'ghost sm')}</span></div>`;
  }
  function crewRow(w, k) {
    const runner = w.role === 'runner', open = crewOpen === w.name, R = G.CREW.roles;
    const pill = w.role === 'runner' ? (w.task ? '<span class="cst go">Out</span>' : '<span class="cst">Free</span>') : w.shift > 0 ? `<span class="cst go"><span data-live="shift:${k}"></span></span>` : '<span class="cst off">Off</span>';
    const av = crewAv(w);
    let h = `<button class="crow${open ? ' on' : ''}" data-crewopen="${w.name}" aria-expanded="${open}">${av}<span class="cmain"><b>${w.name}</b><span class="sub">${crewDoing(w, k)}</span></span>${pill}<i class="chev">${open ? '⌄' : '›'}</i></button>`;
    if (!open) return h;
    const st = runner ? [[w.runs || 0, 'deliveries'], [money(w.earned || 0), 'earned'], ...(w.arrests ? [[w.arrests, w.arrests === 1 ? 'arrest' : 'arrests']] : []), [`${Math.round(G.runnerCut(s, w) * 100)}%`, 'cut']]
      : [[money(R.grower.wagePerHour), 'per hour'], [w.shift > 0 ? `<span data-live="shift:${k}"></span>` : 'Off', 'shift left'], [w.task ? 'Working' : 'Idle', 'status']];
    const no = String(1000 + ((w.name.length * 7919 + k * 131) % 9000));
    const ctl = `${runner ? '' : qtyRow(`shift:${k}:${w.name}`, 4, 1, G.CREW.maxShiftH, 1)}${btn(`data-fire="${k}"`, fireSel === w.name ? 'Sure? Let go' : 'Let go', true, fireSel === w.name ? 'danger sm' : 'ghost sm')}`;
    return h + `<div class="idcard r-${w.role}"><div class="idstrip"><span>CREW ID</span><span>${R[w.role].name.toUpperCase()} · #${no}</span></div><div class="idstats">${st.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div><div class="idctl">${ctl}</div></div>`;
  }
  function crewView() {
    const R = G.CREW.roles, pc = Math.round(R.runner.cut * 100), W = s.workers.map((w, k) => [w, k]);
    const away = G.crewCities(s).slice(1).filter(([, C]) => (C.workers || []).length + (C.jail || []).length), here = G.city(s).name.split(',')[0];
    if (!W.length && !s.jail.length && !away.length) return hero(ico.crew, 'No crew yet', `Saved contacts you trust (★, ${G.CREW.trustBuys}+ buys) can be hired from their chat. <b>Grower</b>: ${money(R.grower.wagePerHour)}/h for grow chores. <b>Runner</b>: delivers when you send them, for ${pc}% of each sale.`, btn('data-goto="msgs:contacts"', 'Contacts'));
    const gr = W.filter(([w]) => w.role !== 'runner'), rn = W.filter(([w]) => w.role === 'runner'), on = gr.filter(([w]) => w.shift > 0), off = gr.filter(([w]) => !(w.shift > 0)), out = rn.filter(([w]) => w.task), free = rn.filter(([w]) => !w.task);
    const group = (name, list) => (list.length ? `<div class="chead"><span>${name}</span><span>${list.length}</span></div>${list.map(([w, k]) => crewRow(w, k)).join('')}` : '');
    const canHire = s.clients.filter((c, k) => c.saved && G.canHire(s, k)).length, room = G.CREW.max - W.length - s.jail.length;
    const hire = (what) => `<div class="chire"><span>${room <= 0 ? `Crew is full (${G.CREW.max})` : canHire ? `${canHire} trusted contact${canHire === 1 ? '' : 's'} you could hire` : `Hire contacts with ${G.CREW.trustBuys}+ buys (★)`}</span>${room > 0 ? btn('data-goto="msgs:contacts"', `Find a ${what}`, true, 'ghost sm') : ''}</div>`;
    // Growers: on shift by place, then off shift (book them all at once).
    const places = [...new Set(on.map(([w]) => w.at || s.placeId))], pname = (id) => G.placeName(G.allPlaces(s).find((P) => P.placeId === id) || s);
    let g = places.map((id) => group(`On shift · ${pname(id)}`, on.filter(([w]) => (w.at || s.placeId) === id))).join('') + group('Off shift', off);
    if (gr.length) g += coverHtml(on);
    if (off.length > 1) g += `<div class="cbook"><span>Book all ${off.length} here<small>paid up front, they start at ${G.placeName(s)}</small></span>${qtyRow('shiftall', 4, 1, G.CREW.maxShiftH, 1)}</div>`;
    let h = `<div class="ctop"><div><b>${on.length}<small>/${gr.length}</small></b><span>growers on shift</span></div><div><b>${out.length}<small>/${rn.length}</small></b><span>runners out</span></div><div><b>${W.length + s.jail.length}<small>/${G.CREW.max}</small></b><span>${here} crew</span></div></div>`;
    h += fold('crew:grow', 'Growers', `<div class="list cdept d-grower">${g || empty('Nobody yet. Growers fill, plant, water, harvest and trim on their own during a paid shift.')}${hire('grower')}</div>`, true, `<span>${gr.length ? `${on.length} on shift · ${off.length} off` : 'none'}</span>`);
    h += fold('crew:run', 'Runners', `<div class="list cdept d-runner">${s.jail.length ? `<div class="chead cjail"><span>In jail</span><span>${s.jail.length}</span></div>${s.jail.map(jailRow).join('')}` : ''}${group('Out on a run', out) + group(s.low ? 'Lying low' : 'Free to send', free) || (s.jail.length ? '' : empty(`Nobody yet. Runners sell for you: they deliver when you send them, for ${pc}% of each sale.`))}${hire('runner')}</div>`, true, `<span>${[s.jail.length ? `${s.jail.length} in jail` : '', rn.length ? `${out.length} out · ${free.length} free` : ''].filter(Boolean).join(' · ') || 'none'}</span>`);
    if (away.length) { // who's back in your other cities: what they're doing, and bail if they need it
      let ji = s.jail.length, b = '';
      away.forEach(([id, C]) => {
        b += `<div class="chead"><span>${G.CITIES[id].name}</span><span>${C.workers.length + C.jail.length}</span></div>` + C.jail.map((J) => jailRow(J, ji++)).join('')
          + C.workers.map((w, k) => `<div class="crow">${crewAv(w)}<span class="cmain"><b>${w.name}</b><span class="sub">${R[w.role].name}${w.task && w.task.kind === 'deliver' ? ' · finishing a delivery' : w.shift > 0 ? ` · works at ${pname(w.at)}` : ''}</span></span>${w.role === 'runner' && w.task ? `<span class="cst go"><span data-live="cwtask:${id}.${k}"></span></span>` : w.shift > 0 ? `<span class="cst go"><span data-live="cwshift:${id}.${k}"></span></span>` : '<span class="cst off">Off</span>'}</div>`).join('');
      });
      const n = away.reduce((a, [, C]) => a + C.workers.length, 0), j = G.allJail(s).length - s.jail.length;
      h += fold('crew:away', 'Other cities', `<div class="list cdept d-away">${b}</div>`, !W.length || j > 0, `<span>${[j ? `${j} in jail` : '', n ? `${n} crew` : ''].filter(Boolean).join(' · ')}</span>`);
    }
    h += fold('crew:how', 'How crew works', `<div class="list"><p class="empty crewnote">Crew stay in the city where you hired them, up to ${G.CREW.max} per city. When you fly out, booked growers finish their shift and runners finish their run; you can book and send them again when you're back.<br>Growers: type hours and book, paid up front. They start at the place you're in and go to your other places in this city too (about 10 minutes away): thirsty plants and harvests there come before small jobs where they are. With two or more growers, they split up. They bring the watering can and scissors along, and finish the job in hand when the shift ends.<br>Runners only go when you send them: Send in a client's chat, or pick who goes on a run. They keep ${pc}% of each sale; you get the rest. They stop while you lie low.<br>If a client turns out to be a cop, the runner goes to jail instead of you paying a fine. You lose the product, and have 7 days to bail them out before they take a plea and leave for good.</p></div>`, false);
    return h;
  }
  // Upgrades: one card each with level pips (filled = owned, hollow = this place allows, dim = needs a bigger place)
  // and what the next level changes, now → next.
  views.upgrades = function () {
    let h = '';
    for (const id in G.UPGRADES) {
      const u = G.UPGRADES[id], l = s.up[id] || 0, cap = G.upgradeCap(s, id), c = u.cost(l);
      const pips = Array.from({ length: u.max }, (_, k) => `<i class="${k < l ? 'on' : k < cap ? '' : 'lock'}"></i>`).join('');
      let now = '', next = '';
      if (id === 'stash') { const per = G.stashCap(s) / (1 + l); now = `${Math.round(G.stashCap(s) * 10) / 10} L`; next = `${Math.round(per * (2 + l) * 10) / 10} L`; }
      else if (id === 'drip') { const w = G.GROW.waterMs / G.HOUR; now = `${Math.round(w * Math.pow(1.5, l))} h`; next = `${Math.round(w * Math.pow(1.5, l + 1))} h`; }
      const what = { stash: 'Hidden space', drip: 'Water lasts' }[id] || '';
      const right = l >= u.max ? '<span class="maxed">Max</span>' : l >= cap ? '<span class="dim sm">Needs a bigger place</span>' : btn(`data-up="${id}"`, `Upgrade · ${money(c)}`, G.funds(s) >= c, 'sm');
      h += `<div class="upcard"><div class="uphead"><span class="upic">${gearArt(id)}</span><div class="main"><b>${u.name}</b><span class="sub">${u.desc}</span></div></div>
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
      <div class="pad"><span class="sub">Each tier cools heat 2/h faster and lowers a big name's heat floor by 5. Billed every 30 days with your other bills; first month paid when you hire. Can't pay and they drop you.</span><div class="qtyrow offer"><select data-q="lawyer">${opts}</select>${btn('data-lawyer="1"', why && !/^Need/.test(why) ? why : t ? `${go} ${money(L[t].month)}` : go, !why, t ? '' : 'ghost')}</div></div></div>`;
    return fold('home:lawyer', 'Lawyer', b, true, `<span>${cur ? `${L[cur].name} · ${money(L[cur].month)}/mo` : 'None'}</span>`);
  }

  // Menu sections.
  // "Selling: Weed, Xanax", or a count once the list would wrap.
  function sellingLine() {
    const on = ['weed', ...Object.keys(G.PLUG)].filter((r) => G.selling(s, r)).map((r) => (r === 'weed' ? 'Weed' : G.PLUG[r].name));
    return !on.length ? 'Selling nothing' : on.length > 3 ? `${on.length} on sale` : 'Selling: ' + on.join(', ');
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
        `<b>More than one place</b>: tap its name at the top of Grow, Stash or Upgrades to switch. A dot means another place needs you. Product and cash are shared within a city; pots, gear and the secret stash stay put.`,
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
        `<b>Clients</b> text between 10 am and midnight and wait a few hours to a day. They only ask for what you're selling (switch it in Stash). A text that comes in while the game is closed only starts counting once you open it. Ignore them 3 times and they leave.`,
        `<b>Buyers</b>: light users, heavy users, dealers (REP 40) and wholesale (REP 70). Bigger orders pay less per gram. Keep them happy (full orders, decent quality) and light users, heavy users and dealers order a bit more every few buys, up to double their tier's biggest order. ★ marks the ones you trust.`,
        `<b>How many</b> you can keep depends on your market (Messages › Contacts): each neighborhood has so many buyers and rival dealers want them too. Answer fast to grow your share.`,
        `<b>Delivering</b> takes 40–80 min on foot there and back; a vehicle is faster but costs gas and monthly bills. <b>Runs</b> cover several people in one neighborhood (up to 5 stops).`,
        `<b>Runners</b> deliver when you send them (Send in a chat, or pick who goes on a run) for ${Math.round(G.CREW.roles.runner.cut * 100)}% of each sale. Swamped? Tap ${ico.on} New clients to pause new numbers.`,
        `<b>Market</b>: droughts push prices up, floods push them down, for 2–5 days (shown in Stash).`]),
      sec('help:ops', 'Your operation', [
        `<b>Places</b>: each one sets pot space, crew, what gear fits and lab space, and bills rent (or property tax if owned), power and water every 30 days.`,
        `<b>Unpaid bills</b> come out of new cash; 30 days late gets you evicted from a rental, or the power cut at a place you own.`,
        `<b>Cities</b>: more open with REP. Cash, product and supplies stay in the city you leave them in; the Bank and the Flight bag move them. Crew stay in their city too (up to ${G.CREW.max} in each) and finish their shifts and runs without you. REP comes with you.`,
        `<b>Crew</b>: saved contacts with ${G.CREW.trustBuys}+ buys (★) can be hired. Growers do chores for $${G.CREW.roles.grower.wagePerHour}/h during a booked shift (urgent ones first, then they top up every pot); runners deliver for a cut when you send them.`,
        `<b>Broke?</b> Work a shift (Bank) or sell gear back for half.`]),
      sec('help:heat', 'Heat & cops', [
        `<b>Heat</b> comes only from busts, deaths, a big name (REP over 80), big cash deposits and Lab stages. More heat means more undercover cops among new clients.`,
        `<b>Undercover cops</b> pose as clients. You can't tell at first: ${ico.flag} red flags only show after you've dealt with someone, and honest people (nervous ones especially) can seem off too. One or two flags could be anyone; three is a cop. Street rumors are a coin flip. Referrals are safer.`,
        `<b>Busts</b>: selling to a cop costs that deal and a fine. If you sent a runner, they go to jail instead: bail them out in Crew within 7 days (half the deal, at least $500, more for repeat arrests) or they're gone.`,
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
    const top = (n) => (n >= 1e5 ? bmoney(n) : money(n)); // big balances don't fit with cents
    $('cash').textContent = top(s.cash);
    $('bank').textContent = top(s.bank || 0);
    $('heat').textContent = Math.round(s.heat);
    $('heat').className = s.heat >= 80 ? 'hot' : s.heat >= 50 ? 'warm' : '';
    $('rep').textContent = Math.round(s.rep);
    $('heatfill').style.width = s.heat + '%';
    // Only rebuild the view when it changed: replacing buttons mid-press drops clicks.
    const html = (tab === 'phone' ? '' : appTop()) + busy() + views[tab]();
    document.body.classList.toggle('onhome', tab === 'phone');
    if (arranging && tab !== 'phone') arrange(false);
    document.body.classList.toggle('inchat', tab === 'msgs' && (!!chatSel || !!plan));
    const f = document.activeElement, typing = f && f.dataset && f.dataset.q && f.tagName === 'INPUT' && $('view').contains(f);
    if (html !== lastHtml && !typing && !drag) { const mn = $('view').querySelector('.pmenu'), my = mn ? mn.scrollTop : 0; $('view').innerHTML = html; lastHtml = html; if (my) { const m2 = $('view').querySelector('.pmenu'); if (m2) m2.scrollTop = my; } } // a supplier's menu keeps its place
    trackNav();
    updateLive();
    awayView();
  }
  // "While you were away" card, shown once after time away until you close it.
  let awayShown = null;
  const roughly = (ms) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`; };
  // Away lines carry an emoji from game.js; show the matching tinted line icon instead.
  const AWAY_IC = { '💵': 'sale', '📱': 'client', '💬': 'client', '👋': 'client', '🤝': 'sale', '✂️': 'cut', '🌿': 'grow', '💧': 'drop', '🏠': 'base', '🧾': 'base', '📦': 'box', '🚨': 'heat', '👥': 'crew', '😴': 'moon' };
  const whyShort = (w) => (/^Finish/.test(w) ? 'Busy' : w); // what fits on a small button
  const awayIc = (e) => { const k = AWAY_IC[e]; return k ? `<span class="ic ti-${k}">${lineIco(k)}</span>` : `<span class="ic">${emo(e)}</span>`; };
  function awayView() {
    const A = s.away || null;
    if (A === awayShown) return;
    awayShown = A;
    const el = $('away');
    if (!A) { el.hidden = true; el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><b>While you were away</b><span class="sub">${roughly(A.gap)}${A.net == null ? '' : ` · cash ${A.net >= 0 ? '+' : ''}${money(A.net)}`}</span>
      <ul>${A.lines.length ? A.lines.map(([i, t]) => `<li>${awayIc(i)}<span>${t}</span></li>`).join('') : `<li>${awayIc(ico.moon)}<span>Quiet. Nothing much happened.</span></li>`}</ul>${btn('data-away="1"', 'Got it')}</div>`;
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
      else if ((k === 'wpct' || k === 'hpct') && p) { const v = k === 'wpct' ? p.water : p.health, txt = `${k === 'wpct' ? ico.drop : ico.heart} ${Math.round(v * 100)}%`; if (el.dataset.v !== txt) { el.dataset.v = txt; el.innerHTML = txt; } el.classList.toggle('low', v < (k === 'wpct' ? 0.25 : 0.6)); }
      else if (k === 'taskbar' && s.task) el.style.width = pct(1 - s.task.remaining / s.task.total);
      else if (k === 'wtask' && s.workers[+i] && s.workers[+i].task) el.textContent = secs(s.workers[+i].task.remaining);
      else if (k === 'client' && s.clients[+i]) el.textContent = secs(s.clients[+i].want);
      else if (k === 'cwait' && s.clients[+i]) { const w = s.clients[+i].want, v = w >= 3600000 ? secs(w).replace(/ \d+s$/, '') : secs(w); if (el.textContent !== v) el.textContent = v; } // seconds only in the last hour
      else if (k === 'dry' && s.drying[+i]) el.textContent = secs(s.drying[+i].remaining);
      else if (k === 'hhmm') { const v = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, ''); if (el.textContent !== v) el.textContent = v; }
      else if (k === 'lawyerdue') el.textContent = secs(s.lawyerDue || 0);
      else if (k === 'phonedue') el.textContent = secs(s.phone.due);
      else if (k === 'rentdue') el.textContent = secs(s.rent.due);
      else if (k === 'plugdebt' && s.plug.debt) el.textContent = secs(s.plug.debt.due);
      else if (k === 'plug' && s.plug.orders[+i]) el.textContent = secs(s.plug.orders[+i].eta);
      else if (k === 'jail') { const J = G.allJail(s)[+i]; if (J) el.textContent = secs(J.left); }
      else if (k === 'cwtask' || k === 'cwshift') { const [c, n] = i.split('.'), w = G.crewIn(s, c)[+n]; if (w && (k === 'cwshift' || w.task)) el.textContent = secs(k === 'cwshift' ? w.shift : w.task.remaining); }
      else if (k === 'shift' && s.workers[+i]) el.textContent = secs(s.workers[+i].shift);
      else if (k === 'evict') el.textContent = secs(G.EVICT_MS - s.rent.late);
      else if (p && k in p) el.style.width = pct(p[k]);
    });
  }

  // ---- Maps: a drawn map of the city you're in, with a pin for each place you can go ----
  // Shops sell instantly once you open them (no trip).
  const SPOTS = {
    places:  { icon: ico.pin, short: 'Home', desc: () => `${G.allPlaces(s).filter((P) => (P.city || 'columbus') === s.cityId).length} of your places here · bills, base, go between them` },
    garden:  { icon: ico.sprout, short: 'Hydro', name: 'Green Thumb Hydro', desc: () => 'Pots, soil, lights, climate, drying, odor control' },
    med:     { icon: ico.pill, short: 'Medical', name: 'Westside Medical Supply', desc: () => 'Pill press, stamps, dyes, test kits, fillers' },
    corner:  { icon: ico.store, short: 'Corner', name: 'Corner Mart', desc: () => 'Baggies and scales' },
    lab:     { icon: ico.lab, short: 'Lab', name: 'Apex Scientific Supply', desc: () => 'Lab gear, solvents, catalysts, blotter, capsules' },
    pawn:    { icon: ico.money, short: 'Pawn', name: 'Cash & Pawn', desc: () => 'Used laptops' },
    cars:    { icon: ico.car, short: 'Dealer', name: 'Auto Sales', desc: () => 'Bikes, scooters, motorcycles and cars' },
    airport: { icon: ico.plane, short: 'Airport', name: 'Airport', desc: () => 'Flights to other cities, your flight bag' },
  };
  const cityShort = () => G.city(s).name.split(',')[0];
  const spotName = (id) => (id === 'places' ? 'Your places' : id === 'cars' ? `${cityShort()} Auto Sales` : id === 'airport' ? `${cityShort()} Airport` : SPOTS[id].name);
  const spotBadge = (id) => (id === 'places' && (s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0)) ? '!' : '');
  // The city from above, drawn once per layout (G.cityMap): pavement, streets with lane lines, water with bridges or
  // piers, and every block's own buildings, seen slightly from the south so walls and lit windows show.
  const RIVERS = { columbus: 'Scioto River', atlanta: 'Chattahoochee', chicago: 'Chicago River', miami: 'Miami River', la: 'LA River', nyc: 'East River' };
  const STREETS = { columbus: ['Broad St', 'High St'], atlanta: ['Peachtree St', 'Ponce de Leon'], chicago: ['Madison St', 'State St'], miami: ['Flagler St', 'Biscayne Blvd'], la: ['Sunset Blvd', 'Broadway'], nyc: ['Canal St', 'Broadway'] };
  const MAPC = {};
  function mapLay(M) { // where each block sits: street widths vary, wide avenues between neighborhoods, water in its gap
    const R = G.seeded('lay' + M.seed), pad = 5, name = 13, st = () => 7 + Math.floor(R() * 3), n = M.vert ? M.cols : M.rows, cut = [2, n - 2], water = M.river ? (M.flip ? cut[1] : cut[0]) : M.flip ? n : 0, WW = M.river ? 27 : 25;
    const gaps = (len, band) => { const g = []; for (let i = 0; i <= len; i++) g.push(i === 0 || i === len ? pad : st()); if (band) { for (const c of cut) g[c] = 13; g[water] += WW; } else g[0] += name; return g; }; // the neighborhood names run along the other side
    const gx = gaps(M.cols, M.vert), gy = gaps(M.rows, !M.vert), W = 400, free = W - gx.reduce((a, b) => a + b, 0), wob = [...Array(M.cols)].map(() => 0.92 + R() * 0.16), sum = wob.reduce((a, b) => a + b, 0);
    const X = [], Y = []; let p = 0; for (let i = 0; i < M.cols; i++) { p += gx[i]; const w = free * wob[i] / sum; X.push([p, w]); p += w; } p = 0; for (let j = 0; j < M.rows; j++) { p += gy[j]; const h = 50 + R() * 6; Y.push([p, h]); p += h; }
    const H = p + gy[M.rows], at = M.vert ? X : Y, wg = (M.vert ? gx : gy)[water], w0 = water === 0 ? 0 : at[water - 1][0] + at[water - 1][1] + (water === n ? 1 : 4), w1 = water === n ? (M.vert ? W : H) : at[water][0] - (water === 0 ? 1 : 4);
    return { W, H, X, Y, gx, gy, cut, water, wg, w0, w1, n };
  }
  const cellBox = (L, c) => { const [x, w] = L.X[c.x], [y, h] = L.Y[c.y], e = c.w > 1 ? L.X[c.x + 1][0] + L.X[c.x + 1][1] - x : w; return [x, y, e, h]; };
  const SHOPC = { garden: '#2fbf71', med: '#4aa3ff', corner: '#ffb84d', lab: '#b39ddb', pawn: '#d4af37', cars: '#ff6b6b', airport: '#6fc3ff' };
  function drawCity(M) {
    const L = mapLay(M), R = G.seeded('art' + M.seed), f = (n) => Math.round(n * 10) / 10, rc = (x, y, w, h, c, r = 0, st = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${r ? ` rx="${r}"` : ''} class="${c}"${st}/>`;
    // One building: shadow, front wall with windows, roof (z = how tall)
    const bl = (x, y, w, h, z, roof, o = {}) => {
      let g = rc(x + 2, y + 2, w + 1.5, h, 'sh', 1) + rc(x, y + h - z, w, z, 'wl', 0, o.c ? ` style="--c:${o.c}"` : '') + rc(x, y, w, h - z, roof, 0.6, o.c ? ` style="--c:${o.c}"` : '') + rc(x + 1, y + 1, w - 2, h - z - 2, 'par', 0.4);
      const n = Math.max(1, Math.floor((w - 2) / 3)), rows = Math.floor((z - 1) / 2.6); let lit = '', dark = '';
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const d = `M${f(x + 1.4 + i * ((w - 2.8) / n) + 0.3)} ${f(y + h - z + 1 + j * 2.6)}h1.5v1.4h-1.5z`; if (R() < 0.5) lit += d; else dark += d; }
      g += `<path d="${lit}" class="wn"/><path d="${dark}" class="wd"/>`;
      if (o.ac !== 0 && w > 9 && h - z > 8) for (let k = 0; k < (w > 18 ? 2 : 1); k++) g += rc(x + 2.5 + R() * (w - 8), y + 2 + R() * Math.max(0.1, h - z - 6), 3, 2.4, 'ac', 0.4);
      return g;
    };
    const house = (x, y, w, h, k) => rc(x + 1.4, y + 1.6, w, h, 'sh', 1) + rc(x, y, w, h / 2, 'hr' + k) + rc(x, y + h / 2, w, h / 2, 'hr' + k + ' lo') + `<path d="M${f(x)} ${f(y + h / 2)}h${f(w)}" class="rdg"/>` + rc(x + w * 0.65, y + 1, 1.5, 1.8, 'ch') + (R() < 0.6 ? rc(x + w * 0.3, y + h - 0.6, 1.8, 1.2, 'wn') : '');
    const tree = (x, y, r = 2) => `<circle cx="${f(x + 0.7)}" cy="${f(y + 0.9)}" r="${f(r)}" class="sh"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" class="tr"/><circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.55)}" class="tr hi"/>`;
    const car = (x, y, a = 0, k = Math.floor(R() * 5)) => `<g transform="translate(${f(x)} ${f(y)})${a ? ` rotate(${a})` : ''}"><rect x="-2.3" y="-1.2" width="4.6" height="2.4" rx=".8" class="car c${k}"/><rect x="-.6" y="-.9" width="1.8" height="1.8" rx=".4" class="cg"/></g>`;
    const park = (x, y, w, h) => { let l = ''; const n = Math.floor(w / 5); for (let i = 0; i <= n; i++) l += `M${f(x + i * (w / n))} ${f(y)}v6M${f(x + i * (w / n))} ${f(y + h)}v-6`; let c = ''; for (let i = 0; i < n; i++) { if (R() < 0.6) c += car(x + (i + 0.5) * (w / n), y + 3, 90); if (R() < 0.5) c += car(x + (i + 0.5) * (w / n), y + h - 3, 90); } return rc(x, y, w, h, 'asp', 1) + `<path d="${l}" class="ln"/>` + c; };
    const shop = (x, y, w, h, c) => { const bh = h * 0.6; let aw = ''; for (let i = 0; i < Math.floor(w * 0.8 / 4); i += 2) aw += `M${f(x + 3 + i * 4)} ${f(y + bh + 1)}h4v2.4h-4z`; return rc(x, y, w, h, 'asp', 1) + bl(x + 2, y + 2, w - 4, bh, 7, 'rs', { c }) + `<path d="${aw}" class="awn" style="--c:${c}"/>` + [0.2, 0.42, 0.8].map((u) => (R() < 0.75 ? car(x + w * u, y + h - 5, 90) : '')).join(''); };
    const ART = {
      homes: (x, y, w, h) => { let g = rc(x, y, w, h, 'gr', 2); const n = 3, cw = w / n; for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { g += house(x + i * cw + 2, y + (j ? h - 14 : 4), cw - 5, 10, Math.floor(R() * 4)); if (R() < 0.6) g += tree(x + i * cw + 3 + R() * (cw - 6), y + h / 2 + (R() - 0.5) * 6, 1.6 + R()); } return g; },
      flats: (x, y, w, h) => { const a = w * 0.42, l = R() < 0.5; return rc(x, y, w, h, 'pv', 2) + bl(x + 3, y + 3, a, h - 7, 12, 'rf1') + bl(x + w - a - 3, y + (l ? 3 : h * 0.35), a, l ? h - 7 : h * 0.65 - 4, 9, 'rf2') + tree(x + w / 2, y + h - 6) + tree(x + w / 2, y + 8, 1.7); },
      office: (x, y, w, h) => { const k = R(); return rc(x, y, w, h, 'pv', 2) + (k < 0.4 ? bl(x + 4, y + 3, w - 8, h - 6, 17, 'rf3') : k < 0.75 ? bl(x + 3, y + 3, w * 0.5, h - 6, 20, 'rf3') + bl(x + w * 0.5 + 5, y + 9, w * 0.5 - 8, h - 13, 11, 'rf1') : bl(x + 3, y + 4, w - 6, h * 0.46, 8, 'rf2') + bl(x + w * 0.22, y + h * 0.4, w * 0.56, h * 0.56, 15, 'rf3')); },
      lot: (x, y, w, h) => park(x + 1, y + 1, w - 2, h - 2),
      vacant: (x, y, w, h) => { let g = rc(x, y, w, h, 'dirt', 2) + `<rect x="${f(x + 2)}" y="${f(y + 2)}" width="${f(w - 4)}" height="${f(h - 4)}" class="fen"/>`; for (let i = 0; i < 7; i++) g += `<circle cx="${f(x + 5 + R() * (w - 10))}" cy="${f(y + 5 + R() * (h - 10))}" r="${f(0.6 + R())}" class="${R() < 0.5 ? 'tr' : 'rub'}"/>`; return g; },
      yard: (x, y, w, h) => { let g = rc(x, y, w, h, 'asp', 1); for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) if (R() < 0.8) { const a = x + 4 + i * ((w - 8) / 3), b = y + 4 + j * ((h - 8) / 4); g += rc(a + 1, b + 1, (w - 8) / 3 - 3, 6, 'sh') + rc(a, b, (w - 8) / 3 - 3, 6, 'ct' + Math.floor(R() * 4), 0.4) + `<path d="M${f(a + 2)} ${f(b)}v6M${f(a + 5)} ${f(b)}v6M${f(a + 8)} ${f(b)}v6" class="rib"/>`; } return g; },
      works: (x, y, w, h) => { let g = rc(x, y, w, h, 'dirt', 1) + bl(x + 3, y + 7, w - 14, h - 11, 9, 'rf0', { ac: 0 }); for (let i = 1; i < 5; i++) g += `<path d="M${f(x + 3 + i * (w - 14) / 5)} ${f(y + 7)}v${f(h - 20)}" class="rib"/>`; return g + `<circle cx="${f(x + w - 6)}" cy="${f(y + 12)}" r="3.4" class="ch"/><circle cx="${f(x + w - 6)}" cy="${f(y + 12)}" r="1.6" class="wd"/><circle cx="${f(x + w - 6)}" cy="${f(y + 24)}" r="4" class="ac"/>`; },
      park: (x, y, w, h) => { let g = rc(x, y, w, h, 'gr pk', 4) + `<path d="M${f(x)} ${f(y + h * 0.7)}Q${f(x + w * 0.4)} ${f(y + h * 0.3)} ${f(x + w)} ${f(y + h * 0.45)}M${f(x + w * 0.45)} ${f(y)}V${f(y + h)}" class="pth"/><ellipse cx="${f(x + w * 0.74)}" cy="${f(y + h * 0.72)}" rx="${f(w * 0.15)}" ry="${f(h * 0.13)}" class="pond"/>`; for (let i = 0; i < 12; i++) g += tree(x + 4 + R() * (w - 8), y + 4 + R() * (h - 8), 1.6 + R() * 1.5); return g; },
      church: (x, y, w, h) => rc(x, y, w, h, 'gr', 2) + rc(x + w * 0.32 + 2, y + 6 + 2, w * 0.36, h - 14, 'sh') + rc(x + w * 0.32, y + 6, w * 0.18, h - 14, 'hr1') + rc(x + w * 0.5, y + 6, w * 0.18, h - 14, 'hr1 lo') + rc(x + w * 0.18, y + h * 0.34, w * 0.64, 7, 'hr1') + `<path d="M${f(x + w / 2)} ${f(y + h - 7)}v-7M${f(x + w / 2 - 2.4)} ${f(y + h - 11.6)}h4.8" class="crs"/>` + tree(x + 6, y + h - 7) + tree(x + w - 6, y + 7),
      school: (x, y, w, h) => rc(x, y, w, h, 'gr', 2) + bl(x + 3, y + 3, w - 6, h * 0.42, 6, 'rf4') + rc(x + 4, y + h * 0.55, w * 0.42, h * 0.36, 'crt', 1) + `<path d="M${f(x + 4 + w * 0.21)} ${f(y + h * 0.55)}v${f(h * 0.36)}" class="ln"/>` + tree(x + w * 0.65, y + h * 0.7) + tree(x + w * 0.85, y + h * 0.8, 2.4),
      diner: (x, y, w, h) => shop(x, y, w, h, '#c98f6b'), shops: (x, y, w, h) => rc(x, y, w, h, 'asp', 1) + bl(x + 2, y + 2, w - 4, h * 0.4, 6, 'rf2') + park(x + 3, y + h * 0.5, w - 6, h * 0.46), gas: (x, y, w, h) => rc(x, y, w, h, 'asp', 1) + bl(x + 3, y + 3, w * 0.4, h * 0.36, 5, 'rf4', { ac: 0 }) + rc(x + w * 0.3 + 1.5, y + h * 0.52 + 1.5, w * 0.55, h * 0.3, 'sh') + rc(x + w * 0.3, y + h * 0.52, w * 0.55, h * 0.3, 'cnp', 1) + car(x + w * 0.2, y + h * 0.7, 90),
      police: (x, y, w, h) => rc(x, y, w, h, 'pv', 2) + bl(x + 3, y + 3, w - 6, h * 0.62, 9, 'rs', { c: '#3f7bff' }) + [0.18, 0.38, 0.62, 0.82].map((u) => car(x + w * u, y + h - 5, 90, 5)).join(''),
      bank: (x, y, w, h) => { let g = rc(x, y, w, h, 'pv', 2) + bl(x + 5, y + 4, w - 10, h - 12, 8, 'rs', { c: '#e2b84a', ac: 0 }); for (let i = 0; i < 6; i++) g += rc(x + 7 + i * ((w - 15) / 5), y + h - 16, 1.4, 8, 'col'); return g + rc(x + 4, y + h - 8, w - 8, 2, 'col') + tree(x + 4, y + h - 3, 1.6) + tree(x + w - 4, y + h - 3, 1.6); },
      gang: (x, y, w, h) => rc(x, y, w, h, 'dirt', 1) + bl(x + 4, y + 4, w - 18, h - 10, 9, 'rs', { c: '#b3303c', ac: 0 }) + `<path d="M${f(x + 7)} ${f(y + 8)}l5 4m0-4l-5 4M${f(x + 16)} ${f(y + h - 11)}q2-3 4 0t4 0" class="tag"/>` + rc(x + w - 11, y + 8, 7, 10, 'ct0', 0.5) + car(x + w - 8, y + h - 9, 90, 4),
      shack: (x, y, w, h) => rc(x, y, w, h, 'dirt', 2) + house(x + w * 0.28, y + h * 0.26, w * 0.42, h * 0.4, 0) + `<path d="M${f(x + w * 0.33)} ${f(y + h * 0.36)}h6v4h-6z" class="ptc"/>` + tree(x + 7, y + 8, 3) + tree(x + w - 7, y + h - 9, 2.6) + rc(x + 5, y + h - 12, 6, 4, 'rub', 1),
      b1: (x, y, w, h) => rc(x, y, w, h, 'pv', 2) + bl(x + 5, y + 3, w - 10, h - 8, 15, 'rf1') + tree(x + 4, y + h - 5, 1.8) + tree(x + w - 4, y + h - 5, 1.8),
      b2: (x, y, w, h) => rc(x, y, w, h, 'gr', 2) + house(x + w * 0.2, y + h * 0.18, w * 0.6, h * 0.46, 1 + Math.floor(R() * 3)) + rc(x + w * 0.62, y + h * 0.64, 8, h * 0.36, 'asp') + car(x + w * 0.62 + 4, y + h * 0.82, 90) + tree(x + 6, y + h - 8, 2.8) + tree(x + w - 6, y + 7, 2.4),
      b3: (x, y, w, h) => { let g = rc(x, y, w, h, 'asp', 1) + bl(x + 2, y + 3, w - 4, h * 0.72, 8, 'rf0', { ac: 0 }); for (let i = 1; i < 6; i++) g += `<path d="M${f(x + 2 + i * (w - 4) / 6)} ${f(y + 3)}v${f(h * 0.72 - 8)}" class="rib"/>`; for (let i = 0; i < 3; i++) g += rc(x + 7 + i * ((w - 14) / 3), y + h * 0.72 - 2.6, 7, 5, 'dr'); return g + rc(x + w * 0.5, y + h - 9, 12, 5, 'ct1', 0.6) + rc(x + w * 0.5 + 12.6, y + h - 8.6, 4, 4.2, 'ct3', 0.8); },
      b4: (x, y, w, h) => { let g = rc(x, y, w, h, 'gr', 3), r = ''; for (let i = 0; i < 7; i++) r += `M${f(x + 3)} ${f(y + 4 + i * 3.4)}h${f(w * 0.48)}`; return g + `<path d="${r}" class="crop"/>` + house(x + w * 0.6, y + 5, w * 0.3, h * 0.4, 1) + house(x + w * 0.62, y + h * 0.62, w * 0.24, h * 0.24, 2) + `<circle cx="${f(x + w * 0.5)}" cy="${f(y + h * 0.75)}" r="3.6" class="ac"/>` + tree(x + 7, y + h - 8, 3) + tree(x + 16, y + h - 6, 2.3); },
      airport: (x, y, w, h) => { const ry = y + h * 0.72, jet = (a, b, r, k = 1) => `<path class="jet" transform="translate(${f(a)} ${f(b)}) rotate(${r}) scale(${k})" d="M0-6l1.2 3.8 5.4 3.2v1.5l-5.4-1-.5 3.2 1.7 1.4v1h-4.8v-1l1.7-1.4-.5-3.2-5.4 1V1l5.4-3.2z"/>`; let d = ''; for (let i = 0; i < 9; i++) d += `M${f(x + 10 + i * (w - 20) / 9)} ${f(ry + 4)}h5`; return rc(x, y, w, h, 'gr', 2) + rc(x + 3, y + h * 0.48, w - 6, 5, 'asp') + rc(x + 3, ry, w - 6, 8, 'rwy', 1) + `<path d="${d}" class="ln"/>` + bl(x + w * 0.08, y + 3, w * 0.44, h * 0.36, 7, 'rs', { c: SHOPC.airport }) + rc(x + w * 0.56, y + 4, 4, h * 0.3, 'ch') + jet(x + w * 0.7, y + h * 0.24, 180) + jet(x + w * 0.86, y + h * 0.24, 180) + jet(x + w * 0.8, ry + 4, 90, 0.9); },
    };
    let g = rc(0, 0, L.W, L.H, 'gnd'), wt = '', mk = '', cr = '', nm = '';
    // water, with bridges where streets cross it
    const len = M.vert ? L.H : L.W, wr = (a, b, c, r = 0) => (M.vert ? rc(a, 0, b - a, L.H, c, r) : rc(0, a, L.W, b - a, c, r)), mid = (L.w0 + L.w1) / 2;
    wt += wr(L.w0, L.w1, 'bnk') + wr(L.w0 + (L.water ? 1.6 : 0), L.w1 - (L.water === L.n ? 0 : 1.6), 'wat');
    for (let i = 0; i < 46; i++) { const a = R() * len, b = L.w0 + 4 + R() * (L.w1 - L.w0 - 8), k = 3 + R() * 6; wt += `<path d="M${M.vert ? `${f(b)} ${f(a)}v${f(k)}` : `${f(a)} ${f(b)}h${f(k)}`}" class="rip"/>`; }
    const cross = (M.vert ? L.Y : L.X).slice(1).map(([p], i) => p - (M.vert ? L.gy : L.gx)[i + 1] / 2);
    if (M.river) { cross.forEach((p, i) => { if (i % 2) return; const q = L.w0 - 4, z = L.w1 + 4 - q; wt += M.vert ? rc(q, p - 3 + 1.5, z, 6, 'sh') + rc(q, p - 3.4, z, 6.8, 'brg') + `<path d="M${f(q)} ${f(p)}h${f(z)}" class="dsh"/>` : rc(p - 3 + 1.5, q, 6, z, 'sh') + rc(p - 3.4, q, 6.8, z, 'brg') + `<path d="M${f(p)} ${f(q)}v${f(z)}" class="dsh"/>`; }); }
    else for (let i = 0; i < 4; i++) { const p = len * (0.14 + i * 0.24), a = L.water ? L.w0 - 1 : L.w1 - 13; wt += M.vert ? rc(a, p, 14, 3.4, 'pier') : rc(p, a, 3.4, 14, 'pier'); }
    const stops = M.river ? cross.filter((p, i) => i % 2 === 0) : [0.14, 0.38, 0.62, 0.86].map((u) => len * u), calm = stops.slice(1).map((p, i) => (p + stops[i]) / 2), named = calm.pop();
    for (const a of calm) { wt += `<path transform="translate(${M.vert ? f(mid) + ' ' + f(a) : f(a) + ' ' + f(mid + (R() - 0.5) * 6)})${M.vert ? '' : ' rotate(90)'}" d="M0-5q2.4 3 2.2 9h-4.4Q-2.4-2 0-5z" class="boat"/>`; }
    // streets: lane lines on every gap, brighter on the avenues; a few cars
    const lane = (vert, i, p, w, ave) => { const wet = (M.vert === vert) && i === L.water; if (wet) return; const a = (M.vert !== vert) ? [[0, L.w0 - 3], [L.w1 + 3, vert ? L.H : L.W]] : [[0, vert ? L.H : L.W]]; for (const [u, v] of a) if (v - u > 12) { mk += `<path d="M${vert ? `${f(p)} ${f(u)}V${f(v)}` : `${f(u)} ${f(p)}H${f(v)}`}" class="dsh ${ave ? 'ave' : ''}"/>`; for (let k = 0; k < (ave ? 4 : 1); k++) if (R() < 0.8) { const q = u + 8 + R() * (v - u - 16), s = R() < 0.5 ? 1 : -1, o = s * w * 0.24; cr += vert ? car(p + o, q, s > 0 ? -90 : 90) : car(q, p + o, s > 0 ? 0 : 180); } } };
    L.X.slice(1).forEach(([x], i) => lane(true, i + 1, x - L.gx[i + 1] / 2, L.gx[i + 1], M.vert && L.cut.includes(i + 1))); L.Y.slice(1).forEach(([y], i) => lane(false, i + 1, y - L.gy[i + 1] / 2, L.gy[i + 1], !M.vert && L.cut.includes(i + 1)));
    // the blocks
    let bk = ''; for (const c of M.cells) { const [x, y, w, h] = cellBox(L, c); bk += `<g class="d-${c.d}">` + rc(x - 1, y - 1, w + 2, h + 2, 'swk', 3) + (c.kind === 'shop' ? (c.ref === 'airport' ? ART.airport(x + 1, y + 1, w - 2, h - 2) : c.ref === 'cars' ? shop(x + 1, y + 1, w - 2, h - 2, SHOPC.cars) + [0.16, 0.34, 0.52, 0.7].map((u) => car(x + w * u + 3, y + h - 7, 90)).join('') : shop(x + 1, y + 1, w - 2, h - 2, SHOPC[c.ref])) : (ART[c.kind === 'bld' ? 'b' + G.NEARBY[c.ref] : c.kind === 'home' ? 'shack' : c.kind === 'fill' ? c.ref : c.kind])(x + 1, y + 1, w - 2, h - 2)) + '</g>'; }
    // names: neighborhoods along the side, two avenues, the water
    const O = M.flip ? ['uptown', 'downtown', 'docks'] : ['docks', 'downtown', 'uptown'], B = M.vert ? L.X : L.Y, sp = [[0, L.cut[0] - 1], [L.cut[0], L.cut[1] - 1], [L.cut[1], L.n - 1]];
    O.forEach((d, i) => { const a = B[sp[i][0]][0], b = B[sp[i][1]][0] + B[sp[i][1]][1], c = (a + b) / 2; nm += M.vert ? `<text x="${f(c)}" y="11.5" class="hn n-${d}">%${d}%</text>` : `<text transform="translate(11.5 ${f(c)}) rotate(-90)" class="hn n-${d}">%${d}%</text>`; });
    const cid = M.seed.split(':')[2], av = L.cut.filter((c) => c !== L.water); (STREETS[cid] || STREETS.columbus).slice(0, av.length).forEach((t, i) => { const p = B[av[i]][0] - 6.5; nm += M.vert ? `<text transform="translate(${f(p + 2)} ${f(L.Y[2 + i * 2][0] + L.Y[2 + i * 2][1] / 2)}) rotate(-90)" class="snm">${t}</text>` : `<text x="${f(L.X[1 + i * 3][0] + L.X[1 + i * 3][1] / 2)}" y="${f(p + 2)}" class="snm">${t}</text>`; });
    nm += M.vert ? `<text transform="translate(${f(mid + 2)} ${f(named)}) rotate(-90)" class="rnm">${RIVERS[cid] || 'River'}</text>` : `<text x="${f(named)}" y="${f(mid + 2)}" class="rnm">${RIVERS[cid] || 'River'}</text>`;
    return { L, svg: `<svg class="cmap" viewBox="0 0 ${L.W} ${f(L.H)}" aria-hidden="true">${g}${wt}${mk}${cr}${bk}${nm}</svg>` };
  }
  const cityArt = (M) => MAPC[M.seed] || (MAPC[M.seed] = drawCity(M));
  // The block you tapped: what it is and what you can do there.
  let mapSel = null, listSel = ''; // the block you tapped: [city, id]
  const GANGI = '<svg class="ei" viewBox="-12 -12 24 24"><path fill="currentColor" fill-rule="evenodd" d="M0-10.5q9.5 0 9.5 9 0 4.6-3.8 6.4V9.5H3V7H1.2v2.5h-2.4V7H-3v2.5h-2.7V4.900Q-9.500 3.100-9.500-1.500-9.500-10.500 0-10.500zM-4-3.200a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM4-3.200a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z"/></svg>';
  const BLK = { 1: 'Flat', 2: 'House', 3: 'Storage', 4: 'Farm' };
  const BANKI = '<svg class="ei" viewBox="0 0 24 24"><path d="M2 9L12 2.500 22 9v1.800H2z" fill="#f0cd6a"/><path d="M4.500 11.500h2.800v6.500H4.500zM10.600 11.500h2.800v6.500h-2.800zM16.700 11.500h2.800v6.500h-2.800z" fill="#f7f1df"/><path d="M2 18.800h20v2.700H2z" fill="#f0cd6a"/></svg>';
  const placeWarn = (P) => P.rent.off || P.rent.owed > 0;
  // ---- Quick switch: tap the place name at the top of Grow, Stash, Upgrades or Maps to go to another place and stay on the same screen ----
  let placeOpen = false;
  const inCity = (P) => (P.city || 'columbus') === s.cityId;
  // A plant that can't flower because no light timer covers it; a lab batch that's waiting for you.
  const stuckPot = (P, p, i) => p.state === 'growing' && p.growth >= G.FLOWER_AT - 0.002 && p.growth < 1 && !G.covered(P, 'timer', i);
  const labWaits = (P) => (P.lab && !P.lab.running ? (P.lab.done ? 'lab done' : P.lab.failed ? 'lab batch ruined' : 'lab waiting') : '');
  // What needs hands at a place: plants to harvest, dry pots, dead plants, dried batches.
  const placeWork = (P) => { const n = (f) => P.pots.filter(f).length; return { ready: n((p) => G.plantStage(p) === 'ready'), dry: n((p) => p.state === 'growing' && p.growth < 1 && p.water < 0.35), dead: n((p) => p.state === 'dead'), trim: P.drying.filter((d) => d.remaining <= 0).length, stuck: P.pots.filter((p, i) => stuckPot(P, p, i)).length, lab: labWaits(P) }; };
  const workText = (w) => [w.ready ? `${w.ready} ready` : '', w.dry ? `${w.dry} thirsty` : '', w.dead ? `${w.dead} dead` : '', w.trim ? `${w.trim} dried` : '', w.stuck ? `${w.stuck} ${w.stuck === 1 ? 'needs' : 'need'} a timer` : '', w.lab].filter(Boolean).join(' · ');
  const HANDS = { ready: 0, dry: 0, dead: 0, trim: 0 }; // what a grower does for you
  // Another place that needs you: a grower on shift in that city covers all your places there, so it doesn't count.
  const growerAt = (P) => G.crewIn(s, P.city || 'columbus').some((w) => w.role === 'grower' && w.shift > 0) && G.cityTool(s, P.city, 'can') && G.cityTool(s, P.city, 'scissors');
  const leftFor = (P) => (growerAt(P) ? { ...placeWork(P), ...HANDS } : placeWork(P)); // what's left for you there
  const needsYou = () => (s.others || []).filter((P) => inCity(P) && workText(leftFor(P)));
  const placeChip = () => ((s.others || []).length ? `<button class="place pk${placeOpen ? ' on' : ''}" data-placemenu="1" aria-expanded="${placeOpen}" aria-label="Switch place">${ico.pin}<span>${G.placeName(s)}</span>${needsYou().length ? '<i class="pdot"></i>' : ''}<i class="chev"></i></button>` : `<span class="place">${ico.pin} ${G.placeName(s)}</span>`);
  function placeMenu() {
    if (!placeOpen || !(s.others || []).length) return '';
    const all = G.allPlaces(s).sort((a, b) => a.placeId - b.placeId), here = all.filter(inCity), far = all.filter((P) => !inCity(P)), why = here.map((P) => (P.placeId === s.placeId ? '' : G.goBlock(s, P.placeId))).find(Boolean) || '';
    const line = (P) => {
      const w = workText(placeWork(P)), grow = P.pots.filter((p) => p.state === 'growing' && p.growth < 1 && p.water >= 0.35).length, hid = Object.keys(P.stash || {}).filter((k) => P.stash[k] > 0);
      const calm = [grow ? `${grow} growing` : w ? '' : P.pots.length ? `${cnt(P.pots.length, 'pot')}, none growing` : 'no pots', P.drying.length && !w.includes('dried') ? `${P.drying.length} drying` : '', P.lab && P.lab.running ? 'lab running' : ''].filter(Boolean).join(' · ');
      return `${P.rent.off ? '<span class="warn">power off</span> · ' : ''}${w && tab !== 'stash' ? `<span class="warnt">${w}</span>${calm ? ' · ' : ''}` : ''}${tab === 'stash' ? (hid.length ? `secret stash: ${P.stash.cash > 0 ? money(P.stash.cash) + (hid.length > 1 ? ' + ' : '') : ''}${hid.length - (P.stash.cash > 0) ? cnt(hid.length - (P.stash.cash > 0 ? 1 : 0), 'product') : ''}` : 'secret stash empty') : calm}`;
    };
    const row = (P, attrs, right, on = true, cls = '') => `<button class="pmi ${cls}" ${attrs} ${on ? '' : 'disabled'}>${bldArt(P.base || 0, (P.prop && P.prop.lid) || 'p' + P.placeId)}<span class="m"><b>${G.placeName(P)}</b><span>${line(P)}</span></span>${right}</button>`;
    return `<div class="pmenu placemenu">${why ? `<p class="why">${ico.warn} ${why}</p>` : ''}${here.map((P) => (P.placeId === s.placeId ? row(P, 'data-placemenu="1"', '<span class="ok">Here</span>', true, 'here') : row(P, `data-goplace="${P.placeId}"`, '<i class="chev r"></i>', !why))).join('')}${far.map((P) => row(P, 'data-goto="maps:airport"', `<span class="dim">${ico.plane} ${G.CITIES[P.city].name.split(',')[0]}</span>`)).join('')}</div>`;
  }
  const gangShort = (n) => n.replace(/^The /, '').replace(/ (Crew|Boys)$/, '');
  function blockLook(c) { // its icon and the label on the map
    if (c.place) return [ico.house, c.place.placeId === s.placeId ? 'You' : c.owner === 'you' ? 'Yours' : 'Hideout'];
    if (c.kind === 'shop') return [SPOTS[c.ref].icon, SPOTS[c.ref].short];
    if (c.kind === 'gang') return [GANGI, gangShort(c.name)];
    if (c.kind === 'police') return [ico.siren, 'Police'];
    if (c.kind === 'bank') return [BANKI, 'Bank'];
    if (c.kind === 'bld') return ['', BLK[G.NEARBY[c.ref]]];
    return ['', c.kind === 'home' ? 'Shack' : ''];
  }
  const blockSel = (B) => (mapSel && mapSel[0] === s.cityId && B.find((c) => c.id === mapSel[1])) || B.find((c) => c.place && c.place.placeId === s.placeId) || B[0];
  function blockCard(c) {
    const hood = G.districtName(s, c.d), row = (art, name, line, act = '') => `<div class="list blkcard">${item(name, `${hood} · ${line}`, act).replace('<div class="main">', () => art + '<div class="main">')}</div>`, ic = (i, k) => `<span class="bki b-${k}">${i}</span>`, bd = (t, id) => bldArt(t, id);
    if (c.place) {
      const P = c.place, here = P.placeId === s.placeId, why = here ? '' : G.goBlock(s, P.placeId), gr = P.pots.filter((p) => p.state === 'growing').length, crew = G.crewIn(s, s.cityId).filter((w) => (w.at || s.placeId) === P.placeId).length;
      const line = [P.owned ? '<b class="ok">Your territory</b>' : 'You rent it', gr ? `${gr} growing` : '', crew ? `${crew} crew` : ''].filter(Boolean).join(' · ') + (placeWarn(P) ? `<br><span class="warn">${ico.warn} ${P.rent.off ? 'Power and water shut off: ' : ''}owes ${money(P.rent.owed)}${P.rent.off ? '' : ' in bills'}</span>` : '');
      return row(bd(P.base || 0, (P.prop && P.prop.lid) || 'p' + P.placeId), G.placeName(P), line, `<div class="btns col">${here ? '<span class="ok">Here</span>' : btn(`data-goplace="${P.placeId}"`, whyShort(why) || 'Go', !why, 'sm')}${btn('data-goto="maps:places"', 'Your places', true, 'ghost sm')}</div>`);
    }
    if (c.kind === 'shop') return row(ic(SPOTS[c.ref].icon, 'shop'), spotName(c.ref), SPOTS[c.ref].desc(), btn(`data-sub="maps:${c.ref}"`, 'Go in', true, 'sm'));
    if (c.kind === 'gang') { const rv = G.rivalAt(s, c.ref), w = G.rivalWord(rv); return row(ic(GANGI, 'gang'), c.name, `rival gang<br>Hold on the buyers here: <em class="rv rv-${w.toLowerCase()}">${w}</em>. Yours: ${G.turfHave(s, c.ref)} of ${G.turfPool(s, c.ref)}. Serve people well and theirs shrinks.`); }
    if (c.kind === 'police') return row(ic(ico.siren, 'police'), 'Police station', `heat ${Math.round(s.heat)}${s.case >= 1 ? ` · case on you ${Math.round(s.case)}%` : ' · no case on you'}`, btn('data-goto="scanner"', 'Scanner', true, 'ghost sm'));
    if (c.kind === 'bank') return row(ic(BANKI, 'bank'), 'Bank', `${money(s.bank || 0)} in your account`, btn('data-goto="bank"', 'Go in', true, 'sm'));
    if (c.lid) { const LL = (s.listings || []).find((x) => x.id === c.lid); if (LL) return row(bd(LL.type, LL.id), LL.name, `on the market<br>Rent ${bmoney(LL.rentMonth)}/mo, or buy at ${bmoney(LL.price)} to own the block`, btn(`data-goto="realty" data-lid="${LL.id}"`, 'See listing', true, 'sm')); }
    if (c.kind === 'home') return row(bd(0, 'shack'), 'Boarded-up shack', 'nobody lives here');
    return row(ic(ico.pin, 'fill'), c.name, "nothing here for you yet");
  }
  function mapHtml() {
    if (!s.listings || !s.listings.length) G.refreshListings(s);
    const M = G.cityMap(s), { L, svg } = cityArt(M), B = G.cityBlocks(s), sel = blockSel(B), pc = (a, b) => (Math.round(a / b * 1e4) / 100) + '%', terr = B.filter((c) => c.owner === 'you').length;
    let h = `<div class="map grid" style="aspect-ratio:${L.W}/${Math.round(L.H)}">${svg.replace(/%(docks|downtown|uptown)%/g, (_, d) => G.districtName(s, d))}`;
    for (const c of B) {
      const [x, y, w, z] = cellBox(L, c), [i, t] = blockLook(c), here = c.place && c.place.placeId === s.placeId, k = c.place ? (c.owner === 'you' ? 'mine' : 'rent') : c.kind === 'bld' ? 'sale' : c.kind;
      h += `<button class="cb k-${k} ${here ? 'here' : ''} ${c.id === sel.id ? 'on' : ''}" ${c.kind === 'shop' ? `data-sub="maps:${c.ref}"` : `data-block="${c.id}"`} style="left:${pc(x - 1, L.W)};top:${pc(y - 1, L.H)};width:${pc(w + 2, L.W)};height:${pc(z + 2, L.H)}" aria-label="${c.place ? G.placeName(c.place) : c.kind === 'shop' ? spotName(c.ref) : c.name || t}">${i ? `<span class="ci">${i}${c.place && placeWarn(c.place) ? '<i class="bd">!</i>' : ''}</span>` : ''}${t ? `<b>${t}</b>` : ''}</button>`;
    }
    h += `</div><div class="maplg"><span class="l-you">Yours</span><span class="l-sale">On the market</span><span class="l-gang">Gangs</span><span class="terr">Territory <b>${terr}</b> of ${B.length} blocks</span></div>`;
    return h + blockCard(sel);
  }

  function mapsView() {
    const at = sub.maps in SPOTS ? sub.maps : 'map';
    if (at === 'places') return baseHtml() + placesView();
    if (at === 'airport') return airportView();
    const STORE = { lab: ['Apex Scientific Supply', 'Lab equipment & reagents · open 7–5', '#b39ddb,#5a3f9e'], garden: ['Green Thumb Hydro', 'Indoor gardening · open 9–8', '#2fbf71,#145c38'], med: ['Westside Medical Supply', 'Lab & pharmacy supplies · open 8–6', '#4aa3ff,#1d4f8f'], corner: ['Corner Mart', 'Open 24 hours', '#ffb84d,#a2560f'], pawn: ['Cash & Pawn', 'We buy & sell · open 10–7', '#d4af37,#6b5410'], cars: [spotName('cars'), 'New & used · open 9–9', '#ff6b6b,#8f1f2a'] };
    const banner = STORE[at] ? `<div class="storefront" style="--sg:linear-gradient(135deg,${STORE[at][2]})"><span class="si">${SPOTS[at].icon}</span><div><b>${STORE[at][0]}</b><span>${STORE[at][1]}</span></div></div>` : '';
    if (at === 'cars') return banner + label('For sale', '<span>real models, about real prices</span>') + vehiclesHtml('sale');
    if (at !== 'map') return banner + gearHtml([at]);
    const near = Object.keys(SPOTS).map((id) => `<div class="chat spot" data-sub="maps:${id}"><span class="av spotic">${SPOTS[id].icon}</span><div class="main"><b>${spotName(id)}${spotBadge(id) ? ' <i class="badge">!</i>' : ''}</b><span class="sub">${SPOTS[id].desc()}</span></div><span class="time">${id === 'places' ? '' : G.districtName(s, G.spotHood(s, id))}</span></div>`).join('');
    const h = mapHtml() + fold('maps:list', 'Shops and places', `<div class="list">${near}</div>`, false, `<span>${Object.keys(SPOTS).length} in ${cityShort()}</span>`);
    return h;
  }

  // ---- The phone: a home screen of apps; each app is a screen with its own tabs ----
  const APPS = {
    msgs: ['Messages', '💬', '#3ddc97,#1c8f5d'], grow: ['Grow', '🌿', '#5d9a47,#2b4a1f'], stash: ['Stash', '📦', '#8a6bff,#4b35b8'], maps: ['Maps', '🗺️', '#4da3ff,#1f5fae'],
    bank: ['Bank', '🏦', '#ffb84d,#c07a14'], garage: ['Garage', '🚗', '#6b7385,#3a4050'], crew: ['Crew', '👥', '#ff7a59,#b8432a'], scanner: ['Scanner', '🚨', '#ff5d6c,#a3202e'],
    shop: ['Upgrades', '🛠️', '#2fd1c5,#148a82'], realty: ['Listings', '🏢', '#5fa8ff,#2a5fb0'], log: ['Activity', '📰', '#c9a36b,#7a5a2c'], settings: ['Settings', '⚙️', '#9aa3b5,#5a6275'],
  };
  const GRID = ['bank', 'garage', 'crew', 'scanner', 'realty', 'shop', 'log', 'settings'], DOCK = ['msgs', 'grow', 'stash', 'maps'];
  // Your own order of the home screen apps (hold an app to move it), kept on this phone. Unknown or repeated ids are
  // dropped and any app that's missing goes on the end of the grid, so an old layout survives new apps.
  let homeApps = null, arranging = false, drag = null, dropUntil = 0;
  function homeLayout() {
    if (homeApps) return homeApps;
    let o = null; try { o = JSON.parse(localStorage.getItem('homeApps')); } catch (e) {}
    const seen = new Set(), take = (a, n) => (Array.isArray(a) ? a : []).filter((id) => (GRID.includes(id) || DOCK.includes(id)) && !seen.has(id) && seen.add(id)).slice(0, n);
    if (!o || typeof o !== 'object') return (homeApps = { grid: [...GRID], dock: [...DOCK] });
    const dock = take(o.dock, DOCK.length); seen.clear(); dock.forEach((id) => seen.add(id));
    const grid = take(o.grid, 99); for (const id of [...GRID, ...DOCK]) if (!seen.has(id)) grid.push(id);
    while (dock.length < DOCK.length) dock.push(grid.pop());
    return (homeApps = { grid, dock });
  }
  const homeMoved = () => { const L = homeLayout(); return L.grid.join() !== GRID.join() || L.dock.join() !== DOCK.join(); };
  function saveHome(L) { homeApps = L; try { if (L) localStorage.setItem('homeApps', JSON.stringify(L)); else localStorage.removeItem('homeApps'); } catch (e) {} }
  // Slot f -> slot t (grid slots first, then the dock): the rest make room; between the grid and the dock, two apps swap.
  function moveApp(L, f, t) {
    const g = [...L.grid], d = [...L.dock], n = g.length;
    if (f < n && t < n) g.splice(t, 0, g.splice(f, 1)[0]);
    else if (f >= n && t >= n) d.splice(t - n, 0, d.splice(f - n, 1)[0]);
    else { const [i, j] = f < n ? [f, t - n] : [t, f - n];[g[i], d[j]] = [d[j], g[i]]; }
    return { grid: g, dock: d };
  }
  function appBadge(id) {
    if (id === 'msgs') return G.unreadCount(s) || '';
    if (id === 'grow') return s.pots.filter((p) => G.plantStage(p) === 'ready' || p.state === 'dead').length + s.drying.filter((d) => d.remaining <= 0).length + (labWaits(s) ? 1 : 0) + needsYou().length || '';
    if (id === 'bank') return s.rent.owed || (s.others || []).some((P) => P.rent.owed > 0) ? '!' : '';
    if (id === 'crew') return G.allJail(s).length || '';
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
    const want = s.clients.map((c, k) => [c, k]).filter(([c]) => c.want > 0 && !carrier(c)).sort((a, b) => a[0].want - b[0].want);
    want.slice(0, 3).forEach(([c, k]) => rows.push(row(avatar(c), `${c.saved ? c.name : c.phone} wants ${G.amount(G.itemOf(c), c.qty)}`, `${G.districtName(s, c.d)} · gives up in <span data-live="client:${k}"></span>`, go('msgs:chats', 'Reply', false, `data-chatgo="${c.name}"`))));
    if (want.length > 3) rows.push(row('client', `${want.length - 3} more waiting`, 'in Messages', go('msgs:chats', 'Open', true)));
    const out = s.clients.map((c) => [c, carrier(c)]).filter(([, r]) => r); // orders being delivered right now
    if (out.length) {
      const by = [...new Map(out.map(([, r]) => [r.name, r])).values()], n = (r) => out.filter(([, x]) => x.name === r.name).length, c0 = out[0][0];
      rows.push(row(out.length === 1 ? avatar(c0) : 'box', out.length === 1 ? `${c0.saved ? c0.name : c0.phone}'s order is on the way` : `${out.length} orders on the way`, by.map((r) => `${r.name}${by.length > 1 ? ` (${n(r)})` : ''} · <span data-live="${r.live}"></span>`).join(', '), go('msgs:chats', 'View', true)));
    }
    if (s.plug.unread) rows.push(row(plugAvatar(), `${s.plug.name} texted`, 'your plug', go('msgs:@plug', 'Read', true)));
    if (s.chem && s.chem.unread) rows.push(row(chemAvatar(), `${s.chem.name} texted`, 'your chem contact', go('msgs:@chem', 'Read', true)));
    const ready = s.pots.filter((p) => G.plantStage(p) === 'ready').length, dead = s.pots.filter((p) => p.state === 'dead').length;
    const thirsty = s.pots.filter((p) => p.state === 'growing' && p.growth < 1 && p.water < 0.35).length, trim = s.drying.filter((d) => d.remaining <= 0).length, pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    if (ready) rows.push(row('grow', `${pl(ready, 'plant')} ready`, G.placeName(s), go('grow:pots', 'Harvest')));
    if (thirsty) rows.push(row('drop', `${pl(thirsty, 'pot')} thirsty`, 'water within a day or they die', go('grow:pots', 'Water', true)));
    if (dead) rows.push(row('wilt', `${pl(dead, 'plant')} died`, 'clear the pot to use it again', go('grow:pots', 'Clear', true)));
    if (trim) rows.push(row('cut', `${pl(trim, 'batch')} dried`, 'ready to trim and bag', go('grow:drying', 'Trim')));
    const stuckN = s.pots.filter((p, i) => stuckPot(s, p, i)).length, lw = labWaits(s);
    if (stuckN) rows.push(row('grow', `${pl(stuckN, 'plant')} can't flower`, 'needs a light timer', go('maps:garden', 'Store', true)));
    if (lw) rows.push(row('flask', `${G.PLUG[s.lab.r].name} batch`, s.lab.done ? 'done: collect it' : s.lab.failed ? 'ruined: clear it out' : 'waiting for its next stage', go('grow:lab', 'Lab', !s.lab.done)));
    for (const P of needsYou()) { const w = leftFor(P), why = G.goBlock(s, P.placeId); rows.push(row(w.ready || w.stuck ? 'grow' : w.dry ? 'drop' : w.trim ? 'cut' : w.dead ? 'wilt' : 'flask', G.placeName(P), workText(w), `<button class="act sm ghost" data-goplace="${P.placeId}" data-then="grow:${w.ready || w.dry || w.dead || w.stuck ? 'pots' : w.trim ? 'drying' : 'lab'}" ${why ? 'disabled' : ''}>${why ? 'Busy' : 'Go'}</button>`)); }
    if (s.plug.orders.length) rows.push(row('box', 'Plug drop-off', `${s.plug.orders.map((o) => G.goods(o.item, o.qty)).join(', ')} · in <span data-live="plug:0"></span>`));
    if (s.phone.off) rows.push(row('warn', 'Your phone is cut off', `no texts until you pay the ${money(G.PHONE.month)} plan`, go('bank', 'Bank', true)));
    const outOf = s.pots.some((p) => p.state === 'growing') ? Object.keys(G.REFILL).filter((id) => G.units(s, id) && G.leftOf(s, id) <= 0) : [];
    if (outOf.length) rows.push(row('grow', `Out of ${outOf.map((id) => G.REFILL[id].name).join(', ')}`, 'refill it to get the benefit back', go('maps:garden', 'Store', true)));
    const bags = G.packsFree(s); if (bags < 10) rows.push(row('box', bags ? `${bags === 1 ? '1 baggie' : bags + ' baggies'} left` : 'Out of baggies', bags ? 'every order needs at least one' : "you can't sell until you get more", go('maps:corner', 'Store', true)));
    if (s.rent.owed) rows.push(row('warn', `You owe ${money(s.rent.owed)} in bills`, s.rent.off ? 'power and water are shut off' : `paid from ${s.pay.bills === 'cash' ? 'cash, then the bank' : 'the bank, then cash'}`, go('bank', 'Bank', true)));
    else if (s.rent.due < 3 * 24 * 3600000) rows.push(row('base', 'Bills due in <span data-live="rentdue"></span>', `${money(s.owned ? G.propertyTax(s) : G.base(s).rentMonth)} + power & water, from ${s.pay.bills === 'cash' ? 'your cash' : 'the bank'}`));
    for (const P of (s.others || []).filter((x) => x.rent.owed > 0)) rows.push(row('warn', `${G.placeName(P)} owes ${money(P.rent.owed)}`, P.rent.off ? 'power and water are shut off' : P.owned ? 'pay it or the power gets cut' : 'pay it or you lose the place', go('bank', 'Bank', true)));
    const lv = G.caseLevel(s);
    if (lv >= 2) rows.push(row('heat', CASE_TXT[lv], `heat ${Math.round(s.heat)}`, go('scanner', 'Scanner', true)));
    if (s.low) rows.push(row('moon', 'Lying low', 'no deals; heat cools 3× faster', go('scanner', 'Scanner', true)));
    const jail = G.allJail(s), working = G.allCrew(s).filter((w) => w.shift > 0 || (w.role === 'runner' && w.task && !out.some(([, r]) => r.by === w.name)));
    if (jail.length) { const J = jail[0], n = jail.length; rows.push(row(crewAv(J), n > 1 ? `${n} runners in jail` : `${J.name} is in jail`, `${n > 1 ? `bail them out: ${money(jail.reduce((a, x) => a + x.bail, 0))} for all` : `bail ${money(J.bail)}`} · <span data-live="jail:0"></span> left`, go('crew', 'Bail'))); }
    const need = s.workers.some((w) => w.role === 'grower' && w.shift > 0 && !w.task) && G.growerNeeds(s), idle = need ? s.workers.filter((w) => w.role === 'grower' && w.shift > 0 && !w.task) : [];
    if (need) rows.push(row('warn', `${idle.length > 1 ? `${idle.length} growers are` : `${idle[0].name} is`} waiting`, `needs ${need} to go on`, go('crew', 'Crew', true)));
    const busy = working.filter((w) => !idle.includes(w));
    if (busy.length) rows.push(row('crew', `${pl(busy.length, 'crew member')} working`, busy.map((w) => w.name).join(', '), go('crew', 'Crew', true)));
    const now = new Date();
    let h = `<div class="lockclock"><b data-live="hhmm">${now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '')}</b><span>${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })} · ${G.city(s).name}</span><span class="arrhint">Drag an app to move it</span><button class="act sm arrdone" data-arrange="done">Done</button></div>`;
    h += '<div class="homefeed">';
    h += `<div class="widget"><div class="wh"><span>Today</span><span>${rows.length ? rows.length : ''}</span></div>${rows.join('') || '<div class="trow quiet">All quiet. Nothing needs you right now.</div>'}</div>`;
    h += introHtml() + '</div>'; // end of the scrolling feed: the home screen itself never scrolls
    h += `<div class="appgrid">${homeLayout().grid.map(appIcon).join('')}</div>`;
    return h + `<div class="dock">${homeLayout().dock.map(appIcon).join('')}</div>`;
  }
  // Bank › Side job: a legit shift for some cash, only while you're nearly broke.
  function sideJobHtml() {
    if (s.cash + (s.bank || 0) >= 500 && !(s.task && s.task.kind === 'shift')) return '';
    const why = G.taskBlock(s, 'shift');
    return label('Side job') + '<div class="list">' + item('Work a shift', `4 h of your time · +${money(G.ACTIONS.shift.pay)}. For when you're broke.`, btn('data-task="shift:0"', why ? 'Busy' : `${ico.work} ${hm(G.ACTIONS.shift.ms)}`, !why)) + '</div>';
  }
  // Scanner: swap the burner's number.
  function numberRow() {
    const why = G.newNumberBlock(s), n = G.lostByNumber(s).length;
    return item('New number', `Halves the police case here, once a month. ${n ? `${cnt(n, 'client')} who barely know${n === 1 ? 's' : ''} you will lose touch.` : 'All your clients would keep in touch.'}`, btn('data-newnum="1"', why || `Swap ${money(G.PHONE.change)}`, !why, 'sm'));
  }
  // Bank › Bills: what comes out of the account each month.
  function billsHtml() {
    const amt = s.owned ? G.propertyTax(s) : G.base(s).rentMonth, L = G.LAWYERS[s.up.lawyer || 0], cars = s.cars || [];
    let h = label('Monthly bills') + '<div class="list">';
    h += item(`${ico.house} ${G.placeName(s)}`, `${s.owned ? 'Property tax' : 'Rent'} + power & water · ${s.rent.owed ? `<span class="warn">owes ${money(s.rent.owed)}</span>` : 'next in <span data-live="rentdue"></span>'}`, `<span class="dim">${money(amt)}</span>`);
    (s.others || []).forEach((P) => { h += item(`${ico.house} ${G.placeName(P)}`, P.rent.owed ? `<span class="warn">owes ${money(P.rent.owed)}</span>` : 'paid up', ''); });
    h += item(`${ico.phone} Phone plan`, s.phone.off ? '<span class="warn">cut off until it\'s paid</span>' : 'next in <span data-live="phonedue"></span>', `<span class="dim">${money(G.PHONE.month)}</span>`);
    if (s.up.lawyer) h += item(`${ico.law} ${L.name}`, 'next in <span data-live="lawyerdue"></span>', `<span class="dim">${money(L.month)}</span>`);
    const cm = cars.reduce((a, c) => a + G.carMonth(G.VEHICLES[c.model]), 0);
    if (cars.length) h += item(`${ico.car} ${cars.length} vehicle${cars.length > 1 ? 's' : ''}`, 'insurance, registration & upkeep', `<span class="dim">${money(cm)}</span>`);
    return h + '</div>';
  }
  function appTop() {
    if (tab === 'msgs' && chatSel) return '';
    const extra = ['grow', 'maps', 'stash', 'shop'].includes(tab) ? placeChip() : '';
    if (tab === 'maps' && sub.maps in SPOTS) // a spot on the map: ‹ goes back to the map
      return `<div class="apptop"><button class="back" data-sub="maps:map" aria-label="Map">‹</button>${['places', 'airport'].includes(sub.maps) ? `<h1 class="sm">${SPOTS[sub.maps].icon} ${spotName(sub.maps)}</h1>` : '<h1>Maps</h1>'}${sub.maps !== 'places' ? `<span class="place">${G.districtName(s, G.spotHood(s, sub.maps))}</span>` : ''}${placeMenu()}</div>`;
    return `<div class="apptop"><button class="back" data-home="1" aria-label="Home">‹</button><h1>${APPS[tab][0]}</h1>${extra}${placeMenu()}</div>`;
  }
  function setTab(next) {
    plan = null; placeOpen = false;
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
    render(); renderUpdate(); if (tab === 'msgs' && chatSel) $('view').scrollTop = 1e6; // the menu under a chat grows upward
  });
  document.addEventListener('click', (e) => { try { onTap(e); } finally { G.payWith(''); } });
  function onTap(e) {
    if (performance.now() < dropUntil) return; // the tap that ends a drag
    if (arranging) { // moving apps: a tap doesn't open anything; Done, home, back or an empty spot finishes
      if (e.target.closest('.app')) return;
      arrange(false); if (e.target.closest('main,[data-nav]')) return;
    }
    const pb = e.target.closest('button'), bkey = pb && !pb.disabled ? buyKey(pb) : '', cost = bkey ? costOf(bkey) : null, opts = cost == null ? [] : payOpts(bkey, cost);
    const key = bkey && (confirmOn() || opts.length > 1 || BIG_BUYS.test(bkey) || armed === bkey) ? bkey : ''; // asks first
    if (opts.length) { const h = pb.dataset.pay || opts[0]; G.payWith(h === 'both' ? 'bank' : h); }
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
      else if (a === 'homereset') { saveHome(null); lastHtml = ''; render(); renderUpdate(); }
      else if (a === 'confirmbuy') localStorage.setItem('confirmBuy', m.checked ? '1' : '0');
      else if (a === 'erase') {
        if (!eraseSel) { eraseSel = true; renderUpdate(); setTimeout(() => { eraseSel = false; renderUpdate(); }, 4000); return; }
        wiped = true; try { localStorage.removeItem(KEY); localStorage.removeItem('burner-theme'); sessionStorage.clear(); } catch (err) {}
        location.reload();
      }
      return;
    }
    if (e.target.id === 'menu') { $('menu').hidden = true; return; } // tap outside the sheet
    const pm = e.target.closest('[data-placemenu]');
    if (pm) { placeOpen = !placeOpen; render(); return; }
    if (placeOpen && !e.target.closest('.placemenu,[data-nav]')) { placeOpen = false; render(); return; } // a tap outside just closes the list
    const nv = e.target.closest('[data-nav]');
    if (nv) {
      try { if (window.BurnerHaptics) window.BurnerHaptics.tick(); } catch (err) {}
      if (nv.dataset.nav === 'back') goBack();
      else { $('menu').hidden = true; if (s.away) { s.away = null; } chatSel = ''; setTab('phone'); render(); save(); }
      return;
    }
    const ap = e.target.closest('[data-app],[data-home]');
    if (ap) { if (ap.dataset.app === 'maps') sub.maps = 'map'; if (ap.dataset.app) { const r = ap.getBoundingClientRect(), v = $('view').getBoundingClientRect(); $('view').style.transformOrigin = `${Math.round(r.left + r.width / 2 - v.left)}px ${Math.round(r.top + r.height / 2 - v.top)}px`; } setTab(ap.dataset.home ? 'phone' : ap.dataset.app); try { if (window.BurnerHaptics) window.BurnerHaptics.select(); } catch (err) {} render(); save(); return; }
    const blk = e.target.closest('[data-block]'); if (blk) { mapSel = [s.cityId, +blk.dataset.block]; render(); return; }
    const sb = e.target.closest('[data-sub],[data-goto]');
    if (sb) {
      listSel = sb.dataset.lid || ''; if (listSel) qin.bcity = s.cityId;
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
    const jl = e.target.closest('[data-bail],[data-leavejail]');
    if (jl) {
      const name = jl.dataset.bail || jl.dataset.leavejail;
      if (jl.dataset.bail) { G.bailOut(s, name); fireSel = ''; } else if (fireSel === name) { G.leaveInJail(s, name); fireSel = ''; } else fireSel = name;
      render(); save(); return;
    }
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
      render(); save(); if (ch.dataset.chat !== undefined || ch.dataset.info) $('view').scrollTop = chatSel && !infoOpen ? 1e6 : 0; return;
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
      else if (kind === 'pour') { if (!benchN(key)) { const q = document.querySelector(`input[data-q="${key}"]`); if (q) q.focus(); return; } if (G.pour(s, a, benchN(key))) qin[key] = ''; }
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
    const bc = e.target.closest('[data-buycar]'); if (bc) { G.buyCar(s, bc.dataset.buycar); render(); save(); return; }
    const sc = e.target.closest('[data-sellcar]'); if (sc) { const k = 'car' + sc.dataset.sellcar; if (sellSel === k) { G.sellCar(s, +sc.dataset.sellcar); sellSel = ''; } else sellSel = k; render(); save(); return; }
    const bp = e.target.closest('[data-buyplace],[data-buylist]');
    if (bp) { const pl = bp.dataset.buyplace; if (pl != null) G.buyPlace(s, +pl); else G.buyListing(s, +bp.dataset.buylist); render(); save(); return; }
    const pk = e.target.closest('[data-pickkind]'); if (pk) { const [k, key] = pk.dataset.pickkind.split(':'); G.pickKind(s, +k, key); render(); save(); return; }
    const kp = e.target.closest('[data-keep]'); if (kp) { const [r, key] = kp.dataset.keep.split(':'); G.setKeep(s, r, key, kp.classList.contains('on')); render(); save(); return; }
    const rf = e.target.closest('[data-refill]'); if (rf) { G.refill(s, rf.dataset.refill); render(); save(); return; }
    if (e.target.closest('[data-newnum]')) { G.newNumber(s); render(); save(); return; }
    const mo = e.target.closest('[data-moveout]'); if (mo) { const k = 'out' + mo.dataset.moveout; if (sellSel === k) { G.moveOut(s, +mo.dataset.moveout); sellSel = ''; } else sellSel = k; render(); save(); return; }
    const ps = e.target.closest('[data-payset]'); if (ps) { G.setPay(s, ...ps.dataset.payset.split(':')); render(); renderUpdate(); save(); return; }
    const gp = e.target.closest('[data-goplace]'); if (gp) {
      const ok = G.goPlace(s, +gp.dataset.goplace), then = ok && gp.dataset.then;
      if (ok) { clearAmounts(); sellSel = ''; if (placeOpen) mapSel = null; } // the map moves to the new place too
      placeOpen = false;
      if (then) { const [t, v] = then.split(':'); sub[t] = v; setTab(t); }
      render(); save(); return;
    }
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
  }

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
    el.innerHTML = `<div class="hu"><span class="ai">${glyph('msgs')}</span></div><b>${name}</b><span>${f.m.text}</span>${show.length > 1 ? `<span class="more">+${show.length - 1}</span>` : ''}`;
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
  // Moving apps on the home screen: hold one until they wiggle, then drag. It works on the page itself (no redraw) while a
  // finger is down; the new order is saved when you let go.
  const buzz = (ms) => { try { if (window.BurnerHaptics) window.BurnerHaptics.select(); else if (navigator.vibrate) navigator.vibrate(ms); } catch (err) {} };
  function arrange(on) { arranging = on; document.body.classList.toggle('arranging', on); }
  { let hold = null;
    const apps = () => [...document.querySelectorAll('.appgrid .app,.dock .app')], mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
    const place = (L) => { // put the icons in this order and slide the ones that moved
      const els = new Map(apps().map((el) => [el.dataset.app, el])), was = new Map([...els].map(([id, el]) => [id, el.getBoundingClientRect()]));
      document.querySelector('.appgrid').append(...L.grid.map((id) => els.get(id))); document.querySelector('.dock').append(...L.dock.map((id) => els.get(id)));
      for (const [id, el] of els) { el.getAnimations().forEach((a) => a.cancel()); if (id === drag.id) continue;
        const a = was.get(id), b = el.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
        if (dx || dy) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' }); } };
    const lift = () => {
      const list = apps(), el = list.find((x) => x.dataset.app === hold.id); if (!el || tab !== 'phone') { hold = null; return; }
      arrange(true); buzz(25);
      list.forEach((x) => x.getAnimations().forEach((a) => a.cancel()));
      const r = el.getBoundingClientRect(), ghost = el.cloneNode(true), L = homeLayout(), f = [...L.grid, ...L.dock].indexOf(hold.id);
      ghost.classList.add('ghost'); ghost.removeAttribute('data-app'); Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' }); document.body.appendChild(ghost);
      drag = { id: hold.id, pid: hold.pid, x: hold.x, y: hold.y, c: mid(r), slots: list.map((x) => mid(x.getBoundingClientRect())), base: L, now: L, f, t: f, ghost };
      el.classList.add('lifted'); try { $('view').setPointerCapture(hold.pid); } catch (err) {}
    };
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.appgrid .app,.dock .app'); if (!el || drag || hold || e.button > 0 || !e.isPrimary) return;
      hold = { id: el.dataset.app, pid: e.pointerId, x: e.clientX, y: e.clientY }; if (!arranging) hold.timer = setTimeout(lift, 450); });
    document.addEventListener('pointermove', (e) => {
      if (!hold || e.pointerId !== hold.pid) return;
      if (!drag) { if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < 9) return; if (!arranging) { clearTimeout(hold.timer); hold = null; return; } lift(); if (!drag) return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.ghost.style.transform = `translate(${dx}px,${dy}px) scale(1.12)`;
      const d = drag.slots.map(([x, y]) => Math.hypot(drag.c[0] + dx - x, drag.c[1] + dy - y)), t = d.indexOf(Math.min(...d));
      if (t !== drag.t) { drag.t = t; drag.now = moveApp(drag.base, drag.f, t); place(drag.now); } });
    const end = (e) => {
      if (!hold || e.pointerId !== hold.pid) return; clearTimeout(hold.timer); hold = null; if (!drag || drag.done) return;
      const D = drag; D.done = true; dropUntil = performance.now() + 350;
      if (e.type === 'pointercancel') { D.t = D.f; D.now = D.base; place(D.base); } else if (D.now !== D.base) saveHome(D.now);
      const [x, y] = D.slots[D.t]; D.ghost.style.transition = 'transform .16s ease-out'; D.ghost.style.transform = `translate(${x - D.c[0]}px,${y - D.c[1]}px)`;
      setTimeout(() => { D.ghost.remove(); drag = null; apps().forEach((el) => el.classList.remove('lifted')); lastHtml = ''; render(); }, 170); };
    document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    document.addEventListener('contextmenu', (e) => { if (e.target.closest('.appgrid,.dock')) e.preventDefault(); }); }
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
    const confirmRow = `<div class="list"><div class="pad"><label class="toggle sw"><input type="checkbox" data-menu="confirmbuy" ${confirmOn() ? 'checked' : ''}><span>Confirm before buying<small>Tap twice to buy, so a stray tap can't spend money</small></span></label></div>${payRows()}</div>`;
    const PAGES = {
      look: ['palette', '#8a6bff', 'Appearance', `${(window.Wall && window.Wall.WALLS[window.Wall.get()]) || 'Wallpaper'} · theme and colors`, () => page(appearanceHtml())],
      play: ['game', '#2fbf71', 'Gameplay', `Confirm: ${confirmOn() ? 'on' : 'off'} · Pay with: ${PAY_TXT[s.pay.buy].toLowerCase()}`, () => confirmRow],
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
      h += '<div class="list setlist">' + Object.entries(PAGES).map(([k, [ic, col, name, sum]]) => `<button class="setitem" data-sub="menu:${k}"><span class="sic" style="background:color-mix(in srgb,${col} 20%,var(--panel2))">${lineIco(ic)}</span><span class="main"><b>${name}</b><span class="sub">${sum}</span></span><i class="chev r"></i></button>`).join('') + '</div>';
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
    return fold('menu:look', 'Appearance', `<div class="list"><div class="setrow">Wallpaper<span>Home screen</span></div><div class="themes">${walls}</div><div class="setrow">Apps<span>Hold one on the home screen to move it</span></div>${homeMoved() ? '<div class="pad">' + btn('data-menu="homereset"', 'Put apps back in order', true, 'ghost sm') + '</div>' : ''}<div class="setrow">Theme<span>Background and panels</span></div><div class="themes">${themes}</div>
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
    if (q === 'bagcash' || q === 'bagn') { const el = $('bagrisk'); if (el) el.innerHTML = bagRisk(); document.querySelectorAll('[data-travel]').forEach((b) => { const id = +b.dataset.travel, P = G.allPlaces(s).find((x) => x.placeId === id), tw = P && G.travelBlock(s, id, bag()); if (P) { b.disabled = !!tw; b.innerHTML = tw && tw !== 'Need ' + money(G.ticket(s.cityId, P.city)) ? tw : `${ico.plane} ${hm(G.travelMs(s.cityId, P.city))} · ${money(G.ticket(s.cityId, P.city))}`; } }); } // picked another product: its usual amount
    if (q.startsWith('pr:')) { const pv = $('prprev'); if (pv) pv.innerHTML = prPreview(); const pb = document.querySelector('[data-qgo="pressn"]'); if (pb) { const [t, ok] = qtyLabel('pressn', NaN); pb.innerHTML = t; pb.disabled = !ok; } lastHtml = busy() + views[tab](); return; }
    const b = document.querySelector(`[data-qgo="${CSS.escape(q)}"]`);
    if (b) { const [t, ok] = qtyLabel(q, +qin[q]); if (b.innerHTML !== t) b.innerHTML = t; b.disabled = !ok; if (q.startsWith('pour:')) b.classList.toggle('ghost', t === ASK_G); }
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
    if (arranging) { arrange(false); return true; }
    if (!$('away').hidden) { s.away = null; save(); render(); return true; }
    if (!$('menu').hidden) { if (sub.menu !== 'home') { sub.menu = 'home'; renderUpdate(); return true; } $('menu').hidden = true; return true; }
    if (!$('textpop').hidden) { $('textpop').hidden = true; }
    if (placeOpen) { placeOpen = false; render(); return true; }
    if (plan) { plan = null; render(); return true; }
    if (chatSel && infoOpen) { infoOpen = false; render(); $('view').scrollTop = 1e6; return true; } // contact page: back to the chat
    if (chatSel) { chatSel = ''; render(); return true; }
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
