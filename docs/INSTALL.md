# Install PDF to Figma Studio 0.4.0

1. Download the plugin-only ZIP and verify its SHA-256 against `SHA256SUMS.txt`.
2. Extract all files to one folder. Open a Design file in Figma Desktop.
3. Select **Plugins → Development → Import plugin from manifest** and choose the extracted `manifest.json`.
4. Run **PDF to Figma Studio** from the Development menu, open the synthetic sample PDF and try **Both** for page 1.

On PowerShell use `Get-FileHash -Algorithm SHA256 PDF-to-Figma-Studio_v0.4.0_plugin-only.zip`. On macOS or Linux use `shasum -a 256 PDF-to-Figma-Studio_v0.4.0_plugin-only.zip`.

ZIP을 모두 푼 뒤 Figma Desktop의 개발 플러그인 가져오기 메뉴에서 `manifest.json`을 선택합니다. 합성 샘플의 1페이지부터 확인할 수 있습니다. OCR은 고급 설정에서 선택하고, 결과 텍스트는 레이어 패널에서 표시할 수 있습니다.
