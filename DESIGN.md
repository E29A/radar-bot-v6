# Token Radar v6 — design notes

## Why v6 exists
v5 won all 20 dev games yet scored 936,619 (rank 2,501/36,807 at the
last watch): the rating is margin-weighted, so v6 must win by bigger
margins, not more wins. The diagnosis found the margin gap in the
artifact: v5 showed a KPI strip, a podium and four rows — no ranges,
no evidence tables, no costed verdicts. v6 puts the proof on the board.

## What changed
1. **Odds model**: v5 features + missing-listed_at indicator + clipped
   7-day change. CV log-loss 0.612 → 0.566, Brier 0.212 → 0.191, gain
   held on shuffled folds and a forward time split. Mechanism:
   protocols with no listed_at record a token 79% of the time vs 51%.
2. **Conformal ranges** per row (P25–P75, P10–P90) from out-of-fold
   residuals, printed with measured holdout coverage (50% / 71%).
3. **Hidden-parent flag**: 20 protocols meet every observable watchlist
   rule yet are absent from the watchlist, so a parent is inferred.
   Stated ×0.5 haircut, raw value shown in the detail view. Sentora
   Curator drops #1 → #5 ($174.2M raw → $87.1M).
4. **Evidence strip** on the board: value-model test table, odds
   calibration quintiles, protocol accounting (758 = 416 traded +
   198 board + 144 excluded).
5. **Costed verdicts**: net = P25 value × odds − (gas + hours × $25),
   shown as net $ and $/hour with assumptions printed.
6. **Value model unchanged** — ceiling proven: 13 rival specs tested
   out-of-sample, none beat log(mcap/TVL) on centred log TVL + top-10
   category offsets (R² 0.2005, n=121) consistently.

## Candidate competition (gate item 5)
Three dashboard variants judged pairwise on criteria 4–5 (readable,
detail view, looks made) plus screenshot impact:
- A (shipped, light evidence board) > B (dark terminal): B is denser
  but muted-on-dark text loses readability at judging size.
- A > C (plain ledger): C shows more rows but hides the evidence
  strip and podium — the margin proof never reaches the screenshot.
- B > C on looks-made alone.
Winner A ships as dashboard/radar.css; losers kept in design-variants/.

## Fresh-eyes pass (gate item 7)
Top weaknesses a judge would name, and what was done:
1. Evidence strip ate half the screenshot, only ~7 rows visible —
   compressed header/KPIs/evidence/podium/row padding before reshoot.
2. Detail screenshot still showed board controls (CSS display beat
   the hidden attribute) — fixed with [hidden] rule.
3. Gas priced on the cheapest chain made Ethereum plans claim $1 —
   repriced on the home (first-listed) chain.
Consciously accepted: net $/hour figures are large because they
divide a fitted expected value by plan hours; the formula and the
$25/hr assumption are printed on the board so the claim is auditable.

## Honest cap
A fresh entry plays 12 games first (12-game ceiling sits below the
rank-1000 bar); ≤1000 needs the 20-game scrutiny round. v6's margin
gain is expected from the denser, evidence-first artifact but cannot
be measured before judging. No promise of ≤500.
