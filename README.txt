# UFSL Scrutiny Pro — Multi-page package

## Start here
Open `index.html` in Chrome. Upload the portal listing, boundary schedules and QGIS project files (or ZIP archives). After the upload workflow completes, the application opens the dashboard.

## Separate pages
Each tool has its own HTML page. The top navigation links every page to the others:
- `dashboard.html`
- `block-scrutiny.html`
- `boundary-register.html`
- `boundary-listing.html`
- `gis-checks.html`
- `jso-coverage.html`
- `merge-totals.html`
- `verification.html`
- `convert-export.html`
- `ufs-to-csv.html`
- `schedule-generator.html`
- `manual-observations.html`
- `observation-register.html`
- `iv-numbering.html`
- `status-centre.html`
- `block-boundary.html`

## Files and styles
`UFSL-Core.html` contains the original application, embedded application scripts and embedded styles. `assets/ufsl-pages.css` provides the shared multi-page navigation and responsive page shell. All pages load the same core so the existing scrutiny logic is not forked into separate versions.

## Important
Keep `UFSL-Core.html` and the `assets` folder beside the page HTML files. Do not move or rename files individually. The app runs locally in the browser; use Chrome for folder and ZIP upload support.
