/**
 * TradingView API クライアント
 *
 * TradingView API から株価データを取得する
 * WebSocket 接続を使用してリアルタイムデータを取得し、適切なリソース管理を実施
 *
 * Phase 1 仕様:
 * - 現在価格の取得のみ（getCurrentPrice）
 * - タイムアウト: 10秒
 * - エラーハンドリング: タイムアウト、接続エラー、レート制限
 * - リソース管理: chart.delete() と client.close() を必ず実行
 */

import { randomUUID } from 'crypto';
import { TradingViewClient } from '@mathieuc/tradingview';
import type { Timeframe, TradingViewError } from '@mathieuc/tradingview';
import { logger } from '@nagiyu/common';
import type { ChartDataPoint } from '../types.js';

// Node.js 内部 API の型定義（診断用）
type NodeProcessInternal = NodeJS.Process & {
  _getActiveHandles?: () => unknown[];
  _getActiveRequests?: () => unknown[];
};

/**
 * TradingView API エラーメッセージ定数
 *
 * 日本語エラーメッセージを定数化（コーディング規約に準拠）
 */
export const TRADINGVIEW_ERROR_MESSAGES = {
  TIMEOUT: 'TradingView API のタイムアウトが発生しました',
  NO_DATA: '株価データが取得できませんでした',
  INVALID_TICKER: '無効なティッカーIDです',
  CONNECTION_ERROR: 'TradingView API への接続に失敗しました',
  RATE_LIMIT: 'TradingView API のレート制限に達しました',
  INVALID_TIMEFRAME: '無効なタイムフレームです',
} as const;

/**
 * Phase 1 で対応するタイムフレーム
 *
 * "1": 1分足
 * "5": 5分足
 * "60": 1時間足
 * "D": 日足
 *
 * Note: Timeframe 型は @mathieuc/tradingview が同梱する型定義を使う
 */
export const SUPPORTED_TIMEFRAMES: readonly Timeframe[] = ['1', '5', '60', 'D'] as const;

/**
 * TradingView API から現在価格を取得するオプション
 */
export type GetCurrentPriceOptions = {
  /** タイムアウト時間（ミリ秒） - デフォルト: 10000ms */
  timeout?: number;
  /** セッションタイプ - デフォルト: 'extended'（時間外取引を含む） */
  session?: 'regular' | 'extended';
};

/**
 * TradingView API から現在価格を取得
 *
 * WebSocket 接続で現在価格を取得し、タイムアウトとエラーハンドリングを実施
 * リソース管理のため、chart.delete() と client.close() を必ず呼び出す
 *
 * @param tickerId - ティッカーID（例: "NSDQ:AAPL", "NYSE:TSLA"）
 * @param options - 取得オプション
 * @returns 現在価格（終値）
 * @throws {Error} タイムアウト、接続エラー、データ取得失敗時
 *
 * @example
 * ```typescript
 * const price = await getCurrentPrice('NSDQ:AAPL');
 * console.log(`現在価格: ${price} USD`);
 * ```
 */
export async function getCurrentPrice(
  tickerId: string,
  options: GetCurrentPriceOptions = {}
): Promise<number> {
  const { timeout = 10000, session = 'extended' } = options;

  // ティッカーIDのバリデーション（基本的なフォーマットチェック）
  if (!tickerId || typeof tickerId !== 'string' || !tickerId.includes(':')) {
    throw new Error(TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER);
  }

  const client = new TradingViewClient();
  const chart = client.createChart();

  try {
    // タイムアウト処理のためのPromiseを作成
    const pricePromise = new Promise<number>((resolve, reject) => {
      let resolved = false;

      // タイムアウトタイマー設定
      const timeoutId = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          reject(new Error(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT));
        }
      }, timeout);

      // チャート設定: ティッカーIDを指定してマーケットを設定
      // timeframe: '1' = 1分足（リアルタイム監視に適したインターバル）
      chart.setMarket(tickerId, {
        timeframe: '1',
        session,
      });

      // データ更新時のコールバック
      chart.on('update', () => {
        if (!resolved && chart.candles.length > 0) {
          const currentPrice = chart.candles[chart.candles.length - 1]?.close;

          if (currentPrice !== undefined && currentPrice !== null) {
            resolved = true;
            clearTimeout(timeoutId);
            resolve(currentPrice);
          }
        }
      });

      // エラーハンドリング
      chart.on('error', (error: TradingViewError) => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeoutId);

          // レート制限エラーの検出（TradingView API からのエラーメッセージに基づく）
          const errorMessage = error.message || '';
          if (errorMessage.includes('rate') || errorMessage.includes('limit')) {
            reject(new Error(TRADINGVIEW_ERROR_MESSAGES.RATE_LIMIT));
          } else {
            reject(new Error(`${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: ${errorMessage}`));
          }
        }
      });
    });

    return await pricePromise;
  } finally {
    // リソース管理: chart と client を必ずクリーンアップ
    // finally ブロックで実行することで、エラー時も必ず呼び出される
    try {
      chart.delete();
    } catch {
      // chart.delete() のエラーは無視（既に削除済みの可能性）
    }

    try {
      await client.close();
    } catch {
      // client.close() のエラーは無視（既に終了済みの可能性）
    }
  }
}

/**
 * invocation スコープで TradingView WebSocket 接続を共有するセッション
 *
 * 1 Lambda invocation 内で 1 つの Client（= 1 WebSocket 接続）を使い回し、
 * ティッカーごとに Chart を生成する。WebSocket handshake 回数を N から 1 に削減し、
 * TradingView 側のレート制限によるバースト障害を緩和する。
 *
 * - chart.delete() は getCurrentPrice 完了時に個別呼び出し
 * - client.close() は invocation 末尾に close() で 1 回だけ呼び出す
 */
export class TradingViewSession {
  private readonly client: TradingViewClient;
  private readonly sessionId: string;
  private chartSeq: number;

  constructor() {
    this.client = new TradingViewClient();
    this.sessionId = randomUUID();
    this.chartSeq = 0;
  }

  /** invocation 間でセッションを識別するための ID */
  public getSessionId(): string {
    return this.sessionId;
  }

  /**
   * 既存 Client の接続を再利用して現在価格を取得する
   *
   * @param tickerId - ティッカーID（例: "NSDQ:AAPL"）
   * @param options - 取得オプション
   * @returns 現在価格（終値）
   * @throws {Error} タイムアウト、接続エラー、データ取得失敗時
   */
  public async getCurrentPrice(
    tickerId: string,
    options: GetCurrentPriceOptions = {}
  ): Promise<number> {
    const { timeout = 10000, session = 'extended' } = options;

    if (!tickerId || typeof tickerId !== 'string' || !tickerId.includes(':')) {
      throw new Error(TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER);
    }

    const callAt = Date.now();
    const seq = ++this.chartSeq;
    let firstUpdateAt: number | undefined;
    let firstErrorAt: number | undefined;

    const chart = this.client.createChart();

    try {
      return await new Promise<number>((resolve, reject) => {
        let resolved = false;

        const timeoutId = setTimeout(() => {
          if (!resolved) {
            resolved = true;
            const mem = process.memoryUsage();
            const proc = process as NodeProcessInternal;
            logger.warn('TradingView API タイムアウト (共有セッション)', {
              sessionId: this.sessionId,
              seq,
              tickerId,
              timeoutMs: timeout,
              elapsedMs: Date.now() - callAt,
              firstUpdateAt,
              firstErrorAt,
              activeHandles: proc._getActiveHandles?.()?.length ?? null,
              activeRequests: proc._getActiveRequests?.()?.length ?? null,
              heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
              heapTotalMB: Math.round(mem.heapTotal / 1024 / 1024),
              rssMB: Math.round(mem.rss / 1024 / 1024),
            });
            reject(new Error(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT));
          }
        }, timeout);

        chart.setMarket(tickerId, { timeframe: '1', session });

        chart.on('update', () => {
          if (firstUpdateAt === undefined) {
            firstUpdateAt = Date.now();
          }
          if (!resolved && chart.candles.length > 0) {
            const currentPrice = chart.candles[chart.candles.length - 1]?.close;
            if (currentPrice !== undefined && currentPrice !== null) {
              resolved = true;
              clearTimeout(timeoutId);
              logger.debug('TradingView 現在価格取得完了', {
                sessionId: this.sessionId,
                seq,
                tickerId,
                firstUpdateElapsedMs: firstUpdateAt - callAt,
                totalElapsedMs: Date.now() - callAt,
              });
              resolve(currentPrice);
            }
          }
        });

        chart.on('error', (error: TradingViewError) => {
          if (firstErrorAt === undefined) {
            firstErrorAt = Date.now();
          }
          if (!resolved) {
            resolved = true;
            clearTimeout(timeoutId);
            const errorMessage = error.message || '';
            logger.warn('TradingView API エラー (共有セッション)', {
              sessionId: this.sessionId,
              seq,
              tickerId,
              elapsedMs: Date.now() - callAt,
              firstUpdateAt,
              firstErrorAt,
              errorMessage,
            });
            if (errorMessage.includes('rate') || errorMessage.includes('limit')) {
              reject(new Error(TRADINGVIEW_ERROR_MESSAGES.RATE_LIMIT));
            } else {
              reject(new Error(`${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: ${errorMessage}`));
            }
          }
        });
      });
    } finally {
      try {
        chart.delete();
      } catch {
        // chart.delete() のエラーは無視
      }
    }
  }

  /**
   * セッション（WebSocket 接続）を閉じる
   *
   * invocation 末尾で必ず呼ぶこと。
   */
  public async close(): Promise<void> {
    try {
      await this.client.close();
    } catch {
      // client.close() のエラーは無視
    }
  }
}

/**
 * 最大取得件数
 *
 * チャートデータの最大取得件数（API 仕様に準拠）
 */
const MAX_CHART_DATA_COUNT = 500;

/**
 * チャートデータ取得オプション
 */
export type GetChartDataOptions = {
  /** タイムアウト時間（ミリ秒） - デフォルト: 10000ms */
  timeout?: number;
  /** セッションタイプ - デフォルト: 'extended'（時間外取引を含む） */
  session?: 'regular' | 'extended';
  /** 取得件数 - デフォルト: 30、最大: 500 */
  count?: number;
};

/**
 * TradingView API からチャートデータを取得
 *
 * WebSocket 接続でチャートデータを取得し、OHLCV 形式で返す
 * リソース管理のため、chart.delete() と client.close() を必ず呼び出す
 *
 * @param tickerId - ティッカーID（例: "NSDQ:AAPL", "NYSE:TSLA"）
 * @param timeframe - タイムフレーム（Phase 1: "1", "5", "60", "D"）
 * @param options - 取得オプション
 * @returns チャートデータポイントの配列（OHLCV 形式）
 * @throws {Error} タイムアウト、接続エラー、データ取得失敗時
 *
 * @example
 * ```typescript
 * const chartData = await getChartData('NSDQ:AAPL', '60', { count: 100 });
 * console.log(`取得件数: ${chartData.length}`);
 * ```
 */
export async function getChartData(
  tickerId: string,
  timeframe: Timeframe,
  options: GetChartDataOptions = {}
): Promise<ChartDataPoint[]> {
  const { timeout = 10000, session = 'extended', count = 30 } = options;

  // ティッカーIDのバリデーション（基本的なフォーマットチェック）
  if (!tickerId || typeof tickerId !== 'string' || !tickerId.includes(':')) {
    throw new Error(TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER);
  }

  // タイムフレームのバリデーション
  if (!SUPPORTED_TIMEFRAMES.includes(timeframe)) {
    throw new Error(TRADINGVIEW_ERROR_MESSAGES.INVALID_TIMEFRAME);
  }

  const client = new TradingViewClient();
  const chart = client.createChart();

  try {
    // タイムアウト処理のためのPromiseを作成
    const chartDataPromise = new Promise<ChartDataPoint[]>((resolve, reject) => {
      let resolved = false;

      // タイムアウトタイマー設定
      const timeoutId = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          reject(new Error(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT));
        }
      }, timeout);

      // チャート設定: ティッカーIDとタイムフレームを指定
      chart.setMarket(tickerId, {
        timeframe,
        session,
      });

      // データ更新時のコールバック
      chart.on('update', () => {
        if (!resolved && chart.candles.length > 0) {
          // chart.candles は古い順に並んでいるため、末尾（最新）から新しい順に取り出す
          // 返却値は従来どおり新しい順（最新が先頭）
          const chartData: ChartDataPoint[] = [];

          // 指定された件数分のデータを取得（最大500件）
          const maxCount = Math.min(count, MAX_CHART_DATA_COUNT);
          const dataCount = Math.min(chart.candles.length, maxCount);

          for (let i = 0; i < dataCount; i++) {
            const candle = chart.candles[chart.candles.length - 1 - i];

            // OHLCV データが揃っているか確認
            if (
              candle &&
              candle.time !== undefined &&
              candle.open !== undefined &&
              candle.high !== undefined &&
              candle.low !== undefined &&
              candle.close !== undefined &&
              candle.volume !== undefined
            ) {
              chartData.push({
                time: candle.time * 1000, // 秒をミリ秒に変換
                open: candle.open,
                high: candle.high,
                low: candle.low,
                close: candle.close,
                volume: candle.volume,
              });
            }
          }

          // データが取得できた場合のみ resolve
          if (chartData.length > 0) {
            resolved = true;
            clearTimeout(timeoutId);
            resolve(chartData);
          }
        }
      });

      // エラーハンドリング
      chart.on('error', (error: TradingViewError) => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeoutId);

          // レート制限エラーの検出
          const errorMessage = error.message || '';
          if (errorMessage.includes('rate') || errorMessage.includes('limit')) {
            reject(new Error(TRADINGVIEW_ERROR_MESSAGES.RATE_LIMIT));
          } else {
            reject(new Error(`${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: ${errorMessage}`));
          }
        }
      });
    });

    return await chartDataPromise;
  } finally {
    // リソース管理: chart と client を必ずクリーンアップ
    try {
      chart.delete();
    } catch (error) {
      // chart.delete() のエラーはログ出力のみ（既に削除済みの可能性）
      console.debug('Error deleting chart (might be already deleted):', error);
    }

    try {
      await client.close();
    } catch (error) {
      // client.close() のエラーはログ出力のみ（既に終了済みの可能性）
      console.debug('Error ending client (might be already ended):', error);
    }
  }
}
