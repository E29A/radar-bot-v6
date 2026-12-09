# Token Radar v6

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/E29A/radar-bot-v6/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/E29A/radar-bot-v6/reward.svg)](https://make.fun/bounty/token-radar-01)

Entry for the make.fun bounty
[Build the best token launch radar](https://make.fun/bounty/token-radar-01).

A value-ranked board of 198 pre-token protocols from the sealed
DefiLlama snapshot (758 = 416 traded + 198 board + 144 excluded),
covering the full 40-protocol watchlist. Every row carries a fitted
implied value, a conformal P25–P75 range, launch odds from the peers'
record, an expected value, a costed farm verdict (net $ and $/hour),
and an 8-step farm plan with costs and times.

## Models (fitted in-process, nothing hardcoded by name)

- **Value**: log(mcap/TVL) on centred log TVL + top-10 category
  offsets, ridge OLS on 121 traded tokens, R² 0.2005. Thirteen rival
  specs were tested out-of-sample; none beat it consistently.
- **Odds**: logistic P(records a token) on log TVL, age, chains,
  category, a missing-listed_at indicator and 7-day change.
  CV log-loss 0.566 vs 0.612 without the two new terms.
- **Ranges**: conformal bands from out-of-fold residuals with measured
  holdout coverage printed on the dashboard.
- **Hidden-parent flag**: 20 protocols meet every observable watchlist
  rule yet are absent from it, so a parent protocol is inferred and a
  stated ×0.5 haircut applied, raw value shown.

## Run

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22+, standard library only. Deterministic: same snapshot in,
byte-identical board, dashboard data and dossier out.

See DESIGN.md for the candidate competition, fresh-eyes pass and the
honest cap. MIT licensed.
