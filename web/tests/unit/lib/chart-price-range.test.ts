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
    expect(computePriceAxisRange({ min: 89.3, max: 111.2 }, [115])).toEqual({ min: 88, max: 117 });
  });

  it('値の小さい範囲でも、浮動小数点の誤差が出ない', () => {
    expect(computePriceAxisRange({ min: 0.31, max: 0.52 }, [])).toEqual({ min: 0.29, max: 0.54 });
  });

  it('上に外れた線の価格を、軸の幅が上限に収まれば含める', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [250])).toEqual({ min: 90, max: 260 });
  });

  it('下に外れた線の価格を、軸の幅が上限に収まれば含める', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [50])).toEqual({ min: 40, max: 210 });
  });

  it('含めると軸の幅がデータ幅の 2 倍を超える線は、範囲に含めない', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [300])).toEqual({ min: 90, max: 210 });
    expect(computePriceAxisRange({ min: 100, max: 200 }, [99999])).toEqual({ min: 90, max: 210 });
  });

  it('上下に外れた線は、近いものから、上限に収まる分だけ含める', () => {
    // 60 を含めると 50〜210、さらに 260 を含めると 40〜270 で上限の 200 を超える
    expect(computePriceAxisRange({ min: 100, max: 200 }, [260, 60])).toEqual({ min: 50, max: 210 });
  });

  it('近い線が収まらなくても、それより遠い線が収まれば含める', () => {
    // 下の 30 は収まらないが、上の 230 は単独なら収まる。近い順に見て、収まるものを含める
    expect(computePriceAxisRange({ min: 100, max: 200 }, [30, 230])).toEqual({
      min: 90,
      max: 240,
    });
  });

  it('0 に近い線があっても、価格軸は負の値にならない', () => {
    const range = computePriceAxisRange({ min: 2000, max: 2400 }, [5, 99999]);
    expect(range).toEqual({ min: 1900, max: 2500 });
    expect(range.min).toBeGreaterThanOrEqual(0);
  });

  it('データが 0 に近いときも、下の端は 0 で止める', () => {
    expect(computePriceAxisRange({ min: 1, max: 10 }, [0.5])).toEqual({ min: 0, max: 11 });
  });

  it('データ幅が 0 のときは、範囲外の線を含めない', () => {
    expect(computePriceAxisRange({ min: 100, max: 100 }, [100, 120])).toEqual({
      min: 99,
      max: 101,
    });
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

  it('価格が 0 でデータ幅も 0 のときは、上に固定の余白を足し、下は 0 で止める', () => {
    expect(computePriceAxisRange({ min: 0, max: 0 }, [])).toEqual({ min: 0, max: 1 });
  });
});
