# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/leo083/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/leo083/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: a Node 22 program that reads a sealed DefiLlama protocol snapshot (758 protocols, as of 2026-11-14), ranks the 198 rankable pre-token protocols by implied launch value, and writes a static dashboard with a farm plan for every row.

## Run it

Requires Node 22 or newer. The snapshot is the sealed `snapshot.json` from the competition kit (not shipped in this repository).

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

This writes `board.json`, `data.js`, a copy of `dashboard/` and `screenshots/`, and `dossier.json` into `out/`. Two runs write byte-identical output.

## How it ranks

Model "radar-4": each protocol's implied value is `TVL × peerMultiple × growth × maturity × size × breadth`, where `peerMultiple` blends two views of the same category's live-token peers — the median market-cap/TVL ratio and the aggregate ratio (all live market cap over all live TVL) — half and half, guarded three ways: every live ratio is winsorized at the snapshot's own 95th percentile (3.62×) before either is taken, the blend is shrunk toward the global median 0.205 with a prior of 5, and a confidence cap of `2.5× · n / (n + 3)` holds down multiples built on few peers — one live peer can never price a category above 0.63×. Seven-day growth is dampened, not clamped (`g / (1 + |g| / 100)`), so a 44x week fades instead of setting the price; time with no token saturates (the first year matters most); TVL just above the $50M floor carries a small size discount that fades out by $500M. The board covers all 40 watchlist protocols plus every other clean pre-token row; wrapped, staked, bridged, CEX and versioned products are set aside, and live-token protocols appear in a separate Live view. Top of the board: Steakhouse Financial ($1.56B), Sentora Curator ($1.46B), Gauntlet ($930M).

The dashboard is a sortable, filterable board with a Top 10 chart, a CSV export of the filtered board, a detail view per protocol (model breakdown plus a 7–8 step farm plan), a Peer multiples view that shows every category's multiple inputs, a model sandbox, and a methodology note. Local gate self-check: 20/20 pass (the 18 sealed-gate rows plus a peers-table consistency check and a size-multiplier range check).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
