# Changelog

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
