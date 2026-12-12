<img src="https://github.com/tripolskypetr/backtest-kit/raw/refs/heads/master/assets/square_compasses.svg" height="45px" align="right">

# 📊 backtest-assetfeed-api

> A measurement rig for crowd sentiment as a trading signal, built on [backtest-kit](https://github.com/tripolskypetr/backtest-kit): the [AssetFeed API](https://assetfeed.com/market-data/api) publishes two numbers per asset per day — how many people posted about it and a 0–100 mood index — the engine turns yesterday's pair into a position and replays it against 1m candles with no look-ahead bias, and a year of readings answers the question the one-month example could not: **does the crowd's mood carry an edge, or did it just happen to be grumpy in a month when BTC fell 23%?**

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screenshots/screenshot16.png)

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/tripolskypetr/backtest-kit)
[![npm](https://img.shields.io/npm/v/backtest-kit.svg?style=flat-square)](https://npmjs.org/package/backtest-[![Build](https://github.com/tripolskypetr/backtest-kit/actions/workflows/webpack.yml/badge.svg)](https://github.com/tripolskypetr/backtest-kit/actions/workflows/webpack.yml)

This repo grows out of [`example/content/nov_2026.strategy`](https://github.com/tripolskypetr/backtest-kit/tree/master/example/content/nov_2026.strategy) in backtest-kit, contributed by AssetFeed in [#103](https://github.com/tripolskypetr/backtest-kit/issues/103) / [#106](https://github.com/tripolskypetr/backtest-kit/pull/106): the February news strategy with the LLM and the headlines swapped for two daily numbers, exits untouched. November 2026 came out at **13 trades, 13 shorts, +13.83%**, win rate 61.5%, profit factor 1.97 — in a month when BTC went from $77.6k to $59.6k (**−23.2%**). The example's own README says what that proves: the pipeline works end to end, not that crowd sentiment beats the market. One month, one direction, thresholds run once, nothing out of sample, no like-for-like against the news version. This repo exists to close those gaps:

- **A year, not a month.** The API keeps 365 days of daily history. The same rule is replayed over all of it — up months, sideways months, the November crash — so the long side gets to fire at all and the result stops being a bet on one regime.
- **Signal vs. market.** A short in a falling month looks smart by construction. Event studies on minute candles measure the move at +1h / +4h / +24h / +72h after each reading against the base rate, next to the obvious controls: buy-and-hold, always-short, and the same thresholds inverted.
- **Robustness of the constants.** 55/45 was the symmetric band around 50; the 14-day mention median was the reliability gate. Neither was tuned, and neither was tested. `Sweep` maps the surface, `Walker` runs walk-forward over the frame; a constant that survives only in-sample is dropped.
- **Where the PnL actually comes from.** The November log shows 7 trailing takes, 4 stops, 1 flip, 1 position open at month end. Same attribution as in [backtest-ollama-casual](https://github.com/backtest-kit/backtest-ollama-casual): the direction alone (naive hold-24h on the same readings) versus the 3% stop / 2.5% trailing exits.
- **Attention as its own signal.** Mentions went from a ~25k/day baseline to **117k on Nov 25** while the index stayed in the 30s–40s. Whether crowd *volume* predicts anything the *mood* does not is a separate question, measured separately.

📚 **[API Reference](https://backtest-kit.github.io/documents/example_02_first_backtest.html)** | 🌟 **[Quick Start](https://github.com/tripolskypetr/backtest-kit/tree/master/example)** | 📰 **[The November example](https://github.com/tripolskypetr/backtest-kit/blob/master/example/content/nov_2026.strategy/README.md)**

## 🚀 Quick Start

**1. Pull the daily series** (free key from [assetfeed.com/market-data/api](https://assetfeed.com/market-data/api); the fetched snapshot is committed, so the replay itself needs no key):

```bash
ASSETFEED_API_KEY=your_key node scripts/fetch-crowd.mjs   # mentions + index, 365 days, UTC days
```

**2. Run a backtest:**

```bash
npm start -- --backtest --symbol BTCUSDT ./content/crowd.strategy/crowd.strategy.ts

# same, pre-warming 1m candles into Mongo (faster replay, required by the forensics scripts)
npm start -- --backtest --symbol BTCUSDT ./content/crowd.strategy/crowd.strategy.ts --cache
```

Live mode: `--live` instead of `--backtest`.

## 📡 The Signal: Two Numbers a Day

[`get_chart_data`](https://assetfeed.com/market-data/api) returns a `[{date, value}]` series per `class` / `identifier` / `kind`:

| Field | Meaning |
|---|---|
| `kind=mentions` | How many public posts named the asset that UTC day |
| `kind=index` | AssetFeed Sentiment Index: 0 very bearish, 50 neutral, 100 very bullish |
| `days` | 7, 30, 90 or 365 — the depth of history available |
| Access | `X-Api-Token` header or Bearer token; a missing value is `null`, never an estimate |

Covered classes: crypto, stocks, ETFs, forex, commodities — the rig is written for BTC first, other assets are a parameter change. AssetFeed never ships the text or the images of a post, only links (`get_entity_posts`), so there is nothing here for an LLM to read: the whole signal is two integers, which is exactly what makes it cheap to test honestly.

**The rule**, inherited from the November example and deliberately left untouched until the measurements say otherwise:

1. A UTC day is complete only after it ends — on day D the strategy reads day D−1 and never today's point (`utils/crowdSignal.ts`, unit-tested).
2. Index ≥ 55 → `bullish` (LONG), ≤ 45 → `bearish` (SHORT), anything between → `neutral` (wait).
3. The day is `reliable` only if its mentions are at or above the median of the previous 14 days; fewer than 7 days of history is never reliable.
4. One new signal per 24 hours. `Position.moonbag`, 3% hard stop, 2.5% trailing take. A reliable forecast that contradicts the open position closes it.

## 🔬 The Forensics Toolkit

Everything is measured from `candle-items` (1m OHLCV warmed by `--cache`) and the committed snapshot, with throwaway scripts in `assets/`:

| Script | Question it answers |
|---|---|
| `read-crowd.mjs` | What does the crowd series look like over a year? (distribution of the index, mention spikes, regime by month) |
| `event-study.mjs` | Directional move at +1h/+4h/+24h/+72h after each reading, by sentiment bucket, against the base rate |
| `controls.mjs` | Buy-and-hold, always-short, inverted thresholds — the numbers a real edge must beat |
| `attribution.mjs` | Hold-24h on the same readings vs. the stop / trailing exits — whose PnL is it? |

Thresholds follow the house rule: **structural rules beat magic numbers, numbers come from process distributions (not trade outcomes), and any surviving constant must pass walk-forward** (`Sweep` + `Walker`) before it is trusted.

## 📜 Summary

| Aspect | This repo |
|---|---|
| **Subject** | AssetFeed daily crowd sentiment (mentions + 0–100 index) as the sole signal, replayed against 1m candles with no look-ahead bias |
| **Starting point** | backtest-kit `nov_2026.strategy`: 13 shorts, +13.83% in a −23.2% month — pipeline proven, edge unproven |
| **Frame** | The 365 days the API keeps, not one month; BTCUSDT first |
| **Execution** | Yesterday's reading only; ≥55 long / ≤45 short; mention-median reliability gate; 3% stop, 2.5% trailing take, flip on contradiction |
| **Questions** | Signal vs. market · robustness of 55/45 and the 14-day gate · exit attribution · attention vs. mood · the long side |
| **Honesty budget** | Every number reproducible from `candle-items` + the committed snapshot via shipped scripts; results land here as they are measured, controls first |
