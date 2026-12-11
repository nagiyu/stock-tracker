/**
 * @mathieuc/tradingview の Jest 用スタブ
 *
 * v4 は ESM 専用で、Jest（CommonJS 実行）からは実体を読み込めない。
 * 単体テストは TradingView へ実際に接続しないため、誤って接続しようとしたら失敗させる。
 */
export class TradingViewClient {
  constructor() {
    throw new Error('単体テストでは TradingView に接続できません。モックしてください');
  }
}
