/**
 * Stock Tracker Core - Validation Functions Unit Tests
 *
 * 各バリデーション関数のテスト
 * - 正常系テスト
 * - 異常系テスト
 * - エッジケース（境界値、null、undefined）テスト
 */

import {
  validateExchange,
  validateTicker,
  validateHolding,
  validateAlert,
  validateTickerCreateData,
  validateTickerUpdateData,
} from '../../../src/validation';
import type { AlertEntity } from '../../../src/entities/alert.entity';
import type { HoldingEntity } from '../../../src/entities/holding.entity';
import type { ExchangeEntity } from '../../../src/entities/exchange.entity';
import type { TickerEntity } from '../../../src/entities/ticker.entity';

describe('validateExchange', () => {
  const validExchange: ExchangeEntity = {
    exchangeId: 'NASDAQ',
    name: 'NASDAQ Stock Market',
    key: 'NSDQ',
    timezone: 'America/New_York',
    start: '04:00',
    end: '20:00',
    priceSource: 'tradingview',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  describe('正常系', () => {
    it('有効な取引所データはバリデーションに成功する', () => {
      const result = validateExchange(validExchange);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('ExchangeIDが50文字ちょうどでもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        exchangeId: 'a'.repeat(50),
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Nameが200文字ちょうどでもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        name: 'a'.repeat(200),
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Keyが20文字ちょうどでもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        key: 'A'.repeat(20),
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });
  });

  describe('異常系', () => {
    it('nullの場合はバリデーションに失敗する', () => {
      const result = validateExchange(null);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所データが指定されていません');
    });

    it('undefinedの場合はバリデーションに失敗する', () => {
      const result = validateExchange(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所データが指定されていません');
    });

    it('オブジェクト以外の型の場合はバリデーションに失敗する', () => {
      const result = validateExchange('invalid');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所データが不正です');
    });

    it('ExchangeIDが空文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, exchangeId: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所IDは必須です');
    });

    it('ExchangeIDが51文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        exchangeId: 'a'.repeat(51),
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所IDは1-50文字の英数字とハイフンのみ使用できます');
    });

    it('ExchangeIDに不正な文字が含まれる場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, exchangeId: 'NASDAQ_' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所IDは1-50文字の英数字とハイフンのみ使用できます');
    });

    it('Nameが空文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, name: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所名は必須です');
    });

    it('Nameが201文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        name: 'a'.repeat(201),
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所名は200文字以内で入力してください');
    });

    it('Keyが空文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, key: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('TradingView APIキーは必須です');
    });

    it('Keyに小文字が含まれる場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, key: 'NSDq' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'TradingView APIキーは1-20文字の英大文字と数字のみ使用できます'
      );
    });

    it('Timezoneが空文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, timezone: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('タイムゾーンは必須です');
    });

    it.each(['EST', 'Foo/Bar', 'Europe/Frankfurt', 'Europe/London', 'America/Chicago'])(
      'Timezoneがサポート対象外の「%s」の場合はバリデーションに失敗する',
      (timezone) => {
        const exchange: ExchangeEntity = { ...validExchange, timezone };
        const result = validateExchange(exchange);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          'タイムゾーンは "America/New_York" または "Asia/Tokyo" のいずれかを指定してください'
        );
      }
    );

    it.each(['America/New_York', 'Asia/Tokyo'])(
      'Timezoneがサポート対象の「%s」の場合はバリデーションに成功する',
      (timezone) => {
        const exchange: ExchangeEntity = { ...validExchange, timezone };
        const result = validateExchange(exchange);
        expect(result.valid).toBe(true);
      }
    );

    it('Startが空文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, start: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引開始時刻は必須です');
    });

    it('Startが不正な形式の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, start: '4:00' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引開始時刻はHH:MM形式（例: 04:00）で入力してください');
    });

    it('Endが空文字の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, end: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引終了時刻は必須です');
    });

    it('Endが不正な形式の場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = { ...validExchange, end: '24:00' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引終了時刻はHH:MM形式（例: 20:00）で入力してください');
    });

    it('CreatedAtが未来すぎる場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        createdAt: Date.now() + 86400000 * 2,
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('作成日時が無効です');
    });

    it('UpdatedAtが未来すぎる場合はバリデーションに失敗する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        updatedAt: Date.now() + 86400000 * 2,
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('更新日時が無効です');
    });
  });

  describe('境界値テスト', () => {
    it('ExchangeIDが1文字でもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, exchangeId: 'A' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Nameが1文字でもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, name: 'A' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Keyが1文字でもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, key: 'A' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Start/Endが00:00でもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        start: '00:00',
        end: '00:00',
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Start/Endが23:59でもバリデーションに成功する', () => {
      const exchange: ExchangeEntity = {
        ...validExchange,
        start: '23:59',
        end: '23:59',
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });
  });

  describe('PriceSource バリデーション', () => {
    it('PriceSource が tradingview の場合はバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, priceSource: 'tradingview' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('PriceSource が finnhub の場合はバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, priceSource: 'finnhub' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('PriceSource が undefined の場合はバリデーションに成功する（省略可能）', () => {
      // 分割代入で対象プロパティを除外するためだけの束縛で、値は使わない
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { priceSource: _, ...exchangeWithoutPriceSource } = { ...validExchange };
      const result = validateExchange(exchangeWithoutPriceSource);
      expect(result.valid).toBe(true);
    });

    it('PriceSource が不正な値の場合はバリデーションに失敗する', () => {
      const exchange = { ...validExchange, priceSource: 'invalid-source' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'データソースは "tradingview" または "finnhub" のいずれかを指定してください'
      );
    });

    it('PriceSource が空文字の場合はバリデーションに失敗する', () => {
      const exchange = { ...validExchange, priceSource: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'データソースは "tradingview" または "finnhub" のいずれかを指定してください'
      );
    });
  });

  describe('Market バリデーション', () => {
    it('Market が JP の場合はバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, market: 'JP' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Market が US の場合はバリデーションに成功する', () => {
      const exchange: ExchangeEntity = { ...validExchange, market: 'US' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Market が undefined の場合はバリデーションに成功する（省略可能）', () => {
      // 分割代入で対象プロパティを除外するためだけの束縛で、値は使わない
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { market: _, ...exchangeWithoutMarket } = { ...validExchange };
      const result = validateExchange(exchangeWithoutMarket);
      expect(result.valid).toBe(true);
    });

    it('Market が null の場合はバリデーションに成功する（未設定に戻す更新を許容）', () => {
      const exchange = { ...validExchange, market: null };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(true);
    });

    it('Market が不正な値の場合はバリデーションに失敗する', () => {
      const exchange = { ...validExchange, market: 'EU' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('市場は "JP" または "US" のいずれかを指定してください');
    });

    it('Market が空文字の場合はバリデーションに失敗する', () => {
      const exchange = { ...validExchange, market: '' };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('市場は "JP" または "US" のいずれかを指定してください');
    });
  });
});

describe('validateTicker', () => {
  const validTicker: TickerEntity = {
    tickerId: 'NSDQ:AAPL',
    symbol: 'AAPL',
    name: 'Apple Inc.',
    exchangeId: 'NASDAQ',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  describe('正常系', () => {
    it('有効なティッカーデータはバリデーションに成功する', () => {
      const result = validateTicker(validTicker);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('TickerIDが{Key}:{Symbol}形式でもバリデーションに成功する', () => {
      const ticker: TickerEntity = { ...validTicker, tickerId: 'NYSE:TSLA' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(true);
    });

    it('Symbolが20文字ちょうどでもバリデーションに成功する', () => {
      const ticker: TickerEntity = {
        ...validTicker,
        symbol: 'A'.repeat(20),
        tickerId: `NSDQ:${'A'.repeat(20)}`,
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(true);
    });

    it('Nameが200文字ちょうどでもバリデーションに成功する', () => {
      const ticker: TickerEntity = {
        ...validTicker,
        name: 'a'.repeat(200),
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(true);
    });
  });

  describe('異常系', () => {
    it('nullの場合はバリデーションに失敗する', () => {
      const result = validateTicker(null);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ティッカーデータが指定されていません');
    });

    it('undefinedの場合はバリデーションに失敗する', () => {
      const result = validateTicker(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ティッカーデータが指定されていません');
    });

    it('オブジェクト以外の型の場合はバリデーションに失敗する', () => {
      const result = validateTicker(123);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ティッカーデータが不正です');
    });

    it('TickerIDが空文字の場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, tickerId: '' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ティッカーIDは必須です');
    });

    it('TickerIDにコロンがない場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, tickerId: 'NASDAQAAPL' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'ティッカーIDは{取引所キー}:{シンボル}形式で入力してください（例: NSDQ:AAPL）'
      );
    });

    it('TickerIDに小文字が含まれる場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, tickerId: 'NSDQ:aapl' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'ティッカーIDは{取引所キー}:{シンボル}形式で入力してください（例: NSDQ:AAPL）'
      );
    });

    it('Symbolが空文字の場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, symbol: '' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('シンボルは必須です');
    });

    it('Symbolに小文字が含まれる場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, symbol: 'Aapl' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('シンボルは1-20文字の英大文字と数字のみ使用できます');
    });

    it('Symbolが21文字の場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = {
        ...validTicker,
        symbol: 'A'.repeat(21),
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('シンボルは1-20文字の英大文字と数字のみ使用できます');
    });

    it('Nameが空文字の場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, name: '' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('銘柄名は必須です');
    });

    it('Nameが201文字の場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = {
        ...validTicker,
        name: 'a'.repeat(201),
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('銘柄名は200文字以内で入力してください');
    });

    it('ExchangeIDが空文字の場合はバリデーションに失敗する', () => {
      const ticker: TickerEntity = { ...validTicker, exchangeId: '' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所IDは必須です');
    });
  });

  describe('境界値テスト', () => {
    it('Symbolが1文字でもバリデーションに成功する', () => {
      const ticker: TickerEntity = {
        ...validTicker,
        symbol: 'A',
        tickerId: 'NSDQ:A',
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(true);
    });

    it('Nameが1文字でもバリデーションに成功する', () => {
      const ticker: TickerEntity = { ...validTicker, name: 'A' };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(true);
    });
  });
});

describe('validateHolding', () => {
  const validHolding: HoldingEntity = {
    userId: 'user-123',
    tickerId: 'NSDQ:AAPL',
    exchangeId: 'NASDAQ',
    quantity: 100,
    averagePrice: 150.5,
    currency: 'USD',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  describe('正常系', () => {
    it('有効な保有株式データはバリデーションに成功する', () => {
      const result = validateHolding(validHolding);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('Quantityが0.0001でもバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 0.0001 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('Quantityが1,000,000,000でもバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 1_000_000_000 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('AveragePriceが0.01でもバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 0.01 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('AveragePriceが1,000,000でもバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 1_000_000 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('Currencyが"JPY"でもバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, currency: 'JPY' };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });
  });

  describe('異常系', () => {
    it('nullの場合はバリデーションに失敗する', () => {
      const result = validateHolding(null);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('保有株式データが指定されていません');
    });

    it('undefinedの場合はバリデーションに失敗する', () => {
      const result = validateHolding(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('保有株式データが指定されていません');
    });

    it('オブジェクト以外の型の場合はバリデーションに失敗する', () => {
      const result = validateHolding([]);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('保有株式データが不正です');
    });

    it('UserIDが空文字の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, userId: '' };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ユーザーIDは必須です');
    });

    it('TickerIDが空文字の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, tickerId: '' };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ティッカーIDは必須です');
    });

    it('ExchangeIDが空文字の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, exchangeId: '' };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所IDは必須です');
    });

    it('Quantityが0.00009の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 0.00009 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '保有数は0.0001〜1,000,000,000の範囲で、小数4桁までで入力してください'
      );
    });

    it('Quantityが1,000,000,001の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 1_000_000_001 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '保有数は0.0001〜1,000,000,000の範囲で、小数4桁までで入力してください'
      );
    });

    it('AveragePriceが0.009の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 0.009 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '平均取得価格は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
      );
    });

    it('AveragePriceが1,000,001の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 1_000_001 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '平均取得価格は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
      );
    });

    it('Quantityが小数5桁の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 1.00001 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '保有数は0.0001〜1,000,000,000の範囲で、小数4桁までで入力してください'
      );
    });

    it('Quantityが小数4桁の場合はバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 1.0001 };
      expect(validateHolding(holding).valid).toBe(true);
    });

    it('AveragePriceが小数3桁の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 200.12345 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '平均取得価格は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
      );
    });

    it('Currencyが空文字の場合はバリデーションに失敗する', () => {
      const holding: HoldingEntity = { ...validHolding, currency: '' };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('通貨コードは必須です');
    });

    it.each(['EUR', 'GBP', 'US', 'USDA', 'Usd'])(
      'Currencyがサポート対象外の「%s」の場合はバリデーションに失敗する',
      (currency) => {
        const holding: HoldingEntity = { ...validHolding, currency };
        const result = validateHolding(holding);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          '通貨コードは "USD" または "JPY" のいずれかを指定してください'
        );
      }
    );
  });

  describe('境界値テスト', () => {
    it('Quantityが境界値の下限（0.0001）でバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 0.0001 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('Quantityが境界値の上限（1,000,000,000）でバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, quantity: 1_000_000_000 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('AveragePriceが境界値の下限（0.01）でバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 0.01 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });

    it('AveragePriceが境界値の上限（1,000,000）でバリデーションに成功する', () => {
      const holding: HoldingEntity = { ...validHolding, averagePrice: 1_000_000 };
      const result = validateHolding(holding);
      expect(result.valid).toBe(true);
    });
  });
});

describe('validateAlert', () => {
  const validAlert: AlertEntity = {
    alertId: '550e8400-e29b-41d4-a716-446655440000',
    userId: 'user-123',
    tickerId: 'NSDQ:AAPL',
    exchangeId: 'NASDAQ',
    mode: 'Sell',
    frequency: 'MINUTE_LEVEL',
    enabled: true,
    conditionList: [
      {
        field: 'price',
        operator: 'gte',
        value: 200.0,
      },
    ],
    subscription: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/...',
      keys: {
        p256dh: 'BM...',
        auth: 'Abc...',
      },
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  describe('正常系', () => {
    it('有効なアラートデータはバリデーションに成功する', () => {
      const result = validateAlert(validAlert);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('Mode="Buy"でもバリデーションに成功する', () => {
      const alert: AlertEntity = { ...validAlert, mode: 'Buy' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });

    it('Frequency="HOURLY_LEVEL"でもバリデーションに成功する', () => {
      const alert: AlertEntity = { ...validAlert, frequency: 'HOURLY_LEVEL' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });

    it('Enabled=falseでもバリデーションに成功する', () => {
      const alert: AlertEntity = { ...validAlert, enabled: false };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });

    it('operator="lte"でもバリデーションに成功する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'lte', value: 150.0 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });

    it('条件値が0.01でもバリデーションに成功する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 0.01 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });

    it('条件値が1,000,000でもバリデーションに成功する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 1_000_000 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });
  });

  describe('異常系', () => {
    it('nullの場合はバリデーションに失敗する', () => {
      const result = validateAlert(null);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('アラートデータが指定されていません');
    });

    it('undefinedの場合はバリデーションに失敗する', () => {
      const result = validateAlert(undefined);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('アラートデータが指定されていません');
    });

    it('オブジェクト以外の型の場合はバリデーションに失敗する', () => {
      const result = validateAlert(123);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('アラートデータが不正です');
    });

    it('alertIdが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = { ...validAlert, alertId: '' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('アラートIDは必須です');
    });

    it('alertIdがUUID v4形式でない場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        alertId: '550e8400-e29b-31d4-a716-446655440000',
      }; // v3
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('アラートIDはUUID v4形式で入力してください');
    });

    it('userIdが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = { ...validAlert, userId: '' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ユーザーIDは必須です');
    });

    it('tickerIdが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = { ...validAlert, tickerId: '' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('ティッカーIDは必須です');
    });

    it('exchangeIdが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = { ...validAlert, exchangeId: '' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('取引所IDは必須です');
    });

    it('Modeが不正な値の場合はバリデーションに失敗する', () => {
      const alert = { ...validAlert, mode: 'Hold' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('モードは"Buy"または"Sell"を指定してください');
    });

    it('Frequencyが不正な値の場合はバリデーションに失敗する', () => {
      const alert = { ...validAlert, frequency: 'DAILY_LEVEL' };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '通知頻度は"MINUTE_LEVEL"または"HOURLY_LEVEL"を指定してください'
      );
    });

    it('conditionListが空配列の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = { ...validAlert, conditionList: [] };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('アラート条件は1つ以上指定してください');
    });

    it('conditionListが2つ以上でLogicalOperatorがない場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [
          { field: 'price', operator: 'gte', value: 200.0 },
          { field: 'price', operator: 'lte', value: 100.0 },
        ],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('2条件の場合は論理演算子が必須です');
    });

    it('条件のfieldが"price"以外の場合はバリデーションに失敗する', () => {
      const alert = {
        ...validAlert,
        conditionList: [{ field: 'volume', operator: 'gte', value: 200.0 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Phase 1ではフィールドは"price"のみ指定できます');
    });

    it('条件のoperatorが"eq"の場合はバリデーションに失敗する', () => {
      const alert = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'eq', value: 200.0 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Phase 1では演算子は"gte"または"lte"のみ指定できます');
    });

    it('条件値が0.009の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 0.009 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '条件値は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
      );
    });

    it('条件値が1,000,001の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 1_000_001 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '条件値は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
      );
    });

    it('条件値が小数3桁の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 0.015 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '条件値は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
      );
    });

    it('subscription.endpointが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        subscription: { ...validAlert.subscription, endpoint: '' },
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Web Pushサブスクリプションエンドポイントは必須です');
    });

    it('subscription.keys.p256dhが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        subscription: {
          ...validAlert.subscription,
          keys: { ...validAlert.subscription.keys, p256dh: '' },
        },
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Web Push公開鍵は必須です');
    });

    it('subscription.keys.authが空文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        subscription: {
          ...validAlert.subscription,
          keys: { ...validAlert.subscription.keys, auth: '' },
        },
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Web Push認証シークレットは必須です');
    });

    it('customMessageが501文字の場合はバリデーションに失敗する', () => {
      const alert: AlertEntity = { ...validAlert, customMessage: 'a'.repeat(501) };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('カスタムメッセージは500文字以内で入力してください');
    });
  });

  describe('境界値テスト', () => {
    it('条件値が境界値の下限（0.01）でバリデーションに成功する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 0.01 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });

    it('条件値が境界値の上限（1,000,000）でバリデーションに成功する', () => {
      const alert: AlertEntity = {
        ...validAlert,
        conditionList: [{ field: 'price', operator: 'gte', value: 1_000_000 }],
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(true);
    });
  });

  describe('無効なタイムスタンプのテスト', () => {
    it('createdAtが無効な値の場合はバリデーションに失敗する', () => {
      const alert = {
        ...validAlert,
        createdAt: 'invalid' as unknown,
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('作成日時が無効です');
    });

    it('updatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const alert = {
        ...validAlert,
        updatedAt: 'invalid' as unknown,
      };
      const result = validateAlert(alert);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('更新日時が無効です');
    });
  });

  describe('2条件のバリデーション', () => {
    describe('正常系', () => {
      it('範囲内アラート(AND): 有効な2条件でバリデーションに成功する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 100.0 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(true);
        expect(result.errors).toBeUndefined();
      });

      it('範囲外アラート(OR): 有効な2条件でバリデーションに成功する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'OR',
          conditionList: [
            { field: 'price', operator: 'lte', value: 90.0 },
            { field: 'price', operator: 'gte', value: 120.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(true);
        expect(result.errors).toBeUndefined();
      });

      it('範囲内アラート(AND): 条件の順序が逆でもバリデーションに成功する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'lte', value: 200.0 },
            { field: 'price', operator: 'gte', value: 100.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(true);
        expect(result.errors).toBeUndefined();
      });

      it('範囲内アラート(AND): 境界値ぎりぎりでバリデーションに成功する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 100.0 },
            { field: 'price', operator: 'lte', value: 100.01 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(true);
        expect(result.errors).toBeUndefined();
      });
    });

    describe('logicalOperatorのバリデーション', () => {
      it('2条件の場合にLogicalOperatorが未定義だとバリデーションに失敗する', () => {
        const alert = {
          ...validAlert,
          logicalOperator: undefined,
          conditionList: [
            { field: 'price', operator: 'gte', value: 100.0 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('2条件の場合は論理演算子が必須です');
      });

      it('2条件の場合にLogicalOperatorが不正な値だとバリデーションに失敗する', () => {
        const alert = {
          ...validAlert,
          logicalOperator: 'XOR' as unknown as 'AND' | 'OR',
          conditionList: [
            { field: 'price', operator: 'gte', value: 100.0 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('論理演算子は"AND"または"OR"を指定してください');
      });

      it('単一条件の場合にLogicalOperatorが設定されているとバリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [{ field: 'price', operator: 'gte', value: 100.0 }],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('単一条件の場合、論理演算子は設定できません');
      });
    });

    describe('operator組み合わせのバリデーション', () => {
      it('同じoperator(gte)が重複するとバリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 100.0 },
            { field: 'price', operator: 'gte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('同じ演算子を複数指定することはできません');
      });

      it('同じoperator(lte)が重複するとバリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'OR',
          conditionList: [
            { field: 'price', operator: 'lte', value: 100.0 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('同じ演算子を複数指定することはできません');
      });

      it('2条件の場合、一方がgte、もう一方がlteでない組み合わせは失敗する', () => {
        const alert = {
          ...validAlert,
          logicalOperator: 'AND' as const,
          conditionList: [
            { field: 'price', operator: 'gte' as const, value: 100.0 },
            { field: 'price', operator: 'gte' as const, value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('同じ演算子を複数指定することはできません');
      });
    });

    describe('範囲の妥当性チェック', () => {
      it('範囲内アラート(AND): 下限 >= 上限の場合バリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 200.0 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          '範囲内アラート(AND)の場合、下限価格は上限価格より小さい値を設定してください'
        );
      });

      it('範囲内アラート(AND): 下限 > 上限の場合バリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 250.0 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          '範囲内アラート(AND)の場合、下限価格は上限価格より小さい値を設定してください'
        );
      });

      it('範囲外アラート(OR): 下限 <= 上限の場合バリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'OR',
          conditionList: [
            { field: 'price', operator: 'lte', value: 90.0 },
            { field: 'price', operator: 'gte', value: 90.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          '範囲外アラート(OR)の場合、下限価格は上限価格より大きい値を設定してください'
        );
      });

      it('範囲外アラート(OR): 下限 < 上限の場合は正しい範囲外設定なのでバリデーションに成功する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'OR',
          conditionList: [
            { field: 'price', operator: 'lte', value: 80.0 },
            { field: 'price', operator: 'gte', value: 120.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(true);
        expect(result.errors).toBeUndefined();
      });
    });

    describe('2条件のfield/value バリデーション', () => {
      it('2条件のうち一方のfieldが"price"以外だとバリデーションに失敗する', () => {
        const alert = {
          ...validAlert,
          logicalOperator: 'AND' as const,
          conditionList: [
            { field: 'volume' as unknown as 'price', operator: 'gte' as const, value: 100.0 },
            { field: 'price' as const, operator: 'lte' as const, value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Phase 1ではフィールドは"price"のみ指定できます');
      });

      it('2条件のうち一方のoperatorが不正だとバリデーションに失敗する', () => {
        const alert = {
          ...validAlert,
          logicalOperator: 'AND' as const,
          conditionList: [
            { field: 'price' as const, operator: 'eq' as unknown as 'gte' | 'lte', value: 100.0 },
            { field: 'price' as const, operator: 'lte' as const, value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Phase 1では演算子は"gte"または"lte"のみ指定できます');
      });

      it('2条件のうち一方のvalueが無効だとバリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 0.009 },
            { field: 'price', operator: 'lte', value: 200.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          '条件値は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
        );
      });

      it('2条件のうち両方のvalueが無効だとバリデーションに失敗する', () => {
        const alert: AlertEntity = {
          ...validAlert,
          logicalOperator: 'AND',
          conditionList: [
            { field: 'price', operator: 'gte', value: 0.009 },
            { field: 'price', operator: 'lte', value: 1_000_001 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain(
          '条件値は0.01〜1,000,000の範囲で、小数2桁までで入力してください'
        );
      });
    });

    describe('異常系: 3条件以上', () => {
      it('3条件の場合はバリデーションに失敗する', () => {
        const alert = {
          ...validAlert,
          logicalOperator: 'AND' as const,
          conditionList: [
            { field: 'price' as const, operator: 'gte' as const, value: 100.0 },
            { field: 'price' as const, operator: 'lte' as const, value: 200.0 },
            { field: 'price' as const, operator: 'gte' as const, value: 150.0 },
          ],
        };
        const result = validateAlert(alert);
        expect(result.valid).toBe(false);
        expect(result.errors).toContain('Phase 1ではアラート条件は1つまでです');
      });
    });
  });
});

describe('validateExchange', () => {
  describe('無効なタイムスタンプのテスト', () => {
    const validExchange = {
      exchangeId: 'NASDAQ',
      name: 'NASDAQ Stock Market',
      key: 'NSDQ',
      timezone: 'America/New_York',
      start: '04:00',
      end: '20:00',
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    };

    it('CreatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const exchange = {
        ...validExchange,
        createdAt: 'invalid' as unknown,
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('作成日時が無効です');
    });

    it('UpdatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const exchange = {
        ...validExchange,
        updatedAt: null as unknown,
      };
      const result = validateExchange(exchange);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('更新日時は必須です');
    });
  });
});

describe('validateTicker', () => {
  describe('無効なタイムスタンプのテスト', () => {
    const validTicker = {
      tickerId: 'NSDQ:AAPL',
      symbol: 'AAPL',
      name: 'Apple Inc.',
      exchangeId: 'NASDAQ',
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    };

    it('CreatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const ticker = {
        ...validTicker,
        createdAt: -1 as unknown,
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('作成日時が無効です');
    });

    it('UpdatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const ticker = {
        ...validTicker,
        updatedAt: 'string' as unknown,
      };
      const result = validateTicker(ticker);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('更新日時が無効です');
    });
  });
});

describe('validateHolding', () => {
  describe('無効な値のテスト', () => {
    const validHolding = {
      userId: 'user-123',
      tickerId: 'NSDQ:AAPL',
      exchangeId: 'NASDAQ',
      quantity: 10.5,
      averagePrice: 150.25,
      currency: 'USD',
      createdAt: 1704067200000,
      updatedAt: 1704067200000,
    };

    it('Quantityが無効な値の場合はバリデーションに失敗する', () => {
      const holding = {
        ...validHolding,
        quantity: 'invalid' as unknown,
      };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        '保有数は0.0001〜1,000,000,000の範囲で、小数4桁までで入力してください'
      );
    });

    it('AveragePriceが無効な値の場合はバリデーションに失敗する', () => {
      const holding = {
        ...validHolding,
        averagePrice: null as unknown,
      };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('平均取得価格は必須です');
    });

    it('CreatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const holding = {
        ...validHolding,
        createdAt: false as unknown,
      };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('作成日時が無効です');
    });

    it('UpdatedAtが無効な値の場合はバリデーションに失敗する', () => {
      const holding = {
        ...validHolding,
        updatedAt: [] as unknown,
      };
      const result = validateHolding(holding);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('更新日時が無効です');
    });
  });
});

describe('validateTickerCreateData', () => {
  it('正常なデータの場合はバリデーションに成功する', () => {
    const data = {
      symbol: 'AAPL',
      name: 'Apple Inc.',
      exchangeId: 'NASDAQ',
    };
    const result = validateTickerCreateData(data);
    expect(result.valid).toBe(true);
  });

  it('symbolが空文字の場合はバリデーションに失敗する', () => {
    const data = {
      symbol: '',
      name: 'Apple Inc.',
      exchangeId: 'NASDAQ',
    };
    const result = validateTickerCreateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('シンボルは必須です');
  });

  it('symbolが無効な形式の場合はバリデーションに失敗する', () => {
    const data = {
      symbol: 'aapl',
      name: 'Apple Inc.',
      exchangeId: 'NASDAQ',
    };
    const result = validateTickerCreateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('シンボルは1-20文字の英大文字と数字のみ使用できます');
  });

  it('nameが空文字の場合はバリデーションに失敗する', () => {
    const data = {
      symbol: 'AAPL',
      name: '',
      exchangeId: 'NASDAQ',
    };
    const result = validateTickerCreateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('銘柄名は必須です');
  });

  it('nameが200文字を超える場合はバリデーションに失敗する', () => {
    const data = {
      symbol: 'AAPL',
      name: 'A'.repeat(201),
      exchangeId: 'NASDAQ',
    };
    const result = validateTickerCreateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('銘柄名は200文字以内で入力してください');
  });

  it('exchangeIdが空文字の場合はバリデーションに失敗する', () => {
    const data = {
      symbol: 'AAPL',
      name: 'Apple Inc.',
      exchangeId: '',
    };
    const result = validateTickerCreateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('取引所IDは必須です');
  });

  it('nullの場合はバリデーションに失敗する', () => {
    const result = validateTickerCreateData(null);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('ティッカーデータが指定されていません');
  });

  it('undefinedの場合はバリデーションに失敗する', () => {
    const result = validateTickerCreateData(undefined);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('ティッカーデータが指定されていません');
  });

  it('オブジェクトでない場合はバリデーションに失敗する', () => {
    const result = validateTickerCreateData('string');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('ティッカーデータが不正です');
  });
});

describe('validateTickerUpdateData', () => {
  it('正常なデータの場合はバリデーションに成功する', () => {
    const data = {
      name: 'Apple Corporation',
    };
    const result = validateTickerUpdateData(data);
    expect(result.valid).toBe(true);
  });

  it('nameが空文字の場合はバリデーションに失敗する', () => {
    const data = {
      name: '',
    };
    const result = validateTickerUpdateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('銘柄名は必須です');
  });

  it('nameが200文字を超える場合はバリデーションに失敗する', () => {
    const data = {
      name: 'A'.repeat(201),
    };
    const result = validateTickerUpdateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('銘柄名は200文字以内で入力してください');
  });

  it('更新フィールドがない場合はバリデーションに失敗する', () => {
    const data = {};
    const result = validateTickerUpdateData(data);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('更新する内容を指定してください');
  });

  it('nullの場合はバリデーションに失敗する', () => {
    const result = validateTickerUpdateData(null);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('ティッカーデータが指定されていません');
  });

  it('undefinedの場合はバリデーションに失敗する', () => {
    const result = validateTickerUpdateData(undefined);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('ティッカーデータが指定されていません');
  });

  it('オブジェクトでない場合はバリデーションに失敗する', () => {
    const result = validateTickerUpdateData(123);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('ティッカーデータが不正です');
  });
});
