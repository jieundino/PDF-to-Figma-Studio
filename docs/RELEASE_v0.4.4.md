# PDF to Figma Studio v0.4.4

Fixes black text appearing over existing glyph outlines when a Figma-exported PDF is imported back into Figma. The importer uses the outline color and stacking order for editable text when a unique outline matches the searchable Type 3 text. When the match is uncertain, the original outline stays visible and the auxiliary text is hidden.

The project owner reran the import in Figma Desktop and confirmed that the black text no longer overlapped the original artwork. In separate Chromium and mock-Figma verification, 1,201 of 1,238 text layers across the 26-page test document were restored as visible editable text. The remaining 37 kept their source outlines. The private document is excluded from the release, which includes a synthetic round-trip test PDF.

## 설치 및 확인

설치 ZIP을 풀고 Figma Desktop의 개발 플러그인 메뉴에서 `manifest.json`을 가져옵니다. 윤곽선 텍스트 테스트 PDF를 **Editable**로 가져오면 파란색 윤곽선 텍스트가 편집용 텍스트로 복원되고, 대응되지 않은 보조 텍스트는 숨김 상태로 남습니다.

[QA 보고서와 검증 범위](https://github.com/jieundino/PDF-to-Figma-Studio/blob/v0.4.4/docs/QA_REPORT_v0.4.4.md)
