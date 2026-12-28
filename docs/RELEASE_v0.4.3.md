# PDF to Figma Studio v0.4.3

This release includes the Korean OCR improvements and PDF page links developed since v0.4.0.

- PDF links on editable text now navigate to the matching imported Figma frame. Forward links can resolve after the destination frame is imported. Web hyperlinks continue to work.
- The importer reads each internal link back from Figma before marking it verified. Importing the same PDF again can repair links missing from v0.4.2 frames. The JSON report records the plugin version and per-link state.
- Korean OCR reconciles word boundaries with the native Tesseract text when the outputs agree. The scan remains visible and its OCR text is editable and hidden by default.

## Verification

The project owner tested the supplied two-page link fixture in Figma Desktop and confirmed that both **Next page** and **Previous page** were imported and navigated correctly. The Chromium regression also covers a dropped link and a retry on the existing frames. The Korean OCR benchmark and its Desktop verification scope are documented separately in the v0.4.1 QA report.

## 설치 및 확인

설치 ZIP을 풀고 Figma Desktop의 개발 플러그인 메뉴에서 `manifest.json`을 가져옵니다. 테스트 PDF를 전체 가져오기 하면 1페이지의 **Next page**와 2페이지의 **Previous page**로 양방향 이동을 확인할 수 있습니다. v0.4.2에서 가져온 문서는 기존 프레임이 있는 Figma 페이지에서 같은 PDF를 전체 가져오기 하면 링크를 다시 확인하고 누락된 링크를 복구합니다.
