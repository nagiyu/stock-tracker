/**
 * Stock Tracker Core - Validation Helpers
 *
 * Stock Tracker 固有のバリデーション用ヘルパー関数。
 * 値域は presets.ts に切り出し、汎用 `isValidNumber` に委譲する。
 */

import { isValidNumber } from '@nagiyu/common';
import { PRICE_RANGE, QUANTITY_RANGE } from './presets.js';

/**
 * 小数の桁数が指定桁以内かチェック
 *
 * 文字列化した桁数ではなく丸めた値との一致で見る。浮動小数の誤差 (例: 1.0001 の内部表現) に左右されないため。
 * @param value - 判定する数値
 * @param maxDecimalPlaces - 許容する小数の桁数
 * @returns 指定桁以内の場合は true
 */
export function hasValidDecimalPlaces(value: number, maxDecimalPlaces: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(maxDecimalPlaces)) === value;
}

/**
 * 価格が有効な範囲内かつ小数 2 桁以内かチェック
 * @param price - 価格
 * @returns 有効な場合は true
 */
export function isValidPrice(price: number): boolean {
  return (
    isValidNumber(price, PRICE_RANGE.min, PRICE_RANGE.max) &&
    hasValidDecimalPlaces(price, PRICE_RANGE.decimalPlaces)
  );
}

/**
 * 数量が有効な範囲内かつ小数 4 桁以内かチェック
 * @param quantity - 数量
 * @returns 有効な場合は true
 */
export function isValidQuantity(quantity: number): boolean {
  return (
    isValidNumber(quantity, QUANTITY_RANGE.min, QUANTITY_RANGE.max) &&
    hasValidDecimalPlaces(quantity, QUANTITY_RANGE.decimalPlaces)
  );
}
