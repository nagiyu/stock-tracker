import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/lib', '<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    // @nagiyu/ui の CSS Modules import をスタブ化（クラス名そのものを返す）
    '\\.module\\.css$': 'identity-obj-proxy',
    // tokens.css / base.css は CSS Modules ではないため別途スタブ化（global-error が参照する）
    '^@nagiyu/ui/tokens\\.css$': 'identity-obj-proxy',
    '^@nagiyu/ui/base\\.css$': 'identity-obj-proxy',
    '^@/(.*)$': '<rootDir>/$1',
    '^@nagiyu/stock-tracker-core$': '<rootDir>/../core/src/index.ts',
    // ESM 専用のライブラリは Jest から読み込めないため、スタブに差し替える
    '^@mathieuc/tradingview$': '<rootDir>/../core/tests/stubs/mathieuc-tradingview.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1', // Remove .js extension for ts-jest
  },
  modulePathIgnorePatterns: ['<rootDir>/../package.json'],
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'lib/api-error-reporting.ts',
    'lib/percentage-helper.ts',
    'lib/home-query.ts',
    'lib/fetch-all-pages.ts',
    'lib/use-auto-clear-message.ts',
    'lib/holding-currency.ts',
    'lib/number-format.ts',
    'lib/chart-price-range.ts',
    'lib/chart-layout.ts',
    'lib/axis-performance-view/**/*.ts',
    'lib/forecast/**/*.ts',
    'lib/forecast-view/**/*.ts',
    'components/axis-performance/**/*.tsx',
  ],
  coverageThreshold: {
    global: {
      branches: 100,
      functions: 100,
      lines: 100,
      statements: 100,
    },
    './lib/axis-performance-view/': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    './lib/forecast/': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    './lib/forecast-view/': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
    './components/axis-performance/': {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80,
    },
  },
};

export default config;
