'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const AUTO_CLEAR_DELAY_MS = 3000;

export interface AutoClearMessage {
  message: string;
  showMessage: (text: string) => void;
  clearMessage: () => void;
}

/**
 * 一定時間で消えるメッセージ。
 *
 * 続けて出したときは前のタイマーを取り消して数え直す。取り消さないと、前のタイマーが切れた時点で、あとのメッセージまで消える。
 */
export function useAutoClearMessage(delayMs: number = AUTO_CLEAR_DELAY_MS): AutoClearMessage {
  const [message, setMessage] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const showMessage = useCallback(
    (text: string) => {
      cancelTimer();
      setMessage(text);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setMessage('');
      }, delayMs);
    },
    [cancelTimer, delayMs]
  );

  const clearMessage = useCallback(() => {
    cancelTimer();
    setMessage('');
  }, [cancelTimer]);

  // 画面を離れたあとに、消えた画面の state を書き換えない
  useEffect(() => cancelTimer, [cancelTimer]);

  return { message, showMessage, clearMessage };
}
