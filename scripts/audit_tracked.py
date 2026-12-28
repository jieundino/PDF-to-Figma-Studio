"""Check tracked files and all reachable history for release hygiene."""
import re
import subprocess
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_PDFS = {
    "corrupt.pdf", "encrypted-empty-user-password.pdf", "encrypted.pdf",
    "fidelity-6.pdf", "korean-cmap.pdf", "ocr-scan.pdf", "one-page.pdf",
    "recovery-19.pdf", "scan.pdf", "synthetic-mixed.pdf",
    "ocr-desktop-scan.pdf", "ocr-fidelity.pdf",
}
PRIVATE_PREFIXES = {"dist", "release", "node_modules", ".private", "local-fixtures", "test-results"}
PRIVATE_NAMES = {"portfolio-" + "generic.json", "portfolio-" + "legacy.json"}
SECRET_PATTERNS = [
    rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----",
    rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16})\b",
    rb"\b(?:sk-proj-|sk-live-|xox[baprs]-)[A-Za-z0-9_-]{16,}\b",
    rb"(?i)(?:[a-z]:[/\\]+Users[/\\]+|/Users/|/home/)[^/\\\s]+",
]


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def check(path, data):
    p = PurePosixPath(path)
    if (p.parts[0] in PRIVATE_PREFIXES or p.name in PRIVATE_NAMES or p.name.startswith(".env")
            or p.suffix.lower() in {".zip", ".log", ".tap", ".fig", ".pyc"}):
        raise ValueError(f"Unexpected private or generated file: {path}")
    if p.suffix.lower() == ".pdf":
        if p.parent.as_posix() != "fixtures" or p.name not in PUBLIC_PDFS:
            raise ValueError(f"PDF not on the synthetic fixture allowlist: {path}")
    elif b"\0" in data:
        raise ValueError(f"Unexpected tracked binary: {path}")
    if p.name != "audit_tracked.py" and any(re.search(pattern, data) for pattern in SECRET_PATTERNS):
        raise ValueError(f"Credential or local-path pattern in {path}")


def audit():
    paths = [p.decode("utf-8") for p in git("ls-files", "-z").split(b"\0") if p]
    for path in paths:
        check(path, (ROOT / path).read_bytes())
    revisions = git("rev-list", "--all").decode().splitlines()
    seen = set()
    for revision in revisions:
        for row in git("ls-tree", "-rz", revision).split(b"\0"):
            if not row:
                continue
            meta, path = row.split(b"\t", 1)
            mode, kind, sha = meta.split()
            if mode == b"120000" or kind != b"blob":
                raise ValueError(f"Unexpected Git tree entry: {path.decode('utf-8')}")
            key = (sha, path)
            if key not in seen:
                check(path.decode("utf-8"), git("cat-file", "blob", sha.decode()))
                seen.add(key)
    print(f"Audited {len(paths)} tracked files and {len(revisions)} reachable commits.")


if __name__ == "__main__":
    audit()
