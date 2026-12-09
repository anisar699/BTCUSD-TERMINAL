# Public-review audit remediation

Baseline audited Sites source: `34c0b9165ee6d7b64b316c13716a6b3da44e39c8`.

| Finding | Change |
|---|---|
| R1 | Timeout includes response decode, aborts after 10 seconds, frees the polling guard and never substitutes demo data. |
| R2 | Quote, forming candle and confirmed history report separate source/receipt freshness; quote watches require a newer fresh quote from the same source. Closing the socket restores the real REST snapshot. |
| R3 | Recording parser rejects explicitly open, future-close, malformed, duplicate or unaligned bars and identifies the row. Legacy files are explicitly closed-only. |
| R4 | Public review is hard-off: no address/order instructions, no handler mutation or incoming verification. Intentional settlement-only pause is separate and requires an explicit runtime opt-in. |
| R5 | SMC annotations use exact event prices and time anchors; zone bounds are dashed from origin to confirmation and solid from the confirmation bar. |
| R6 | Manual marks reuse the same two-decimal price, and coincident derived reference levels combine labels without losing provenance. |
| R7 | Completed UTC day/week levels fall back to independent Kraken UTC daily candles; missing complete periods are explained. Replay never uses the current daily fallback. |
| R8 | Compact mobile navigation links Account, Guide, Plans and Support while maintaining chart view routes. |
| R9 | Demo, imported recordings, Market, account and owner copy reflect distinct data and access states. |
| R10 | Exact audited source verified; clean install, automated suite, Sites build and isolated server tests run. Paid checkout remains off; no real payment, production trial, or validated trading result was created. |

Deployment uses the existing public ChatGPT Site. Owner settings remain behind authentication. XAU Terminal, wallets and the user’s Cloudflare account were not modified. Keep paid launch separate from public feedback.
