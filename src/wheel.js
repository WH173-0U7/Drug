// The dial: a half wheel docked at the bottom of the screen, spun like a roulette.
// Two rings share one center: the inner ring holds the main tabs, the outer ring the open tab's sections.
// Spin with a thumb (it keeps momentum, ticks past each slot, then snaps); tap an item to spin it to the top.
// Whatever sits under the pointer at the top when it stops is selected.
(function (root) {
  const TAU = 360;
  const norm = (a) => ((a % TAU) + TAU) % TAU;
  const shortest = (a) => { a = norm(a); return a > 180 ? a - TAU : a; };
  // Haptics: the Android app exposes the phone's own click feedback; elsewhere fall back to a short vibration.
  const buzz = (kind) => {
    try {
      const H = root.BurnerHaptics;
      if (H) { kind === 'select' ? H.select() : H.tick(); return; }
      if (navigator.vibrate) navigator.vibrate(kind === 'select' ? 18 : 6);
    } catch (e) {}
  };
  // Detents: while you turn it, the ring sticks near each section and clicks over to the next,
  // like a notched knob. raw = where your thumb has turned it; the ring shows the notched position.
  const notch = (raw, slot) => {
    const k = Math.round(raw / slot), f = raw / slot - k; // f in -0.5..0.5 around the nearest notch
    return (k + 0.5 * Math.sign(f) * Math.pow(Math.abs(f) * 2, 2.6)) * slot;
  };

  // One ring. items: [{ id, html }]. Items repeat around the full circle so it spins forever.
  function Ring(host, radius, cls, onSelect, onTick, minDeg) {
    const el = document.createElement('div');
    el.className = 'ring ' + cls;
    host.appendChild(el);
    const r = { el, radius, items: [], slot: 36, slots: 10, rot: 0, raw: 0, sel: null, vel: 0, anim: null, lastTick: 0, key: '' };

    r.setItems = (items, selId) => {
      const key = items.map((i) => i.id).join('|');
      if (key === r.key) { // same set: just refresh labels (badges)
        el.querySelectorAll('.wi').forEach((n) => { const it = items[+n.dataset.i % items.length]; const lab = n.querySelector('.wl'); if (lab.innerHTML !== it.html) lab.innerHTML = it.html; });
        r.items = items; return;
      }
      r.key = key; r.items = items;
      el.innerHTML = '';
      if (!items.length) { r.sel = null; el.classList.add('empty'); return; }
      el.classList.remove('empty');
      const n = items.length, rep = Math.max(1, Math.floor(TAU / (n * minDeg))); // repeat items to fill the circle, never closer than minDeg
      r.slots = n * rep; r.slot = TAU / r.slots;
      for (let i = 0; i < r.slots; i++) {
        const it = items[i % n], d = document.createElement('div');
        d.className = 'wi'; d.dataset.i = i; d.dataset.id = it.id;
        d.style.transform = `rotate(${i * r.slot}deg) translateY(${-radius}px)`;
        d.innerHTML = `<span class="wl">${it.html}</span>`;
        el.appendChild(d);
      }
      r.sel = null; r.jump(selId);
    };
    // Which slot is at the top for a given rotation.
    r.slotAt = (rot) => ((Math.round(-rot / r.slot) % r.slots) + r.slots) % r.slots;
    r.idAt = (rot) => (r.items.length ? r.items[r.slotAt(rot) % r.items.length].id : null);
    r.paint = () => {
      el.style.transform = `rotate(${r.rot}deg)`;
      const top = r.slotAt(r.rot);
      if (top !== r.lastTick) { r.lastTick = top; onTick(); buzz('tick'); }
      el.querySelectorAll('.wi').forEach((n) => n.classList.toggle('top', +n.dataset.i === top));
    };
    // Nearest rotation (from where it is now) that puts item id at the top.
    r.targetFor = (id) => {
      let best = null;
      for (let i = 0; i < r.slots; i++) {
        if (r.items[i % r.items.length].id !== id) continue;
        const t = r.rot + shortest(-i * r.slot - r.rot);
        if (best === null || Math.abs(t - r.rot) < Math.abs(best - r.rot)) best = t;
      }
      return best;
    };
    r.jump = (id) => { const t = r.targetFor(id); if (t === null) return; stop(); r.rot = r.raw = t; r.sel = id; r.lastTick = r.slotAt(t); r.paint(); };
    function stop() { if (r.anim) cancelAnimationFrame(r.anim); r.anim = null; r.vel = 0; }
    r.stop = stop;
    // Ease to a rotation with a little roulette wobble at the end, then select.
    r.spinTo = (target, quiet) => {
      stop();
      const from = r.rot, d = target - from, ms = Math.min(520, 140 + Math.abs(d) * 1.6), t0 = performance.now();
      const ease = (x) => { const c = 0.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }; // quick, with a small seat-in at the end
      const step = (now) => {
        const x = Math.min(1, (now - t0) / ms);
        r.rot = from + d * ease(x); r.paint();
        if (x < 1) r.anim = requestAnimationFrame(step);
        else { r.anim = null; r.rot = r.raw = target; r.paint(); buzz('select'); settle(quiet); }
      };
      r.anim = requestAnimationFrame(step);
    };
    r.select = (id, quiet) => { const t = r.targetFor(id); if (t !== null && id !== r.sel) r.spinTo(t, quiet); else if (t !== null && Math.abs(t - r.rot) > 0.5) r.spinTo(t, true); };
    // Let go with some speed: coast, slow down, then snap to the nearest slot.
    r.fling = (v) => {
      stop(); r.vel = v; r.raw = r.rot; let last = performance.now();
      const step = (now) => {
        const dt = Math.min(40, now - last); last = now;
        r.raw += r.vel * dt; r.vel *= Math.pow(0.991, dt); r.rot = notch(r.raw, r.slot); r.paint();
        if (Math.abs(r.vel) > 0.05) r.anim = requestAnimationFrame(step);
        else { r.anim = null; r.spinTo(Math.round(r.raw / r.slot) * r.slot); }
      };
      r.anim = requestAnimationFrame(step);
    };
    function settle(quiet) {
      const id = r.idAt(r.rot);
      if (id !== r.sel) { r.sel = id; if (!quiet) onSelect(id); }
    }
    return r;
  }

  function Dial(host, opts) {
    host.innerHTML = '<div class="disc"></div><div class="needle"></div><div class="hub"></div>';
    const tick = () => {
      host.classList.remove('tick'); void host.offsetWidth; host.classList.add('tick');
    };
    const inner = Ring(host, opts.inner, 'main', (id) => opts.onMain(id), tick, 44);
    const outer = Ring(host, opts.outer, 'subs', (id) => opts.onSub(id), tick, 34);
    const center = () => { const b = host.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.bottom - opts.drop }; };
    const angle = (e, c) => Math.atan2(e.clientX - c.x, c.y - e.clientY) * 180 / Math.PI; // 0 = straight up, clockwise +
    let drag = null;
    host.addEventListener('pointerdown', (e) => {
      const c = center(), d = Math.hypot(e.clientX - c.x, e.clientY - c.y);
      if (d > opts.outer + 34 || d < 30) return;
      const ring = d > (opts.inner + opts.outer) / 2 && outer.items.length ? outer : inner;
      ring.stop(); ring.raw = ring.rot;
      drag = { ring, c, a: angle(e, c), moved: 0, x: e.clientX, y: e.clientY, t: performance.now(), v: 0, id: e.pointerId };
      host.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    host.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const a = angle(e, drag.c), da = shortest(a - drag.a), now = performance.now(), dt = Math.max(1, now - drag.t);
      drag.a = a; drag.t = now; drag.moved += Math.abs(da);
      drag.v = 0.6 * drag.v + 0.4 * (da / dt);
      drag.ring.raw += da; drag.ring.rot = notch(drag.ring.raw, drag.ring.slot); drag.ring.paint();
    });
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { ring, c } = drag;
      if (drag.moved < 4 && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) {
        // A tap: spin whatever was tapped up to the pointer.
        const a = angle(e, c), slot = ((Math.round((a - ring.rot) / ring.slot) % ring.slots) + ring.slots) % ring.slots;
        if (ring.items.length) { const t = ring.rot + shortest(-slot * ring.slot - ring.rot); ring.spinTo(t); }
      } else if (Math.abs(drag.v) > 0.08) ring.fling(Math.max(-1.4, Math.min(1.4, drag.v)));
      else ring.spinTo(Math.round(ring.raw / ring.slot) * ring.slot);
      drag = null;
    };
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    // Mouse wheel / trackpad: one slot per notch.
    host.addEventListener('wheel', (e) => {
      e.preventDefault();
      const c = center(), d = Math.hypot(e.clientX - c.x, e.clientY - c.y);
      const ring = d > (opts.inner + opts.outer) / 2 && outer.items.length ? outer : inner;
      ring.spinTo((Math.round(ring.rot / ring.slot) + (e.deltaY > 0 ? -1 : 1)) * ring.slot);
    }, { passive: false });
    return {
      setMain: (items, sel) => inner.setItems(items, sel),
      setSubs: (items, sel) => { outer.setItems(items, sel); host.classList.toggle('nosubs', !items.length); },
      selectMain: (id) => inner.select(id, true),
      selectSub: (id) => outer.select(id, true),
      hub: (html) => { const h = host.querySelector('.hub'); if (h.innerHTML !== html) h.innerHTML = html; },
    };
  }
  root.Wheel = { Dial };
})(typeof window !== 'undefined' ? window : globalThis);
