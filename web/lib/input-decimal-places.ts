/**
 * 入力欄の小数桁数の検証
 *
 * core の isValidPrice / isValidQuantity と同じ規則。core を値として import すると
 * クライアントバンドルに @nagiyu/aws 経由の node:crypto 依存が入りビルドが失敗するため、ここに持つ。
 */

/** 価格の小数桁数の上限 (入力欄の step 0.01 に対応) */
export const PRICE_DECIMAL_PLACES = 2;

/** 保有数の小数桁数の上限 (入力欄の step 0.0001 に対応) */
export const QUANTITY_DECIMAL_PLACES = 4;

/** 価格が 0.01〜1,000,000 の範囲かつ小数 2 桁以内か */
export function isValidPriceInput(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= 0.01 &&
    value <= 1_000_000 &&
    Number(value.toFixed(PRICE_DECIMAL_PLACES)) === value
  );
}

/** 保有数が 0.0001〜1,000,000,000 の範囲かつ小数 4 桁以内か */
export function isValidQuantityInput(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= 0.0001 &&
    value <= 1_000_000_000 &&
    Number(value.toFixed(QUANTITY_DECIMAL_PLACES)) === value
  );
}
