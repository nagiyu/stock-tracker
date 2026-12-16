import { formatQuantity } from '../../../lib/number-format';

describe('formatQuantity', () => {
  it('入力できる最小の 0.0001 を丸めずに出す', () => {
    expect(formatQuantity(0.0001)).toBe('0.0001');
  });

  it('小数 4 桁を丸めずに出す', () => {
    expect(formatQuantity(0.1234)).toBe('0.1234');
  });

  it('5 桁目以降は丸める', () => {
    expect(formatQuantity(0.12345)).toBe('0.1235');
  });

  it('整数には小数点を付けず、桁区切りを入れる', () => {
    expect(formatQuantity(1234567)).toBe('1,234,567');
  });

  it('上限の 1,000,000,000 を出せる', () => {
    expect(formatQuantity(1_000_000_000)).toBe('1,000,000,000');
  });
});
