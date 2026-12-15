---
sources:
  - web/app/page.tsx
  - web/components/HomePageClient.tsx
  - web/components/QuickActions.tsx
  - web/components/StockChart.tsx
  - web/components/TickerSummaryCard.tsx
  - web/components/HoldingCard.tsx
  - web/components/TickerAlertListCard.tsx
  - web/lib/home-query.ts
  - web/lib/chart-overlay-lines.ts
  - web/lib/chart-price-range.ts
  - web/lib/chart-layout.ts
  - web/lib/number-format.ts
  - web/lib/constants.ts
  - web/types/stock.ts
sources_hash: 72fd6f338ee36bb801f8fa6c701096a7935e4e16ff6fd9c0f69721afd6efcba7
---

# トップ画面 (チャート)

取引所と銘柄を選び、株価チャートと、その銘柄のサマリー・保有株式・アラートを 1 画面で見る。保有株式とアラートはその場で登録、編集、削除できる。

## 入口

- パスは `/`。ヘッダーの「チャート」から来る
- 問い合わせの `exchangeId`、`tickerId`、`timeframe` で、開いた時点の選択を決められる。存在しない取引所・銘柄・時間枠は無視し、初期値で開く。このとき URL からも、無視した値を消す (一覧の取得に失敗したときは、有効かどうか確かめられないので消さない)
- アラートの Web Push 通知をタップすると、通知の取引所とティッカーを付けて開く ([アラート通知の経路](../flow/alert-notification.md))
- 利用者が選択を変えると、選択が問い合わせに反映される。`timeframe` は初期値の 1 時間足のときは付けない

## 表示するもの

| 部分 | 内容 |
|---|---|
| 選択 | 取引所、ティッカー (取引所を選ぶと絞られる)、時間枠 (1 分足・5 分足・1 時間足・日足。初期値は 1 時間足)、表示本数 (10・30・50・100 本。初期値は 100) |
| チャート | 選んだ銘柄の足。保有株式があれば平均取得価格の線、有効なアラートの価格の線 (上限・下限) を重ねる。線の価格がデータの範囲外でも見えるよう、価格軸の範囲を広げる。価格軸の端は目盛りの位置にそろえ、端のラベルが隣のラベルと重ならないようにする。日付は出来高のグラフの下に出す。日足は日付だけ、ほかの時間枠は時刻まで出す (ツールチップも同じ)。未選択のときは選択を促す表示 |
| サマリー | 方向と荒れの[確度](../term/forecast.md)と確率、点灯したパターン数、更新日時。「詳細」で確度の内訳・日足チャート・足の値を開く |
| 保有株式 | 数量 (小数 4 桁まで)、平均取得価格、通貨 |
| アラート | その銘柄のアラートの一覧 |
| クイックアクション | 保有株式、アラート、サマリーへのリンク。取引所管理とティッカー管理へのリンクは、`stocks:manage-data` を持つときだけ出る |

## 表示の条件

- 追加・編集・削除のボタンは `stocks:write-own` を持つときだけ出る ([権限とロール](../term/permission.md))

## 状態

- 取引所・ティッカー・サマリー・保有株式・アラートは、それぞれ別に読み込む。1 つ失敗しても、ほかは表示する
- サマリーがまだない銘柄は、API が 404 を返し、取得の失敗と同じく「サマリーの取得に失敗しました」を赤字で出す
- 保有株式がない銘柄だけ「追加」できる (通貨は取引所の市場から初期値が決まる)。アラートの一覧が空のときは、その旨を出す

## 操作

| 操作 | 結果 |
|---|---|
| 取引所を選ぶ | ティッカーを絞って読み直す。ティッカーの選択は外れる |
| ティッカーを選ぶ | チャート、サマリー、保有株式、アラートを読む |
| 自動更新を入れる | チャートを 10 秒ごとに読み直す。読み直しの間もチャートを出したままにし、拡大の範囲とツールチップを保つ |
| 保有株式を追加・編集する | [保有株式 API](../api/holdings.md) で登録・更新し、保有株式とアラートを読み直す |
| 保有株式を削除する | 削除前にその銘柄の売りアラートを取り、確認の中に出す。[保有株式 API](../api/holdings.md) で削除したあと、売りアラートも[アラート API](../api/alerts.md) で削除する。売りアラートの削除に失敗したものがあれば、その旨を出す |
| アラートの「買い追加」「売り追加」 | アラート設定ダイアログで[アラート API](../api/alerts.md) に登録する。初めて登録するときは通知の許可を求める |
| アラートを編集・削除する | [アラート API](../api/alerts.md) で更新・削除し、読み直す |

読み込みは、[取引所 API](../api/exchanges.md)、[ティッカー API](../api/tickers.md)、[チャート API](../api/chart.md)、[サマリー API](../api/summaries.md)、[保有株式 API](../api/holdings.md)、[アラート API](../api/alerts.md) を使う。

## 画面の見た目

### 選択前

取引所とティッカーを選ぶ前。チャートの領域に選択を促す表示が出る。

| スマホ | PC |
|---|---|
| ![トップ画面 選択前 (スマホ)](../../images/screen/home-unselected-mobile.png) | ![トップ画面 選択前 (PC)](../../images/screen/home-unselected-desktop.png) |

### 銘柄を選んだ状態

チャート、サマリー、保有株式、アラートが並ぶ。

| スマホ | PC |
|---|---|
| ![トップ画面 銘柄を選んだ状態 (スマホ)](../../images/screen/home-selected-mobile.png) | ![トップ画面 銘柄を選んだ状態 (PC)](../../images/screen/home-selected-desktop.png) |

### 保有株式もアラートもない銘柄

保有株式は「保有なし」、アラートは「アラートなし」になり、「追加」から登録できる。サマリーが取れない銘柄では、サマリーの欄に取得失敗の表示が出る。

| スマホ | PC |
|---|---|
| ![トップ画面 保有株式もアラートもない銘柄 (スマホ)](../../images/screen/home-no-holding-no-alert-mobile.png) | ![トップ画面 保有株式もアラートもない銘柄 (PC)](../../images/screen/home-no-holding-no-alert-desktop.png) |

### 保有株式の登録ダイアログ

保有株式の「追加」で開く。取引所とティッカーは選択中のものが入る。

| スマホ | PC |
|---|---|
| ![トップ画面 保有株式の登録ダイアログ (スマホ)](../../images/screen/home-holding-dialog-mobile.png) | ![トップ画面 保有株式の登録ダイアログ (PC)](../../images/screen/home-holding-dialog-desktop.png) |

### アラート設定ダイアログ

「買い追加」「売り追加」で開く。株価チャートを見ながら条件を決める。

| スマホ | PC |
|---|---|
| ![トップ画面 アラート設定ダイアログ (スマホ)](../../images/screen/home-alert-dialog-mobile.png) | ![トップ画面 アラート設定ダイアログ (PC)](../../images/screen/home-alert-dialog-desktop.png) |

### サマリーの詳細ダイアログ

サマリーの「詳細」で開く。確度の内訳と日足チャートを見られる。

| スマホ | PC |
|---|---|
| ![トップ画面 サマリーの詳細ダイアログ (スマホ)](../../images/screen/home-summary-dialog-mobile.png) | ![トップ画面 サマリーの詳細ダイアログ (PC)](../../images/screen/home-summary-dialog-desktop.png) |

### 保有株式の削除確認

その銘柄の売りアラートも合わせて削除されることを、確認の中に並べる。

| スマホ | PC |
|---|---|
| ![トップ画面 保有株式の削除確認 (スマホ)](../../images/screen/home-holding-delete-dialog-mobile.png) | ![トップ画面 保有株式の削除確認 (PC)](../../images/screen/home-holding-delete-dialog-desktop.png) |

### チャートの取得に失敗したとき

チャートの領域にエラーを出す。ほかの欄は表示する。

| スマホ | PC |
|---|---|
| ![トップ画面 チャートの取得に失敗したとき (スマホ)](../../images/screen/home-chart-error-mobile.png) | ![トップ画面 チャートの取得に失敗したとき (PC)](../../images/screen/home-chart-error-desktop.png) |

### 閲覧だけできるロール (`stock-viewer`)

追加・編集・削除のボタンと、管理画面へのリンクが出ない。

| スマホ | PC |
|---|---|
| ![トップ画面 閲覧だけできるロール (`stock-viewer`) (スマホ)](../../images/screen/home-viewer-mobile.png) | ![トップ画面 閲覧だけできるロール (`stock-viewer`) (PC)](../../images/screen/home-viewer-desktop.png) |

## つながり

```mermaid
flowchart TD
    N[ヘッダー] --> H[トップ画面]
    H -->|選択肢・チャート・サマリー| A1[取引所 API / ティッカー API<br/>チャート API / サマリー API]
    H -->|保有株式・アラートの<br/>読み込みと編集| A2[保有株式 API<br/>アラート API]
    H -->|クイックアクション| P[保有株式・アラート<br/>サマリー・管理の画面]
```

## 理由

### 4 つの情報を 1 画面に統合する

チャート、サマリー、保有株式、アラートを、トップ画面に並べる。

- 同じ銘柄の保有状況、アラート設定、最新のサマリーは、チャートを見るときに一緒に参照したくなる。別々の画面に置くと、画面を移るたびに見ている銘柄の文脈が切れる
- 銘柄を選ぶという 1 つの操作で、関連する情報がすべて切り替わる
- 保有株式とアラートは、専用の画面 ([保有株式画面](./holdings.md)、[アラート一覧画面](./alerts.md)) にも一覧があり、まとめて見る・絞り込むときはそちらを使う
- 情報が増えるため、モバイルでは縦に長くなる。最もよく使う情報を 1 か所に集めることを優先している

### 専用画面のダイアログを流用する

保有株式の登録・編集・削除、アラートの設定・削除、サマリーの詳細は、専用画面と同じダイアログで操作する。操作の画面を 2 つの画面で作り分けず、ダイアログの変更が全画面に反映されるようにするため。
