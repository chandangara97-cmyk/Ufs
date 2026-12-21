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

## Block-wise Scrutiny Detail Page (new)
Selecting a block (Overview row, or a block under an observer's IV on the Dashboard) now opens a dedicated full-screen page instead of the in-dashboard block view.
- Header: Ward · IV · Block, town, observer, ID; large Errors / Warnings / Information counts plus Structures, Households, Corners.
- Every existing check, grouped: Boundary verification, Corner-point verification (with the 4-corner comparison), Household checks, Structure and owner checks, Landmark checks, Capture-time checks, Duplicate and missing records, other findings. Findings come straight from the existing engine (check / checkCards); no rule was rewritten. Suggested one-click fixes still work.
- Previous / Next block buttons (and the left/right arrow keys) follow the list you came from. Esc or Back returns to it. "Edit rows in editor" opens the original editor.
- Block KML viewer: a persistent side panel on desktop; on a phone it sits below the findings. Zoom, pan, pinch, hover/tap a corner point for coordinates, scale bar, area and perimeter, download that block's KML.

### KML upload and matching
Upload .kml, .kmz, or ZIPs containing them, on the Upload page (loose, in a folder, or inside a ZIP). They are kept in this browser and restored on reload.
A polygon is shown for a block only when its Ward, IV and Block all match exactly. They are read from, in this order: KML attributes (ExtendedData / description table: Ward, IV, Block), the Placemark name, folder names, then file path, e.g. `Ward04_IV02_Block015.kml` or a Placemark named "Ward 4 IV 2 Block 15". Leading zeros are ignored. If a KML has ward and block but no IV, it is used only when exactly one loaded block has that ward and block, and the panel says so. Otherwise the panel says no match; an unrelated polygon is never drawn.
No base map is loaded, so the viewer works offline.

### Navigation
The detail page adds one browser-history entry. "Back" (and the browser/phone Back button, or Esc) returns to the screen you came from: the IV list popup, the Overview, or the Dashboard. Blocks clicked in the post-upload "IV units needing correction" list (popup or Overview card) open the detail page directly, and Previous/Next steps through that list.

### IV list page (new)
After files are read, the app now opens the "IV units needing correction" list as its own page (`#tool=ivl`, entry file `iv-list.html`, nav link "IV list") instead of a pop-up. Each IV is a collapsible card; each block is one compact line (ward, block, errors, suggestions, main issue). Tap a block to open the block detail page; Back returns to this list. Sort, search, town filter and "Errors only" are at the top.
The block detail page is compact: only checks with findings are listed, identical findings are merged with their row numbers (e.g. "× 5 · Row 3, Row 7"), and clean checks are summarised in one line.

### KML is generated from your QGIS files (no KML upload needed)
Upload the town ZIP/folder as before (Portal Data, Schedules, `Shimla QGIS` with block_boundary.shp/.dbf/.prj ...). The block polygons are read from the QGIS `block_boundary` layer (fields b = block, w = ward, iv = IV unit) and a KML boundary is generated for every block, matched by Ward + IV + Block. Tested on Shimla.zip: 463 of 463 blocks matched.
- Block detail page: shows the generated polygon; "Download this block's KML" saves that block.
- "Download all block KMLs (ZIP)" (block page, and "Block KMLs (ZIP)" on the IV list page) creates `All_blocks.kml` (IV > Ward > Block folders) plus `Blocks/IV_xx/WardXX_IVXX_BlockXXX.kml`, one file per block, WGS84.
- The layer must be in WGS84 lon/lat (as in your files). A projected layer is skipped; re-save it in EPSG:4326.
- Ready-made .kml / .kmz files are still accepted and are matched by the same rules.


## Navigation and blank-page repair (20 Dec 2026)
- Unified the multipage router so IV List is activated as a first-class page and does not fall through the ordinary tab-button router.
- Made page activation explicitly hide/show the correct workspace section, including the IV List section.
- Added safe handling for URL hash decoding, page lifecycle events, and missing tool sections.
- Added a visible IV List render-error panel with a retry action instead of leaving a blank screen.
- Added a lightweight refresh check so the IV List redraws when block results are populated or restored after upload.
- Updated the central tab switcher to hide the dynamically-created IV List section when another tool is selected.
- Kept existing scrutiny checks, file readers, QGIS/KML matching, block detail viewer, and per-tool entry pages intact.

Validation performed: all application-authored inline JavaScript blocks pass Node syntax checks (bundled third-party spreadsheet/ZIP libraries excluded); all 18 routed workspace IDs are present in the core HTML. Test with representative town data before operational use.


NAVIGATION UPDATE (20 Dec 2026)
- Browser Back and Forward are no longer blocked by a history trap.
- Switching tools records the selected module in the URL history, so Back returns to the previous tool.
- The fixed Logout button remains available on every screen; Logout clears the local session as before.


READABILITY UPDATE (21 Dec 2026)
- Applied a calm warm-cream background with dark forest text to reduce glare.
- Increased base text, headings, labels, buttons, inputs, table text and mobile touch targets for easier reading.
- Standardised contrast for muted text, links, table headers and form placeholders.
- Made error, warning, information and passed-check panels visually distinct using restrained tinted backgrounds and clear left borders.
- Increased spacing and improved wrapping on the IV correction tiles and block findings.
- Added visible keyboard focus indicators and reduced-motion support.
- No scrutiny rules, calculations, file parsing, upload flows or data-processing logic were intentionally changed.
