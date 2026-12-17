# Publication checklist

The v0.4.0 release uses the compatibility development ID. The project's own code carries the owner-approved MIT license.

## GitHub repository and release

1. Keep the project license and all third-party notices in subsequent release archives.
2. Review the tracked file inventory and Git history before pushing to the approved repository. The starting history contains only the sanitized files.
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
