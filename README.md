# croscat studio · website

Static site (HTML, CSS and JS, no build step) for GitHub Pages.

## Structure

```
index.html
css/styles.css      dark palette v2, typography, layout
js/hero.js          hero: WebGL2 particles + lens
js/dots.js          page-wide dot grid with cursor ripples
js/site.js          custom cursor, solid nav after the hero, placeholder links
assets/img/         images used by the site (logo-croscat-studio.svg = main logo)
favicon.svg         tab icon (the symbol), with favicon-32.png and apple-touch-icon.png as fallbacks
assets/fonts/       Croscat Ash (headlines, name) and Satoshi variable (body text)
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
- A soft band of light sweeps up and down the bust; each particle twinkles slightly.
- The lens follows the cursor over the robot and shows the real photo; elsewhere, or with no mouse, it roams over the head.
- On scroll the robot breaks up towards the top right, like the logo dot.
- Without WebGL2 the static photo is shown. With "reduce motion" there is no intro and no automatic movement.

Tweakable values live in `CONFIG` at the top of `js/hero.js` and `O` at the top of `js/dots.js`.

Behind the whole page there is a faint dot grid; moving the mouse sends ripples through it.

## Page

Hero, then a list of recent projects (plain rows that open the project in a new tab), then the footer.
The e-mail (info@croscatstudio.com) and social links are placeholders and go nowhere yet (`data-placeholder`).

## Cursor

The native cursor only shows over clickable things. Inside the hero the lens is the cursor: a small red ring over empty space that opens into the magnifier over the robot. Elsewhere a small red ring follows the pointer. Touch devices keep their normal behaviour.

## Image source

Magnific, space "croscat studio": node "Robot A — Rim light carmesí" and its depth map.
