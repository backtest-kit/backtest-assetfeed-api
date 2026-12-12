import { Cache } from "backtest-kit";

const BASE_URL = "https://api.assetfeed.com/api/v2/get_chart_data";
const ASSET_CLASS = "crypto";
const HISTORY_DAYS = 365;
const API_KEY_ENV = "ASSETFEED_API_KEY";
const SNAPSHOT_INTERVAL = "1d";
const SNAPSHOT_CACHE_NAME = "assetfeed-crowd";

const DAY_MS = 24 * 60 * 60 * 1000;

// @ts-ignore
const ASSETFEED_API_KEY = process.env.ASSETFEED_API_KEY || "";

export const BULLISH_FROM = 55;
export const BEARISH_UNTIL = 45;

export const BASELINE_DAYS = 14;
export const MIN_BASELINE_DAYS = 7;

type SeriesKind = "mentions" | "index";

export interface DailyPoint {
  date: string;
  value: number | null;
}

export interface CrowdSnapshot {
  mentions: DailyPoint[];
  index: DailyPoint[];
}

export type Sentiment = "bullish" | "bearish" | "neutral";

export interface CrowdForecast {
  date: string;
  sentiment: Sentiment;
  confidence: "reliable" | "not_reliable";
  index: number;
  mentions: number;
  baselineMentions: number | null;
}

interface ChartDataResponse {
  success: boolean;
  data?: {
    series?: DailyPoint[];
  };
}

const toIdentifier = (symbol: string) => symbol.replace(/-?(USDT|USDC|USD|BUSD)$/i, "");

const toLastFinishedDay = (when: Date): string =>
  new Date(Math.floor(when.getTime() / DAY_MS) * DAY_MS - DAY_MS).toISOString().slice(0, 10);

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const toSentiment = (index: number): Sentiment => {
  if (index >= BULLISH_FROM) {
    return "bullish";
  }
  if (index <= BEARISH_UNTIL) {
    return "bearish";
  }
  return "neutral";
};

export class AssetfeedApiUtils {

  private fetchSeries = async (identifier: string, kind: SeriesKind): Promise<DailyPoint[]> => {
    if (!ASSETFEED_API_KEY) {
      throw new Error(`AssetfeedApi: set ${API_KEY_ENV} first, the free key comes from https://assetfeed.com/market-data/api`);
    }
    const query = new URLSearchParams({ class: ASSET_CLASS, identifier, kind, days: String(HISTORY_DAYS) });
    const response = await fetch(`${BASE_URL}?${query}`, { headers: { Authorization: `Bearer ${ASSETFEED_API_KEY}` } });
    if (!response.ok) {
      throw new Error(`AssetfeedApi ${identifier}: HTTP ${response.status} for ${kind}`);
    }
    const payload = (await response.json()) as ChartDataResponse;
    const series = payload.data?.series;
    if (!payload.success || !Array.isArray(series)) {
      throw new Error(`AssetfeedApi ${identifier}: no ${kind} series in response`);
    }
    return series;
  };

  private fetchSnapshot = Cache.file(
    async (symbol: string): Promise<CrowdSnapshot> => {
      const identifier = toIdentifier(symbol);
      const [mentions, index] = await Promise.all([
        this.fetchSeries(identifier, "mentions"),
        this.fetchSeries(identifier, "index"),
      ]);
      console.log(`AssetfeedApi ${identifier}: ${mentions.length} mention days, ${index.length} index days`);
      return { mentions, index };
    },
    {
      interval: SNAPSHOT_INTERVAL,
      name: SNAPSHOT_CACHE_NAME,
    },
  );

  public getForecast = async (symbol: string, when: Date): Promise<CrowdForecast | null> => {
    const snapshot = await this.fetchSnapshot(symbol);
    const date = toLastFinishedDay(when);
    const index = snapshot.index.find((point) => point.date === date);
    const mentions = snapshot.mentions.find((point) => point.date === date);
    if (index?.value == null || mentions?.value == null) {
      return null;
    }
    const previous = snapshot.mentions
      .filter((point): point is DailyPoint & { value: number } => point.value !== null && point.date < date)
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(-BASELINE_DAYS);
    const baselineMentions = previous.length >= MIN_BASELINE_DAYS
      ? median(previous.map((point) => point.value))
      : null;
    const reliable = baselineMentions !== null && mentions.value >= baselineMentions;
    return {
      date,
      sentiment: toSentiment(index.value),
      confidence: reliable ? "reliable" : "not_reliable",
      index: index.value,
      mentions: mentions.value,
      baselineMentions,
    };
  };
}

export const AssetfeedApi = new AssetfeedApiUtils();
