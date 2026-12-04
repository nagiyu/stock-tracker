---
sources:
  - core/src/entities/alert.entity.ts
sources_hash: 387831338867e780db4be74b4a83708cc09127f37590d580ecb30b6c389cb18f
---

# Web Push の購読

利用者のブラウザが通知を受け取る宛先。`endpoint` (URL) と 2 つの鍵 (`keys.p256dh`、`keys.auth`) からなる。

## 説明

- アラートが 1 件ずつ自分の購読を持つ。購読だけを保存する場所はない
- 作成時に入り、アラートの更新では変えられない。画面を開いたときの再購読で、利用者のアラートの購読がまとめて書き換わる ([Push 通知 API](../api/push.md))
- 入力の検証は、`endpoint` が https の URL で、ホストが既知の Push サービス (`fcm.googleapis.com`・`updates.push.services.mozilla.com`・`web.push.apple.com`、または `.notify.windows.com` で終わるもの) であり、ポートの指定がないことと、`keys.p256dh`・`keys.auth` が空でない文字列であること
- 送信したとき、通知の送り先のサービスが 404 か 410 を返した購読は「無効」になる。`endpoint` が既知の Push サービスの https URL でない購読は、送らずに無効とする。無効はエラーではなく、送信の結果として「送れなかった」を返す。アラートも購読も消えない
- 無効以外の送信の失敗 (VAPID 鍵がないなど) は例外になる
- 購読は[アラート通知の経路](../flow/alert-notification.md)で宛先として使う。[分次バッチ](../batch/minute.md)・[時間次バッチ](../batch/hourly.md)が条件を満たしたアラートの購読へ送り、[日次バッチ](../batch/daily.md)が保存されている購読の形を点検する
