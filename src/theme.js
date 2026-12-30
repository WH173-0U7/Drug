// Color themes. Loaded in <head> so the saved theme applies before the first paint.
// Saved per device in localStorage 'burner-theme': { preset, acc, ok } (acc/ok = custom overrides).
(function () {
  const PRESETS = {
    burner:   { name: 'Burner',   bg: '#0b0d12', panel: '#141821', panel2: '#1e2432', line: '#242b3a', txt: '#e9ecf2', dim: '#7f889b', acc: '#6c8cff', ok: '#3ddc97', warn: '#ffb84d', bad: '#ff5d6c', water: '#4da3ff' },
    midnight: { name: 'Midnight', bg: '#060912', panel: '#0e1322', panel2: '#182038', line: '#1e2843', txt: '#e6e9f5', dim: '#7a84a3', acc: '#9a86ff', ok: '#46e0a5', warn: '#ffbf5e', bad: '#ff6577', water: '#5aa8ff' },
    screen:   { name: 'Green Screen', bg: '#050806', panel: '#0c130f', panel2: '#142019', line: '#1b2a21', txt: '#e3f5ea', dim: '#74917f', acc: '#3ddc97', ok: '#7cf0b8', warn: '#ffc35c', bad: '#ff6b6b', water: '#4fc3f7' },
    amber:    { name: 'Amber',    bg: '#0d0a06', panel: '#17120b', panel2: '#221a10', line: '#2d2316', txt: '#f4ead8', dim: '#9c8c72', acc: '#ffb84d', ok: '#9ad66b', warn: '#ffd27a', bad: '#ff6a5a', water: '#5fb2ff' },
    crimson:  { name: 'Crimson',  bg: '#0e0809', panel: '#190f12', panel2: '#25161a', line: '#311d22', txt: '#f3e8ea', dim: '#9a8187', acc: '#ff5d6c', ok: '#3ddc97', warn: '#ffb84d', bad: '#ff8a5c', water: '#4da3ff' },
    daylight: { name: 'Daylight', bg: '#eef1f6', panel: '#ffffff', panel2: '#e8ecf3', line: '#dde2eb', txt: '#151922', dim: '#667085', acc: '#4a63e0', ok: '#0e8053', warn: '#a66200', bad: '#cf2a3a', water: '#2f86e8', light: true },
  };
  const ACCENTS = ['#6c8cff', '#9a86ff', '#3ddc97', '#2ec4d6', '#ffb84d', '#ff7a45', '#ff5d6c', '#f06bd0'];
  const KEY = 'burner-theme';
  const get = () => { try { return Object.assign({ preset: 'burner' }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { preset: 'burner' }; } };
  const rgb = (hex) => [16, 8, 0].map((k) => (parseInt(hex.slice(1), 16) >> k & 255) / 255);
  const lum = (c) => c.map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))).reduce((a, x, k) => a + x * [0.2126, 0.7152, 0.0722][k], 0);
  // Readable text on a colored button: dark text on light colors, white on dark ones.
  const onColor = (hex) => {
    return lum(rgb(hex)) > 0.35 ? '#0b0d12' : '#ffffff';
  };
  // White text needs a deep enough color behind it: the same hue, a little darker, until it reads clearly (4.5:1).
  const deep = (hex) => {
    let c = rgb(hex); const clear = () => 1.05 / (lum(c) + 0.05) >= 4.5; if (clear()) return hex;
    const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, H = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const S = (d ? d / (1 - Math.abs(mx + mn - 1)) : 0) * (H < 1 || H > 5.5 ? 0.72 : 0.85); // bright reds glare
    for (let L = (mx + mn) / 2; L > 0.2 && !clear(); L -= 0.01) c = [0, 8, 4].map((n) => { const k = (n + H * 2) % 12; return L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
    return '#' + c.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
  };
  function apply(t = get()) {
    const P = Object.assign({}, PRESETS[t.preset] || PRESETS.burner);
    if (t.acc) P.acc = t.acc;
    if (t.ok) P.ok = t.ok;
    const st = document.documentElement.style;
    for (const k of ['bg', 'panel', 'panel2', 'line', 'txt', 'dim', 'acc', 'ok', 'warn', 'bad', 'water']) st.setProperty('--' + k, P[k]);
    st.setProperty('--acc-txt', onColor(P.acc));
    st.setProperty('--fill', onColor(P.acc) === '#ffffff' ? deep(P.acc) : P.acc);
    st.setProperty('--bad-fill', deep(P.bad));
    st.setProperty('--ok-txt', onColor(P.ok));
    document.documentElement.classList.toggle('light', !!P.light);
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', P.panel);
  }
  function set(patch) { const t = Object.assign(get(), patch); for (const k in t) if (t[k] == null) delete t[k]; try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {} apply(t); }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} apply(); }
  window.Theme = { PRESETS, ACCENTS, get, set, apply, reset };
  apply();
})();
