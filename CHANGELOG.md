# Changelog

All notable changes to Tessera are listed here. Versions follow [Semantic Versioning](https://semver.org): MAJOR.MINOR.PATCH.

- **Patch** (1.0.1): bug fixes, no visible change in how things work.
- **Minor** (1.1.0): new features that don't break anything.
- **Major** (2.0.0): changes that break saved settings or change how existing features behave.

The version shown in the app comes from `package.json`.

## 1.1.0

- About window: the rings background slowly zooms in when the window opens (skipped if your system is set to reduce motion).
- About window: no border around the image, only around the text area.
- The app name next to the logo is semibold.
- Sheet direction defaults to Auto, which picks the orientation that needs the fewest sheets (the default 500 × 400 mm print now takes 4 sheets instead of 6).

## 1.0.0 (30 November 2026)

First public release.

- Split any image into page-sized tiles to print and tape together into one large print.
- Two ways to size the print: pick a size (A0 to A4, US, photo sizes or custom), or pick how many sheets to use.
- Printer border per side, with a printable border test page, plus optional overlap for gluing.
- Suggests a slightly smaller size when that saves sheets (for example A4 on A4 with a printer border).
- Move, zoom, rotate and position the image; move the poster on the sheets.
- Print quality indicator (dpi) with a suggested fix when quality is low.
- Export a PDF, or a ZIP of JPEGs, with optional cut lines and sheet labels, at 150, 200 or 300 dpi.
- Units in mm, cm or inches; light and dark mode.
- About, How it works and Privacy policy windows.
- Warns before a refresh or closing the tab would lose an image you opened.
- Runs entirely in the browser: no uploads, no cookies, no analytics.
