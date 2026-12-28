# Changelog

## 0.4.6 · Restore typography from the original PDF

- Optionally use a matching original PDF to recover font families and weights missing from Figma-exported Type 3 text.
- Match text using page, text, position and size. Keep the exported text content, color and placement, and leave ambiguous matches to the existing font fallback.

## 0.4.5 · Use frame fills for PDF page backgrounds

- Fold consecutive, full-page solid backdrop rectangles into the editable frame fill. Preserve colored backgrounds, content overlays, and manually edited fills on resumed imports.
- Remove same-color masked backdrops only when normal blending leaves the frame background unchanged.

## 0.4.4 · Figma PDF round-trip text

- Detect metric-only Type 3 glyph programs. When a Figma-exported PDF has an unambiguous matching filled outline, replace it with editable text using the original outline color and stacking order.
- Keep unmatched outlines visible and their searchable text hidden by default to avoid duplicate black overlays.
- Add regression coverage for matched and unmatched outlines, ordinary painted Type 3 text, and nearby decorations.

## 0.4.3 · Verify internal page links

- Read internal hyperlinks back from the Figma text range before marking them verified. Retry old bindings with no persisted link and preserve explicitly edited links.
- Export the plugin version and per-link verification state in the JSON report.

## 0.4.2 · PDF page links

- Restore explicit and named PDF page destinations on editable text as native Figma frame links. Resolve forward links when the destination arrives, including in a later import on the same Figma page.
- Keep existing web hyperlinks and report PDF link annotations without matching editable text.

## 0.4.1 · Korean OCR Fidelity

- Reconcile Korean-only OCR lines with Tesseract's native line output after checking confidence and character identity. Preserve original TSV spacing for uncertain lines and preserve mixed-script and code-like lines.
- Use OCR line bounds and actual loaded-font width for fitting, with bounded font sizing and no positive tracking. Keep geometry warnings and existing editable-layer and scan-image behavior.
- Add a separate OCR plan revision so staged upgrades can preserve or replace older OCR frames under the existing user-edit and rollback policy.
- Add a low-resolution scan fixture, a Korean spacing and layout regression test, and a reproducible before/after OCR benchmark.

## 0.4.0 · Advanced document support

- Optional offline Korean and English OCR for scanned pages, keeping the scan visible and the recognized text editable and hidden by default.
- Local range reads from 32 MiB, incremental document hashes, and capped off-screen thumbnail retention.
- Axial and some radial PDF shadings as editable SVG gradients.
- Opt-in staged replacement of earlier untouched editable frames, with validation and rollback.
- Public release preparation uses synthetic fixtures and a clean initial history. The plugin runtime and its version are unchanged.

## 0.3.0 · Visual fidelity

- Excluded synthetic column spacing from text width, preserved source baselines, and centered eligible labels within the source box.
- Improved font selection, compound strokes, clipping and area-by-area PNG comparison.

## 0.2.1 · Message compatibility

- Added a connection handshake and request correlation for responses whose source window information is absent.

## 0.2.0 · Direct PDF import

- Replaced the required Python/JSON workflow with bundled PDF.js and an in-iframe fallback when workers are blocked.
- Added direct page imports, on-demand thumbnails and staged recovery while retaining legacy JSON import.

## 0.1.0 · Initial importer

- Added PyMuPDF-to-JSON conversion, editable layers, stable page checkpoints and missing-layer recovery.
