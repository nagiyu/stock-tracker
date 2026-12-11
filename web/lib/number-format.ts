/**
 * 数値の画面表示用の整形。
 *
 * 桁数を指定せずに `toLocaleString()` を呼ぶと小数が 3 桁に丸められ、
 * 入力できる精度の値 (保有数の 0.0001 など) が別の値に見えてしまうため、桁数をここで固定する。
 */

/** 保有数の小数桁数の上限。入力フォームの step (0.0001) と core の最小値に合わせる */
export const QUANTITY_MAX_FRACTION_DIGITS = 4;

/**
 * 保有数を桁区切りで整形する。小数は入力できる 4 桁まで丸めずに出し、整数には小数点を付けない。
 *
 * @param quantity - 保有数
 * @returns 整形した文字列 (例: 1,234.5 / 0.0001)
 */
export function formatQuantity(quantity: number): string {
  return quantity.toLocaleString('ja-JP', {
    maximumFractionDigits: QUANTITY_MAX_FRACTION_DIGITS,
  });
}
