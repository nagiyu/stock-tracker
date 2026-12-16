'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Container, Box, Paper, IconButton, Tooltip } from '@mui/material';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { ErrorAlert, Select } from '@nagiyu/ui';
import type { Timeframe, ChartBarCount } from '@/types/stock';
import type { TickerSummary } from '@/types/stock';
import type { AlertResponse } from '@/types/alert';
import {
  TIMEFRAME_LABELS,
  CHART_BAR_COUNTS,
  CHART_BAR_COUNT_LABELS,
  DEFAULT_CHART_BAR_COUNT,
} from '@/types/stock';
import { computeAlertLines } from '@/lib/chart-overlay-lines';
import { buildHomeUrl, parseTimeframe } from '@/lib/home-query';
import { resolveInitialCurrency } from '@/lib/holding-currency';
import type { ExchangeMarket } from '@nagiyu/stock-tracker-core';
import StockChart from './StockChart';
import EmptyState from './EmptyState';
import TickerSummaryCard from './TickerSummaryCard';
import HoldingCard from './HoldingCard';
import type { HoldingResponse } from '@/types/holding';
import TickerAlertListCard from './TickerAlertListCard';

// API レスポンス型定義
interface Exchange {
  exchangeId: string;
  name: string;
  key: string;
  timezone: string;
  tradingHours: {
    start: string;
    end: string;
  };
  /** 市場。未設定の取引所では省略される */
  market?: ExchangeMarket | null;
}

interface Ticker {
  tickerId: string;
  symbol: string;
  name: string;
  exchangeId: string;
}

// エラーメッセージ定数
const ERROR_MESSAGES = {
  FETCH_EXCHANGES_ERROR: '取引所一覧の取得に失敗しました。ネットワーク接続を確認してください。',
  FETCH_TICKERS_ERROR: 'ティッカー一覧の取得に失敗しました。ネットワーク接続を確認してください。',
  FETCH_SUMMARY_ERROR: 'サマリーの取得に失敗しました',
  FETCH_HOLDING_ERROR: '保有株式の取得に失敗しました',
  FETCH_ALERTS_ERROR: 'アラート情報の取得に失敗しました',
} as const;

interface HomePageClientProps {
  children?: React.ReactNode;
}

export default function HomePageClient({ children }: HomePageClientProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const initialSelectionAppliedRef = useRef<{ exchange: boolean; ticker: boolean }>({
    exchange: false,
    ticker: false,
  });

  const queryExchangeId = searchParams.get('exchangeId') || '';
  const queryTickerId = searchParams.get('tickerId') || '';

  // 選択状態の管理
  const [exchange, setExchange] = useState<string>('');
  const [ticker, setTicker] = useState<string>('');
  const [timeframe, setTimeframe] = useState<Timeframe>(() =>
    parseTimeframe(searchParams.get('timeframe'))
  );
  // 初回のクエリ反映が終わるまで URL への書き戻しを止める。
  // 取引所・ティッカーは非同期に取得されるため、反映前は state が空で、書き戻すとクエリを消してしまう
  const [initialSyncDone, setInitialSyncDone] = useState<boolean>(!queryExchangeId);
  // 人が選択を変えたかどうか。読み込みや補正だけで URL を書き換えると、API の一時的な失敗で
  // 共有 URL のクエリを消してしまうため、書き戻しは人の操作に限る
  const [selectionChangedByUser, setSelectionChangedByUser] = useState<boolean>(false);
  // 初回反映の結果を信頼してよいか。一覧の取得に失敗した場合、クエリが無効なのか確かめられないので、
  // その場合は URL を直さず共有 URL のクエリを残す。クエリに取引所が無ければ判定する材料が要らない
  const [initialSyncVerified, setInitialSyncVerified] = useState<boolean>(!queryExchangeId);
  // 無効なクエリの補正は初回反映の直後に 1 回だけ行う。以降の URL の変化を状態で上書きしないため
  const urlCorrectionDoneRef = useRef<boolean>(false);
  const [barCount, setBarCount] = useState<ChartBarCount>(DEFAULT_CHART_BAR_COUNT);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);

  // データ状態の管理
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [tickers, setTickers] = useState<Ticker[]>([]);
  // 取得の成否によらず完了を示す。失敗や 0 件でも初回反映を諦める判断に使う
  const [exchangesFetched, setExchangesFetched] = useState<boolean>(false);
  const [tickersFetchedFor, setTickersFetchedFor] = useState<string>('');
  const [summary, setSummary] = useState<TickerSummary | null>(null);
  const [holding, setHolding] = useState<HoldingResponse | null>(null);
  const [alerts, setAlerts] = useState<AlertResponse[]>([]);

  // ローディング状態の管理
  const [exchangesLoading, setExchangesLoading] = useState<boolean>(false);
  const [tickersLoading, setTickersLoading] = useState<boolean>(false);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(false);
  const [holdingLoading, setHoldingLoading] = useState<boolean>(false);
  const [alertsLoading, setAlertsLoading] = useState<boolean>(false);

  // エラー状態の管理
  const [exchangesError, setExchangesError] = useState<string>('');
  const [tickersError, setTickersError] = useState<string>('');
  const [summaryError, setSummaryError] = useState<string>('');
  const [holdingError, setHoldingError] = useState<string>('');
  const [alertsError, setAlertsError] = useState<string>('');
  const alertLines = useMemo(
    () =>
      alerts
        .filter((alert) => alert.enabled)
        .flatMap((alert) => computeAlertLines(alert.conditions)),
    [alerts]
  );

  const fetchHoldingByTicker = async (targetTicker: string): Promise<HoldingResponse | null> => {
    const response = await fetch(`/api/holdings/tickers/${encodeURIComponent(targetTicker)}`);
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(ERROR_MESSAGES.FETCH_HOLDING_ERROR);
    }
    return (await response.json()) as HoldingResponse;
  };

  const fetchAlertsByTicker = async (targetTicker: string): Promise<AlertResponse[]> => {
    const response = await fetch(`/api/alerts/tickers/${encodeURIComponent(targetTicker)}`);
    if (!response.ok) {
      throw new Error(ERROR_MESSAGES.FETCH_ALERTS_ERROR);
    }
    const data = (await response.json()) as { alerts?: AlertResponse[] };
    return data.alerts ?? [];
  };

  const refreshHoldingAndAlerts = async () => {
    if (!ticker) {
      return;
    }

    setHoldingLoading(true);
    setAlertsLoading(true);
    setHoldingError('');
    setAlertsError('');

    try {
      const [holdingResult, alertsResult] = await Promise.allSettled([
        fetchHoldingByTicker(ticker),
        fetchAlertsByTicker(ticker),
      ]);

      if (holdingResult.status === 'fulfilled') {
        setHolding(holdingResult.value);
      } else {
        setHoldingError(ERROR_MESSAGES.FETCH_HOLDING_ERROR);
      }

      if (alertsResult.status === 'fulfilled') {
        setAlerts(alertsResult.value);
      } else {
        setAlertsError(ERROR_MESSAGES.FETCH_ALERTS_ERROR);
      }
    } finally {
      setHoldingLoading(false);
      setAlertsLoading(false);
    }
  };

  // 取引所一覧を取得
  useEffect(() => {
    const fetchExchanges = async () => {
      setExchangesLoading(true);
      setExchangesError('');

      try {
        const response = await fetch('/api/exchanges');
        if (!response.ok) {
          throw new Error(ERROR_MESSAGES.FETCH_EXCHANGES_ERROR);
        }

        const data = await response.json();
        setExchanges(data.exchanges || []);
      } catch (error) {
        console.error('Error fetching exchanges:', error);
        setExchangesError(ERROR_MESSAGES.FETCH_EXCHANGES_ERROR);
      } finally {
        setExchangesLoading(false);
        setExchangesFetched(true);
      }
    };

    fetchExchanges();
  }, []);

  // 取引所選択時にティッカー一覧を取得
  useEffect(() => {
    if (!exchange) {
      setTickers([]);
      setTicker(''); // 取引所がクリアされた場合はティッカーもリセット
      return;
    }

    const fetchTickers = async () => {
      setTickersLoading(true);
      setTickersError('');
      setTicker(''); // 取引所変更時にティッカーをリセット

      try {
        const response = await fetch(`/api/tickers?exchangeId=${encodeURIComponent(exchange)}`);
        if (!response.ok) {
          throw new Error(ERROR_MESSAGES.FETCH_TICKERS_ERROR);
        }

        const data = await response.json();
        setTickers(data.tickers || []);
      } catch (error) {
        console.error('Error fetching tickers:', error);
        setTickersError(ERROR_MESSAGES.FETCH_TICKERS_ERROR);
      } finally {
        setTickersLoading(false);
        setTickersFetchedFor(exchange);
      }
    };

    fetchTickers();
  }, [exchange]);

  useEffect(() => {
    if (!ticker) {
      setSummary(null);
      setHolding(null);
      setAlerts([]);
      setSummaryError('');
      setHoldingError('');
      setAlertsError('');
      return;
    }

    const fetchTickerData = async () => {
      setSummaryLoading(true);
      setHoldingLoading(true);
      setAlertsLoading(true);
      setSummaryError('');
      setHoldingError('');
      setAlertsError('');

      const summaryPromise = fetch(`/api/summaries/${ticker}`).then(async (response) => {
        if (!response.ok) {
          throw new Error(ERROR_MESSAGES.FETCH_SUMMARY_ERROR);
        }
        return (await response.json()) as TickerSummary;
      });

      const holdingPromise = fetchHoldingByTicker(ticker);
      const alertsPromise = fetchAlertsByTicker(ticker);

      try {
        const [summaryResult, holdingResult, alertsResult] = await Promise.allSettled([
          summaryPromise,
          holdingPromise,
          alertsPromise,
        ]);

        if (summaryResult.status === 'fulfilled') {
          setSummary(summaryResult.value);
        } else {
          setSummaryError(ERROR_MESSAGES.FETCH_SUMMARY_ERROR);
        }

        if (holdingResult.status === 'fulfilled') {
          setHolding(holdingResult.value);
        } else {
          setHoldingError(ERROR_MESSAGES.FETCH_HOLDING_ERROR);
        }

        if (alertsResult.status === 'fulfilled') {
          setAlerts(alertsResult.value);
        } else {
          setAlertsError(ERROR_MESSAGES.FETCH_ALERTS_ERROR);
        }
      } finally {
        setSummaryLoading(false);
        setHoldingLoading(false);
        setAlertsLoading(false);
      }
    };

    void fetchTickerData();
  }, [ticker]);

  // URL クエリの exchangeId を初期選択に反映
  useEffect(() => {
    if (initialSelectionAppliedRef.current.exchange) {
      return;
    }
    // 取得失敗でも exchangesFetched は立つ。一覧が空なら該当なしとして反映を諦める
    if (!queryExchangeId || !exchangesFetched) {
      return;
    }

    initialSelectionAppliedRef.current.exchange = true;
    const exists = exchanges.some((ex) => ex.exchangeId === queryExchangeId);
    if (exists) {
      setExchange(queryExchangeId);
    }
    if (!exists || !queryTickerId) {
      // 続くティッカーの反映が無いので、ここで初回反映が終わる
      initialSelectionAppliedRef.current.ticker = true;
      setInitialSyncVerified(!exchangesError);
      setInitialSyncDone(true);
    }
  }, [exchanges, exchangesFetched, exchangesError, queryExchangeId, queryTickerId]);

  // URL クエリの tickerId を初期選択に反映
  useEffect(() => {
    if (initialSelectionAppliedRef.current.ticker) {
      return;
    }
    // 別の取引所の一覧では判定できないので、選択中の取引所の取得完了を待つ
    if (!queryTickerId || !exchange || tickersFetchedFor !== exchange) {
      return;
    }

    initialSelectionAppliedRef.current.ticker = true;
    const exists = tickers.some((t) => t.tickerId === queryTickerId);
    if (exists) {
      setTicker(queryTickerId);
    }
    setInitialSyncVerified(!tickersError);
    setInitialSyncDone(true);
  }, [exchange, tickers, tickersError, tickersFetchedFor, queryTickerId]);

  // 人が選択を変えたあと、初回反映が済んでいれば選択状態を URL に書き戻す。
  // 人が触れていなくても、初回反映で無効なクエリが既定値に置き換わっていたら 1 回だけ直す。
  // 画面と URL が食い違ったまま共有されるのを防ぐ。クエリが有効なら buildHomeUrl が null を返し何もしない。
  // 反映の待機中に変えた分は、反映が済んだ時点で最新の状態ごと書き戻される。
  // 履歴を積まないよう replace 相当で更新する。
  // router.replace は動的レンダリングのレイアウトごとサーバーへ RSC を取りに行くため、
  // 選択のたびに往復が発生する。history API なら往復なしで useSearchParams に同期される
  useEffect(() => {
    if (!initialSyncDone) {
      return;
    }
    const shouldCorrect = initialSyncVerified && !urlCorrectionDoneRef.current;
    if (!selectionChangedByUser && !shouldCorrect) {
      return;
    }
    urlCorrectionDoneRef.current = true;

    const nextUrl = buildHomeUrl(pathname, searchParams.toString(), {
      exchangeId: exchange,
      tickerId: ticker,
      timeframe,
    });
    if (nextUrl !== null) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [
    initialSyncDone,
    initialSyncVerified,
    selectionChangedByUser,
    exchange,
    ticker,
    timeframe,
    pathname,
    searchParams,
  ]);

  // イベントハンドラー
  // 初回反映の待機中に人が選んだ場合は、その選択を優先してクエリの反映を取りやめる
  const abandonInitialSelection = () => {
    initialSelectionAppliedRef.current = { exchange: true, ticker: true };
    setInitialSyncDone(true);
    setSelectionChangedByUser(true);
  };

  const handleExchangeChange = (value: string) => {
    abandonInitialSelection();
    setExchange(value);
    // 取引所変更時はティッカーをリセット
    setTicker('');
  };

  const handleTickerChange = (value: string) => {
    abandonInitialSelection();
    setTicker(value);
  };

  const handleTimeframeChange = (value: string) => {
    setTimeframe(value as Timeframe);
    setSelectionChangedByUser(true);
  };

  const handleBarCountChange = (value: string) => {
    setBarCount(Number(value) as ChartBarCount);
  };

  const handleAutoRefreshToggle = () => {
    setAutoRefresh((prev) => !prev);
  };

  const selectedTickerSymbol = tickers.find((item) => item.tickerId === ticker)?.symbol || ticker;

  return (
    <Container maxWidth="xl" sx={{ py: 3 }} role="main">
      {/* エラーメッセージ表示 */}
      {exchangesError && <ErrorAlert message={exchangesError} />}
      {tickersError && <ErrorAlert message={tickersError} />}

      {/* セレクターグループ */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            sm: '1fr 1fr',
            md: 'repeat(4, 1fr)',
          },
          gap: 2,
          mb: 3,
        }}
        role="region"
        aria-label="チャート設定"
      >
        {/* 取引所選択 */}
        <Select
          fullWidth
          id="exchange-select"
          label="取引所選択"
          disabled={exchangesLoading}
          value={exchange}
          onChange={handleExchangeChange}
          placeholder="選択してください"
          options={exchanges.map((ex) => ({ value: ex.exchangeId, label: ex.name }))}
        />

        {/* ティッカー選択 */}
        <Select
          fullWidth
          id="ticker-select"
          label="ティッカー選択"
          disabled={!exchange || tickersLoading}
          value={ticker}
          onChange={handleTickerChange}
          placeholder="選択してください"
          options={tickers.map((t) => ({
            value: t.tickerId,
            label: `${t.symbol} - ${t.name}`,
          }))}
        />

        {/* 時間枠選択 */}
        <Select
          fullWidth
          id="timeframe-select"
          label="時間枠"
          value={timeframe}
          onChange={handleTimeframeChange}
          options={(Object.keys(TIMEFRAME_LABELS) as Timeframe[]).map((key) => ({
            value: key,
            label: TIMEFRAME_LABELS[key],
          }))}
        />

        {/* 表示本数選択 */}
        <Select
          fullWidth
          id="barcount-select"
          label="表示本数"
          value={String(barCount)}
          onChange={handleBarCountChange}
          options={CHART_BAR_COUNTS.map((count) => ({
            value: String(count),
            label: CHART_BAR_COUNT_LABELS[count],
          }))}
        />
      </Box>

      {/* チャート表示エリア */}
      <Paper
        elevation={2}
        sx={{
          p: 3,
          minHeight: {
            xs: 400,
            sm: 500,
            md: 600,
          },
        }}
        role="region"
        aria-label="株価チャート"
      >
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
          <Tooltip title={autoRefresh ? '自動更新を停止' : '自動更新を開始'}>
            <IconButton
              onClick={handleAutoRefreshToggle}
              color={autoRefresh ? 'primary' : 'default'}
              aria-label="自動更新"
              aria-pressed={autoRefresh}
            >
              {autoRefresh ? <PauseIcon /> : <PlayArrowIcon />}
            </IconButton>
          </Tooltip>
        </Box>
        {ticker ? (
          <StockChart
            tickerId={ticker}
            timeframe={timeframe}
            count={barCount}
            autoRefresh={autoRefresh}
            holdingPrice={holding?.averagePrice}
            alertLines={alertLines}
          />
        ) : (
          <EmptyState
            title="チャート表示エリア"
            description="取引所とティッカーを選択してください"
            minHeight={{
              xs: 400,
              sm: 500,
              md: 600,
            }}
          />
        )}
      </Paper>

      {exchange && ticker && (
        <Box
          sx={{
            mt: 3,
            display: 'grid',
            gap: 2,
            gridTemplateColumns: {
              xs: '1fr',
              md: 'repeat(3, 1fr)',
            },
          }}
        >
          <TickerSummaryCard
            summary={summary}
            loading={summaryLoading}
            error={summaryError}
            onChanged={refreshHoldingAndAlerts}
          />
          <HoldingCard
            holding={holding}
            tickerId={ticker}
            symbol={selectedTickerSymbol}
            exchangeId={exchange}
            defaultCurrency={resolveInitialCurrency(exchanges, exchange)}
            loading={holdingLoading}
            error={holdingError}
            onChanged={refreshHoldingAndAlerts}
          />
          <TickerAlertListCard
            alerts={alerts}
            tickerId={ticker}
            symbol={selectedTickerSymbol}
            exchangeId={exchange}
            loading={alertsLoading}
            error={alertsError}
            onChanged={refreshHoldingAndAlerts}
          />
        </Box>
      )}

      {/* クイックアクションエリア */}
      {children}
    </Container>
  );
}
