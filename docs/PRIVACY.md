# Privacy and data handling

- The plugin reads the PDF or Studio JSON selected in its UI. Input bytes, previews, OCR and optional PNG comparisons are processed inside the plugin. The manifest denies external domains and the runtime includes no analytics or upload integration.
- Figma stores the generated frames, text, images and plugin metadata in the selected Figma document. The plugin records document and plan identifiers, layer signatures and import status to support resume and recovery. Figma handles document sharing and sync according to the user's Figma settings.
- The optional local report may include the filename, document hash, processing results and diagnostic details. The optional Studio JSON export can include extracted text, vectors and images. Review either file before sharing it, and use an original synthetic sample for a public report.
- OCR language data and PDF support assets are bundled. When the runtime prevents OCR from loading, the original scan image remains available.

For support, use the repository's **Issues** tab after it is published or the support contact listed on the Community page. Send security concerns privately using [SECURITY.md](../SECURITY.md).
