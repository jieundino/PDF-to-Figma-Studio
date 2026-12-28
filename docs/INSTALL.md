# Install PDF to Figma Studio 0.4.6

1. Download the plugin-only ZIP and verify its SHA-256 against `SHA256SUMS.txt`.
2. Extract all files to one folder. Open a Design file in Figma Desktop.
3. Select **Plugins → Development → Import plugin from manifest** and choose the extracted `manifest.json`.
4. Run **PDF to Figma Studio** from the Development menu, open the synthetic sample PDF and try **Both** for page 1.

On PowerShell use `Get-FileHash -Algorithm SHA256 PDF-to-Figma-Studio_v0.4.6_plugin-only.zip`. On macOS or Linux use `shasum -a 256 PDF-to-Figma-Studio_v0.4.6_plugin-only.zip`.

ZIP을 모두 푼 뒤 Figma Desktop의 개발 플러그인 가져오기 메뉴에서 `manifest.json`을 선택합니다. 합성 샘플의 1페이지부터 확인할 수 있습니다. OCR은 고급 설정에서 선택하고, 결과 텍스트는 레이어 패널에서 표시할 수 있습니다.

PDF 페이지 이동 링크는 같은 Figma 캔버스 페이지에 생성한 편집용 프레임을 대상으로 연결됩니다. 이전 버전에서 가져온 PDF를 갱신할 때는 원본 문서를 다시 열고 **검증 후 이전 버전의 수정되지 않은 편집 프레임 교체**를 켜세요. 기존 편집 내용은 교체 정책에 따라 보호됩니다.

v0.4.2로 같은 PDF를 이미 가져왔다면 기존 Figma 페이지에서 원본 PDF를 다시 열고 **전체 가져오기**를 실행하세요. 같은 변환 계획의 프레임을 재사용하며 내부 링크를 다시 확인합니다. JSON 보고서의 마지막 편집용 페이지 결과에 `pageLinks`와 실제 적용 상태가 기록됩니다.

Figma 내보내기 PDF를 처음 확인할 때는 새 Figma 페이지에서 **Editable**로 가져오세요. 보이는 윤곽선과 문자 정보를 안전하게 대응시킨 줄은 편집 가능한 텍스트로 복원합니다. 대응을 확정할 수 없는 줄은 윤곽선을 보존하고 편집용 보조 텍스트를 숨깁니다. 대체 글꼴이나 줄 배치 차이는 필요에 따라 조정합니다.

페이지 밑의 전체 크기 단색 사각형은 편집용 프레임의 Fill로 옮깁니다. 흰색 기본 배경과 원본의 불투명 유색 배경을 지원합니다. 본문 위의 사각형, 반투명 도형, 색이 달라지는 마스크는 레이어로 유지합니다. 가져온 프레임의 Fill을 사용자가 변경했다면 같은 계획으로 이어서 가져올 때 그 색을 유지합니다.

Figma 내보내기본을 연 다음 **고급 설정 → 글꼴을 가져올 원본 PDF 선택**에서 페이지 수와 순서가 같은 수정 전 PDF를 선택합니다. 문구와 위치가 일치하는 Type 3 텍스트에 원본의 글꼴과 굵기를 적용합니다. 텍스트 내용, 위치, 색상은 가져오는 PDF 기준입니다. 해당 글꼴 스타일을 Figma에서 사용할 수 있어야 같은 굵기로 표시됩니다.
