// Color themes. Loaded in <head> so the saved theme applies before the first paint.
// Saved per device in localStorage 'burner-theme': { preset, acc, ok } (acc/ok = custom overrides).
(function () {
  const PRESETS = {
    burner:   { name: 'Burner',   bg: '#0b0d12', panel: '#141821', panel2: '#1e2432', line: '#242b3a', txt: '#e9ecf2', dim: '#7f889b', acc: '#6c8cff', ok: '#3ddc97', warn: '#ffb84d', bad: '#ff5d6c', water: '#4da3ff' },
    midnight: { name: 'Midnight', bg: '#060912', panel: '#0e1322', panel2: '#182038', line: '#1e2843', txt: '#e6e9f5', dim: '#7a84a3', acc: '#9a86ff', ok: '#46e0a5', warn: '#ffbf5e', bad: '#ff6577', water: '#5aa8ff' },
    screen:   { name: 'Green Screen', bg: '#050806', panel: '#0c130f', panel2: '#142019', line: '#1b2a21', txt: '#e3f5ea', dim: '#74917f', acc: '#3ddc97', ok: '#7cf0b8', warn: '#ffc35c', bad: '#ff6b6b', water: '#4fc3f7' },
    amber:    { name: 'Amber',    bg: '#0d0a06', panel: '#17120b', panel2: '#221a10', line: '#2d2316', txt: '#f4ead8', dim: '#9c8c72', acc: '#ffb84d', ok: '#9ad66b', warn: '#ffd27a', bad: '#ff6a5a', water: '#5fb2ff' },
    crimson:  { name: 'Crimson',  bg: '#0e0809', panel: '#190f12', panel2: '#25161a', line: '#311d22', txt: '#f3e8ea', dim: '#9a8187', acc: '#ff5d6c', ok: '#3ddc97', warn: '#ffb84d', bad: '#ff8a5c', water: '#4da3ff' },
    daylight: { name: 'Daylight', bg: '#eef1f6', panel: '#ffffff', panel2: '#e8ecf3', line: '#dde2eb', txt: '#151922', dim: '#667085', acc: '#4a63e0', ok: '#14a06a', warn: '#c97c06', bad: '#dc3545', water: '#2f86e8', light: true },
  };
  const ACCENTS = ['#6c8cff', '#9a86ff', '#3ddc97', '#2ec4d6', '#ffb84d', '#ff7a45', '#ff5d6c', '#f06bd0'];
  const KEY = 'burner-theme';
  const get = () => { try { return Object.assign({ preset: 'burner' }, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return { preset: 'burner' }; } };
  // Readable text on a colored button: dark text on light colors, white on dark ones.
  const onColor = (hex) => {
    const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 165 ? '#0b0d12' : '#ffffff';
  };
  function apply(t = get()) {
    const P = Object.assign({}, PRESETS[t.preset] || PRESETS.burner);
    if (t.acc) P.acc = t.acc;
    if (t.ok) P.ok = t.ok;
    const st = document.documentElement.style;
    for (const k of ['bg', 'panel', 'panel2', 'line', 'txt', 'dim', 'acc', 'ok', 'warn', 'bad', 'water']) st.setProperty('--' + k, P[k]);
    st.setProperty('--acc-txt', onColor(P.acc));
    st.setProperty('--ok-txt', onColor(P.ok));
    document.documentElement.classList.toggle('light', !!P.light);
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', P.panel);
  }
  function set(patch) { const t = Object.assign(get(), patch); for (const k in t) if (t[k] == null) delete t[k]; try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {} apply(t); }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} apply(); }
  window.Theme = { PRESETS, ACCENTS, get, set, apply, reset };
  apply();
})();
