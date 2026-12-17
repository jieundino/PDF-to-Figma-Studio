# PDF to Figma Studio

PDF의 텍스트·이미지·벡터를 Figma Design에서 편집할 수 있는 레이어로 복원합니다. AI로 제작한 포트폴리오 PDF의 텍스트·이미지·도식을 전체 재생성 없이 수정하려는 목적에서 시작했습니다. 가져오기 중 빈 프레임이 남는 문제를 계기로 Python·JSON 기반 흐름을 플러그인 안에서 직접 분석하는 방식으로 개선했습니다.

[English](README.md) · [기술 구조](docs/ARCHITECTURE.md) · [QA](docs/QA_REPORT.md) · [개발 사례](docs/CASE_STUDY.md) · [개인정보 안내](docs/PRIVACY.md)

## 설치 및 사용

1. [v0.4.0 설치용 ZIP](https://github.com/jieundino/PDF-to-Figma-Studio/releases/download/v0.4.0/PDF-to-Figma-Studio_v0.4.0_plugin-only.zip)을 폴더에 풉니다. Figma Desktop에서 Design 파일을 엽니다.
2. **Plugins → Development → Import plugin from manifest**에서 압축을 푼 폴더의 `manifest.json`을 선택합니다.
3. **PDF to Figma Studio**를 실행해 PDF를 놓거나 선택한 뒤 페이지와 **Editable**, **Reference**, **Both** 모드를 고릅니다. [합성 샘플 PDF](fixtures/synthetic-mixed.pdf)로 시작할 수 있습니다.
4. 중단한 작업은 같은 문서·페이지·배율로 이어서 가져옵니다. 스캔 문서는 필요할 때 고급 설정에서 한글·영문 OCR을 켭니다. 인식 결과는 원본 이미지를 유지한 채 숨김 상태의 편집용 텍스트로 생성됩니다.

설치용 ZIP에는 빌드와 오프라인 자산이 포함됩니다. Node.js와 Python은 개발자 도구입니다. 현재 Manifest는 이전 개발판의 ID를 유지하며, Community용 ID와 호환성은 [등록 가이드](docs/FIGMA_COMMUNITY.md)에 설명했습니다.

## 구현 범위와 제한

- PDF 직접 분석, 지연 미리보기, 편집 레이어·참조 PNG 생성, 페이지별 체크포인트와 선택 복구
- 워커 차단 시 내장 호환 모드, 로컬 텍스트 인식, 32 MiB 이상 PDF 구간 읽기, 선택적 PNG 비교
- 글꼴 대체, 원본 PDF 내부 링크, 복합 소프트 마스크와 메쉬 셰이딩은 검토가 필요할 수 있습니다. OCR의 글자·공백 및 배치는 문서 품질에 영향을 받습니다. WebAssembly가 차단되면 원본 스캔 이미지가 남습니다. 250 MiB 상한의 성능 측정은 별도 검증 항목입니다.

## 검증 및 알려진 문제

- [v0.4.0 Preview 릴리스](https://github.com/jieundino/PDF-to-Figma-Studio/releases/tag/v0.4.0) 및 [GitHub Actions 성공 기록](https://github.com/jieundino/PDF-to-Figma-Studio/actions/runs/50060880282).
- Node 23개·Python 3개 테스트 통과. 19페이지 모의 Figma 복구 시험에서 정상 프레임 16개를 보존하고 빈 프레임 22개를 복구했습니다.
- 실제 Desktop 합성 PDF 6페이지 검증 중 스캔 2페이지에서 예상 레이어 10/10개(이미지 2개, OCR 텍스트 8개)가 생성됐습니다. 구조 검증은 문자 인식률이나 시각적 일치율과 별개입니다.
- 한글 OCR 불필요한 공백([#1](https://github.com/jieundino/PDF-to-Figma-Studio/issues/1))과 배치 편차([#2](https://github.com/jieundino/PDF-to-Figma-Studio/issues/2))는 미해결입니다. v0.4.1은 아직 출시하지 않았습니다.
- 기존 v0.4.0 Desktop 검증과 공개용 재빌드 검증은 완료했으나, 공개 ZIP 재설치 후 Desktop 스모크 테스트 및 Community 등록은 남아 있습니다. [QA 범위](docs/QA_REPORT.md)

## 개발과 기여

Node.js 24로 `npm ci`, `npm run build`, `npm test`를 실행합니다. Chromium 통합 시험과 Python CLI 시험, 샘플 재생성 방법은 [기여 안내](CONTRIBUTING.md)에 있습니다.

개발에는 AI를 사용했습니다. 구현, 디버깅, 자동화 테스트와 문서 작성에 AI 도움을 받았고, 프로젝트 소유자는 요구사항 정의, 테스트 입력과 피드백 제공, 레이아웃 문제 재현 및 Figma Desktop 수동 검증을 맡았습니다.

프로젝트 자체 코드에는 [MIT 라이선스](LICENSE)를 적용합니다. 동봉한 구성 요소에는 각 [타사 라이선스](THIRD_PARTY_LICENSES.md)가 적용됩니다.
