# Security assessment — deliverables

Supporting material for the security review of this storefront. The write-up with
full detail is [`../SECURITY-REVIEW.md`](../SECURITY-REVIEW.md); reproducible PoCs are
in [`../security/`](../security/).

| File | What it is |
|------|------------|
| [`Nana-Herbiotics-Security-Report.pdf`](Nana-Herbiotics-Security-Report.pdf) | Brand-styled report (findings V1–V4, evidence, remediation, live-evidence appendix). |
| [`Nana-Herbiotics-Security-Presentation.pptx`](Nana-Herbiotics-Security-Presentation.pptx) | 12-slide project presentation with the live demos. |
| [`screenshots/nana-herbiotics-attack-demo.gif`](screenshots/nana-herbiotics-attack-demo.gif) | Animated terminal recording: attack succeeds → fix applied → same attack blocked. |
| [`screenshots/01-attack-before.png`](screenshots/01-attack-before.png) | The attack succeeding before the fix (orders accepted, HTTP 201). |
| [`screenshots/02-attack-blocked.png`](screenshots/02-attack-blocked.png) | The attack blocked after the fix (401 / recomputed total / 400 / throttled). |

![Attack demo](screenshots/nana-herbiotics-attack-demo.gif)

> All captures are rendered from the actual proof-of-concept output run against a
> disposable test backend, using only the public `anon` key. No real customer data
> was involved.
