import {
  AXIS_LABEL_FONT_SIZE,
  AXIS_LABEL_ROTATE,
  CHART_GRAPH_GAP_PX,
  CHART_GRIDS,
  CHART_LABEL_AREA_PX,
} from '../../../lib/chart-layout';

// 'YYYY/MM/DD HH:mm' の 16 文字を、文字幅を fontSize の約 0.55 倍として見積もる
const LABEL_WIDTH_PX = 16 * AXIS_LABEL_FONT_SIZE * 0.55;

const toPx = (value: number | string, total: number): number =>
  typeof value === 'number' ? value : (parseFloat(value) / 100) * total;

// grid の上端と下端 (px) を求める
const gridRange = (grid: (typeof CHART_GRIDS)[number], total: number) => {
  const height = toPx(grid.height, total);
  const top = 'top' in grid ? toPx(grid.top, total) : total - toPx(grid.bottom, total) - height;
  return { top, bottom: top + height };
};

describe('チャートの配置', () => {
  it.each([400, 500, 600])('高さ %ipx で価格と出来高のグラフが重ならない', (total) => {
    const price = gridRange(CHART_GRIDS[0], total);
    const volume = gridRange(CHART_GRIDS[1], total);

    expect(volume.top - price.bottom).toBeGreaterThanOrEqual(CHART_GRAPH_GAP_PX);
  });

  it.each([400, 500, 600])('高さ %ipx で回転した日付ラベルが領域内に収まる', (total) => {
    const volume = gridRange(CHART_GRIDS[1], total);
    const radians = (AXIS_LABEL_ROTATE * Math.PI) / 180;
    const labelHeight =
      LABEL_WIDTH_PX * Math.sin(radians) + AXIS_LABEL_FONT_SIZE * Math.cos(radians);

    expect(total - volume.bottom).toBe(CHART_LABEL_AREA_PX);
    expect(labelHeight).toBeLessThanOrEqual(CHART_LABEL_AREA_PX);
  });
});
