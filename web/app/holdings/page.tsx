'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { hasUserPermission } from '@nagiyu/common';
import {
  Container,
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Alert,
  CircularProgress,
  // eslint-disable-next-line no-restricted-imports -- 数値入力の HTML 制約 step/min/max（slotProps.htmlInput）が必要なため、@nagiyu/ui ではなく MUI の TextField をそのまま利用する
  TextField,
} from '@mui/material';
import { Button, ErrorAlert, LoadingState, Select } from '@nagiyu/ui';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  NotificationsNone as NotificationsNoneIcon,
  CheckCircle as CheckCircleIcon,
  ArrowBack as ArrowBackIcon,
} from '@mui/icons-material';
import { useRouter } from 'next/navigation';
import AlertSettingsModal from '../../components/AlertSettingsModal';
import HoldingDeleteDialog from '../../components/HoldingDeleteDialog';
import HoldingFormDialog from '../../components/HoldingFormDialog';
import type { AlertResponse } from '../../types/alert';
import { resolveInitialCurrency } from '../../lib/holding-currency';
import { fetchAllPages } from '../../lib/fetch-all-pages';
import { isValidPriceInput, isValidQuantityInput } from '../../lib/input-decimal-places';
import { calculateTargetPriceFromPercentage } from '../../lib/percentage-helper';
import type { ExchangeMarket } from '@nagiyu/stock-tracker-core';

// エラーメッセージ定数
const ERROR_MESSAGES = {
  FETCH_HOLDINGS_ERROR: '保有株式の取得に失敗しました',
  FETCH_EXCHANGES_ERROR: '取引所一覧の取得に失敗しました',
  FETCH_TICKERS_ERROR: 'ティッカー一覧の取得に失敗しました',
  CREATE_HOLDING_ERROR: '保有株式の登録に失敗しました',
  UPDATE_HOLDING_ERROR: '保有株式の更新に失敗しました',
  DELETE_HOLDING_ERROR: '保有株式の削除に失敗しました',
  FETCH_SELL_ALERTS_ERROR: '売りアラート情報の取得に失敗しました',
  DELETE_SELL_ALERT_ERROR: '売りアラートの削除に失敗しました',
  DELETE_SELL_ALERT_PARTIAL_ERROR:
    '保有株式は削除しましたが、一部の売りアラートの削除に失敗しました',
  INVALID_QUANTITY: '保有数は0.0001以上、1,000,000,000以下で、小数4桁までで入力してください',
  INVALID_AVERAGE_PRICE: '平均取得価格は0.01以上、1,000,000以下で、小数2桁までで入力してください',
  REQUIRED_FIELD: 'この項目は必須です',
} as const;

// 成功メッセージ定数
const SUCCESS_MESSAGES = {
  CREATE_SUCCESS: '保有株式を登録しました',
  UPDATE_SUCCESS: '保有株式を更新しました',
  DELETE_SUCCESS: '保有株式を削除しました',
} as const;

// API レスポンス型定義
interface HoldingResponse {
  holdingId: string;
  tickerId: string;
  exchangeId: string;
  symbol: string;
  name: string;
  quantity: number;
  averagePrice: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

interface Exchange {
  exchangeId: string;
  name: string;
  key: string;
  /** 市場。未設定の取引所では省略される */
  market?: ExchangeMarket | null;
}

interface Ticker {
  tickerId: string;
  symbol: string;
  name: string;
  exchangeId: string;
}

interface SellAlertSummary {
  alertId: string;
  conditions: AlertResponse['conditions'];
}

// フォームデータ型
interface HoldingFormData {
  exchangeId: string;
  tickerId: string;
  quantity: string;
  averagePrice: string;
  currency: string;
}

// 初期フォームデータ（通貨は取引所の市場から決めるため、取引所を選ぶまで空）
const INITIAL_FORM_DATA: HoldingFormData = {
  exchangeId: '',
  tickerId: '',
  quantity: '',
  averagePrice: '',
  currency: '',
};

export default function HoldingsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  // 権限が確認できたときだけ操作を出す。読み込み中は session が無く false になる
  const canWrite = hasUserPermission(session?.user, 'stocks:write-own');

  // データ状態
  const [holdings, setHoldings] = useState<HoldingResponse[]>([]);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [alerts, setAlerts] = useState<Record<string, boolean>>({});

  // ローディング状態
  const [loading, setLoading] = useState<boolean>(true);
  const [exchangesLoading, setExchangesLoading] = useState<boolean>(false);
  const [tickersLoading, setTickersLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleteDialogLoading, setDeleteDialogLoading] = useState<boolean>(false);

  // エラー状態
  const [error, setError] = useState<string>('');
  const [exchangesError, setExchangesError] = useState<string>('');
  const [tickersError, setTickersError] = useState<string>('');

  // 成功メッセージ
  const [successMessage, setSuccessMessage] = useState<string>('');

  // モーダル状態
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [alertModalOpen, setAlertModalOpen] = useState<boolean>(false);

  // フォームデータ
  const [formData, setFormData] = useState<HoldingFormData>(INITIAL_FORM_DATA);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof HoldingFormData, string>>>({});

  // 編集対象・削除対象・アラート設定対象
  const [selectedHolding, setSelectedHolding] = useState<HoldingResponse | null>(null);
  const [pendingSellAlerts, setPendingSellAlerts] = useState<SellAlertSummary[]>([]);

  // 保有株式一覧を取得
  useEffect(() => {
    fetchHoldings();
    fetchAlerts();
    fetchExchanges();
  }, []);

  // 取引所一覧を取得
  useEffect(() => {
    if (createModalOpen || editModalOpen) {
      fetchExchanges();
    }
  }, [createModalOpen, editModalOpen]);

  // 取引所選択時にティッカー一覧を取得
  useEffect(() => {
    if (formData.exchangeId) {
      fetchTickers(formData.exchangeId);
    } else {
      setTickers([]);
      setFormData((prev) => ({ ...prev, tickerId: '' }));
    }
  }, [formData.exchangeId]);

  // 保有株式一覧を取得
  const fetchHoldings = async () => {
    setLoading(true);
    setError('');

    try {
      setHoldings(await fetchAllPages<HoldingResponse>('/api/holdings', 'holdings'));
    } catch (err) {
      console.error('Error fetching holdings:', err);
      setError(ERROR_MESSAGES.FETCH_HOLDINGS_ERROR);
    } finally {
      setLoading(false);
    }
  };

  // 取引所一覧を取得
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
    } catch (err) {
      console.error('Error fetching exchanges:', err);
      setExchangesError(ERROR_MESSAGES.FETCH_EXCHANGES_ERROR);
    } finally {
      setExchangesLoading(false);
    }
  };

  // ティッカー一覧を取得
  const fetchTickers = async (exchangeId: string) => {
    setTickersLoading(true);
    setTickersError('');

    try {
      const response = await fetch(`/api/tickers?exchangeId=${encodeURIComponent(exchangeId)}`);
      if (!response.ok) {
        throw new Error(ERROR_MESSAGES.FETCH_TICKERS_ERROR);
      }

      const data = await response.json();
      setTickers(data.tickers || []);
    } catch (err) {
      console.error('Error fetching tickers:', err);
      setTickersError(ERROR_MESSAGES.FETCH_TICKERS_ERROR);
    } finally {
      setTickersLoading(false);
    }
  };

  // アラート一覧を取得してチェック
  const fetchAlerts = async () => {
    try {
      const allAlerts = await fetchAllPages<{ tickerId: string; mode: string; enabled: boolean }>(
        '/api/alerts',
        'alerts'
      );
      const alertMap: Record<string, boolean> = {};

      // アラート一覧からHoldingに対応するアラートをマッピング
      allAlerts.forEach((alert) => {
        // 売りアラートのみを対象
        if (alert.mode === 'Sell' && alert.enabled) {
          alertMap[alert.tickerId] = true;
        }
      });

      setAlerts(alertMap);
    } catch (err) {
      console.error('Error fetching alerts:', err);
      // エラーの場合は単にアラート情報を空にする
    }
  };

  // フォームのバリデーション
  const validateForm = (): boolean => {
    const errors: Partial<Record<keyof HoldingFormData, string>> = {};

    if (!formData.exchangeId) {
      errors.exchangeId = ERROR_MESSAGES.REQUIRED_FIELD;
    }
    if (!formData.tickerId) {
      errors.tickerId = ERROR_MESSAGES.REQUIRED_FIELD;
    }
    if (!formData.quantity) {
      errors.quantity = ERROR_MESSAGES.REQUIRED_FIELD;
    } else {
      const quantity = parseFloat(formData.quantity);
      if (!isValidQuantityInput(quantity)) {
        errors.quantity = ERROR_MESSAGES.INVALID_QUANTITY;
      }
    }
    if (!formData.averagePrice) {
      errors.averagePrice = ERROR_MESSAGES.REQUIRED_FIELD;
    } else {
      const averagePrice = parseFloat(formData.averagePrice);
      if (!isValidPriceInput(averagePrice)) {
        errors.averagePrice = ERROR_MESSAGES.INVALID_AVERAGE_PRICE;
      }
    }
    if (!formData.currency) {
      errors.currency = ERROR_MESSAGES.REQUIRED_FIELD;
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // 新規登録モーダルを開く
  const handleOpenCreateModal = () => {
    setFormData(INITIAL_FORM_DATA);
    setFormErrors({});
    setCreateModalOpen(true);
  };

  // 新規登録モーダルを閉じる
  const handleCloseCreateModal = () => {
    setCreateModalOpen(false);
    setFormData(INITIAL_FORM_DATA);
    setFormErrors({});
  };

  // 編集モーダルを開く
  const handleOpenEditModal = (holding: HoldingResponse) => {
    setSelectedHolding(holding);
    // 編集時は取引所とティッカーは変更不可なので、数量と平均価格のみ編集可能
    setFormData({
      exchangeId: holding.exchangeId,
      tickerId: holding.tickerId,
      quantity: holding.quantity.toString(),
      averagePrice: holding.averagePrice.toString(),
      currency: holding.currency,
    });
    setFormErrors({});
    setEditModalOpen(true);
  };

  // 編集モーダルを閉じる
  const handleCloseEditModal = () => {
    setEditModalOpen(false);
    setSelectedHolding(null);
    setFormData(INITIAL_FORM_DATA);
    setFormErrors({});
  };

  // 削除確認ダイアログを開く
  const handleOpenDeleteDialog = async (holding: HoldingResponse) => {
    setDeleteDialogLoading(true);
    setError('');
    setSelectedHolding(holding);

    try {
      const sellAlerts = (await fetchAllPages<AlertResponse>('/api/alerts', 'alerts'))
        .filter((alert) => alert.tickerId === holding.tickerId && alert.mode === 'Sell')
        .map((alert) => ({
          alertId: alert.alertId,
          conditions: alert.conditions,
        }));
      setPendingSellAlerts(sellAlerts);
    } catch (err) {
      console.error('Error fetching sell alerts for delete:', err);
      setError(ERROR_MESSAGES.FETCH_SELL_ALERTS_ERROR);
      setPendingSellAlerts([]);
    } finally {
      setDeleteDialogLoading(false);
      setDeleteDialogOpen(true);
    }
  };

  // 削除確認ダイアログを閉じる
  const handleCloseDeleteDialog = () => {
    setDeleteDialogOpen(false);
    setSelectedHolding(null);
    setPendingSellAlerts([]);
  };

  // フォーム入力ハンドラー
  const handleFormChange = (field: keyof HoldingFormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // エラーをクリア
    if (formErrors[field]) {
      setFormErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[field];
        return newErrors;
      });
    }
  };

  // 取引所を選んだとき、その市場の通貨を初期値にする（市場が未設定なら空にして選ばせる）
  const handleExchangeChange = (value: string) => {
    handleFormChange('exchangeId', value);
    handleFormChange('currency', resolveInitialCurrency(exchanges, value));
  };

  // 保有株式を作成
  const handleCreate = async () => {
    if (!validateForm()) {
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/holdings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tickerId: formData.tickerId,
          exchangeId: formData.exchangeId,
          quantity: parseFloat(formData.quantity),
          averagePrice: parseFloat(formData.averagePrice),
          currency: formData.currency,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || ERROR_MESSAGES.CREATE_HOLDING_ERROR);
      }

      setSuccessMessage(SUCCESS_MESSAGES.CREATE_SUCCESS);
      handleCloseCreateModal();
      await fetchHoldings();

      // 成功メッセージを3秒後に消す
      setTimeout(() => {
        setSuccessMessage('');
      }, 3000);
    } catch (err) {
      console.error('Error creating holding:', err);
      setError(err instanceof Error ? err.message : ERROR_MESSAGES.CREATE_HOLDING_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  // 保有株式を更新
  const handleUpdate = async () => {
    if (!selectedHolding || !validateForm()) {
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await fetch(
        `/api/holdings/${encodeURIComponent(selectedHolding.holdingId)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            quantity: parseFloat(formData.quantity),
            averagePrice: parseFloat(formData.averagePrice),
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || ERROR_MESSAGES.UPDATE_HOLDING_ERROR);
      }

      setSuccessMessage(SUCCESS_MESSAGES.UPDATE_SUCCESS);
      handleCloseEditModal();
      await fetchHoldings();

      // 成功メッセージを3秒後に消す
      setTimeout(() => {
        setSuccessMessage('');
      }, 3000);
    } catch (err) {
      console.error('Error updating holding:', err);
      setError(err instanceof Error ? err.message : ERROR_MESSAGES.UPDATE_HOLDING_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  // 保有株式を削除
  const handleDelete = async () => {
    if (!selectedHolding) {
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await fetch(
        `/api/holdings/${encodeURIComponent(selectedHolding.holdingId)}`,
        {
          method: 'DELETE',
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || ERROR_MESSAGES.DELETE_HOLDING_ERROR);
      }

      let sellAlertDeleteFailed = false;
      for (const sellAlert of pendingSellAlerts) {
        const alertDeleteResponse = await fetch(
          `/api/alerts/${encodeURIComponent(sellAlert.alertId)}`,
          {
            method: 'DELETE',
          }
        );
        if (!alertDeleteResponse.ok) {
          sellAlertDeleteFailed = true;
          console.error(ERROR_MESSAGES.DELETE_SELL_ALERT_ERROR, sellAlert.alertId);
        }
      }

      if (sellAlertDeleteFailed) {
        setError(ERROR_MESSAGES.DELETE_SELL_ALERT_PARTIAL_ERROR);
      } else {
        setSuccessMessage(SUCCESS_MESSAGES.DELETE_SUCCESS);
      }
      handleCloseDeleteDialog();
      await fetchHoldings();
      await fetchAlerts();

      // 成功メッセージを3秒後に消す
      if (!sellAlertDeleteFailed) {
        setTimeout(() => {
          setSuccessMessage('');
        }, 3000);
      }
    } catch (err) {
      console.error('Error deleting holding:', err);
      setError(err instanceof Error ? err.message : ERROR_MESSAGES.DELETE_HOLDING_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  // アラート設定画面に遷移
  const handleOpenAlertModal = (holding: HoldingResponse) => {
    setSelectedHolding(holding);
    setAlertModalOpen(true);
  };

  // アラート設定モーダルを閉じる
  const handleCloseAlertModal = () => {
    setAlertModalOpen(false);
    setSelectedHolding(null);
  };

  // アラート設定成功時の処理
  const handleAlertSuccess = async () => {
    setSuccessMessage('アラートを設定しました');
    // アラート一覧を再取得
    await fetchAlerts();

    // 成功メッセージを3秒後に消す
    setTimeout(() => {
      setSuccessMessage('');
    }, 3000);
  };

  return (
    <Container maxWidth="xl" sx={{ py: 3 }} role="main">
      {/* エラーメッセージ表示 */}
      {error && <ErrorAlert message={error} onClose={() => setError('')} />}

      {/* 成功メッセージ表示 */}
      {successMessage && (
        <Alert
          severity="success"
          sx={{ mb: 2 }}
          onClose={() => setSuccessMessage('')}
          role="status"
          aria-live="polite"
        >
          {successMessage}
        </Alert>
      )}

      {/* ヘッダー */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Button startIcon={<ArrowBackIcon />} onClick={() => router.push('/')} variant="outline">
            戻る
          </Button>
          <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold' }}>
            保有株式管理
          </Typography>
        </Box>
        {canWrite && (
          <Button
            startIcon={<AddIcon />}
            variant="solid"
            color="primary"
            onClick={handleOpenCreateModal}
          >
            新規登録
          </Button>
        )}
      </Box>

      {deleteDialogLoading && (
        <Box
          sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <CircularProgress size={20} />
          <Typography variant="body2" color="text.secondary">
            削除対象の売りアラートを確認しています...
          </Typography>
        </Box>
      )}

      {/* 保有株式一覧タイトル */}
      <Typography variant="h6" component="h2" sx={{ fontWeight: 'bold', mb: 2 }}>
        保有株式一覧
      </Typography>

      {/* ローディング表示 */}
      {loading ? (
        <LoadingState message="保有株式を読み込んでいます" />
      ) : (
        // 保有株式一覧テーブル
        <TableContainer component={Paper} elevation={2}>
          <Table sx={{ minWidth: 650 }} aria-label="保有株式一覧">
            <TableHead sx={{ backgroundColor: 'primary.main' }}>
              <TableRow>
                <TableCell sx={{ color: 'white', fontWeight: 'bold' }}>取引所</TableCell>
                <TableCell sx={{ color: 'white', fontWeight: 'bold' }}>ティッカー</TableCell>
                <TableCell sx={{ color: 'white', fontWeight: 'bold' }} align="right">
                  保有数
                </TableCell>
                <TableCell sx={{ color: 'white', fontWeight: 'bold' }} align="right">
                  平均取得価格
                </TableCell>
                <TableCell sx={{ color: 'white', fontWeight: 'bold' }}>通貨</TableCell>
                {canWrite && (
                  <>
                    <TableCell sx={{ color: 'white', fontWeight: 'bold' }} align="center">
                      アラート
                    </TableCell>
                    <TableCell sx={{ color: 'white', fontWeight: 'bold' }} align="center">
                      操作
                    </TableCell>
                  </>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {holdings.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canWrite ? 7 : 5}
                    align="center"
                    sx={{ py: 8, color: 'text.secondary' }}
                  >
                    保有株式がありません
                  </TableCell>
                </TableRow>
              ) : (
                holdings.map((holding) => {
                  // アラート設定済みかどうかの判定
                  const hasAlert = alerts[holding.tickerId] || false;

                  // 取引所IDから取引所名を取得
                  const exchangeId = holding.exchangeId;
                  const exchange = exchanges.find((ex) => ex.exchangeId === exchangeId);
                  const exchangeName = exchange?.name || exchangeId;

                  return (
                    <TableRow key={holding.holdingId} hover>
                      <TableCell>{exchangeName}</TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                          {holding.symbol}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {holding.name}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        {holding.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                      </TableCell>
                      <TableCell align="right">
                        {holding.averagePrice.toLocaleString()} {holding.currency}
                      </TableCell>
                      <TableCell>{holding.currency}</TableCell>
                      {canWrite && (
                        <>
                          <TableCell align="center">
                            <Button
                              variant="solid"
                              color={hasAlert ? 'primary' : 'success'}
                              size="sm"
                              startIcon={hasAlert ? <CheckCircleIcon /> : <NotificationsNoneIcon />}
                              onClick={() => handleOpenAlertModal(holding)}
                            >
                              {hasAlert ? 'アラート設定済' : '売りアラート'}
                            </Button>
                          </TableCell>
                          <TableCell align="center">
                            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                              <Button
                                variant="solid"
                                color="warning"
                                size="sm"
                                startIcon={<EditIcon />}
                                onClick={() => handleOpenEditModal(holding)}
                              >
                                編集
                              </Button>
                              <Button
                                variant="solid"
                                color="danger"
                                size="sm"
                                startIcon={<DeleteIcon />}
                                onClick={() => handleOpenDeleteDialog(holding)}
                                disabled={submitting || deleteDialogLoading}
                              >
                                削除
                              </Button>
                            </Box>
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* 新規登録モーダル */}
      <HoldingFormDialog
        open={createModalOpen}
        title="保有株式の登録"
        idPrefix="create"
        values={formData}
        errors={formErrors}
        submitting={submitting}
        notice={
          <>
            {exchangesError && <ErrorAlert message={exchangesError} />}
            {tickersError && <ErrorAlert message={tickersError} />}
          </>
        }
        exchangeField={
          <Select
            fullWidth
            id="create-exchange"
            label="取引所"
            disabled={exchangesLoading}
            value={formData.exchangeId}
            onChange={handleExchangeChange}
            error={!!formErrors.exchangeId}
            helperText={formErrors.exchangeId}
            placeholder="選択してください"
            options={exchanges.map((ex) => ({ value: ex.exchangeId, label: ex.name }))}
          />
        }
        tickerField={
          <Select
            fullWidth
            id="create-ticker"
            label="ティッカー"
            disabled={!formData.exchangeId || tickersLoading}
            value={formData.tickerId}
            onChange={(value) => handleFormChange('tickerId', value)}
            error={!!formErrors.tickerId}
            helperText={formErrors.tickerId}
            placeholder="選択してください"
            options={tickers.map((ticker) => ({
              value: ticker.tickerId,
              label: `${ticker.symbol} - ${ticker.name}`,
            }))}
          />
        }
        currencyEditable
        onChange={handleFormChange}
        onSubmit={handleCreate}
        onClose={handleCloseCreateModal}
      />

      {/* 編集モーダル */}
      <HoldingFormDialog
        open={editModalOpen}
        title="保有株式の編集"
        idPrefix="edit"
        values={formData}
        errors={formErrors}
        submitting={submitting}
        exchangeField={
          <TextField
            fullWidth
            label="取引所"
            value={
              selectedHolding
                ? (() => {
                    const exchangeId = selectedHolding.exchangeId;
                    const exchange = exchanges.find((ex) => ex.exchangeId === exchangeId);
                    return exchange?.name || exchangeId;
                  })()
                : ''
            }
            disabled
            slotProps={{ input: { readOnly: true } }}
          />
        }
        tickerField={
          <TextField
            fullWidth
            label="ティッカー"
            value={selectedHolding ? `${selectedHolding.symbol} - ${selectedHolding.name}` : ''}
            disabled
            slotProps={{ input: { readOnly: true } }}
          />
        }
        currencyEditable={false}
        onChange={handleFormChange}
        onSubmit={handleUpdate}
        onClose={handleCloseEditModal}
      />

      {/* 削除確認ダイアログ */}
      <HoldingDeleteDialog
        open={deleteDialogOpen}
        holding={selectedHolding}
        sellAlerts={pendingSellAlerts}
        submitting={submitting}
        confirmDisabled={deleteDialogLoading}
        onConfirm={handleDelete}
        onClose={handleCloseDeleteDialog}
      />

      {/* アラート設定モーダル */}
      {selectedHolding && selectedHolding.tickerId && (
        <AlertSettingsModal
          open={alertModalOpen}
          onClose={handleCloseAlertModal}
          onSuccess={handleAlertSuccess}
          tickerId={selectedHolding.tickerId}
          symbol={selectedHolding.symbol}
          exchangeId={selectedHolding.exchangeId}
          mode="create"
          tradeMode="Sell"
          defaultTargetPrice={calculateTargetPriceFromPercentage(selectedHolding.averagePrice, 20)}
          basePrice={selectedHolding.averagePrice}
        />
      )}
    </Container>
  );
}
