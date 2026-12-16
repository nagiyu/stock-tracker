/** @jest-environment jsdom */
import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import type { EChartsOption } from 'echarts';
import StockChart from '../../../components/StockChart';
import { PRICE_AXIS_SPLIT_NUMBER } from '../../../lib/chart-price-range';

let capturedOption: EChartsOption | null = null;
let capturedProps: { notMerge?: boolean; replaceMerge?: string[] } = {};

jest.mock('echarts-for-react', () => ({
  __esModule: true,
  default: ({
    option,
    notMerge,
    replaceMerge,
  }: {
    option: EChartsOption;
    notMerge?: boolean;
    replaceMerge?: string[];
  }) => {
    capturedOption = option;
    capturedProps = { notMerge, replaceMerge };
    return React.createElement('div', { 'data-testid': 'mock-echarts' });
  },
}));

const chartResponse = {
  tickerId: 'TSE:7203',
  symbol: '7203',
  timeframe: '60',
  data: [
    { time: 1700003600000, open: 110, high: 120, low: 100, close: 115, volume: 2000 },
    { time: 1700000000000, open: 100, high: 112, low: 95, close: 105, volume: 1000 },
  ],
};

type AxisOption = {
  data?: string[];
  axisLabel?: { show?: boolean; rotate?: number };
  min?: (extent: { min: number; max: number }) => number;
  max?: (extent: { min: number; max: number }) => number;
  splitNumber?: number;
};

describe('StockChart の ECharts オプション', () => {
  beforeEach(() => {
    capturedOption = null;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => chartResponse,
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  const renderChart = async (props: Partial<React.ComponentProps<typeof StockChart>> = {}) => {
    render(React.createElement(StockChart, { tickerId: 'TSE:7203', timeframe: '60', ...props }));
    await waitFor(() => expect(capturedOption).not.toBeNull());
    return capturedOption as unknown as {
      xAxis: AxisOption[];
      yAxis: AxisOption[];
      grid: unknown[];
      tooltip: { formatter: (params: unknown) => string };
    };
  };

  it('日付ラベルを出来高の xAxis 側に出し、価格側は隠す', async () => {
    const option = await renderChart();

    expect(option.xAxis[0].axisLabel?.show).toBe(false);
    expect(option.xAxis[1].axisLabel?.show).toBe(true);
    expect(option.xAxis[1].axisLabel?.rotate).toBe(45);
    expect(option.grid).toHaveLength(2);
  });

  it('価格軸の範囲に、データの範囲外の目標価格のうち、軸の幅が上限に収まるものだけを含める', async () => {
    const option = await renderChart({
      holdingPrice: 130,
      alertLines: [{ price: 50, label: '下限', type: 'lower' }],
    });

    // 値動きの幅は 25。130 は含めても軸の幅が 50 以内に収まるが、50 は収まらない
    const extent = { min: 95, max: 120 };
    expect(option.yAxis[0].max?.(extent)).toBeGreaterThan(130);
    expect(option.yAxis[0].min?.(extent)).toBeGreaterThan(50);
  });

  it('線が無いとき、価格軸の範囲はデータの範囲に余白を足して丸めたものになる', async () => {
    const option = await renderChart();

    const extent = { min: 100, max: 200 };
    expect(option.yAxis[0].min?.(extent)).toBe(90);
    expect(option.yAxis[0].max?.(extent)).toBe(240);
  });

  it('価格軸の分割数を、端の丸めと同じ値にする', async () => {
    const option = await renderChart();

    expect(option.yAxis[0].splitNumber).toBe(PRICE_AXIS_SPLIT_NUMBER);
  });

  it('描き直しで拡大の範囲を戻さないよう、dataZoom に範囲を書かず、series だけを置き換える', async () => {
    const option = (await renderChart()) as unknown as { dataZoom: Record<string, unknown>[] };

    expect(option.dataZoom[0]).not.toHaveProperty('start');
    expect(option.dataZoom[0]).not.toHaveProperty('end');
    expect(capturedProps.notMerge).toBe(false);
    expect(capturedProps.replaceMerge).toEqual(['series']);
  });

  it('日足では、日付のラベルとツールチップに時刻を付けない', async () => {
    // 日足の足は UTC 0 時 (JST 9 時) の時刻で届く
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ...chartResponse,
        timeframe: 'D',
        data: [
          {
            time: Date.UTC(2026, 11, 10),
            open: 110,
            high: 120,
            low: 100,
            close: 115,
            volume: 2000,
          },
          { time: Date.UTC(2026, 11, 9), open: 100, high: 112, low: 95, close: 105, volume: 1000 },
        ],
      }),
    }) as unknown as typeof fetch;

    const option = await renderChart({ timeframe: 'D' });

    expect(option.xAxis[1].data).toEqual(['2026/12/09', '2026/12/10']);
    expect(option.tooltip.formatter([{ dataIndex: 1 }])).toContain('<strong>2026/12/10</strong>');
  });

  it('日足以外では、日付のラベルに時刻を付ける', async () => {
    const option = await renderChart({ timeframe: '60' });

    expect(option.xAxis[1].data).toEqual(['2023/11/15 07:13', '2023/11/15 08:13']);
  });
});
