# Laporan Merit

Open `merit-report.html`, or select **Laporan Merit** in the main site's Tools menu.

1. Fill the report title, merit task name, rank, and name. Rank defaults to ASERKA.
2. Upload PNG, JPG, or WebP screenshots. Additional uploads append to the list; each selection starts in filename order.
3. Date reading runs locally in the browser. Explicit numeric dates in the screenshot take priority; Yesterday/Kemarin means filename date minus one day. With no recognized date, filename date is the fallback. Missing or conflicting dates require review. Text recognition can misread a screenshot, so dates remain editable.
4. Reports always group dates chronologically. Use **Naik/Turun** to reorder evidence within each date, **Urutkan tanggal** to also sort the editing list, and **Bagi screenshot** to separate screenshots containing multiple dates. Split at blank space between records; check dates and counts for both resulting parts.
5. Target and per-image counts are optional, even when a target is entered. To enforce exact counts, explicitly enable **Wajibkan jumlah data sesuai target**; only then are the target and all counts required and checked. A screenshot count is not a transaction count; record counts are entered by the user.
6. Review the preview and check the review box, then download DOCX or PDF.

The export uses US Letter, one-inch margins, a black title, task subtitle, rank/name line, date headings, and proportional screenshots. PDF and DOCX use the same pagination plan. Very tall images fit within the available page height; split them if the preview becomes too small. DOCX text is editable. The font is Noto Sans; Word may substitute its local font when Noto Sans is not installed.

Both exports check the final Blob size and only download files strictly below 1,000,000 bytes. PDF fonts are subsetted. If the original PNG evidence exceeds the limit, bounded JPEG/resolution compression retries run at 160/130/110/96 dpi with quality 0.85/0.75/0.65/0.55. Source screenshots and OCR input are unchanged. If the final attempt still exceeds the limit, no file is downloaded and the user is asked to split the report. Compression can reduce fine-detail quality; check the exported evidence.

OCR displays an indeterminate loading indicator during initialization, then screenshot number and percentage progress. It is hidden after success or failure. Reduced-motion preferences disable spinner rotation.

All uploaded screenshot processing and exports run in the browser. The app does not upload screenshots, store them in the repository, or require an API key. Bundled libraries and OCR assets are served from this GitHub Pages site. Screenshots are held for the current page session; reload clears them.

## Dependencies

- docx 9.6.1, MIT: `vendor/docx.umd.js` and `vendor/docx-LICENSE`.
- pdf-lib 1.17.1, MIT: `vendor/pdf-lib.min.js` and its license.
- @pdf-lib/fontkit 1.1.1: `vendor/fontkit.umd.min.js`; upstream notices included in its bundle and README.
- Noto Sans regular/bold, SIL Open Font License: `vendor/fonts/`.
- Tesseract.js 7.0.0 and core 7.0.0, Apache 2.0: `vendor/ocr/`.
- English OCR model, @tesseract.js-data/eng 1.0.0, 4.0.0_best_int: `vendor/ocr/eng.traineddata.gz`, Apache 2.0 (Tesseract tessdata).

Export and OCR code is loaded only on the report page; OCR worker/model initialization is deferred until reading begins. The existing message-generator modules are unchanged.

## Design decisions

Preserve KotaKita's navy navigation, sage export buttons, and existing typography tokens to keep the new tool consistent. Use a form next to a page preview so metadata and evidence can be checked together. Stack them on narrow screens. Keep the report itself plain to follow the supplied report reference. Energy 1, rhythm 1, motion 1; no decorative assets or animation are needed for document preparation.

## Verification

Run `node --test tests/merit-report-core.test.mjs` for date rules and pagination. Browser verification should cover adding images, real OCR, split/reorder/delete, target validation, both downloads, long titles, and a narrow viewport. Render a downloaded DOCX to check pagination against its PDF.

## Verified checks

- PASS date rules: four Node test groups cover explicit dates, time-only filenames, Yesterday/Kemarin, leap/year boundaries, conflicting dates, safe filenames, and 30-image page bounds.
- PASS browser flow: real COS and Yesterday screenshots read correctly; manual date edits survive rereading; upload, split, reorder, sorting, deletion and both downloads exercised in Chrome.
- PASS target counts: blank counts are allowed by default, including with a filled target; explicit strict mode requires matching counts.
- PASS layout: 375px mobile viewport has no horizontal overflow; desktop and mobile screenshots inspected. Both downloaded DOCX pages and PDF pages inspected; screenshot content stays intact. Word image paragraphs use at-least line height to avoid clipping evidence.
- PASS recovery: blocking the OCR worker produces a usable filename-date fallback and unlocks controls.
- PASS scope and design: existing message-generator modules unchanged; new navigation reaches a real page, all report controls are functional, visible labels and focus styles are present, and no decorative or invented content was added. Navy/sage styling and form/preview layout follow the existing site.

### Export fixes verification

- PASS optional counts: both formats download with empty per-image counts and target 10; strict mode alone requires counts and rejects a mismatched total.
- PASS OCR loading: spinner and progress appear while reading, disappear on completion, and respect reduced-motion settings.
- PASS size enforcement: actual 30-record batch produced DOCX 958,933 bytes and PDF 633,133 bytes. Both exported page sets were rendered and visually checked after compression.
- PASS strict byte boundary: a generated Blob of exactly 1,000,000 bytes exhausts compression retries and is not downloaded.
