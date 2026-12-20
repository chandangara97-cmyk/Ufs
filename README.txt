# UFSL Scrutiny Pro — Singularity Edition

## Start
Open `index.html` in Chrome or Edge.

## Included
- Shared application engine: `UFSL-Core.html`.
- Separate entry pages for each scrutiny tool.
- Shared responsive wrapper styling in `assets/ufsl-pages.css`.
- A unified dark, high-contrast Singularity visual system embedded in the core.
- Existing scrutiny scripts, upload workflows, and tool routing retained.

## Tool pages
`index.html` (Upload), `dashboard.html`, `block-scrutiny.html`, `boundary-register.html`, `boundary-listing.html`, `gis-checks.html`, `jso-coverage.html`, `merge-totals.html`, `verification.html`, `convert-export.html`, `ufs-to-csv.html`, `schedule-generator.html`, `manual-observations.html`, `observation-register.html`, `iv-numbering.html`, `status-centre.html`, and `block-boundary.html`.

## Architecture
Each page opens the same `UFSL-Core.html` with a tool-specific URL hash. This keeps processing logic centralised. Keep `UFSL-Core.html` and the `assets` folder beside all entry pages.

## Uploads
The intake screen retains folder upload, ZIP upload, and individual-file upload workflows. Files are processed locally by the browser according to the existing application workflow.

## Change scope
This package is a visual and presentation refresh. It intentionally does not rewrite scrutiny algorithms or data-processing routines. Validate operational workflows with representative copies of your data before using the package for official work.
