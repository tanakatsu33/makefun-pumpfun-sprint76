# Validation notebook

## Starting state and method
This session found a nonempty repository, despite the handoff describing it as empty: initial commits b2e9112 (vendored SDK and license) and 2217f45 (previous strategy), with origin already https://github.com/tanakatsu33/makefun-pumpfun-sprint76. Preserved history; rewrote strategy.ts and main.ts using write tools. SDK/LICENSE refreshed from the kit. No pilot strategy.ts copied or read in this session. Orchestrator must include all earlier build sessions in provenance.

Node /home/hatch/workspace/tools/node22/bin/node (22.18.0); kit CLI grade-local --kit . --bot /home/hatch/workspace/makefun/pumpfun-sprint76-repo --driver process. Each run executes twice and checks byte-identical action logs. Stress adds --stress 20 --stress-jobs 4. Kit verifies 38 files, dev src-calib has 128058 events. Stress block surrogates are not independent future market windows. No bundle or submission run.

## Revision A: original three-window design
Parameters shared by G/M: width=50 slots; each window net flow >=0.20 SOL and >=2 buying wallets; total >=7 wallets; max wallet share=0.38; consecutive highs grow >=0.4%. Scout=0.04, main=0.30 SOL, total cost exposure=1.25 SOL; stop=9%; G trail=8%, hold=600 slots; M trail=4.5%, hold=150 slots. G: scout reserves 20–57, age <=2400, projected graduation <=1500 slots; main reserves 57–83, projection <750, net flow acceleration >15%. M: reserves 14–62, latest gross buys >=90% prior window. Probes 0.0101 SOL, 20-slot hold, at most once per 900 slots, round-trip target ramps to 24 over ~54000 slots (~6h at 400ms/slot); main activity counts toward target. Pause new risk and liquidate at estimated 18% drawdown.

| Version / mode | Dev PnL SOL | DD fraction | Fills | Coins / qualifying | Round trips | Top-3 gain share | PnL without top-3 | Stress median / p10 / p90 SOL | Losers |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| A G d9822f5 | -0.247810224 | 0.026103332 | 168 | 74 / 74 | 83 | 48% | -0.30 | -0.22 / -0.40 / -0.09 | 20/20 |

A G fees: 0.125156932 curve + 0.018060000 transaction SOL; rejects=10, failed=4. Both guardrails met. Action SHA256 61b3fcfdfdfc68c015364eb4fb349a0037ba4d0d5c49e9506b70ad658354ba36; result ac077b26579402422ddfcfc8287d146ad5b5e755b0e995186bf2f5db7083972d. Stress figures are CLI-rounded; individual surrogate outcomes: -0.33,-0.09,-0.24,-0.33,-0.22,-0.26,-0.11,-0.14,-0.34,-0.11,-0.18,-0.35,-0.07,-0.40,-0.20,-0.30,-0.15,-0.44,-0.22,-0.05 (block index order).

Local grades have no transcripts/cost attached and report prize ineligible below cash, chain_warnings and fee_fallback. Process driver is not sandbox certification; grader warns local/server Node versions differ. These are evidence of losses, not profitability claims.
