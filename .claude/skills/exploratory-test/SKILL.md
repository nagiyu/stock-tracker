---
name: exploratory-test
description: Stock Tracker の探索的テストの、サービスに固有の部分。探索的テストの Issue を進めるとき、Stock Tracker をローカルで起動してブラウザで探索するとき、探索担当のサブエージェントに Stock Tracker の起動の手順と勘所を渡すときに使う。探索担当に渡すパス、起動の手順と勘所を持つ。
---

# 探索的テスト (Stock Tracker)

進め方の指針 (準備、探索担当の回し方、後片付け、起票の進め方、探索担当への共通の指示) は、nagiyu-platform の [`exploratory-test`](https://github.com/nagiyu/nagiyu-platform/blob/develop/.claude/skills/exploratory-test/SKILL.md) スキルにある。nagiyu-platform を `add_repo` で足し (読み取りだけでよい)、develop ブランチのそのスキルを読んで進める。このスキルは、指針の言う「サービスのスキル」にあたる。

記号の意味は次のとおり。

- `<ROOT>`: リポジトリルート
- `<W>`: web に割り当てたポート

## 探索担当に渡すパス

| 記号 | 値 |
|---|---|
| `<web ディレクトリ>` | `<ROOT>/web` |
| `<docs ディレクトリ>` | `<ROOT>/docs` |
| `<CI ワークフロー>` | `<ROOT>/.github/workflows/check.yml` |

## 起動の手順

起動の形は、指針の共通の指示の「起動手順」の手順 3 を基本にし、ここでは「事前のビルド」と「`.env.test` に足す環境変数」だけを書く。足した環境変数は `.env.test` の値より優先される。

事前のビルド: `npm run build --workspace=@nagiyu/stock-tracker-core`

`.env.test` のまま動く。足す環境変数は無く、偽のサーバーも要らない (`USE_IN_MEMORY_DB=true` で、インメモリの DB を使う)。

## 勘所

- ロールは `x-test-user-roles` ヘッダ (stock-viewer / stock-user / stock-admin)。
- `/api/test/reset` で初期化できる。seed は exchanges / tickers / holdings / alerts で、各リポジトリの `create` の入力をそのまま渡す。
    - alerts は `conditions` ではなく `conditionList` (配列) と `subscription` を渡す。`userId` は `test-user-id`。
    - holdings も `userId: "test-user-id"` が要る。
    - exchanges に `market: "JP" | "US"` を付ける。付けないと、保有株式の登録フォームの通貨の初期値が空になる。
    - exchanges には `priceSource: "tradingview"` も要る。付けないと reset が 500 になり、壊れたレコードがストアに残って、取引所を読む API が失敗し続ける。正しい seed で reset し直せば戻る。
- DailySummary は seed できない。サマリーの一覧と詳細は、`**/api/summaries` と `**/api/forecasts/**` を `page.route` で差し替えれば探索できる。応答の形は `tests/e2e/summary-display.spec.ts` の `buildSummariesResponse` にある。
- トップで銘柄を切り替えたときの競合は、`**/api/holdings/tickers/*` などを `page.route` で数秒遅らせると再現できる。
- アラートの作成には Web Push の購読のモックが要る (`tests/e2e/alert-management.spec.ts` の `mockPushSubscription`)。
- アラート設定のダイアログは、開くたびにチャートを取りにいく。チャートを見ないなら、`**/api/chart/**` を `page.route` で固定の応答にしておくと、TradingView の待ち時間とノイズが減る。スマホの幅では、入力欄の多くがチャートの下にあるので、撮る前に `scrollIntoViewIfNeeded` する。
- チャート (TradingView) は TSE (例: `TSE:7203`) なら取得できる。NASDAQ は API キーを `NASDAQ` にする (`NSDQ` は無効)。
- 「サマリー更新」は、実在する dev の Lambda を呼びにいく。ローカルでは権限が無く 500 になるが、押さないか、route でモックする。
- seed の tickers には `tickerId` を自分で渡す (`{取引所の API キー}:{シンボル}` にそろえる)。exchanges の取引時間は、`start` と `end` をトップレベルに置く。
- 権限なしのロールは、`x-test-user-roles` に関係の無い文字列を入れれば作れる。
- Node は 26 が要る (`package.json` の `engines`)。コンテナの既定の node が 26 でなければ、`npm ci` が `notsup` で止まる。nodejs.org から 26 の Linux 版を取り、セッションの一時ディレクトリに展開して `PATH` の先頭に置く。探索担当にも、その `PATH` を渡す。
- スクリーンショットの左下に、Next.js の dev の「N」のバッジと「1 Issue」などの表示が写る。クライアントが `console.error` を出すと出るもので、`next dev` だけの表示である。

### 勘所の足し方

探索担当が返す「このサービスを探索するときの勘所」のうち、次回の手戻りを減らすものを、この節に足す。コードや既存の E2E を読めば分かることは足さない。足すときは、探索的テストの Issue の対応として、このファイルを変える Draft の PR を出す。
