'use client';

import { useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  CircularProgress,
  IconButton,
  Stack,
  // eslint-disable-next-line no-restricted-imports -- 数値入力の HTML 制約 step/min/max（slotProps.htmlInput）が必要なため、@nagiyu/ui ではなく MUI の TextField をそのまま利用する
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Button, ErrorAlert } from '@nagiyu/ui';
import { Add as AddIcon, Delete as DeleteIcon, Edit as EditIcon } from '@mui/icons-material';
import { useSession } from 'next-auth/react';
import { hasUserPermission } from '@nagiyu/common';
import type { HoldingResponse } from '@/types/holding';
import type { AlertResponse } from '@/types/alert';
import HoldingDeleteDialog from './HoldingDeleteDialog';
import HoldingFormDialog from './HoldingFormDialog';
import { isValidPriceInput, isValidQuantityInput } from '../lib/input-decimal-places';

const ERROR_MESSAGES = {
  CREATE_HOLDING_ERROR: '保有株式の登録に失敗しました',
  UPDATE_HOLDING_ERROR: '保有株式の更新に失敗しました',
  DELETE_HOLDING_ERROR: '保有株式の削除に失敗しました',
  FETCH_SELL_ALERTS_ERROR: '売りアラート情報の取得に失敗しました',
  DELETE_SELL_ALERT_ERROR: '売りアラートの削除に失敗しました',
  DELETE_SELL_ALERT_PARTIAL_ERROR:
    '保有株式は削除しましたが、一部の売りアラートの削除に失敗しました',
  FETCH_SELL_ALERTS_LOG: '削除対象の売りアラート取得中にエラーが発生しました',
  REQUIRED_FIELD: 'この項目は必須です',
  INVALID_QUANTITY: '保有数は0.0001以上、1,000,000,000以下で、小数4桁までで入力してください',
  INVALID_AVERAGE_PRICE: '平均取得価格は0.01以上、1,000,000以下で、小数2桁までで入力してください',
} as const;

type HoldingFormData = {
  quantity: string;
  averagePrice: string;
  currency: string;
};

interface HoldingCardProps {
  holding: HoldingResponse | null;
  tickerId: string;
  symbol: string;
  exchangeId: string;
  /** 新規登録時の通貨の初期値。取引所の市場が決められないときは空文字 */
  defaultCurrency: string;
  loading: boolean;
  error: string;
  onChanged: () => Promise<void>;
}

export default function HoldingCard({
  holding,
  tickerId,
  symbol,
  exchangeId,
  defaultCurrency,
  loading,
  error,
  onChanged,
}: HoldingCardProps) {
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleteDialogLoading, setDeleteDialogLoading] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string>('');
  const [localSuccess, setLocalSuccess] = useState<string>('');
  const [pendingSellAlerts, setPendingSellAlerts] = useState<
    Array<Pick<AlertResponse, 'alertId' | 'conditions'>>
  >([]);
  const [formData, setFormData] = useState<HoldingFormData>({
    quantity: '',
    averagePrice: '',
    currency: defaultCurrency,
  });
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof HoldingFormData, string>>>({});
  const { data: session } = useSession();
  // 権限が確認できたときだけ操作を出す。読み込み中は session が無く false になる
  const canWrite = hasUserPermission(session?.user, 'stocks:write-own');
  const canAddHolding = !loading && !holding;
  const displaySymbol = symbol || tickerId;

  const validateForm = (): boolean => {
    const nextErrors: Partial<Record<keyof HoldingFormData, string>> = {};

    if (!formData.quantity) {
      nextErrors.quantity = ERROR_MESSAGES.REQUIRED_FIELD;
    } else {
      const quantity = Number(formData.quantity);
      if (!isValidQuantityInput(quantity)) {
        nextErrors.quantity = ERROR_MESSAGES.INVALID_QUANTITY;
      }
    }

    if (!formData.averagePrice) {
      nextErrors.averagePrice = ERROR_MESSAGES.REQUIRED_FIELD;
    } else {
      const averagePrice = Number(formData.averagePrice);
      if (!isValidPriceInput(averagePrice)) {
        nextErrors.averagePrice = ERROR_MESSAGES.INVALID_AVERAGE_PRICE;
      }
    }

    if (!formData.currency) {
      nextErrors.currency = ERROR_MESSAGES.REQUIRED_FIELD;
    }

    setFormErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleOpenCreateModal = () => {
    setLocalError('');
    setLocalSuccess('');
    setFormErrors({});
    setFormData({
      quantity: '',
      averagePrice: '',
      currency: defaultCurrency,
    });
    setCreateModalOpen(true);
  };

  const handleOpenEditModal = () => {
    if (!holding) {
      return;
    }
    setLocalError('');
    setLocalSuccess('');
    setFormErrors({});
    setFormData({
      quantity: String(holding.quantity),
      averagePrice: String(holding.averagePrice),
      currency: holding.currency,
    });
    setEditModalOpen(true);
  };

  const handleCreate = async () => {
    if (!validateForm()) {
      return;
    }
    setSubmitting(true);
    setLocalError('');
    try {
      const response = await fetch('/api/holdings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tickerId,
          exchangeId,
          quantity: Number(formData.quantity),
          averagePrice: Number(formData.averagePrice),
          currency: formData.currency,
        }),
      });
      if (!response.ok) {
        const errorData = (await response.json()) as { message?: string };
        throw new Error(errorData.message || ERROR_MESSAGES.CREATE_HOLDING_ERROR);
      }
      setCreateModalOpen(false);
      setLocalSuccess('保有株式を登録しました');
      await onChanged();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : ERROR_MESSAGES.CREATE_HOLDING_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async () => {
    if (!holding || !validateForm()) {
      return;
    }
    setSubmitting(true);
    setLocalError('');
    try {
      const response = await fetch(`/api/holdings/${encodeURIComponent(holding.holdingId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quantity: Number(formData.quantity),
          averagePrice: Number(formData.averagePrice),
          currency: formData.currency,
        }),
      });
      if (!response.ok) {
        const errorData = (await response.json()) as { message?: string };
        throw new Error(errorData.message || ERROR_MESSAGES.UPDATE_HOLDING_ERROR);
      }
      setEditModalOpen(false);
      setLocalSuccess('保有株式を更新しました');
      await onChanged();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : ERROR_MESSAGES.UPDATE_HOLDING_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!holding) {
      return;
    }
    setSubmitting(true);
    setLocalError('');
    try {
      const response = await fetch(`/api/holdings/${encodeURIComponent(holding.holdingId)}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const errorData = (await response.json()) as { message?: string };
        throw new Error(errorData.message || ERROR_MESSAGES.DELETE_HOLDING_ERROR);
      }

      const sellAlertDeleteResults = await Promise.allSettled(
        pendingSellAlerts.map(async (sellAlert) => {
          const alertDeleteResponse = await fetch(
            `/api/alerts/${encodeURIComponent(sellAlert.alertId)}`,
            {
              method: 'DELETE',
            }
          );
          if (!alertDeleteResponse.ok) {
            throw new Error(sellAlert.alertId);
          }
        })
      );

      const sellAlertDeleteFailed = sellAlertDeleteResults.some((result) => {
        if (result.status === 'rejected') {
          console.error(ERROR_MESSAGES.DELETE_SELL_ALERT_ERROR, result.reason);
          return true;
        }
        return false;
      });

      setDeleteDialogOpen(false);
      setPendingSellAlerts([]);
      if (sellAlertDeleteFailed) {
        setLocalError(ERROR_MESSAGES.DELETE_SELL_ALERT_PARTIAL_ERROR);
      } else {
        setLocalSuccess('保有株式を削除しました');
      }
      await onChanged();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : ERROR_MESSAGES.DELETE_HOLDING_ERROR);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDeleteDialog = async () => {
    if (!holding) {
      return;
    }

    setDeleteDialogLoading(true);
    setLocalError('');
    try {
      const response = await fetch('/api/alerts');
      if (!response.ok) {
        throw new Error(ERROR_MESSAGES.FETCH_SELL_ALERTS_ERROR);
      }

      const data = (await response.json()) as { alerts?: AlertResponse[] };
      const sellAlerts = (data.alerts ?? [])
        .filter((alert) => alert.tickerId === holding.tickerId && alert.mode === 'Sell')
        .map((alert) => ({
          alertId: alert.alertId,
          conditions: alert.conditions,
        }));
      setPendingSellAlerts(sellAlerts);
    } catch (e) {
      console.error(ERROR_MESSAGES.FETCH_SELL_ALERTS_LOG, e);
      setLocalError(ERROR_MESSAGES.FETCH_SELL_ALERTS_ERROR);
      setPendingSellAlerts([]);
    } finally {
      setDeleteDialogLoading(false);
      setDeleteDialogOpen(true);
    }
  };

  const handleFormChange = (field: keyof HoldingFormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (formErrors[field]) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  return (
    <Card variant="outlined" sx={{ height: '100%' }}>
      <CardContent>
        <Stack
          direction="row"
          sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 2 }}
        >
          <Typography variant="h6" component="h2">
            保有株式
          </Typography>
          {canWrite && (
            <Button
              variant="solid"
              size="sm"
              startIcon={<AddIcon />}
              onClick={handleOpenCreateModal}
              disabled={!canAddHolding}
            >
              追加
            </Button>
          )}
        </Stack>
        {localError && <ErrorAlert message={localError} onClose={() => setLocalError('')} />}
        {localSuccess && (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setLocalSuccess('')}>
            {localSuccess}
          </Alert>
        )}
        {loading && <CircularProgress size={24} />}
        {!loading && error && (
          <Typography variant="body2" color="error">
            {error}
          </Typography>
        )}
        {!loading && !error && !holding && (
          <Typography variant="body2" color="text.secondary">
            保有なし
          </Typography>
        )}
        {!loading && !error && holding && (
          <>
            <Typography variant="body2">
              保有数量: {holding.quantity.toLocaleString(undefined, { maximumFractionDigits: 4 })}
            </Typography>
            <Typography variant="body2">
              平均取得価格: {holding.averagePrice.toLocaleString()}
            </Typography>
            <Typography variant="body2">通貨: {holding.currency}</Typography>
            {canWrite && (
              <Box sx={{ mt: 1, display: 'flex', gap: 1 }}>
                <Tooltip title="編集">
                  <IconButton
                    size="small"
                    color="warning"
                    aria-label="編集"
                    sx={{ border: (theme) => `1px solid ${theme.palette.warning.main}` }}
                    onClick={handleOpenEditModal}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="削除">
                  <IconButton
                    size="small"
                    color="error"
                    aria-label="削除"
                    sx={{ border: (theme) => `1px solid ${theme.palette.error.main}` }}
                    onClick={() => void handleOpenDeleteDialog()}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
            )}
          </>
        )}
      </CardContent>

      <HoldingFormDialog
        open={createModalOpen}
        title="保有株式の登録"
        values={formData}
        errors={formErrors}
        submitting={submitting}
        exchangeField={<TextField fullWidth label="取引所" value={exchangeId} disabled />}
        tickerField={<TextField fullWidth label="ティッカー" value={displaySymbol} disabled />}
        currencyEditable
        onChange={handleFormChange}
        onSubmit={() => void handleCreate()}
        onClose={() => setCreateModalOpen(false)}
      />

      <HoldingFormDialog
        open={editModalOpen}
        title="保有株式の編集"
        values={formData}
        errors={formErrors}
        submitting={submitting}
        exchangeField={<TextField fullWidth label="取引所" value={exchangeId} disabled />}
        tickerField={<TextField fullWidth label="ティッカー" value={displaySymbol} disabled />}
        currencyEditable={false}
        onChange={handleFormChange}
        onSubmit={() => void handleUpdate()}
        onClose={() => setEditModalOpen(false)}
      />

      <HoldingDeleteDialog
        open={deleteDialogOpen}
        holding={holding}
        sellAlerts={pendingSellAlerts}
        submitting={submitting}
        confirmDisabled={deleteDialogLoading}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleteDialogOpen(false)}
      />
    </Card>
  );
}
