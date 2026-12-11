import { computePriceAxisRange } from '../../../lib/chart-price-range';

describe('computePriceAxisRange', () => {
  it('線が無ければ、データの範囲に余白を足してきりのよい値に丸める', () => {
    const range = computePriceAxisRange({ min: 100, max: 200 }, []);
    expect(range).toEqual({ min: 90, max: 210 });
  });

  it('データの範囲内の線は、範囲を広げない', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [150])).toEqual({ min: 90, max: 210 });
  });

  it('端数のある範囲でも、端は端数のない値になる', () => {
    expect(computePriceAxisRange({ min: 89.3, max: 111.2 }, [140])).toEqual({ min: 80, max: 150 });
  });

  it('値の小さい範囲でも、浮動小数点の誤差が出ない', () => {
    expect(computePriceAxisRange({ min: 0.31, max: 0.52 }, [])).toEqual({ min: 0.29, max: 0.54 });
  });

  it('上に外れた線の価格を含める', () => {
    const range = computePriceAxisRange({ min: 100, max: 200 }, [300]);
    expect(range.max).toBeGreaterThan(300);
    expect(range.min).toBeLessThan(100);
  });

  it('下に外れた線の価格を含める', () => {
    const range = computePriceAxisRange({ min: 100, max: 200 }, [50]);
    expect(range.min).toBeLessThan(50);
    expect(range.max).toBeGreaterThan(200);
  });

  it('有限でない価格は無視する', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [Number.NaN, Infinity])).toEqual({
      min: 90,
      max: 210,
    });
  });

  it('データ幅が 0 のときは価格に対する割合の余白を足す', () => {
    expect(computePriceAxisRange({ min: 100, max: 100 }, [])).toEqual({ min: 99, max: 101 });
  });

  it('価格が 0 でデータ幅も 0 のときは、固定の余白を足す', () => {
    expect(computePriceAxisRange({ min: 0, max: 0 }, [])).toEqual({ min: -1, max: 1 });
  });
});
