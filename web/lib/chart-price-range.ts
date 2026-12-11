/**
 * チャートの価格軸の範囲を求める。
 *
 * `scale: true` の価格軸はローソク足のデータにだけ合わせるため、保有の平均取得価格や
 * アラートの目標価格がデータの範囲外にあると、ECharts は markLine を描かない。
 * 線の価格も範囲に含めることで、遠い目標価格でも線を見えるようにする。
 * 端は表示される目盛りになるため、きりのよい値に丸める。
 */

/** 軸の上下に足す余白。データ幅に対する割合で、ローソク足や線が枠に張り付くのを防ぐ */
export const PRICE_AXIS_PADDING_RATIO = 0.05;

/** データ幅が 0 のとき (値が 1 つだけなど) に、余白の基準にする価格に対する割合 */
const FLAT_RANGE_PADDING_RATIO = 0.01;

/** 価格が 0 のときの余白 */
const FALLBACK_PADDING = 1;

/** 軸の端を丸める刻みを決めるときに、範囲を分ける数。目盛りが 4 本前後になる刻みにする */
const ROUNDING_DIVISIONS = 4;

/** 浮動小数点の誤差 (0.30000000000000004 など) を除くための有効桁数 */
const SIGNIFICANT_DIGITS = 12;

export interface PriceExtent {
  min: number;
  max: number;
}

/**
 * データの範囲に線の価格を含め、余白を足してきりのよい値に丸めた価格軸の範囲を返す。
 *
 * @param dataExtent - ローソク足のデータの最小値・最大値
 * @param linePrices - markLine の価格。有限でない値は無視する
 * @returns 軸の最小値・最大値
 */
export function computePriceAxisRange(dataExtent: PriceExtent, linePrices: number[]): PriceExtent {
  const prices = [dataExtent.min, dataExtent.max, ...linePrices].filter((price) =>
    Number.isFinite(price)
  );
  const min = Math.min(...prices);
  const max = Math.max(...prices);

  const span = max - min;
  const padding =
    span > 0
      ? span * PRICE_AXIS_PADDING_RATIO
      : Math.abs(max) * FLAT_RANGE_PADDING_RATIO || FALLBACK_PADDING;

  // 端の値は軸の目盛りとして表示されるので、86.4559... のような端数が出ないよう範囲に応じた刻みに丸める
  const paddedMin = min - padding;
  const paddedMax = max + padding;
  const step = 10 ** Math.floor(Math.log10((paddedMax - paddedMin) / ROUNDING_DIVISIONS));

  return {
    min: removeFloatError(Math.floor(paddedMin / step) * step),
    max: removeFloatError(Math.ceil(paddedMax / step) * step),
  };
}

function removeFloatError(value: number): number {
  return Number(value.toPrecision(SIGNIFICANT_DIGITS));
}
