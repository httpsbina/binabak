# Binafsha Bakhramova

A personal atlas for GitHub Pages, with four research and software plates, a downloadable résumé, and original field photographs.

## Preview

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open <http://127.0.0.1:4173/>. No build step or backend is required. The site uses relative paths so it can also be served from a repository subpath.

## Site files

- `index.html` contains the portfolio, including all case studies and gallery captions.
- `assets/app.css` and `assets/app.js` provide the layout, sticky navigation, and optional map interaction.
- `assets/districts.js` recombines districts. `assets/terrain.js` projects the model and contour field into 3D. The still frames in `assets/atlas/` are renders of the same scene.
- `assets/photos/web/` holds the original photo library’s WebP variants.
- `assets/projects/screens/` holds WebP captures from the [research dashboard](https://httpsbina.github.io/gerrymander-detector/), the Blue Hill Avenue map’s labeled demo state, the archived TBCA app and [team report](https://httpsbina.github.io/26su-TBCA/team_posts/phase2post/), and the Husky Marketplace project review and [Vercel sign-in](https://husky-marketplace.vercel.app/).
- `assets/resume.pdf` is the public résumé linked from the site.
- `assets/common-senses/live-map.html` is the standalone Blue Hill Avenue map.
- `DESIGN.md` documents the typography, colors, layout, and motion.

## Checks

```sh
node --check assets/app.js
node scripts/check-site.mjs
node scripts/stamp-assets.mjs
```

The stamp script updates the CSS and JavaScript cache keys in `index.html`. Run it after editing those assets.

With the preview server running and Playwright installed, run `node scripts/check-browser.cjs`. Set `PLAYWRIGHT_MODULE` or `CHROMIUM_EXECUTABLE` to use an existing local installation. Set `REVIEW_ARTIFACTS` to choose a screenshot directory.

The `redesign` branch can be previewed locally. GitHub Pages publishes from `main`.
