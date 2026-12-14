# Tessera

**Print big pictures on a small printer.** Tessera splits one image into page-sized tiles that you print at home and tape together into one large print. For example, an A3 poster from A4 sheets on a printer that can't print borderless.

**[Open Tessera →](https://rahul-sudha.github.io/tessera/)**

![Tessera with a 400 × 500 mm print split across four A4 sheets](docs/screenshots/app-light.webp)

| Dark mode | About | How it works |
|---|---|---|
| ![Tessera in dark mode](docs/screenshots/app-dark.webp) | ![The About window](docs/screenshots/about.webp) | ![The How it works window](docs/screenshots/how-it-works.webp) |

<sub>Screenshots show a photo by [Resource Database](https://unsplash.com/@resourcedatabase) on [Unsplash](https://unsplash.com/photos/white-bench-on-stone-steps-ee6koCGO6Wg).</sub>

## Why I built this

You can do this in Photoshop: set up a document at poster size, draw a slice for each sheet, allow for the edge your printer can't print, export the slices and print them one by one. It works, but it's slow. Photoshop takes a while to open, the slice maths is fiddly, and you redo it all whenever the size or the paper changes.

Tessera does it in one step. Open the page, drop in an image, and it's already split into sheets that allow for your printer. Export one PDF and print.

Everything runs in the browser. Images never leave your machine: no uploads, no account, no ads.

A tessera is one small piece of a mosaic. Each sheet you print is one.

See [CHANGELOG.md](CHANGELOG.md) for what's new.

## Run it

Needs Node 22.23.4 or newer (Astro 7).

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # static site in dist/
npm test          # layout maths
```

`dist/` is plain static files, so it can be hosted on Netlify, Vercel, GitHub Pages or anywhere else.

## How it works

Two ways to size the print:

- **Choose a size**: pick A0 to A4, Tabloid or a custom size in mm. Tessera works out how many sheets it needs and which sheet direction uses the fewest.
- **Choose sheet count**: say how many sheets you want to use. Tessera tries every arrangement in both sheet directions and picks the biggest print those sheets can make.

Printer settings:

- **Printer border**: the strip your printer can't print. It can be the same on all sides or set per side, because many printers leave a bigger bottom edge. The "border test page" link downloads a PDF with mm rulers on each edge. Print it and the first number you can see on each side is that side's border.
- **Overlap**: neighbouring sheets repeat this strip, so you can glue one under the next.

Canvas and layout:

- **Drag target**: the canvas toolbar switches between dragging the **image** (the crop inside the poster) and the **poster** (where it sits on the sheets). Scroll or pinch anywhere on the canvas to zoom the image.
- **Position on sheets**: when the sheets cover more than the poster, snap it to any of nine spots (centred by default) or drag it freely.
- **Font**: Inter is bundled from npm (`@fontsource-variable/inter`), so every visitor sees the same type without a request to Google.
- **Units**: the settings menu (gear icon) switches between mm, cm and inches. Values are always stored in mm.

Export:

- **PDF**: one sheet per page, with the image placed exactly inside the printable area. Includes optional trim marks, pink dashed cut lines on the overlap edge, and sheet numbers in the border.
- **Tiles (.zip)**: one JPEG per sheet at the chosen dpi, with the dpi stored in the file so photo apps can print it at its real size. No cut lines or labels.

### Assembling

1. Print at **100% / Actual size**, never "Fit to page".
2. Trim the white border on the poster's outer edges.
3. On sheets with a pink dashed line, cut along it and lay that edge over the neighbouring sheet, lining up the image.

## Code map

```
src/
  pages/index.astro     page shell: top bar, canvas, sidebar
  styles/global.css     theme (light/dark), layout
  lib/paper.ts          paper sizes
  lib/units.ts          mm / cm / inch conversion
  lib/state.ts          app state + localStorage persistence
  lib/layout.ts         all the maths: sheet counts, poster size, image placement (pure, tested)
  lib/render.ts         draws a tile to a canvas
  lib/export.ts         PDF, ZIP and border-test page (jsPDF, JSZip, lazy-loaded)
  app/main.ts           wires it together: image loading, exports, stats
  app/preview.ts        canvas preview: grid overlay, drag to pan, wheel/pinch to zoom, hover info
  app/sidebar.ts        two-way binding of controls to state
  app/popovers.ts       anchored help and settings popovers
  components/Icon.astro short names for Microsoft Fluent UI System Icons (@fluentui/svg-icons)
  app/sample.ts         drawn fallback if the sample photo fails to load
public/sample.jpg             default sample image (photo by Rahul Sudhakaran)
tests/layout.test.ts    layout maths tests (node --test)
```

## Releasing a new version

1. Add a section for the new version at the top of `CHANGELOG.md` and commit it. `npm version` refuses to run with uncommitted changes.
2. Bump the version: `npm version patch` (1.0.1), `npm version minor` (1.1.0) or `npm version major` (2.0.0). This updates `package.json`, commits it and creates a matching git tag such as `v1.0.1`.
3. Push the commit and the tag: `git push --follow-tags`.

The app reads its version from `package.json`, so the About window and Settings menu update automatically.

## Licence

The code is released under the [MIT License](LICENSE): you can use, copy, modify and share it, as long as you keep the copyright notice.

The images and logo are **not** covered by the MIT License and remain all rights reserved:

- `public/sample.jpg`: magnolia photo by Rahul Sudhakaran.
- `public/about-hero.jpg`: background designed by Rahul Sudhakaran.
- The Tessera logo (`public/favicon.svg`, `public/apple-touch-icon.png` and the logo in `src/pages/index.astro`).
- The screenshots in `docs/screenshots/`. The photo shown in them is by Resource Database, used under the [Unsplash License](https://unsplash.com/license).

If you fork Tessera, please replace these with your own.

## Publishing

Every push to `main` builds the site, runs the tests and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). One-time setup in the repository: Settings → Pages → Source: **GitHub Actions**.

The site lives under `/tessera/`, set as `base` in `astro.config.mjs`, so the local dev server is at http://localhost:4322/tessera/ too.
