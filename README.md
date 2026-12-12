<img src="https://github.com/tripolskypetr/backtest-kit/raw/refs/heads/master/assets/square_compasses.svg" height="45px" align="right">

# 📊 backtest-assetfeed-api

> A measurement rig for crowd sentiment as a trading signal, built on [backtest-kit](https://github.com/tripolskypetr/backtest-kit). The [AssetFeed API](https://assetfeed.com/market-data/api) publishes two numbers per asset per day — how many people posted about it and a 0–100 mood index. The strategy turns yesterday's pair into a position, the engine replays it one calendar year at a time against Yahoo Finance candles with no look-ahead bias, and the question is the plain one: **does the crowd's mood carry an edge beyond the market it describes?**

![screenshot](https://raw.githubusercontent.com/tripolskypetr/backtest-kit/HEAD/assets/screenshots/screenshot16.png)

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/tripolskypetr/backtest-kit)
[![npm](https://img.shields.io/npm/v/backtest-kit.svg?style=flat-square)](https://npmjs.org/package/backtest-kit)
[![Build](https://github.com/tripolskypetr/backtest-kit/actions/workflows/webpack.yml/badge.svg)](https://github.com/tripolskypetr/backtest-kit/actions/workflows/webpack.yml)

- **The series comes from the API, not from a file.** `classes/AssetfeedApi.ts` calls `get_chart_data` for the asset and caches the answer on disk through backtest-kit's `Cache.file`, one file per symbol per UTC day. A rerun reads the cache and never touches the network.
- **One folder per calendar year.** `content/2020` … `content/2025` hold the same strategy against a one-year frame each, so the rule is replayed across different regimes instead of one month.
- **Candles from Yahoo Finance.** `classes/YahooFinance.ts` serves daily OHLCV for any Yahoo ticker; `getCandlesSampled` spreads a daily bar over hours and minutes so the engine can evaluate positions at its own cadence.
- **Costs in the engine, not in the strategy.** Fees, slippage and the validator distances are set in `config/loader.config.ts` and apply to every year alike.

The repo is backtest only: every launcher is declared with `backtest: true`.

📚 **[API Reference](https://backtest-kit.github.io/documents/example_02_first_backtest.html)** | 🌟 **[Quick Start](https://github.com/tripolskypetr/backtest-kit/tree/master/example)** | 📰 **[The November example](https://github.com/tripolskypetr/backtest-kit/blob/master/example/content/nov_2026.strategy/README.md)**

## 📁 What's in the Repo

| Path | What it does |
|---|---|
| `classes/AssetfeedApi.ts` | Fetches the `mentions` and `index` series for a symbol, caches them with `Cache.file`, and builds the day's forecast: sentiment, reliability, index, mentions and the 14-day mention baseline |
| `classes/YahooFinance.ts` | Daily candles from the Yahoo Finance chart endpoint, fetched once per ticker per process, with backoff on rate limits |
| `content/<year>/main.strategy.ts` | The strategy: entries from the forecast, `Position.moonbag`, 3% hard stop, 2.5% trailing take, close on a contradicting reading. The file is identical in all six years |
| `content/<year>/modules/backtest.module.ts` | Registers the `yahoo` exchange over `YahooFinance.getCandles` and the `<year>_frame` covering January 1 to December 31 of that year |
| `config/loader.config.ts` | Starts the launcher and sets engine-wide fees, slippage and validator limits |
| `config/setup.config.ts` | Storage wiring for the backtest: sessions, memory and state in local files, everything else in memory |
| `scripts/linux/run_strategy.sh`, `scripts/win/run_strategy.bat` | Run all six years back to back |
| `docker/mongo`, `docker/redis` | Compose files for Mongo and Redis, the backends behind `@backtest-kit/mongo` and the candle cache |

## 🚀 Quick Start

```bash
npm install
echo "ASSETFEED_API_KEY=your_key" > .env   # free key from https://assetfeed.com/market-data/api

# one year
npm start -- --backtest --entry ./content/2025/main.strategy.ts

# all six years back to back
sh scripts/linux/run_strategy.sh    # scripts\win\run_strategy.bat on Windows
```

The CLI loads `.env` on start, so the key needs no export. It is used on the first API call only; once the cache under `dump/` is warm, the replay runs without it. Both `.env` and `dump/` are ignored by git.

## 📡 The Signal: Two Numbers a Day

[`get_chart_data`](https://assetfeed.com/market-data/api) returns a `[{date, value}]` series per `class` / `identifier` / `kind`:

| Field | Meaning |
|---|---|
| `kind=mentions` | How many public posts named the asset that UTC day |
| `kind=index` | AssetFeed Sentiment Index: 0 very bearish, 50 neutral, 100 very bullish |
| Access | Bearer token in the `Authorization` header; a missing value is `null`, never an estimate |

Covered classes: crypto, stocks, ETFs, forex, commodities. The rig is written for BTC first: the launcher lists `BTC-USD`, and `AssetfeedApi` strips the quote currency so that `BTC-USD` and `BTCUSDT` both map to the AssetFeed identifier `BTC`. AssetFeed never ships the text or the images of a post, only links, so there is nothing here for an LLM to read: the whole signal is two integers, which is exactly what makes it cheap to test honestly.

**The rule**, inherited from the November example and left as it is:

1. A UTC day is complete only after it ends — on day D the strategy reads day D−1 and never today's point.
2. Index ≥ 55 → `bullish` (LONG), ≤ 45 → `bearish` (SHORT), anything between → `neutral` (wait).
3. The day is `reliable` only if its mentions are at or above the median of the previous 14 days with data; fewer than 7 such days is never reliable. A `null` from the API is skipped, not interpolated.
4. `Position.moonbag`, 3% hard stop, 2.5% trailing take. A reliable forecast that contradicts the open position closes it. The strategy runs on the `1d` interval, so it is evaluated once per daily candle.

## 📈 The Candles: Yahoo Finance, Daily

`YahooFinance.getCandles(ticker, "1d", since, limit)` has the fetcher signature backtest-kit expects and serves only the `1d` interval. The whole daily history of a ticker is pulled once per process and memoized; the class alternates the two Yahoo query hosts, backs off on HTTP 429 and drops bars with a missing open, high, low or close.

The exchange module wraps it in `getCandlesSampled`: a daily bar is spread over hours and minutes, daily requests pass through as they are, and the core repairs gaps, weekends and broken bars with a flat candle. Each frame uses `entryInterval: "1h"` and `watchInterval: "1d"`, so open positions are evaluated once a day while the strategy keeps its tick cadence. There is no look-ahead by construction: the core asks for candles bounded by the engine's current time, and the class returns exactly the requested range from the full history.

## ⚙️ Engine Configuration

`config/loader.config.ts` applies the same settings to every year:

| Setting | Value | Meaning |
|---|---|---|
| `CC_LAUNCHER_CANDLE_CACHE_DEFAULT` | `false` | Candle cache off unless `--cache` is passed |
| `CC_MAX_STOPLOSS_DISTANCE_PERCENT` | `100` | Upper bound the validator accepts for a stop distance |
| `CC_PERCENT_FEE` | `0.15` | Fee per side, applied on entry and on exit |
| `CC_PERCENT_SLIPPAGE` | `0.5` | Slippage per side, applied on entry and on exit |
| `CC_MIN_TAKEPROFIT_DISTANCE_PERCENT` | `2` | A take must clear the round-trip cost |

`config/setup.config.ts` wires storage for the backtest: sessions, memory and state go to local files, everything else stays in memory, so a run leaves nothing behind but `dump/`. All `Persist*Adapter`s are set to their dummy implementations. Reports are written as Markdown, logs as JSONL.

## 💾 Caching the API

`AssetfeedApi` wraps the fetch in `Cache.file` with `interval: "1d"` and `name: "assetfeed-crowd"`. The engine's current time is aligned to the day, the cache key is `<symbol>_<alignedMs>`, and the file lands under `dump/data/measure/assetfeed-crowd_1d_*/`. One cache miss costs two requests, `mentions` and `index`, fetched in parallel. A rerun of the same year reads every day from disk.

## 📜 Summary

| Aspect | This repo |
|---|---|
| **Subject** | AssetFeed daily crowd sentiment (mentions + 0–100 index) as the sole signal, replayed against Yahoo Finance candles with no look-ahead bias |
| **Starting point** | backtest-kit `nov_2026.strategy`, code kept as it is; the committed snapshot replaced by API calls behind `Cache.file` |
| **Frame** | Six calendar years, 2020 to 2025, one folder each; `BTC-USD` first, other tickers are a change to `symbolList` |
| **Data** | Yahoo Finance daily bars sampled to hours and minutes; AssetFeed series cached per symbol per UTC day |
| **Execution** | Yesterday's reading only; ≥55 long / ≤45 short; mention-median reliability gate; 3% stop, 2.5% trailing take, flip on contradiction |
| **Costs** | 0.15% fee and 0.5% slippage per side, set once in the engine config |
