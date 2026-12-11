/**
 * TradingView API クライアント - Unit Test
 *
 * TradingView API の getCurrentPrice 関数のテスト
 * TradingView ライブラリをモック化してテストを実施
 */

import {
  getCurrentPrice,
  getChartData,
  TradingViewSession,
  TRADINGVIEW_ERROR_MESSAGES,
} from '../../../src/services/tradingview-client';

// logger のモック
jest.mock('@nagiyu/common', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

// モック済み logger への参照
const mockLogger = jest.requireMock('@nagiyu/common').logger as {
  debug: jest.Mock;
  info: jest.Mock;
  warn: jest.Mock;
  error: jest.Mock;
};

/**
 * TradingView ライブラリのモック
 *
 * WebSocket 接続をシミュレートするモックオブジェクト
 */
type MockChart = {
  setMarket: jest.Mock;
  on: jest.Mock;
  delete: jest.Mock;
  // v4 の candles は古い順（末尾が最新）
  candles: Array<{
    time?: number;
    close?: number;
    open?: number;
    high?: number;
    low?: number;
    volume?: number;
  }>;
};

type MockClient = {
  createChart: jest.Mock<MockChart>;
  close: jest.Mock;
};

let mockChart: MockChart;
let mockClient: MockClient;
let onUpdateCallback: (() => void) | null = null;
let onErrorCallback: ((error: Error) => void) | null = null;

// TradingView ライブラリのモック
jest.mock('@mathieuc/tradingview', () => {
  return {
    TradingViewClient: jest.fn().mockImplementation(() => mockClient),
  };
});

describe('TradingView Client', () => {
  beforeEach(() => {
    // モックオブジェクトの初期化
    onUpdateCallback = null;
    onErrorCallback = null;
    jest.clearAllMocks();

    mockChart = {
      setMarket: jest.fn(),
      on: jest.fn((event: string, callback: (...args: never[]) => void) => {
        if (event === 'update') {
          onUpdateCallback = callback as () => void;
        } else if (event === 'error') {
          onErrorCallback = callback as (error: Error) => void;
        }
      }),
      delete: jest.fn(),
      candles: [],
    };

    mockClient = {
      createChart: jest.fn().mockReturnValue(mockChart),
      close: jest.fn().mockResolvedValue(undefined),
    };
  });

  describe('getCurrentPrice', () => {
    describe('正常系', () => {
      test('現在価格を正しく取得できる', async () => {
        // Arrange: モックデータの設定
        const expectedPrice = 150.5;
        mockChart.candles = [{ close: expectedPrice }];

        // Act: getCurrentPrice を非同期で実行
        const pricePromise = getCurrentPrice('NSDQ:AAPL');

        // update のコールバックを実行（WebSocket からのデータ受信をシミュレート）
        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const actualPrice = await pricePromise;

        // Assert: 取得した価格が正しいか確認
        expect(actualPrice).toBe(expectedPrice);
        expect(mockChart.setMarket).toHaveBeenCalledWith('NSDQ:AAPL', {
          timeframe: '1',
          session: 'extended',
        });
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('カスタムオプション（timeout, session）を使用して価格を取得できる', async () => {
        // Arrange
        const expectedPrice = 200.75;
        mockChart.candles = [{ close: expectedPrice }];

        // Act
        const pricePromise = getCurrentPrice('NYSE:TSLA', {
          timeout: 5000,
          session: 'regular',
        });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const actualPrice = await pricePromise;

        // Assert
        expect(actualPrice).toBe(expectedPrice);
        expect(mockChart.setMarket).toHaveBeenCalledWith('NYSE:TSLA', {
          timeframe: '1',
          session: 'regular',
        });
      });

      test('リソース管理: chart.delete() と client.close() が必ず呼び出される', async () => {
        // Arrange
        mockChart.candles = [{ close: 100.0 }];

        // Act
        const pricePromise = getCurrentPrice('NSDQ:NVDA');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        await pricePromise;

        // Assert: リソースクリーンアップが呼ばれているか確認
        expect(mockChart.delete).toHaveBeenCalledTimes(1);
        expect(mockClient.close).toHaveBeenCalledTimes(1);
      });
    });

    describe('異常系: バリデーションエラー', () => {
      test('無効なティッカーID（空文字列）でエラーをスローする', async () => {
        // Act & Assert
        await expect(getCurrentPrice('')).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER
        );
      });

      test('無効なティッカーID（コロンなし）でエラーをスローする', async () => {
        // Act & Assert
        await expect(getCurrentPrice('AAPL')).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER
        );
      });

      test('無効なティッカーID（数値型）でエラーをスローする', async () => {
        // Act & Assert
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await expect(getCurrentPrice(123 as any)).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER
        );
      });
    });

    describe('異常系: タイムアウト', () => {
      test('タイムアウト時にエラーをスローする', async () => {
        // Arrange: onUpdateCallback を呼び出さない（タイムアウトをシミュレート）
        const timeout = 100; // 短いタイムアウト時間を設定

        // Act & Assert
        await expect(getCurrentPrice('NSDQ:AAPL', { timeout })).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.TIMEOUT
        );

        // リソース管理が実行されたか確認
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('タイムアウト後にリソースが適切にクリーンアップされる', async () => {
        // Arrange
        const timeout = 100;

        // Act
        try {
          await getCurrentPrice('NYSE:AAPL', { timeout });
        } catch {
          // タイムアウトエラーを無視
        }

        // Assert: エラー時もリソースクリーンアップが呼ばれる
        expect(mockChart.delete).toHaveBeenCalledTimes(1);
        expect(mockClient.close).toHaveBeenCalledTimes(1);
      });
    });

    describe('異常系: 接続エラー', () => {
      test('TradingView API の接続エラーでエラーをスローする', async () => {
        // Arrange
        const errorMessage = 'Connection failed';

        // Act
        const pricePromise = getCurrentPrice('NSDQ:AAPL');

        // onErrorCallback を実行（接続エラーをシミュレート）
        if (onErrorCallback) {
          onErrorCallback(new Error(errorMessage));
        }

        // Assert
        await expect(pricePromise).rejects.toThrow(
          `${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: ${errorMessage}`
        );

        // リソース管理が実行されたか確認
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('レート制限エラーでエラーをスローする', async () => {
        // Arrange: レート制限のエラーメッセージをシミュレート
        const errorMessage = 'rate limit exceeded';

        // Act
        const pricePromise = getCurrentPrice('NYSE:TSLA');

        if (onErrorCallback) {
          onErrorCallback(new Error(errorMessage));
        }

        // Assert
        await expect(pricePromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.RATE_LIMIT);

        // リソース管理が実行されたか確認
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });
    });

    describe('異常系: データ取得失敗', () => {
      test('candles が空配列の場合、タイムアウトまで待機する', async () => {
        // Arrange: candles が空配列（データなし）
        mockChart.candles = [];
        const timeout = 100;

        // Act
        const pricePromise = getCurrentPrice('NSDQ:AAPL', { timeout });

        // update を発火させてもデータがないため、タイムアウトする
        if (onUpdateCallback) {
          onUpdateCallback();
        }

        // Assert
        await expect(pricePromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT);
      });

      test('candles の最新の close が undefined の場合、タイムアウトまで待機する', async () => {
        // Arrange
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockChart.candles = [{ close: undefined as any }];
        const timeout = 100;

        // Act
        const pricePromise = getCurrentPrice('NYSE:AAPL', { timeout });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        // Assert
        await expect(pricePromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT);
      });

      test('candles の最新の close が null の場合、タイムアウトまで待機する', async () => {
        // Arrange
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mockChart.candles = [{ close: null as any }];
        const timeout = 100;

        // Act
        const pricePromise = getCurrentPrice('NSDQ:NVDA', { timeout });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        // Assert
        await expect(pricePromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT);
      });
    });

    describe('エッジケース', () => {
      test('chart.delete() がエラーをスローしても、client.close() は実行される', async () => {
        // Arrange
        mockChart.candles = [{ close: 100.0 }];
        mockChart.delete.mockImplementation(() => {
          throw new Error('delete error');
        });

        // Act
        const pricePromise = getCurrentPrice('NSDQ:AAPL');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        await pricePromise;

        // Assert: delete でエラーが発生しても、end は呼ばれる
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('client.close() がエラーをスローしても、処理は正常に完了する', async () => {
        // Arrange
        mockChart.candles = [{ close: 150.0 }];
        mockClient.close.mockImplementation(() => {
          throw new Error('end error');
        });

        // Act
        const pricePromise = getCurrentPrice('NYSE:TSLA');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const actualPrice = await pricePromise;

        // Assert: end でエラーが発生しても、価格は正しく取得される
        expect(actualPrice).toBe(150.0);
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('client.close() が reject しても、処理は正常に完了する', async () => {
        // Arrange
        mockChart.candles = [{ close: 150.0 }];
        mockClient.close.mockRejectedValue(new Error('close rejected'));

        // Act
        const pricePromise = getCurrentPrice('NYSE:TSLA');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        // Assert
        await expect(pricePromise).resolves.toBe(150.0);
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('複数の update イベントが発生しても、最初の有効なデータのみを返す', async () => {
        // Arrange
        const firstPrice = 100.0;
        const secondPrice = 200.0;
        mockChart.candles = [{ close: firstPrice }];

        // Act
        const pricePromise = getCurrentPrice('NSDQ:AAPL');

        // 1回目の update イベント: 有効なデータ
        if (onUpdateCallback) {
          onUpdateCallback();
        }

        // 2回目の update イベント: データを変更
        mockChart.candles = [{ close: secondPrice }];
        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const actualPrice = await pricePromise;

        // Assert: 最初のデータのみが返される
        expect(actualPrice).toBe(firstPrice);
      });
    });
  });

  describe('TradingViewSession', () => {
    describe('正常系: 現在価格の取得', () => {
      test('getCurrentPrice が既存 client を再利用して価格を取得できる', async () => {
        // Arrange
        const expectedPrice = 150.5;
        mockChart.candles = [{ close: expectedPrice }];

        const session = new TradingViewSession();
        const pricePromise = session.getCurrentPrice('NSDQ:AAPL');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        // Assert
        const actualPrice = await pricePromise;
        expect(actualPrice).toBe(expectedPrice);
        expect(mockChart.setMarket).toHaveBeenCalledWith('NSDQ:AAPL', {
          timeframe: '1',
          session: 'extended',
        });
      });

      test('カスタムオプション（timeout, session）を指定できる', async () => {
        // Arrange
        mockChart.candles = [{ close: 200.75 }];

        const session = new TradingViewSession();
        const pricePromise = session.getCurrentPrice('NYSE:TSLA', {
          timeout: 5000,
          session: 'regular',
        });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const actualPrice = await pricePromise;
        expect(actualPrice).toBe(200.75);
        expect(mockChart.setMarket).toHaveBeenCalledWith('NYSE:TSLA', {
          timeframe: '1',
          session: 'regular',
        });
      });

      test('chart.delete() は呼ばれるが、close() 前は client.close() が呼ばれない', async () => {
        // Arrange: クライアント共有の核心テスト
        mockChart.candles = [{ close: 100.0 }];

        const session = new TradingViewSession();
        const pricePromise = session.getCurrentPrice('NSDQ:NVDA');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        await pricePromise;

        // chart.delete は呼ばれるが client.close はまだ呼ばれない
        expect(mockChart.delete).toHaveBeenCalledTimes(1);
        expect(mockClient.close).not.toHaveBeenCalled();

        // close() を呼ぶと client.close が呼ばれる
        await session.close();
        expect(mockClient.close).toHaveBeenCalledTimes(1);
      });

      test('複数回 getCurrentPrice を呼んでも client.close() は close() まで呼ばれない', async () => {
        // Arrange: 同一 client でチャートを複数回生成するシナリオ
        mockChart.candles = [{ close: 100.0 }];

        const session = new TradingViewSession();

        // 1回目
        const pricePromise1 = session.getCurrentPrice('NSDQ:AAPL');
        if (onUpdateCallback) onUpdateCallback();
        await pricePromise1;

        // 2回目
        mockChart.delete.mockClear();
        const pricePromise2 = session.getCurrentPrice('NYSE:TSLA');
        if (onUpdateCallback) onUpdateCallback();
        await pricePromise2;

        expect(mockChart.delete).toHaveBeenCalledTimes(1);
        expect(mockClient.close).not.toHaveBeenCalled();

        await session.close();
        expect(mockClient.close).toHaveBeenCalledTimes(1);
      });
    });

    describe('異常系: バリデーションエラー', () => {
      test('無効なティッカーID（コロンなし）でエラーをスローする', async () => {
        const session = new TradingViewSession();
        await expect(session.getCurrentPrice('AAPL')).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER
        );
        expect(mockClient.close).not.toHaveBeenCalled();
      });
    });

    describe('異常系: タイムアウト', () => {
      test('タイムアウト時にエラーをスローし、chart.delete() が呼ばれる', async () => {
        const session = new TradingViewSession();

        await expect(session.getCurrentPrice('NSDQ:AAPL', { timeout: 100 })).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.TIMEOUT
        );

        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).not.toHaveBeenCalled();
      });
    });

    describe('異常系: 接続エラー', () => {
      test('接続エラー時にエラーをスローし、chart.delete() が呼ばれる', async () => {
        const session = new TradingViewSession();
        const pricePromise = session.getCurrentPrice('NSDQ:AAPL');

        if (onErrorCallback) {
          onErrorCallback(new Error('Connection failed'));
        }

        await expect(pricePromise).rejects.toThrow(
          `${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: Connection failed`
        );

        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).not.toHaveBeenCalled();
      });

      test('レート制限エラーを正しく分類する', async () => {
        const session = new TradingViewSession();
        const pricePromise = session.getCurrentPrice('NYSE:TSLA');

        if (onErrorCallback) {
          onErrorCallback(new Error('rate limit exceeded'));
        }

        await expect(pricePromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.RATE_LIMIT);
      });
    });

    describe('close()', () => {
      test('close() は client.close() を呼ぶ', async () => {
        const session = new TradingViewSession();
        await session.close();
        expect(mockClient.close).toHaveBeenCalledTimes(1);
      });

      test('client.close() がエラーをスローしても close() は正常に完了する', async () => {
        mockClient.close.mockImplementation(() => {
          throw new Error('end error');
        });

        const session = new TradingViewSession();
        await expect(session.close()).resolves.toBeUndefined();
      });
    });

    describe('close() の reject', () => {
      test('client.close() が reject しても close() は正常に完了する', async () => {
        mockClient.close.mockRejectedValue(new Error('close rejected'));

        const session = new TradingViewSession();
        await expect(session.close()).resolves.toBeUndefined();
      });
    });

    describe('getSessionId()', () => {
      test('UUID 形式の文字列を返す', () => {
        const session = new TradingViewSession();
        const id = session.getSessionId();
        expect(typeof id).toBe('string');
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      });

      test('セッションごとに異なる ID が生成される', () => {
        const session1 = new TradingViewSession();
        const session2 = new TradingViewSession();
        expect(session1.getSessionId()).not.toBe(session2.getSessionId());
      });
    });

    describe('ログ計装', () => {
      test('タイムアウト時に logger.warn が sessionId / seq / firstUpdateAt を含む詳細ログを出力する', async () => {
        const session = new TradingViewSession();

        await expect(session.getCurrentPrice('NSDQ:AAPL', { timeout: 50 })).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.TIMEOUT
        );

        expect(mockLogger.warn).toHaveBeenCalledWith(
          'TradingView API タイムアウト (共有セッション)',
          expect.objectContaining({
            sessionId: session.getSessionId(),
            seq: 1,
            tickerId: 'NSDQ:AAPL',
            timeoutMs: 50,
            firstUpdateAt: undefined,
          })
        );
      });

      test('タイムアウト前に update イベントが呼ばれた場合、firstUpdateAt がタイムスタンプとして記録される', async () => {
        const session = new TradingViewSession();

        const pricePromise = session.getCurrentPrice('NSDQ:AAPL', { timeout: 50 });

        // update を発火させるが close を解決しない（candles が空）
        mockChart.candles = [];
        if (onUpdateCallback) {
          onUpdateCallback();
        }

        await expect(pricePromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.TIMEOUT);

        expect(mockLogger.warn).toHaveBeenCalledWith(
          'TradingView API タイムアウト (共有セッション)',
          expect.objectContaining({
            firstUpdateAt: expect.any(Number),
          })
        );
      });

      test('正常取得時に logger.debug が呼ばれる', async () => {
        mockChart.candles = [{ close: 150.5 }];
        const session = new TradingViewSession();

        const pricePromise = session.getCurrentPrice('NSDQ:AAPL');
        if (onUpdateCallback) {
          onUpdateCallback();
        }
        await pricePromise;

        expect(mockLogger.debug).toHaveBeenCalledWith(
          'TradingView 現在価格取得完了',
          expect.objectContaining({
            sessionId: session.getSessionId(),
            seq: 1,
            tickerId: 'NSDQ:AAPL',
          })
        );
      });

      test('接続エラー時に logger.warn が sessionId / errorMessage を含む詳細ログを出力する', async () => {
        const session = new TradingViewSession();

        const pricePromise = session.getCurrentPrice('NSDQ:AAPL');
        if (onErrorCallback) {
          onErrorCallback(new Error('Connection failed'));
        }

        await expect(pricePromise).rejects.toThrow(
          `${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: Connection failed`
        );

        expect(mockLogger.warn).toHaveBeenCalledWith(
          'TradingView API エラー (共有セッション)',
          expect.objectContaining({
            sessionId: session.getSessionId(),
            seq: 1,
            tickerId: 'NSDQ:AAPL',
            errorMessage: 'Connection failed',
          })
        );
      });

      test('seq は呼び出しごとにインクリメントされる', async () => {
        mockChart.candles = [{ close: 100.0 }];
        const session = new TradingViewSession();

        const p1 = session.getCurrentPrice('NSDQ:AAPL');
        if (onUpdateCallback) onUpdateCallback();
        await p1;

        const p2 = session.getCurrentPrice('NYSE:TSLA');
        if (onUpdateCallback) onUpdateCallback();
        await p2;

        const debugCalls = mockLogger.debug.mock.calls;
        const seqs = debugCalls
          .filter((c: unknown[]) => c[0] === 'TradingView 現在価格取得完了')
          .map((c: unknown[]) => (c[1] as { seq: number }).seq);
        expect(seqs).toEqual([1, 2]);
      });
    });
  });

  describe('getChartData', () => {
    describe('正常系', () => {
      test('チャートデータを正しく取得できる（時間がミリ秒に変換される）', async () => {
        // Arrange: モックデータの設定（時間は秒単位）
        const mockTimeInSeconds = 1640000000; // 2021-12-20 12:26:40 UTC
        const expectedTimeInMilliseconds = mockTimeInSeconds * 1000;

        mockChart.candles = [
          {
            time: mockTimeInSeconds,
            open: 100.0,
            high: 110.0,
            low: 95.0,
            close: 105.0,
            volume: 1000000,
          },
        ];

        // Act: getChartData を非同期で実行
        const chartDataPromise = getChartData('NSDQ:AAPL', '60', { count: 10 });

        // update のコールバックを実行
        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const chartData = await chartDataPromise;

        // Assert: チャートデータが正しく取得され、時間がミリ秒に変換されているか確認
        expect(chartData).toHaveLength(1);
        expect(chartData[0]).toEqual({
          time: expectedTimeInMilliseconds, // ミリ秒に変換されているべき
          open: 100.0,
          high: 110.0,
          low: 95.0,
          close: 105.0,
          volume: 1000000,
        });
        expect(mockChart.setMarket).toHaveBeenCalledWith('NSDQ:AAPL', {
          timeframe: '60',
          session: 'extended',
        });
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('複数のチャートデータを正しく取得できる', async () => {
        // Arrange
        const baseTime = 1640000000;
        // candles は古い順（末尾が最新）
        mockChart.candles = [
          {
            time: baseTime - 3600, // 1時間前
            open: 95.0,
            high: 105.0,
            low: 90.0,
            close: 100.0,
            volume: 900000,
          },
          {
            time: baseTime,
            open: 100.0,
            high: 110.0,
            low: 95.0,
            close: 105.0,
            volume: 1000000,
          },
        ];

        // Act
        const chartDataPromise = getChartData('NYSE:TSLA', 'D', { count: 2 });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const chartData = await chartDataPromise;

        // Assert
        expect(chartData).toHaveLength(2);
        // 戻り値は新しい順（最新が先頭）
        expect(chartData[0].time).toBe(baseTime * 1000);
        expect(chartData[0]).toEqual({
          time: baseTime * 1000,
          open: 100.0,
          high: 110.0,
          low: 95.0,
          close: 105.0,
          volume: 1000000,
        });
        expect(chartData[1].time).toBe((baseTime - 3600) * 1000);
        expect(chartData[1].high).toBe(105.0);
        expect(chartData[1].low).toBe(90.0);
      });

      test('count より多い candles がある場合、最新側から count 件を新しい順で返す', async () => {
        // Arrange: 古い順に 1..5 の終値を持つ 5 本
        mockChart.candles = [1, 2, 3, 4, 5].map((n) => ({
          time: 1640000000 + n * 60,
          open: n,
          high: n + 1,
          low: n - 1,
          close: n,
          volume: n * 100,
        }));

        // Act
        const chartDataPromise = getChartData('NSDQ:AAPL', '1', { count: 3 });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const chartData = await chartDataPromise;

        // Assert: 最新の 3 本（5, 4, 3）が新しい順
        expect(chartData.map((d) => d.close)).toEqual([5, 4, 3]);
      });

      test('count が 500 を超えても最大 500 件に制限される', async () => {
        // Arrange: 古い順に 600 本
        mockChart.candles = Array.from({ length: 600 }, (_, i) => ({
          time: 1640000000 + i * 60,
          open: i,
          high: i,
          low: i,
          close: i,
          volume: 1,
        }));

        // Act
        const chartDataPromise = getChartData('NSDQ:AAPL', '1', { count: 1000 });

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const chartData = await chartDataPromise;

        // Assert
        expect(chartData).toHaveLength(500);
        expect(chartData[0].close).toBe(599);
        expect(chartData[499].close).toBe(100);
      });
    });

    describe('異常系: バリデーションエラー', () => {
      test('無効なティッカーID（空文字）でエラーをスローする', async () => {
        // Act & Assert
        await expect(getChartData('', '1')).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER
        );
      });

      test('無効なティッカーID（コロンなし）でエラーをスローする', async () => {
        // Act & Assert
        await expect(getChartData('AAPL', '1')).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TICKER
        );
      });

      test('無効なタイムフレームでエラーをスローする', async () => {
        // Act & Assert
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await expect(getChartData('NSDQ:AAPL', '30' as any)).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.INVALID_TIMEFRAME
        );
      });
    });

    describe('異常系: タイムアウト', () => {
      test('タイムアウト時にエラーをスローする', async () => {
        // Arrange: タイムアウトを短く設定し、update イベントを発火させない

        // Act & Assert
        await expect(getChartData('NSDQ:AAPL', '1', { timeout: 100 })).rejects.toThrow(
          TRADINGVIEW_ERROR_MESSAGES.TIMEOUT
        );

        // リソースクリーンアップが呼ばれることを確認
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });
    });

    describe('異常系: エラーハンドリング', () => {
      test('レート制限エラーをスローする', async () => {
        // Arrange
        const rateError = new Error('rate limit exceeded');

        // Act
        const chartDataPromise = getChartData('NSDQ:AAPL', '1');

        // error イベントを発火
        if (onErrorCallback) {
          onErrorCallback(rateError);
        }

        // Assert
        await expect(chartDataPromise).rejects.toThrow(TRADINGVIEW_ERROR_MESSAGES.RATE_LIMIT);

        // リソースクリーンアップが呼ばれることを確認
        expect(mockChart.delete).toHaveBeenCalled();
        expect(mockClient.close).toHaveBeenCalled();
      });

      test('その他の接続エラーをスローする', async () => {
        // Arrange
        const connectionError = new Error('Connection failed');

        // Act
        const chartDataPromise = getChartData('NSDQ:AAPL', '1');

        // error イベントを発火
        if (onErrorCallback) {
          onErrorCallback(connectionError);
        }

        // Assert
        await expect(chartDataPromise).rejects.toThrow(
          `${TRADINGVIEW_ERROR_MESSAGES.CONNECTION_ERROR}: Connection failed`
        );
      });
    });

    describe('リソースクリーンアップのエラー処理', () => {
      test('chart.delete()でエラーが発生しても処理を継続', async () => {
        // Arrange
        mockChart.delete.mockImplementationOnce(() => {
          throw new Error('Delete error');
        });
        mockChart.candles = [
          {
            time: 1640000000,
            open: 100.0,
            high: 110.0,
            low: 95.0,
            close: 105.0,
            volume: 1000000,
          },
        ];

        // Spy on console.debug
        const consoleDebugSpy = jest.spyOn(console, 'debug').mockImplementation();

        // Act
        const chartDataPromise = getChartData('NSDQ:AAPL', '1');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const chartData = await chartDataPromise;

        // Assert: データは正常に取得される
        expect(chartData).toHaveLength(1);
        expect(consoleDebugSpy).toHaveBeenCalledWith(
          'Error deleting chart (might be already deleted):',
          expect.any(Error)
        );

        consoleDebugSpy.mockRestore();
      });

      test('client.close()でエラーが発生しても処理を継続', async () => {
        // Arrange
        mockClient.close.mockImplementationOnce(() => {
          throw new Error('End error');
        });
        mockChart.candles = [
          {
            time: 1640000000,
            open: 100.0,
            high: 110.0,
            low: 95.0,
            close: 105.0,
            volume: 1000000,
          },
        ];

        // Spy on console.debug
        const consoleDebugSpy = jest.spyOn(console, 'debug').mockImplementation();

        // Act
        const chartDataPromise = getChartData('NSDQ:AAPL', '1');

        if (onUpdateCallback) {
          onUpdateCallback();
        }

        const chartData = await chartDataPromise;

        // Assert: データは正常に取得される
        expect(chartData).toHaveLength(1);
        expect(consoleDebugSpy).toHaveBeenCalledWith(
          'Error ending client (might be already ended):',
          expect.any(Error)
        );

        consoleDebugSpy.mockRestore();
      });
    });
  });
});
