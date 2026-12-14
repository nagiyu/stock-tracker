import { isValidPriceInput, isValidQuantityInput } from '../../../lib/input-decimal-places';

describe('isValidPriceInput', () => {
  it.each([0.01, 0.07, 200.12, 999999.99, 1_000_000])('%s は有効', (v) => {
    expect(isValidPriceInput(v)).toBe(true);
  });

  it.each([0, 0.009, 1_000_001, NaN, Infinity, 200.123, 200.12345, 0.015])('%s は無効', (v) => {
    expect(isValidPriceInput(v)).toBe(false);
  });
});

describe('isValidQuantityInput', () => {
  it.each([0.0001, 1.0001, 123.4567, 1_000_000_000])('%s は有効', (v) => {
    expect(isValidQuantityInput(v)).toBe(true);
  });

  it.each([0, 0.00009, 1_000_000_001, NaN, 1.00001, 0.00015])('%s は無効', (v) => {
    expect(isValidQuantityInput(v)).toBe(false);
  });
});
