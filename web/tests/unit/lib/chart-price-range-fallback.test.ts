import { computePriceAxisRange } from '../../../lib/chart-price-range';

// ECharts の間隔の選び方とそろう範囲が見つからない場合を作るため、間隔を常に候補にない値にする
jest.mock('echarts', () => ({
  number: { nice: () => 7 },
}));

describe('computePriceAxisRange (そろう範囲が見つからないとき)', () => {
  it('丸めない範囲を返す', () => {
    expect(computePriceAxisRange({ min: 100, max: 200 }, [])).toEqual({ min: 95, max: 205 });
  });
});
