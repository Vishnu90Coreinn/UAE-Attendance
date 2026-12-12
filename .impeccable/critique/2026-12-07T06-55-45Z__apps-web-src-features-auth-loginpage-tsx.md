---
target: login page
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
target_identity: "file:D:\\GitHubRepository\\UAE-Attendance\\apps\\web\\src\\features\\auth\\LoginPage.tsx"
target_fingerprint: "sha256:c879f55e2259aa661faeb3d1073eb01d69ade31af2275bd80a2d5572a602f2d1"
target_path: "D:\\GitHubRepository\\UAE-Attendance\\apps\\web\\src\\features\\auth\\LoginPage.tsx"
timestamp: 2026-12-07T06-55-45Z
slug: apps-web-src-features-auth-loginpage-tsx
---
# Critique: sign-in page (apps/web/src/features/auth/LoginPage.tsx)
Method: dual-agent (A: design review · B: detector + browser)

## Heuristics: 28/40 (Good)
1 Status 3 · 2 Real world 3 · 3 Control 3 · 4 Consistency 3 (H1 is legal name; tab title DXB HR & FINANCE vs DE AKS BE) · 5 Error prevention 3 (no Caps Lock hint) · 6 Recognition 3 · 7 Flexibility 2 (mostly n/a) · 8 Aesthetic 2 (decoration-heavy left panel) · 9 Error recovery 3 · 10 Help 3

## Specificity
Idea is authored (glass tower whose floors are the modules); rendering is stock: dusk skyline + sun disc, orange-gold sunset vs brand teal, gradient-text "clearly.", marketing headline to existing staff, cartoon glowing windows (12 dark-glow findings), feature list as building. Source detector: 0 findings (Tailwind arbitrary values). Overlay: 17 findings; real: gradient-text, kicker-above-heading, straggler; dark-glow x12 and cyan-gradient = illustration, judged false positives.

## Priority issues
- P1 Literal stock imagery (skyline, sun, sunset, glowing windows) reads cheesy. Fix: material abstraction (curtain-wall glazing, reflection), drop orange.
- P1 Marketing headline + gradient word on a login. Fix: short solid line or wordmark only.
- P2 Hierarchy inverted: form is third focal point; Sign in is H2; scene not aria-hidden. Fix: Sign in H1, scene aria-hidden, rebalance split.
- P2 Phone fold spent on branding; legal name wraps, orphan S.O.C. Fix: compact logo + short name band; legal name in footer.
- P3 Coherence: two product names, logo in white app-icon tile, "Show characters", kicker eyebrow, straggler, grid+glow on form side, button hover lift.

## Directions
A Curtain Wall (recommended): precise facade close-up, aluminium hairline mullions, teal-black glass, one slow reflection band; mono title-block caption. B Shop Drawing: fine-line elevation with grid bubbles and a title block. C Glass Card: single surface, refraction field, frosted form card.
