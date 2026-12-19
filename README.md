# Back Room

Offline-first mobile tycoon game: buy generic ingredients, cook product, sell it across districts while managing heat. Uses real drug names and story events loosely based on real cases, but production is abstract (generic inputs, no real chemistry).

## Run
Any static server works, e.g. `python3 -m http.server` then open `http://localhost:8000`.
On Android, open the hosted URL in Chrome and use **Add to Home screen**; it then runs fully offline.

## Ship an update
Edit the code, bump `CACHE` in `sw.js`, push to GitHub. Installed copies pick up the new version the next time they're opened online.
(Enable GitHub Pages on the main branch to host it.)

## Test
`node test.js`
