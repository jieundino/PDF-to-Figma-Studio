# Architecture

```mermaid
flowchart LR
  PDF["Local PDF or Studio JSON"] --> UI["UI iframe · PDF.js"]
  UI --> PLAN["Page import plan"]
  PLAN --> MAIN["Figma plugin main"]
  MAIN --> NODES["Editable layers or reference PNG"]
  NODES --> QA["Validate and recover"]
  QA --> ACK["Page result and acknowledgment"]
  ACK --> UI
```

The UI validates input, computes a document SHA-256 and uses PDF.js to obtain page geometry, Unicode text and drawing operations. A bounded thumbnail cache renders previews on demand. Above 32 MiB the UI reads local file slices through PDF.js range transport and hashes the document incrementally. For scanned pages with OCR enabled, the UI runs a bundled Tesseract LSTM with Korean and English models. Its editable text starts hidden.

The build embeds PDF.js, its worker, CMaps, fonts, decoders, OCR assets and the UI. Blob worker initialization falls back to PDF.js in the iframe. The worker adapter patches two pinned PDF.js load points to consume embedded ICC and OpenJPEG resources. Builds fail if the expected patch locations drift.

Figma main applies one page result at a time. Document, page, mode, plan and stable element IDs support checkpoints and missing-layer recovery. After a delayed reply the UI queries in-progress status instead of resending the write immediately. Ownership and layer signatures protect existing edits. Optional replacement validates a staging frame before swapping an untouched earlier frame. Legacy Studio JSON stays readable.

The target is editable representation with a separate reference and optional visual comparison. See the [QA scope](QA_REPORT.md) for experiment coverage and the [data policy](PRIVACY.md) for local persistence.
