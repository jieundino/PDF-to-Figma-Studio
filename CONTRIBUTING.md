# Contributing

Use an original or redistributable reproduction. Report the plugin version, editor host, expected result and smallest steps to reproduce. Omit private PDFs, plans, screenshots, logs and account details. Use the repository's Issues tab after publication for general bugs. See [security reporting](SECURITY.md) for vulnerabilities.

## Local checks

1. Use Node.js 24 and run `npm ci`, `npm run build` and `npm test`.
2. Run `npx playwright-core install chromium`, then `npm run test:browser`. You may select an existing Chromium with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.
3. Install `cli/requirements.txt` in a Python environment and run `python -m unittest discover -s tests -v`.
4. Regenerate the synthetic files with `python tests/generate_pdf_fixtures.py`. The generator uses PyMuPDF drawing primitives, standard PDF fonts and procedural checkerboards. A separate browser fixture generates the 33 MiB case in a temporary directory.

Each release regression should state whether it used a real PDF parser, a browser, a mock Figma API or Figma Desktop. Attach only sanitized summaries of optional local runs.
