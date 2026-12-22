// Home-screen wallpapers: a few plain ones (gradient, plain, black) or your own photo.
(function () {
  const WALLS = { glow: 'Gradient', plain: 'Plain', black: 'Black', photo: 'Your photo' }; // basic only: no themed art (owner's request)
  // Your own photo: picked from the phone, shrunk to fit a phone screen and kept in localStorage 'wallimg'.
  const IMG = 'wallimg';
  const photo = () => { try { return localStorage.getItem(IMG) || ''; } catch (e) { return ''; } };
  function usePhoto() { const d = photo(); document.documentElement.style.setProperty('--wallimg', d ? `url("${d}")` : 'none'); }
  function upload(file) {
    return new Promise((ok, fail) => {
      if (!file || !/^image\//.test(file.type || 'image/')) return fail(new Error('Not a picture'));
      const r = new FileReader();
      r.onerror = () => fail(new Error("Couldn't read that file"));
      r.onload = () => { const im = new Image(); im.onerror = () => fail(new Error("Couldn't open that picture")); im.onload = () => {
        const max = 1280, k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        let d = c.toDataURL('image/jpeg', 0.82);
        if (d.length > 1.5e6) d = c.toDataURL('image/jpeg', 0.6);
        try { localStorage.setItem(IMG, d); } catch (e) { return fail(new Error('Not enough space to keep that picture')); }
        usePhoto(); set('photo'); ok();
      }; im.src = r.result; };
      r.readAsDataURL(file);
    });
  }
  function get() { try { const w = localStorage.getItem('wall'); return w in WALLS && (w !== 'photo' || photo()) ? w : 'glow'; } catch (e) { return 'glow'; } }
  function apply(w) { document.body.dataset.wall = w || get(); }
  function set(w) { try { localStorage.setItem('wall', w); } catch (e) {} apply(w); }
  usePhoto();
  window.Wall = { WALLS, get, set, apply, upload, hasPhoto: () => !!photo() };
  if (document.body) apply(); else document.addEventListener('DOMContentLoaded', () => apply());
})();
