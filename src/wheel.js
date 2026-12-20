// The dial: two horizontal reels floating at the bottom of the screen, rolled sideways.
// The lower reel holds the main tabs, the upper reel the open tab's sections. Swipe to roll (it keeps a little
// momentum), it's notched (sticks at each item and clicks over to the next), and whatever stops in the center
// window is selected. Tap an item to roll it to the center.
(function (root) {
  // Haptics: the Android app exposes the phone's own click feedback; elsewhere fall back to a short vibration.
  const buzz = (kind) => {
    try {
      const H = root.BurnerHaptics;
      if (H) { kind === 'select' ? H.select() : H.tick(); return; }
      if (navigator.vibrate) navigator.vibrate(kind === 'select' ? 18 : 6);
    } catch (e) {}
  };
  // Notches: while you drag, the reel sticks near each item and clicks over to the next.
  const notch = (raw, w) => {
    const k = Math.round(raw / w), f = raw / w - k; // f in -0.5..0.5 around the nearest notch
    return (k + 0.5 * Math.sign(f) * Math.pow(Math.abs(f) * 2, 2.6)) * w;
  };
  
  // One reel. items: [{ id, html }], each shown once (no looping: it has two ends). off = how far it has
  // rolled in px: 0 puts the first item in the center, -(n-1)*w the last.
  // The page scroller behind the dial, and a short coast after a vertical swipe on the dial.
  const scroller = () => document.querySelector('main');
  let coastAnim = null;
  function coast(v) {
    if (coastAnim) cancelAnimationFrame(coastAnim);
    const sc = scroller(); if (!sc || Math.abs(v) < 0.05) return;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(40, now - last); last = now;
      sc.scrollTop -= v * dt; v *= Math.pow(0.995, dt);
      coastAnim = Math.abs(v) > 0.03 ? requestAnimationFrame(step) : null;
    };
    coastAnim = requestAnimationFrame(step);
  }
  addEventListener('pointerdown', () => { if (coastAnim) { cancelAnimationFrame(coastAnim); coastAnim = null; } }, true);

  function Reel(host, cls, w, onSelect, onTick) {
    const el = document.createElement('div');
    el.className = 'reel ' + cls;
    host.appendChild(el);
    const r = { el, w, items: [], off: 0, raw: 0, sel: null, vel: 0, anim: null, lastTop: null, key: '', nodes: [] };
    const minOff = () => -(r.items.length - 1) * w;
    const clamp = (o) => Math.max(minOff(), Math.min(0, o));
    // Past an end it gives a little, like pulling against a stop.
    const band = (o) => { const c = clamp(o); return c + (o - c) * 0.3; };

    r.setItems = (items, selId) => {
      const key = items.map((i) => i.id).join('|');
      if (key === r.key) { // same set: just refresh labels (badges)
        r.nodes.forEach((n, i) => { const lab = n.firstChild; if (lab.innerHTML !== items[i].html) lab.innerHTML = items[i].html; });
        r.items = items; return;
      }
      r.key = key; r.items = items; el.innerHTML = ''; r.nodes = [];
      items.forEach((it, i) => {
        const d = document.createElement('div');
        d.className = 'ri'; d.dataset.i = i; d.dataset.id = it.id;
        d.innerHTML = `<span class="rl">${it.html}</span>`;
        el.appendChild(d); r.nodes.push(d);
      });
      r.sel = null; if (items.length) r.jump(selId);
    };
    const topAt = (off) => Math.max(0, Math.min(r.items.length - 1, Math.round(-off / w)));
    r.idAt = (off) => (r.items.length ? r.items[topAt(off)].id : null);
    r.paint = () => {
      const half = (el.clientWidth || 400) / 2, top = topAt(r.off);
      r.nodes.forEach((n, i) => {
        const x = i * w + r.off, t = Math.max(-1, Math.min(1, x / half)); // -1 left edge .. 1 right edge
        n.style.transform = `translateX(${x}px) rotateY(${t * 35}deg) scale(${1 - 0.15 * Math.abs(t)})`;
        n.style.opacity = String(Math.max(0, 1 - 0.6 * t * t));
        n.classList.toggle('top', i === top);
      });
      if (top !== r.lastTop) { const first = r.lastTop === null; r.lastTop = top; if (!first) { onTick(); buzz('tick'); } }
    };
    r.targetFor = (id) => { const i = r.items.findIndex((x) => x.id === id); return i < 0 ? null : -i * w; };
    function stop() { if (r.anim) cancelAnimationFrame(r.anim); r.anim = null; r.vel = 0; }
    r.stop = stop;
    r.jump = (id) => { const t = r.targetFor(id); if (t === null) return; stop(); r.off = r.raw = t; r.sel = id; r.lastTop = null; r.paint(); };
    // Roll to an offset: quick, with a small seat-in at the end, then a firm click and select.
    r.rollTo = (target, quiet) => {
      stop();
      const from = r.off, d = target - from, ms = Math.min(460, 140 + Math.abs(d) * 0.9), t0 = performance.now();
      const ease = (x) => { const c = 0.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
      const step = (now) => {
        const x = Math.min(1, (now - t0) / ms);
        r.off = from + d * ease(x); r.paint();
        if (x < 1) r.anim = requestAnimationFrame(step);
        else { r.anim = null; r.off = r.raw = target; r.paint(); buzz('select'); settle(quiet); }
      };
      r.anim = requestAnimationFrame(step);
    };
    r.snap = () => r.rollTo(clamp(Math.round(r.raw / w) * w));
    r.select = (id, quiet) => { const t = r.targetFor(id); if (t !== null && (id !== r.sel || Math.abs(t - r.off) > 0.5)) r.rollTo(t, quiet || id === r.sel); };
    // Let go with some speed: coast through the notches, slow down (or hit an end), then snap.
    r.fling = (v) => {
      stop(); r.vel = v; r.raw = r.off; let last = performance.now();
      const step = (now) => {
        const dt = Math.min(40, now - last); last = now;
        r.raw += r.vel * dt; r.vel *= Math.pow(0.991, dt);
        if (r.raw !== clamp(r.raw)) { r.raw = clamp(r.raw); r.vel = 0; }
        r.off = notch(r.raw, w); r.paint();
        if (Math.abs(r.vel) > 0.06) r.anim = requestAnimationFrame(step);
        else { r.anim = null; r.snap(); }
      };
      r.anim = requestAnimationFrame(step);
    };
    function settle(quiet) {
      const id = r.idAt(r.off);
      if (id !== r.sel) { r.sel = id; if (!quiet) onSelect(id); }
    }

    // Touch / mouse.
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (!r.items.length) return;
      stop(); r.raw = r.off;
      drag = { x: e.clientX, y: e.clientY, last: e.clientX, lastY: e.clientY, t: performance.now(), v: 0, vy: 0, moved: 0, id: e.pointerId, axis: null };
      el.setPointerCapture(e.pointerId); e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      // Axis lock: a mostly-vertical swipe that starts on the dial scrolls the page behind it instead.
      if (!drag.axis) {
        const ax = Math.abs(e.clientX - drag.x), ay = Math.abs(e.clientY - drag.y);
        if (Math.max(ax, ay) < 8) return;
        drag.axis = ay > ax ? 'y' : 'x';
        if (drag.axis === 'y') { r.snap(); drag.lastY = e.clientY; drag.t = performance.now(); return; }
      }
      if (drag.axis === 'y') {
        const dy = e.clientY - drag.lastY, now = performance.now(), dt = Math.max(1, now - drag.t);
        drag.lastY = e.clientY; drag.t = now; drag.vy = 0.6 * drag.vy + 0.4 * (dy / dt);
        const sc = scroller(); if (sc) sc.scrollTop -= dy;
        return;
      }
      const dx = e.clientX - drag.last, now = performance.now(), dt = Math.max(1, now - drag.t);
      drag.last = e.clientX; drag.t = now; drag.moved += Math.abs(dx);
      drag.v = 0.6 * drag.v + 0.4 * (dx / dt);
      r.raw += dx;
      const c = clamp(r.raw);
      r.off = c === r.raw ? notch(r.raw, w) : band(r.raw); r.paint();
    });
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.axis === 'y') { coast(drag.vy); drag = null; return; }
      if (e.type === 'pointercancel') { r.raw = clamp(r.raw); r.snap(); drag = null; return; }
      if (drag.moved < 6 && Math.abs(e.clientX - drag.x) < 10) {
        // A tap: roll the tapped item to the center.
        const b = el.getBoundingClientRect(), tx = e.clientX - (b.left + b.width / 2);
        const i = Math.max(0, Math.min(r.items.length - 1, Math.round((tx - r.off) / w)));
        r.rollTo(-i * w);
      } else if (Math.abs(drag.v) > 0.15 && r.raw === clamp(r.raw)) r.fling(Math.max(-2, Math.min(2, drag.v)));
      else { r.raw = clamp(r.raw); r.snap(); }
      drag = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { const sc = scroller(); if (sc) sc.scrollTop += e.deltaY; return; } const d = e.deltaX; r.rollTo(clamp((Math.round(r.off / w) + (d > 0 ? -1 : 1)) * w)); }, { passive: false });
    return r;
  }

  function Dial(host, opts) {
    host.innerHTML = '<div class="window"></div><div class="needle"></div>';
    const tick = () => { host.classList.remove('tick'); void host.offsetWidth; host.classList.add('tick'); };
    const subs = Reel(host, 'subs', opts.subW || 100, (id) => opts.onSub(id), tick);
    const main = Reel(host, 'main', opts.mainW || 92, (id) => opts.onMain(id), tick);
    // Scrolling down tucks the section reel away so the dial covers less; scrolling up (or reaching the top) brings it back.
    const sc = scroller();
    if (sc) {
      let y = sc.scrollTop;
      sc.addEventListener('scroll', () => {
        const ny = sc.scrollTop, d = ny - y;
        if (ny < 40 || d < -12) { host.classList.remove('tucked'); y = ny; }
        else if (d > 12) { host.classList.add('tucked'); y = ny; }
      }, { passive: true });
    }
    const untuck = () => host.classList.remove('tucked');
    // How much of the screen the dial covers (its height + gap from the bottom), as --dialh for the page's
    // bottom padding and the chats' pinned reply bar, kept in step as the section reel tucks/untucks.
    const measure = () => { const b = host.getBoundingClientRect(); if (b.height) { const h = Math.round(innerHeight - b.top) + 'px', st = document.documentElement.style; st.setProperty('--dialh', h); if (!host.classList.contains('tucked')) st.setProperty('--dialpad', h); } };
    if (root.ResizeObserver) new ResizeObserver(measure).observe(host);
    addEventListener('resize', measure); measure();
    return {
      setMain: (items, sel) => main.setItems(items, sel),
      untuck,
      setSubs: (items, sel) => { subs.setItems(items, sel); host.classList.toggle('nosubs', !items.length); },
      selectMain: (id) => main.select(id, true),
      selectSub: (id) => subs.select(id, true),
      hub: () => {},
    };
  }
  root.Wheel = { Dial };
})(typeof window !== 'undefined' ? window : globalThis);
