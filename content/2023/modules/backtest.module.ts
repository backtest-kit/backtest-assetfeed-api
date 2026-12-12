import {
  addExchangeSchema,
  addFrameSchema,
  getCandlesSampled,
} from "backtest-kit";

import { YahooFinance } from "../../../classes/YahooFinance";

// The strategy symbol is a Yahoo Finance ticker ("AAPL", "BTC-USD"). Yahoo serves daily bars only:
// getCandlesSampled spreads a daily bar over minutes and hours and passes daily requests through
// getCandlesFilled as is; gaps, weekends and broken bars are repaired in the core with a flat candle.
addExchangeSchema({
  exchangeName: "yahoo",
  getCandles: async (symbol, interval, since, limit) =>
    await getCandlesSampled(YahooFinance.getCandles, { symbol, interval, since, limit }),
});

addFrameSchema({
  frameName: "2023_frame",
  entryInterval: "1h",
  // Candles are daily and the sampled minutes are identical within a day, so the position is
  // evaluated once a day instead of every minute. The strategy keeps its hourly tick cadence.
  watchInterval: "1d",
  startDate: new Date("2023-01-01T00:00:00Z"),
  endDate: new Date("2023-12-31T23:59:59Z"),
  note: "Year 2023",
});
