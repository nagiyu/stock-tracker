import * as echarts from 'echarts';
import { computePriceAxisRange, PRICE_AXIS_SPLIT_NUMBER } from '../../../lib/chart-price-range';

/** ECharts に価格軸を組ませ、目盛りの位置を返す。端のラベルも目盛りに含まれる */
function renderPriceAxisTicks(dataExtent: { min: number; max: number }, linePrices: number[]) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 600, height: 400 });
  chart.setOption({
    xAxis: { type: 'category', data: ['a', 'b'] },
    yAxis: {
      scale: true,
      splitNumber: PRICE_AXIS_SPLIT_NUMBER,
      min: (extent: { min: number; max: number }) => computePriceAxisRange(extent, linePrices).min,
      max: (extent: { min: number; max: number }) => computePriceAxisRange(extent, linePrices).max,
    },
    series: [{ type: 'line', data: [dataExtent.min, dataExtent.max] }],
  });
  const yAxisModel = (
    chart as unknown as {
      getModel: () => {
        getComponent: (type: string) => {
          axis: { scale: { getTicks: () => Array<{ value: number }> } };
        };
      };
    }
  )
    .getModel()
    .getComponent('yAxis');
  const ticks = yAxisModel.axis.scale.getTicks().map((tick) => tick.value);
  chart.dispose();
  return ticks;
}

describe('computePriceAxisRange', () => {
  it('線が無ければ、データの範囲に余白を足して目盛りの間隔の倍数に丸める', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [])).toEqual({ min: 90, max: 240 });
  });

  it('データの範囲内の線は、範囲を広げない', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [150])).toEqual(
      computePriceAxisRange({ min: 100, max: 200 }, [])
    );
  });

  it('端数のある範囲でも、端は端数のない値になる', () => {
    expect(computePriceAxisRange({ min: 89.3, max: 111.2 }, [115])).toEqual({ min: 80, max: 120 });
  });

  it('値の小さい範囲でも、浮動小数点の誤差が出ない', () => {
    expect(computePriceAxisRange({ min: 0.31, max: 0.52 }, [])).toEqual({ min: 0.25, max: 0.55 });
  });

  it('上に外れた線の価格を、軸の幅が上限に収まれば含める', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [250])).toEqual({ min: 90, max: 270 });
  });

  it('下に外れた線の価格を、軸の幅が上限に収まれば含める', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [50])).toEqual({ min: 30, max: 210 });
  });

  it('含めると軸の幅がデータ幅の 2 倍を超える線は、範囲に含めない', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [300])).toEqual({ min: 90, max: 240 });
    expect(computePriceAxisRange({ min: 100, max: 200 }, [99999])).toEqual({ min: 90, max: 240 });
  });

  it('上下に外れた線は、近いものから、上限に収まる分だけ含める', () => {
    // 60 を含めると 30〜210 で上限の 200 に収まるが、さらに 260 を含めると超える
    expect(computePriceAxisRange({ min: 100, max: 200 }, [260, 60])).toEqual({ min: 30, max: 210 });
  });

  it('近い線が収まらなくても、それより遠い線が収まれば含める', () => {
    // 下の 40 は収まらないが、それより遠い上の 250 は単独なら収まる。近い順に見て、収まるものを含める
    expect(computePriceAxisRange({ min: 100, max: 200 }, [40, 250])).toEqual({
      min: 90,
      max: 270,
    });
  });

  it('0 に近い線があっても、価格軸は負の値にならない', () => {
    const range = computePriceAxisRange({ min: 2000, max: 2400 }, [5, 99999]);
    expect(range).toEqual({ min: 1900, max: 2500 });
    expect(range.min).toBeGreaterThanOrEqual(0);
  });

  it('データが 0 に近いときも、下の端は 0 で止める', () => {
    expect(computePriceAxisRange({ min: 1, max: 10 }, [0.5])).toEqual({ min: 0, max: 12 });
  });

  it('データ幅が 0 のときは、範囲外の線を含めない', () => {
    expect(computePriceAxisRange({ min: 100, max: 100 }, [100, 120])).toEqual({
      min: 99,
      max: 101,
    });
  });

  it('有限でない価格は無視する', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [Number.NaN, Infinity])).toEqual(
      computePriceAxisRange({ min: 100, max: 200 }, [])
    );
  });

  it('データ幅が 0 のときは価格に対する割合の余白を足す', () => {
    expect(computePriceAxisRange({ min: 100, max: 100 }, [])).toEqual({ min: 99, max: 101 });
  });

  it('価格が 0 でデータ幅も 0 のときは、上に固定の余白を足し、下は 0 で止める', () => {
    expect(computePriceAxisRange({ min: 0, max: 0 }, [])).toEqual({ min: 0, max: 1 });
  });

  it('下端が 0 以上なら、目盛りをそろえるために足す区間で軸を負にしない', () => {
    expect(computePriceAxisRange({ min: 0.5, max: 8 }, [])).toEqual({ min: 0, max: 10 });
  });

  it('下端が負なら、目盛りをそろえるために足す区間を上下に分ける', () => {
    expect(computePriceAxisRange({ min: -10, max: 10 }, [])).toEqual({ min: -15, max: 15 });
  });

  it.each([
    { name: '平均取得価格が下に外れる', dataExtent: { min: 2900, max: 3600 }, linePrices: [1000] },
    {
      name: '目標価格が上に遠く外れる',
      dataExtent: { min: 3000, max: 3400 },
      linePrices: [100000],
    },
    { name: '1 分足の狭い範囲', dataExtent: { min: 130.55, max: 130.68 }, linePrices: [] },
    {
      name: '丸めると ECharts の間隔が変わる範囲',
      dataExtent: { min: 582.18, max: 682.8 },
      linePrices: [],
    },
    { name: '小数の範囲', dataExtent: { min: 0.7028, max: 0.7993 }, linePrices: [] },
  ])(
    '$name: ECharts の目盛りが等間隔に並び、端のラベルが隣と接しない',
    ({ dataExtent, linePrices }) => {
      const ticks = renderPriceAxisTicks(dataExtent, linePrices);
      const gaps = ticks.slice(1).map((tick, i) => tick - ticks[i]);

      expect(ticks.length).toBeGreaterThanOrEqual(3);
      for (const gap of gaps) {
        expect(gap).toBeCloseTo(gaps[0], 10);
      }
    }
  );
});
