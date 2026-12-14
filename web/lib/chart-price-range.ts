/**
 * チャートの価格軸の範囲を求める。
 *
 * `scale: true` の価格軸はローソク足のデータにだけ合わせるため、保有の平均取得価格や
 * アラートの目標価格がデータの範囲外にあると、ECharts は markLine を描かない。
 * 線の価格も範囲に含めることで、データの範囲外の線も見えるようにする。
 * ただし遠い線のために軸を広げ続けると、ローソク足が潰れて読めなくなるので、軸の幅は
 * ローソク足の値動きの幅の 2 倍まで (広げる量は上下を合わせて値動きの幅まで) にとどめ、
 * 収まらない線は範囲に含めない。範囲外の線は ECharts が描かないので、チャートから外れる。
 * 端は表示される目盛りになるため、きりのよい値に丸める。価格は負にならないので、下の端は 0 で止める。
 */

/** 軸の上下に足す余白。データ幅に対する割合で、ローソク足や線が枠に張り付くのを防ぐ */
export const PRICE_AXIS_PADDING_RATIO = 0.05;

/** データ幅が 0 のとき (値が 1 つだけなど) に、余白の基準にする価格に対する割合 */
const FLAT_RANGE_PADDING_RATIO = 0.01;

/** 価格が 0 のときの余白 */
const FALLBACK_PADDING = 1;

/** 軸の幅の上限。ローソク足の値動きの幅に対する倍率で、ローソク足が価格のグラフの高さの半分以上を占めるようにする */
export const MAX_AXIS_SPAN_RATIO = 2;

/** 軸の端を丸める刻みを決めるときに、範囲を分ける数。目盛りが 4 本前後になる刻みにする */
const ROUNDING_DIVISIONS = 4;

/** 浮動小数点の誤差 (0.30000000000000004 など) を除くための有効桁数 */
const SIGNIFICANT_DIGITS = 12;

export interface PriceExtent {
  min: number;
  max: number;
}

/**
 * データの範囲に、収まる線の価格を含め、余白を足してきりのよい値に丸めた価格軸の範囲を返す。
 *
 * 線は、データの範囲から近い順に、含めても軸の幅が上限に収まるものだけを含める。
 *
 * @param dataExtent - ローソク足のデータの最小値・最大値
 * @param linePrices - markLine の価格。有限でない値は無視する
 * @returns 軸の最小値・最大値
 */
export function computePriceAxisRange(dataExtent: PriceExtent, linePrices: number[]): PriceExtent {
  const dataSpan = dataExtent.max - dataExtent.min;
  const maxAxisSpan = dataSpan * MAX_AXIS_SPAN_RATIO;
  const distanceFromData = (price: number): number =>
    Math.max(dataExtent.min - price, price - dataExtent.max, 0);
  const candidates = linePrices
    .filter((price) => Number.isFinite(price))
    .sort((a, b) => distanceFromData(a) - distanceFromData(b));

  let range = computeRoundedRange([dataExtent.min, dataExtent.max]);
  const included = [dataExtent.min, dataExtent.max];
  for (const price of candidates) {
    const next = computeRoundedRange([...included, price]);
    if (next.max - next.min <= maxAxisSpan || distanceFromData(price) === 0) {
      included.push(price);
      range = next;
    }
  }
  return range;
}

function computeRoundedRange(prices: number[]): PriceExtent {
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
    min: Math.max(0, removeFloatError(Math.floor(paddedMin / step) * step)),
    max: removeFloatError(Math.ceil(paddedMax / step) * step),
  };
}

function removeFloatError(value: number): number {
  return Number(value.toPrecision(SIGNIFICANT_DIGITS));
}
