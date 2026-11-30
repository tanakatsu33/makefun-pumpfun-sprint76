# Validation notebook

## Starting state and method
This session found a nonempty repository, despite the handoff describing it as empty: initial commits b2e9112 (vendored SDK and license) and 2217f45 (previous strategy), with origin already https://github.com/tanakatsu33/makefun-pumpfun-sprint76. Preserved history; rewrote strategy.ts and main.ts using write tools. SDK/LICENSE refreshed from the kit. No pilot strategy.ts copied or read in this session. Orchestrator must include all earlier build sessions in provenance.

Node /home/hatch/workspace/tools/node22/bin/node (22.18.0); kit CLI grade-local --kit . --bot /home/hatch/workspace/makefun/pumpfun-sprint76-repo --driver process. Each run executes twice and checks byte-identical action logs. Stress adds --stress 20 --stress-jobs 4. Kit verifies 38 files, dev src-calib has 128058 events. Stress block surrogates are not independent future market windows. No bundle or submission run.

## Revision A: original three-window design
Parameters shared by G/M: width=50 slots; each window net flow >=0.20 SOL and >=2 buying wallets; total >=7 wallets; max wallet share=0.38; consecutive highs grow >=0.4%. Scout=0.04, main=0.30 SOL, total cost exposure=1.25 SOL; stop=9%; G trail=8%, hold=600 slots; M trail=4.5%, hold=150 slots. G: scout reserves 20–57, age <=2400, projected graduation <=1500 slots; main reserves 57–83, projection <750, net flow acceleration >15%. M: reserves 14–62, latest gross buys >=90% prior window. Probes 0.0101 SOL, 20-slot hold, at most once per 900 slots, round-trip target ramps to 24 over ~54000 slots (~6h at 400ms/slot); main activity counts toward target. Pause new risk and liquidate at estimated 18% drawdown.

| Version / mode | Dev PnL SOL | DD fraction | Fills | Coins / qualifying | Round trips | Top-3 gain share | PnL without top-3 | Stress median / p10 / p90 SOL | Losers |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| A G d9822f5 | -0.247810224 | 0.026103332 | 168 | 74 / 74 | 83 | 48% | -0.30 | -0.22 / -0.40 / -0.09 | 20/20 |
| A M 6e3c9ac | -0.677321160 | 0.075465626 | 224 | 94 / 94 | 112 | 40% | -0.99 | -0.71 / -1.06 / -0.33 | 19/20 |

A G fees: 0.125156932 curve + 0.018060000 transaction SOL; rejects=10, failed=4. Both guardrails met. Action SHA256 61b3fcfdfdfc68c015364eb4fb349a0037ba4d0d5c49e9506b70ad658354ba36; result ac077b26579402422ddfcfc8287d146ad5b5e755b0e995186bf2f5db7083972d. Stress figures are CLI-rounded; individual surrogate outcomes: -0.33,-0.09,-0.24,-0.33,-0.22,-0.26,-0.11,-0.14,-0.34,-0.11,-0.18,-0.35,-0.07,-0.40,-0.20,-0.30,-0.15,-0.44,-0.22,-0.05 (block index order).

A M fees: 0.541488014 curve + 0.024255000 transaction SOL; rejects=9, failed=7. Both guardrails met. Action SHA256 e7dfbba026084a0200ef7972e619f26ce7607a20df9e78c6ce446e45cf5af2de; result 32c5f9f85e1b3dd56f6aade95c5a3b983076ea6e28d2bd6a35ee85e7ba067009. Stress blocks 1–20: -0.59,+0.02,-0.78,-1.20,-0.68,-0.68,-0.83,-0.92,-0.71,-1.06,-0.71,-0.27,-0.33,-0.93,-0.68,-0.51,-0.50,-0.52,-0.96,-0.74.

Selection: both modes clearly negative on dev and stress. G has much better median and lower drawdown; continue with G, tighter entry filters then risk reduction, preserving an offensive graduation leg. Never select pure probes.

## Revision B: G entry quality
Change only mode back to G and three confirmation filters: per-window flow 0.20 → 0.35 SOL, wallets 7 → 9, concentration 0.38 → 0.32. All sizing and exits unchanged.

| Version / mode | Dev PnL SOL | DD fraction | Fills | Coins / qualifying | Round trips | Top-3 gain share | PnL without top-3 | Stress median / p10 / p90 SOL | Losers |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| B G 709c7b0 | -0.216087358 | 0.022935346 | 164 | 73 / 73 | 81 | 48% | -0.27 | -0.22 / -0.40 / -0.08 | 20/20 |

B G fees: 0.117051838 curve + 0.017640000 transaction SOL; rejects=10, failed=4. Guardrails met, deterministic twice. Action ae9ca84aa0c5ab5477cb88a37b6a44a48b08356931003a43ca520094cc1154b1; result a74cad62dba89f6d59ff22bd6cda43074dd3552b6b528d78dc0937edabb2268b. Stress blocks 1–20: -0.34,-0.13,-0.25,-0.36,-0.22,-0.23,-0.13,-0.11,-0.34,-0.15,-0.20,-0.31,-0.07,-0.40,-0.13,-0.31,-0.08,-0.46,-0.16,-0.01.

## Revision C: G risk reduction
Keep B filters and offensive legs. Scout 0.04 → 0.025 SOL, main 0.30 → 0.20 SOL, total exposure 1.25 → 0.85 SOL, hard stop 9% → 7%. Trails, graduation rules and holds unchanged. This limits the measured negative edge's cost while still allowing a 0.20 SOL graduation trade, not pure guardrail probes. Added synthetic tests. Tests pending.

Local grades have no transcripts/cost attached and report prize ineligible below cash, chain_warnings and fee_fallback. Process driver is not sandbox certification; grader warns local/server Node versions differ. These are evidence of losses, not profitability claims.
