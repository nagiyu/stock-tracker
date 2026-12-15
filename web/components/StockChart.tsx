'use client';

import { useEffect, useRef, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { Box, Typography } from '@mui/material';
import { DEFAULT_CHART_BAR_COUNT } from '@/types/stock';
import { ErrorAlert, LoadingState } from '@nagiyu/ui';
import { formatJstDate, formatJstDateTime } from '@nagiyu/common';
import type { AlertLine } from '../types/alert';
import { buildChartMarkLines } from '../lib/chart-overlay-lines';
import { AUTO_REFRESH_INTERVAL_MS } from '../lib/constants';
import { computePriceAxisRange, PRICE_AXIS_SPLIT_NUMBER } from '../lib/chart-price-range';
import {
  AXIS_LABEL_FONT_SIZE,
  AXIS_LABEL_ROTATE,
  CHART_GRIDS,
  MARK_LINE_LABEL_FONT_SIZE,
} from '../lib/chart-layout';

/**
 * チャートデータポイント型定義
 */
interface ChartDataPoint {
  time: number; // Unix timestamp (ミリ秒)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * チャートデータレスポンス型定義
 */
interface ChartData {
  tickerId: string;
  symbol: string;
  timeframe: string;
  data: ChartDataPoint[];
  holdingAveragePrice?: number;
}

/**
 * StockChart コンポーネントのプロパティ
 */
export interface StockChartProps {
  tickerId: string;
  timeframe: string;
  count?: number;
  holdingPrice?: number;
  alertLines?: AlertLine[];
  autoRefresh?: boolean;
}

/**
 * エラーメッセージ定数
 */
const ERROR_MESSAGES = {
  FETCH_ERROR: 'チャートデータの取得に失敗しました',
  NO_DATA: 'チャートデータが取得できませんでした',
  INVALID_DATA: 'チャートデータの形式が不正です',
} as const;

/**
 * StockChart コンポーネント
 *
 * ECharts を使用してローソク足チャートを表示します。
 * - ローソク足表示
 * - インタラクティブ操作（ズーム、パン）
 * - レスポンシブデザイン対応
 * - Phase 1: session は 'extended' 固定（時間外取引を含む）。Phase 2 で設定可能になる予定
 * - 表示本数はプリセット値（10, 30, 50, 100）から選択可能
 */
export default function StockChart({
  tickerId,
  timeframe,
  count = DEFAULT_CHART_BAR_COUNT,
  holdingPrice,
  alertLines,
  autoRefresh = false,
}: StockChartProps) {
  // 状態管理
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [chartData, setChartData] = useState<ChartData | null>(null);
  const chartRef = useRef<ReactECharts>(null);
  // 表示中のデータがどの銘柄・時間枠・本数のものか。同じものの読み直しを見分ける
  const loadedChartKeyRef = useRef<string | null>(null);

  // チャートデータの取得
  useEffect(() => {
    if (!tickerId) {
      return;
    }

    const chartKey = `${tickerId}|${timeframe}|${count}`;
    // 依存が変わったあとに届いた古い応答で、表示を上書きしない
    let active = true;

    const fetchChartData = async () => {
      // 同じチャートの読み直し (自動更新) では読み込み中の表示に切り替えない。
      // 切り替えるとチャートが作り直され、拡大とツールチップが消える
      const isNewChart = loadedChartKeyRef.current !== chartKey;
      if (isNewChart) {
        setLoading(true);
        setError('');
      }

      try {
        // Note: tickerId contains a colon (e.g., "NSDQ:NVDA"), but we don't use encodeURIComponent here
        // because Next.js App Router handles the dynamic route parameter [tickerId] correctly without encoding.
        // Encoding the colon to %3A may cause issues with route matching or parameter extraction.
        const response = await fetch(
          `/api/chart/${tickerId}?timeframe=${encodeURIComponent(timeframe)}&count=${count}`
        );

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || ERROR_MESSAGES.FETCH_ERROR);
        }

        const data: ChartData = await response.json();

        // データの検証
        if (!data || !data.data || data.data.length === 0) {
          throw new Error(ERROR_MESSAGES.NO_DATA);
        }

        if (!active) {
          return;
        }
        if (isNewChart) {
          loadedChartKeyRef.current = chartKey;
        }
        setError('');
        setChartData(data);
      } catch (err) {
        if (!active) {
          return;
        }
        console.error('Error fetching chart data:', err);
        setError(err instanceof Error ? err.message : ERROR_MESSAGES.FETCH_ERROR);
      } finally {
        if (active && isNewChart) {
          setLoading(false);
        }
      }
    };

    void fetchChartData();

    if (!autoRefresh) {
      return () => {
        active = false;
      };
    }

    const intervalId = window.setInterval(() => {
      void fetchChartData();
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [tickerId, timeframe, count, autoRefresh]);

  // ECharts オプション生成
  const getChartOption = (): EChartsOption => {
    if (!chartData || !chartData.data) {
      return {};
    }

    // データを反転（TradingView API は最新→古いの順で返すため、古い→最新の順に変換）
    // slice() で配列をコピーしてから reverse() で反転（元の配列は変更しない）
    const reversedData = chartData.data.slice().reverse();

    // データを日時、OHLC、出来高に分割
    // 日足の足の時刻は取引日を指すだけで、時刻に意味が無いので、日付だけを出す
    const formatBarTime = timeframe === 'D' ? formatJstDate : formatJstDateTime;
    const dates = reversedData.map((item) => formatBarTime(item.time));

    const ohlcData = reversedData.map((item) => [item.open, item.close, item.low, item.high]);

    const volumeData = reversedData.map((item) => item.volume);
    const markLineData = buildChartMarkLines(
      holdingPrice ?? chartData.holdingAveragePrice,
      alertLines
    );
    const markLinePrices = markLineData.map((line) => line.yAxis);

    return {
      title: {
        text: `${chartData.symbol} - ${timeframe}`,
        left: 'center',
        textStyle: {
          fontSize: 16,
        },
      },
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          type: 'cross',
        },
        formatter: (params: unknown) => {
          // ECharts の params は配列または単一オブジェクトの可能性がある
          if (!Array.isArray(params) || params.length === 0) return '';

          // 型安全性: dataIndex の存在を確認してから使用
          const firstParam = params[0];
          if (
            !firstParam ||
            typeof firstParam !== 'object' ||
            !('dataIndex' in firstParam) ||
            typeof firstParam.dataIndex !== 'number'
          ) {
            return '';
          }

          const dataIndex = firstParam.dataIndex;
          if (dataIndex < 0 || dataIndex >= reversedData.length) {
            return '';
          }

          const point = reversedData[dataIndex];
          const date = dates[dataIndex];

          return `
            <div style="padding: 8px;">
              <strong>${date}</strong><br/>
              始値: ${point.open.toFixed(2)}<br/>
              高値: ${point.high.toFixed(2)}<br/>
              安値: ${point.low.toFixed(2)}<br/>
              終値: ${point.close.toFixed(2)}<br/>
              出来高: ${point.volume.toLocaleString()}
            </div>
          `;
        },
      },
      grid: CHART_GRIDS,
      // 日付ラベルは出来高のグラフの下に出す。価格のグラフ側に出すと、回転したラベルが出来高に重なる
      xAxis: [
        {
          type: 'category',
          data: dates,
          gridIndex: 0,
          axisLabel: {
            show: false,
          },
        },
        {
          type: 'category',
          data: dates,
          gridIndex: 1,
          axisLabel: {
            show: true,
            fontSize: AXIS_LABEL_FONT_SIZE,
            rotate: AXIS_LABEL_ROTATE,
          },
        },
      ],
      yAxis: [
        {
          scale: true,
          gridIndex: 0,
          // 端の丸めは、この分割数から ECharts が選ぶ目盛りの間隔にそろえている
          splitNumber: PRICE_AXIS_SPLIT_NUMBER,
          // markLine の価格が範囲外だと線が描かれないので、線の価格も範囲に含める
          min: (extent: { min: number; max: number }) =>
            computePriceAxisRange(extent, markLinePrices).min,
          max: (extent: { min: number; max: number }) =>
            computePriceAxisRange(extent, markLinePrices).max,
          splitLine: {
            show: true,
          },
        },
        {
          scale: true,
          gridIndex: 1,
          splitLine: {
            show: false,
          },
          axisLabel: {
            show: false,
          },
        },
      ],
      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: [0, 1],
          // start / end を書くと、描き直しのたびに利用者が拡大した範囲が全体に戻る。
          // 書かなければ、初めて描くときは全体になり、以後は ECharts が持つ範囲を保つ。
          // 銘柄・時間枠・本数を変えたときは読み込み中の表示を挟み、チャートが作り直されて全体に戻る
        },
      ],
      series: [
        {
          name: chartData.symbol,
          type: 'candlestick',
          data: ohlcData,
          xAxisIndex: 0,
          yAxisIndex: 0,
          itemStyle: {
            color: '#ef5350', // 陽線（上昇）
            color0: '#26a69a', // 陰線（下降）
            borderColor: '#ef5350',
            borderColor0: '#26a69a',
          },
          ...(markLineData.length > 0 && {
            markLine: {
              symbol: 'none',
              lineStyle: {
                type: 'dashed',
                width: 1,
              },
              label: {
                show: true,
                fontSize: MARK_LINE_LABEL_FONT_SIZE,
                formatter: '{b}',
              },
              data: markLineData,
            },
          }),
        },
        {
          name: '出来高',
          type: 'bar',
          data: volumeData,
          xAxisIndex: 1,
          yAxisIndex: 1,
          itemStyle: {
            color: 'rgba(0, 0, 0, 0.3)',
          },
        },
      ],
    };
  };

  // ローディング状態
  if (loading) {
    return (
      <LoadingState
        message="チャートデータを読み込み中..."
        minHeight={{ xs: 400, sm: 500, md: 600 }}
      />
    );
  }

  // エラー状態
  if (error) {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: { xs: 400, sm: 500, md: 600 },
        }}
      >
        <Box sx={{ width: '100%', maxWidth: 600 }}>
          <ErrorAlert message={error} title="チャート読み込みエラー" />
        </Box>
      </Box>
    );
  }

  // データなし状態
  if (!chartData || !chartData.data || chartData.data.length === 0) {
    return (
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: { xs: 400, sm: 500, md: 600 },
        }}
      >
        <Typography variant="h6" color="text.secondary">
          チャートデータがありません
        </Typography>
      </Box>
    );
  }

  // チャート表示
  return (
    <Box
      sx={{
        width: '100%',
        // ReactECharts の height: '100%' は親の高さが決まっていないと効かず、既定の高さで描かれるため、minHeight ではなく height で決める
        height: { xs: 400, sm: 500, md: 600 },
      }}
      role="img"
      aria-label={`${chartData.symbol} の株価チャート`}
    >
      <ReactECharts
        ref={chartRef}
        option={getChartOption()}
        style={{
          height: '100%',
        }}
        opts={{
          renderer: 'canvas',
          locale: 'JP',
        }}
        // option を丸ごと置き換えると、拡大の範囲とツールチップが消える。
        // series だけを置き換え、消えた線 (markLine) が残らないようにする
        notMerge={false}
        replaceMerge={['series']}
        lazyUpdate={true}
      />
    </Box>
  );
}
