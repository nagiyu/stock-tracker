/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { AUTO_CLEAR_DELAY_MS, useAutoClearMessage } from '../../../lib/use-auto-clear-message';

describe('useAutoClearMessage', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('出したメッセージは既定で 3 秒後に消える', () => {
    const { result } = renderHook(() => useAutoClearMessage());
    act(() => result.current.showMessage('保存しました'));
    expect(result.current.message).toBe('保存しました');

    act(() => jest.advanceTimersByTime(AUTO_CLEAR_DELAY_MS - 1));
    expect(result.current.message).toBe('保存しました');

    act(() => jest.advanceTimersByTime(1));
    expect(result.current.message).toBe('');
  });

  it('続けて出すと、前のタイマーではあとのメッセージが消えない', () => {
    const { result } = renderHook(() => useAutoClearMessage(3000));
    act(() => result.current.showMessage('更新しました'));
    act(() => jest.advanceTimersByTime(2600));
    act(() => result.current.showMessage('削除しました'));

    // 前のタイマーが切れるはずの時点を過ぎても残る
    act(() => jest.advanceTimersByTime(400));
    expect(result.current.message).toBe('削除しました');

    act(() => jest.advanceTimersByTime(2600));
    expect(result.current.message).toBe('');
  });

  it('手で消すと、タイマーも取り消す', () => {
    const { result } = renderHook(() => useAutoClearMessage(3000));
    act(() => result.current.showMessage('更新しました'));
    act(() => result.current.clearMessage());
    expect(result.current.message).toBe('');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('タイマーが無いときに手で消しても、そのまま空になる', () => {
    const { result } = renderHook(() => useAutoClearMessage());
    act(() => result.current.clearMessage());
    expect(result.current.message).toBe('');
  });

  it('アンマウントでタイマーを取り消す', () => {
    const { result, unmount } = renderHook(() => useAutoClearMessage());
    act(() => result.current.showMessage('更新しました'));
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });
});
