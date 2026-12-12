"""Validate audit artifacts without copying secrets into evidence."""
from pathlib import Path
import json, os, re, subprocess

root = Path(__file__).resolve().parents[1]
required = ['EXECUTIVE_SUMMARY','APPLICATION_INVENTORY','USER_JOURNEY_MAP','QA_TEST_PLAN','QA_TEST_RESULTS','BUG_REGISTER','UI_UX_AUDIT','COMPETITOR_RESEARCH','FEATURE_COMPARISON_MATRIX','PRODUCT_GAP_ANALYSIS','FEATURE_RECOMMENDATIONS','TECHNICAL_FEASIBILITY','SECURITY_REVIEW','PRODUCT_ROADMAP','REGRESSION_TEST_PLAN','AUDIT_PROGRESS']
missing = [name for name in required if not (root / (name + '.md')).is_file() or not (root / (name + '.md')).stat().st_size]
broken = []
for file in root.rglob('*.md'):
    for target in re.findall(r'\]\(([^)]+)\)', file.read_text(encoding='utf-8-sig')):
        if target.startswith(('http:', 'https:', '#', 'mailto:')):
            continue
        target = target.strip('<>').split('#')[0]
        if target and not (file.parent / target).exists():
            broken.append({'file': str(file.relative_to(root)), 'target': target})
secret_matches = []
needles = [value.encode() for key,value in os.environ.items() if key.startswith('AUDIT_') and key.endswith('_PASSWORD') and value]
for file in root.rglob('*'):
    if file.is_file() and file.suffix.lower() in ('.md','.json','.txt','.cjs','.py','.trx'):
        content = file.read_bytes()
        if any(needle in content for needle in needles):
            secret_matches.append(str(file.relative_to(root)))
checkout = root.parents[1]
tracked_diff = subprocess.run(['git','diff','--name-only'],cwd=checkout,text=True,capture_output=True,check=True).stdout.splitlines()
out = {'date':'2026-11-26','requiredDocuments':len(required),'missingDocuments':missing,'brokenLocalMarkdownLinks':broken,'credentialValueMatches':secret_matches,'trackedFileChanges':tracked_diff,'evidenceFiles':sum(1 for f in (root/'evidence').iterdir() if f.is_file())}
(root/'evidence'/'audit-validation.json').write_text(json.dumps(out,indent=2),encoding='utf-8')
print(json.dumps(out))
raise SystemExit(bool(missing or broken or secret_matches or tracked_diff))
