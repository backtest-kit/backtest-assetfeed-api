import {
  addLauncherSchema,
  addStrategySchema,
  listenError,
  listenSignal,
  listenActivePing,
  commitClosePending,
  Log,
  Position,
} from "backtest-kit";
import { errorData, getErrorMessage, randomString, str } from "functools-kit";
import { AssetfeedApi } from "../../classes/AssetfeedApi";

/**
 * The signal is the daily crowd sentiment index for BTC from the AssetFeed API.
 * The position is closed by a reliable forecast that contradicts it or by the
 * hard stop, both checked once per daily candle.
 */
const HARD_STOP = 25;

const POSITION_LABEL_MAP = {
  bullish: "long",
  bearish: "short",
  neutral: "wait",
} as const;

addStrategySchema({
  strategyName: "nov_2026_strategy",
  getSignal: async (symbol, when, currentPrice) => {

    const forecast = await AssetfeedApi.getForecast(symbol, when);

    if (!forecast || forecast.confidence === "not_reliable") {
      return null;
    }

    const position = POSITION_LABEL_MAP[forecast.sentiment];

    if (position === "wait") {
      return null;
    }

    Log.info("signal generated", {
      symbol,
      when,
      position,
      forecast,
    });

    return {
      id: `${forecast.date}_${randomString()}`,
      ...Position.moonbag({
        position,
        currentPrice,
        percentStopLoss: HARD_STOP,
      }),
      minuteEstimatedTime: Infinity,
      note: str.newline(
        `# Crowd sentiment on ${forecast.date}: ${forecast.sentiment}`,
        "",
        `Sentiment index ${forecast.index} (0 = very bearish, 100 = very bullish).`,
        `Mentions ${forecast.mentions} against a 14-day median of ${forecast.baselineMentions}.`,
      ),
    };
  },
  interval: "1d",
});

listenActivePing(async ({ symbol, data, timestamp }) => {
  const forecast = await AssetfeedApi.getForecast(symbol, new Date(timestamp));

  if (!forecast || forecast.confidence === "not_reliable") {
    return;
  }

  if (POSITION_LABEL_MAP[forecast.sentiment] === data.position) {
    return;
  }

  Log.info("position closed due to the sentiment change", {
    symbol,
    data,
    forecast,
  });

  await commitClosePending(symbol, {
    id: forecast.date,
    note: str.newline(
      `# Crowd sentiment changed to ${forecast.sentiment} on ${forecast.date}`,
      "",
      `Sentiment index ${forecast.index}, mentions ${forecast.mentions}.`,
    ),
  });
});

listenSignal((event) => {
  if (event.action !== "closed") {
    return;
  }
  const { symbol, signal, closeReason, closeTimestamp, pnl } = event;
  Log.info("position closed", {
    symbol,
    signalId: signal.id,
    closedAt: new Date(closeTimestamp).toISOString(),
    closeReason,
    pnl,
  });
});

listenError((error) => {
  Log.debug("error", {
    error: errorData(error),
    message: getErrorMessage(error),
  });
});

addLauncherSchema({
  launcherName: "main_launcher",
  backtest: true,
  symbolList: ["BTC-USD"],
  cache: false,
});
