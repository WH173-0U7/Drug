// Home-screen wallpapers, drawn in code (no image files): a seeded city skyline at night, rain on glass, smoke, a glow, or plain.
(function () {
  const WALLS = { city: 'City at night', rain: 'Rain', smoke: 'Smoke', glow: 'Glow', plain: 'Plain' };
  function skyline(day) {
    let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const W = 400, H = 420; let back = '', front = '', win = '';
    for (let x = -10; x < W; ) { const w = 18 + R() * 30, h = 150 + R() * 140; back += `<rect x="${x.toFixed(0)}" y="${(H - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`; x += w + 2; }
    for (let x = -6; x < W; ) {
      const w = 26 + R() * 40, h = 90 + R() * 210, y = H - h; front += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}"/>`;
      if (R() < 0.3) front += `<rect x="${(x + w / 2 - 1).toFixed(0)}" y="${(y - 14).toFixed(0)}" width="2" height="14"/>`;
      for (let wy = y + 8; wy < H - 6; wy += 9) for (let wx = x + 5; wx < x + w - 6; wx += 8) if (R() < 0.22) win += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="3" height="4" fill-opacity="${(0.35 + R() * 0.6).toFixed(2)}"/>`;
      x += w + 3;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice"><g fill="${day ? '#b9c6d8' : '#141a2e'}">${back}</g><g fill="${day ? '#94a5bd' : '#0b0f1c'}">${front}</g><g fill="${day ? '#dfe8f3' : '#ffcf7a'}">${win}</g></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }
  function get() { try { const w = localStorage.getItem('wall'); return w in WALLS ? w : 'city'; } catch (e) { return 'city'; } }
  function apply(w) { document.body.dataset.wall = w || get(); }
  function set(w) { try { localStorage.setItem('wall', w); } catch (e) {} apply(w); }
  document.documentElement.style.setProperty('--skyline', skyline());
  document.documentElement.style.setProperty('--skyday', skyline(true)); // the light theme gets the same city by day
  window.Wall = { WALLS, get, set, apply };
  if (document.body) apply(); else document.addEventListener('DOMContentLoaded', () => apply());
})();
