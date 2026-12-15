/**
 * チャートの領域の配置。
 *
 * 価格 (上) と出来高 (下) の 2 段で、日付ラベルは出来高の下に出す。
 * ラベルは 45 度に回すため縦に伸びる。割合だけで配置すると、チャートが低いときに
 * 出来高のグラフへ重なるので、ラベルの分は px で確保する。
 * 価格の線 (保有価格・上限・下限) のラベルは線の右端の外に出る。右の余白を割合にすると、
 * スマホの幅では 1 文字分も残らず切れるので、右の余白もラベルの分を px で確保する。
 */

/** タイトルの分として、価格のグラフの上に空ける高さ (px) */
export const CHART_TOP_PX = 50;

/** 日付ラベル (45 度回転) のために、出来高のグラフの下に空ける高さ (px) */
export const CHART_LABEL_AREA_PX = 80;

/** 価格のグラフと出来高のグラフの間に最低限空ける高さ (px) */
export const CHART_GRAPH_GAP_PX = 20;

/** 価格のグラフの高さ (チャート全体に対する割合) */
export const PRICE_GRID_HEIGHT = '48%';

/** 出来高のグラフの高さ (チャート全体に対する割合) */
export const VOLUME_GRID_HEIGHT = '12%';

/** ラベルの文字サイズ (px) */
export const AXIS_LABEL_FONT_SIZE = 10;

/** ラベルの回転角度 (度) */
export const AXIS_LABEL_ROTATE = 45;

/** 価格の線のラベルの文字サイズ (px) */
export const MARK_LINE_LABEL_FONT_SIZE = 10;

/** 価格の線のラベル (いちばん長い「保有価格」の 4 文字) のために、グラフの右に空ける幅 (px) */
export const CHART_RIGHT_PX = 50;

/** 価格のグラフと出来高のグラフの grid */
export const CHART_GRIDS = [
  { left: '5%', right: CHART_RIGHT_PX, top: CHART_TOP_PX, height: PRICE_GRID_HEIGHT },
  { left: '5%', right: CHART_RIGHT_PX, bottom: CHART_LABEL_AREA_PX, height: VOLUME_GRID_HEIGHT },
];
