# PDF to Figma Studio v0.4.6

This release includes the page-background cleanup from v0.4.5.

- Full-page solid backdrop rectangles can become a single editable Frame Fill. This preserves white and colored backgrounds and leaves foreground shapes intact. Resuming an import preserves manually edited frame fills.
- An optional original PDF restores font families and weights to matching Figma-exported Type 3 text. Matching uses the same page, text, position, and approximate size. The imported PDF still provides the text, color, and placement.
- Figma's PDF export can omit the original font family and weight. Newly added or unmatched text follows the plugin's font fallback when the export has no usable font information. The original PDF can supply only typography it contains.

## Verification

The project owner verified white and colored background imports in Figma Desktop and confirmed that Pretendard Extra Bold and Medium were restored with v0.4.6. In separate Chromium and mock-Figma verification using the matched 26-page PDF pair, 1,127 of 1,238 text layers matched original typography. The private PDFs are excluded from the release.

## 설치 및 사용

설치 ZIP을 풀고 Figma Desktop에서 개발 플러그인으로 `manifest.json`을 가져옵니다. Figma 내보내기본을 열고 **고급 설정 → 글꼴을 가져올 원본 PDF 선택**에서 페이지 수와 순서가 같은 원본 PDF를 선택한 뒤 가져옵니다. 일치한 글꼴과 굵기는 Figma에서 사용할 수 있는 경우 적용됩니다.
