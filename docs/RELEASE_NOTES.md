# PDF to Figma Studio v0.4.0

**Preview · PDF direct import and recoverable page conversion**

- Import selected PDF pages as editable structures, reference PNGs or both without a conversion server.
- Resume an interrupted import by restoring missing managed layers and preserving existing edits.
- Optional local Korean and English OCR for scanned pages. Recognized layers start hidden and are editable.
- Local range reads for PDFs at least 32 MiB, improved text placement, clipped vectors and supported SVG gradients.

The public candidate replaces private regression inputs with synthetic PDFs and adds repeatable release checks. Install using the plugin-only ZIP and [installation instructions](INSTALL.md). A development ID is included for compatibility. Community release and the project MIT license are pending owner decisions.

The documented test scope separates the prior owner-run Desktop validation, the release rebuild and the mock Figma regression. Known limitations include OCR spacing and placement, font substitutions and some complex PDF graphics. [QA summary](QA_REPORT.md)
