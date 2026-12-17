# Figma Community preparation

## Manifest and ID

The ready-to-run ZIP uses the prior development ID for continuity. Its manifest targets Figma Design, uses Plugin API 1.0.0 and `documentAccess: dynamic-page`, and declares `networkAccess.allowedDomains: ["none"]`. The build emits `dist/manifest.json` with paths to the adjacent compiled files.

After owner approval, use **Plugins → Development → New plugin** in Figma Desktop to obtain an ID assigned to the intended owner, or confirm in Figma that the existing ID is already assigned to the same owner. Preserve the emitted manifest fields and change only the ID when Figma assigns a different one. Keep the local compatibility artifact before rebuilding. Validate the build under the final ID in a disposable Design file.

Plugin data is scoped to the plugin ID. The same ID preserves access to existing checkpoint metadata. With a new ID, existing canvas layers remain visible and editable, while the new plugin cannot read the prior ID's checkpoints. Use the development build to resume earlier work, or reimport as a separate page/frame after confirming the result. Studio JSON backups retain conversion data and do not transfer checkpoint ownership. No cross-ID migration is included. [Figma manifest](https://developers.figma.com/docs/plugins/manifest/) · [Plugin data scope](https://developers.figma.com/docs/plugins/api/properties/nodes-setplugindata/)

## Listing copy

**English**

**Tagline** · Bring editable PDF layers into Figma.

Open a PDF, choose pages and import editable text, images and vectors, reference images, or both. Page-level validation and recovery help resume interrupted work. Optional Korean and English OCR runs on the device and adds editable text to scanned pages. Complex effects, font substitutions and OCR results may require review. No external conversion service or API key is required.

**한국어**

**한 줄 소개** · PDF를 Figma의 편집 가능한 레이어로 가져옵니다.

PDF를 열고 페이지를 골라 텍스트·이미지·벡터 또는 원본 참조 이미지를 가져올 수 있습니다. 페이지별 검증과 복구로 중단된 작업을 이어가며, 스캔 문서의 한글·영문 OCR은 기기에서 처리합니다. 글꼴 대체, 복잡한 그래픽, OCR 결과는 검토가 필요할 수 있습니다.

## Icon and cover brief

| Surface | Size | Brief |
| --- | --- | --- |
| Icon | 128 × 128 px | Use a centered sheet outline and two simple editable-layer marks. Use a deep ink background and sky accent, with enough padding for small-size contrast. Avoid product logos or text inside the icon. |
| Cover | 1920 × 1080 px | Show a before/after using only the synthetic sample. Left panel shows the source page. Right panel shows a mock layers panel with text, vector and image rows. Use the title “PDF to Figma Studio” and one line about local import. |

Use original drawings and the included generated sample. Export PNGs from Figma; preview the icon at 32 px and the cover at Community thumbnail size. Avoid private artwork, names, filesystem paths and captured browser chrome. [Official publishing asset guidance](https://help.figma.com/hc/en-us/articles/360042293394-Publish-classic-plugins-to-the-Figma-Community)

## Submission

1. Approve the project license and publisher identity, assign the final ID, and complete the [manual checklist](MANUAL_TEST_GUIDE.md).
2. In Figma Desktop open a Design file and use **Plugins → Manage plugins → Publish** for the owned plugin.
3. Enter the description and category. Attach original icon and cover. Set a support contact, link the repository's Issues tab for general requests and use the [privacy notice](PRIVACY.md) when filling the disclosure.
4. Review the reported network access, keep the resource free, and submit for Figma review only after approval. [Figma publication workflow](https://help.figma.com/hc/en-us/articles/360042293394-Publish-classic-plugins-to-the-Figma-Community)
