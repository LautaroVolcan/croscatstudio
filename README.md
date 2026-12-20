# croscat studio · website

Static site (HTML, CSS and JS, no build step) for GitHub Pages.

## Structure

```
index.html
css/styles.css      dark palette v2, typography, layout
js/hero.js          hero: WebGL2 particles + lens
assets/img/         images used by the site
assets/source/      Magnific originals (not committed)
```

## Run locally

The hero textures don't load from a double-clicked file; serve the folder:

```
python3 -m http.server 8000
```

then open http://localhost:8000

## Hero

- The robot photo (`robot-hero.webp`) is turned into particles; brightness sets each dot's size.
- `robot-depth.png` (Magnific depth map) drives the parallax: closer parts move more with the mouse.
- The lens follows the cursor and shows the real photo; with no mouse it roams over the head.
- On scroll the robot breaks up towards the top right, like the logo dot.
- Without WebGL2 the static photo is shown. With "reduce motion" there is no intro and no automatic movement.

Tweakable values live in `CONFIG` at the top of `js/hero.js`.

## Image source

Magnific, space "croscat studio": node "Robot A — Rim light carmesí" and its depth map.
