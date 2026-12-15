/**
 * チャートの価格軸の範囲を求める。
 *
 * `scale: true` の価格軸はローソク足のデータにだけ合わせるため、保有の平均取得価格や
 * アラートの目標価格がデータの範囲外にあると、ECharts は markLine を描かない。
 * 線の価格も範囲に含めることで、データの範囲外の線も見えるようにする。
 * ただし遠い線のために軸を広げ続けると、ローソク足が潰れて読めなくなるので、軸の幅は
 * ローソク足の値動きの幅の 2 倍まで (広げる量は上下を合わせて値動きの幅まで) にとどめ、
 * 収まらない線は範囲に含めない。範囲外の線は ECharts が描かないので、チャートから外れる。
 * 価格は負にならないので、下の端は 0 で止める。
 */
import { number as echartsNumber } from 'echarts';

/** 軸の上下に足す余白。データ幅に対する割合で、ローソク足や線が枠に張り付くのを防ぐ */
export const PRICE_AXIS_PADDING_RATIO = 0.05;

/**
 * 価格軸の目盛りの分割数の目安。ECharts の `splitNumber` に渡し、端の丸めにも同じ値を使う。
 * ECharts は min と max を固定すると、目盛りの間隔を `nice(幅 / splitNumber)` で選び、
 * その倍数の位置と、min・max の位置にラベルを出す。端が間隔の倍数でないと、端のラベルが
 * 隣の目盛りのラベルと接するので、端は ECharts が選ぶ間隔の倍数にそろえる
 */
export const PRICE_AXIS_SPLIT_NUMBER = 5;

/** 軸の幅の上限。ローソク足の値動きの幅に対する倍率で、ローソク足が価格のグラフの高さの半分以上を占めるようにする */
export const MAX_AXIS_SPAN_RATIO = 2;

/** データ幅が 0 のとき (値が 1 つだけなど) に、余白の基準にする価格に対する割合 */
const FLAT_RANGE_PADDING_RATIO = 0.01;

/** 価格が 0 のときの余白 */
const FALLBACK_PADDING = 1;

/** ECharts の `nice` が返す間隔の係数。間隔はこの係数と 10 の累乗の積になる */
const NICE_INTERVAL_FACTORS = [1, 2, 3, 5];

/**
 * 間隔 1 つに対して試す目盛りの区間の数の上限。ECharts が間隔に選ぶのは、区間の数が
 * `PRICE_AXIS_SPLIT_NUMBER` 前後 (4 から 7) のときなので、それより多い区間は試さない
 */
const MAX_SEGMENTS = 8;

/** そろう間隔を探すときに、上げる桁の数の上限 */
const MAX_EXPONENT_STEPS = 3;

/** 浮動小数点の誤差 (0.30000000000000004 など) を除くための有効桁数 */
const SIGNIFICANT_DIGITS = 12;

export interface PriceExtent {
  min: number;
  max: number;
}

/**
 * データの範囲に、収まる線の価格を含め、余白を足して、ECharts の目盛りの間隔の倍数に丸めた価格軸の範囲を返す。
 *
 * 線は、データの範囲から近い順に、含めても軸の幅が上限に収まるものだけを含める。
 *
 * @param dataExtent - ローソク足のデータの最小値・最大値
 * @param linePrices - markLine の価格。有限でない値は無視する
 * @returns 軸の最小値・最大値
 */
export function computePriceAxisRange(dataExtent: PriceExtent, linePrices: number[]): PriceExtent {
  const maxAxisSpan = (dataExtent.max - dataExtent.min) * MAX_AXIS_SPAN_RATIO;
  const distanceFromData = (price: number): number =>
    Math.max(dataExtent.min - price, price - dataExtent.max, 0);
  const candidates = linePrices
    .filter((price) => Number.isFinite(price))
    .sort((a, b) => distanceFromData(a) - distanceFromData(b));

  const included = [dataExtent.min, dataExtent.max];
  let range = computeRoundedRange(included);
  for (const price of candidates) {
    const next = computeRoundedRange([...included, price]);
    if (next.max - next.min <= maxAxisSpan || distanceFromData(price) === 0) {
      included.push(price);
      range = next;
    }
  }
  return range;
}

/** 価格を含む範囲に余白を足し、ECharts の目盛りの間隔の倍数に丸める */
function computeRoundedRange(prices: number[]): PriceExtent {
  const min = Math.min(...prices);
  const max = Math.max(...prices);

  const span = max - min;
  const padding =
    span > 0
      ? span * PRICE_AXIS_PADDING_RATIO
      : Math.abs(max) * FLAT_RANGE_PADDING_RATIO || FALLBACK_PADDING;

  // 価格が 0 以上なら、余白で軸が負にならないよう 0 で止める
  const paddedMin = min >= 0 ? Math.max(min - padding, 0) : min - padding;
  const paddedMax = max + padding;

  // 区間の数を最小に丸めただけでは、丸めた幅から ECharts が別の間隔を選び、
  // 端が目盛りからずれることがある。間隔の小さいほうから、区間を足して
  // ECharts の選ぶ間隔とそろう範囲を探す。間隔を上げていけば区間の数は減り、
  // 次の桁までにそろう
  const startExponent = Math.floor(Math.log10((paddedMax - paddedMin) / MAX_SEGMENTS));
  for (let exponent = startExponent; exponent <= startExponent + MAX_EXPONENT_STEPS; exponent++) {
    for (const factor of NICE_INTERVAL_FACTORS) {
      const interval = removeFloatError(factor * 10 ** exponent);
      const lowerIndex = Math.floor(removeFloatError(paddedMin / interval));
      const upperIndex = Math.ceil(removeFloatError(paddedMax / interval));
      const minSegments = upperIndex - lowerIndex;
      for (let segments = minSegments; segments <= MAX_SEGMENTS; segments++) {
        // 足す区間は上下に分ける。価格が 0 以上なら、軸が負にならないよう、下に足す分を上へ回す
        const extra = segments - minSegments;
        let extraBelow = Math.floor(extra / 2);
        if (paddedMin >= 0) {
          extraBelow = Math.min(extraBelow, lowerIndex);
        }
        const range = {
          min: removeFloatError((lowerIndex - extraBelow) * interval),
          max: removeFloatError((upperIndex + extra - extraBelow) * interval),
        };
        // ECharts は丸めずに引いた幅から間隔を選ぶので、返す値どうしで確かめる
        if (echartsInterval(range.max - range.min) === interval) {
          return range;
        }
      }
    }
  }
  // 浮動小数点の誤差でそろう範囲が見つからなくても、チャートは描けるよう、丸めない範囲を返す
  return { min: paddedMin, max: paddedMax };
}

/** ECharts が幅から選ぶ目盛りの間隔 */
function echartsInterval(span: number): number {
  return removeFloatError(echartsNumber.nice(span / PRICE_AXIS_SPLIT_NUMBER, true));
}

function removeFloatError(value: number): number {
  return Number(value.toPrecision(SIGNIFICANT_DIGITS));
}
