# Publication checklist

The repository candidate is local. Review the owner, publication scope and license before any external push. The current build is a v0.4.0 preview with the compatibility development ID.

## GitHub repository and release

1. Have the rights holder approve the MIT draft and enter the intended copyright name and year. Use the approved text as `LICENSE`. Keep all third-party texts. Publish under the chosen owner once approval is recorded.
2. Create an empty GitHub repository named **PDF-to-Figma-Studio** in the approved account or organization. Add its remote to the clean local history. Confirm the staged file inventory and review Git history before pushing. The starting history contains only the sanitized files.
3. Enable GitHub Issues and private vulnerability reporting, then confirm the workflow on GitHub. Use the authenticated owner's actual repository URL in the Community listing.
4. Create a draft GitHub Release for tag `v0.4.0`. Attach the source ZIP, install-ready plugin ZIP, synthetic sample, release notes and SHA-256 file from the verified release directory. Verify downloaded checksums before publishing. [GitHub release documentation](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

## Rebuild release assets locally

```sh
npm ci
npm run build
npm test
npx playwright-core install chromium
npm run test:browser
python scripts/package_plugin.py release
```

The packaging script verifies the packaged paths and third-party notices and writes a plugin ZIP, sample PDF and SHA-256 manifest. The full source archive is generated with `git archive` from the reviewed commit. [Figma Community workflow](FIGMA_COMMUNITY.md)
