[![make.fun](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)
[![rank](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/tanakatsu33/makefun-pumpfun-sprint76/rank.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/leaderboard)
[![reward](https://make.fun/badge/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7/tanakatsu33/makefun-pumpfun-sprint76/reward.svg)](https://make.fun/bounty/u-eager-stork-76-8871-2-sprint-6-hour-solana-437fa3e7)

# Graduation-flow paper trader

Deterministic TypeScript bot for pumpfun-replay/v2. Paper money only. **All tested variants lost money; this is not a proven profitable strategy.** No make.fun submission has been made by this session.

## Strategy

Ships **Type G, revision C**. Three consecutive 50-slot windows must each show positive net flow and multiple buyers, with rising highs, at least nine distinct buying wallets overall, and no wallet contributing over 32% of buy volume.

- **Scout:** 0.025 SOL on young curves with 20–57 SOL reserves, nondecreasing buyer breadth, and net reserve growth projecting graduation within 1,500 slots.
- **Main leg:** up to 0.20 SOL in the 57–83 SOL graduation zone, projected completion within 750 slots and accelerating net inflow. Can promote a scout.
- **Exits:** flow fade/reversal, 7% hard stop, 8% trailing stop, inactivity, or 600-slot maximum hold. Harness completion force-closes positions.
- **Risk:** 0.85 SOL aggregate cost exposure including pending buys, reserve-sized orders, cash reservation, no duplicate pending mint orders, estimated 18% drawdown circuit breaker.
- **Coverage fallback:** 0.0101 SOL probes only behind a schedule reaching 24 completed coins over six hours; liquid curves, mild inflow screen, short hold. Natural dev trading already exceeds that target.

Type M remains available through `MODE` in `strategy.ts`: confirmed three-window momentum, spread buyers, repeated highs, liquid reserve band, 4.5% trailing stop, 150-slot hold and earlier flow-fade exits. No pilot strategy is copied. The SDK handles protocol I/O; strategy decisions use only observed events, account state and replay slots.

## Validation

PnL in SOL; drawdown shown as a percentage. Each grade executes twice and verifies identical action logs. Every row includes 20 stress block surrogates.

| Variant | Dev PnL | Max DD | Fills / coins | Stress median | p10 / p90 | Losing |
|---|---:|---:|---:|---:|---:|---:|
| A G | -0.247810224 | 2.6103% | 168 / 74 | -0.22 | -0.40 / -0.09 | 20/20 |
| A M | -0.677321160 | 7.5466% | 224 / 94 | -0.71 | -1.06 / -0.33 | 19/20 |
| B G, tighter confirmation | -0.216087358 | 2.2935% | 164 / 73 | -0.22 | -0.40 / -0.08 | 20/20 |
| **C G, smaller risk — ships** | **-0.118003096** | **1.2549%** | **164 / 73** | **-0.16** | **-0.28 / -0.05** | **20/20** |

All rows met coin/drawdown guardrails. Final C has 81 qualifying round trips; top three coins made 46% of positive gains, and excluding them gives approximately -0.15 SOL. Curve plus transaction fees total 0.090926395 SOL. Smaller sizing improves losses but does not establish an edge. Stress rebuilds the same small dev sample, not independent future windows. Process-driver grades are not server sandbox certification; no transcripts/cost attached to these local grades. See [NOTES.md](NOTES.md) for parameters, commits, hashes, fees and caveats.

## Run

Node 22.18+; no dependencies or build:

```sh
node main.ts                    # replay JSONL on stdin; replies on stdout
node --test strategy.test.ts    # seven synthetic tests
```

With the external competition kit, from its directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot /absolute/path/to/this/repo --driver process --stress 20 --stress-jobs 4
```

`main.ts` is the thin entrypoint, `strategy.ts` contains authored logic, and `vendor/agentfun-bot.ts` is the kit's unmodified SDK. MIT license. No network, clock, randomness, secrets, package install, or runtime files outside this repository are needed beyond the replay protocol stream.
