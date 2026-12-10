# stock-tracker

Stock Tracker は、株価のチャートとアラートの通知、保有株式の管理、翌営業日の確度の提示で、個人投資家の売買の判断を支えるサービス。目的と要件は [`docs/`](./docs/) にある。

運用ルール・skill・agent・docs の正本は [nagiyu-platform](https://github.com/nagiyu/nagiyu-platform) にある。

## 構成

| 場所 | 中身 |
|---|---|
| `core/` | web と batch が共有するロジック (`@nagiyu/stock-tracker-core`)。publish しない |
| `web/` | Next.js のアプリ (`@nagiyu/stock-tracker-web`)。Lambda で動かす |
| `batch/` | アラートの判定・日次サマリー・確度の算出などのバッチ (`@nagiyu/stock-tracker-batch`)。Lambda で動かす |
| `dev-sync/` | prod の DynamoDB の取引所と銘柄を dev へ写す同期 (`@nagiyu/stock-tracker-dev-sync`)。Lambda で動かし、dev にだけデプロイする |
| `infra/` | AWS CDK のアプリ。ルートとは別の npm プロジェクト |
| `.claude/skills/exploratory-test/` | 探索的テストの、サービスに固有の部分 (起動の手順と勘所)。進め方の指針は nagiyu-platform の `exploratory-test` スキルにある |
| `capture/` | 画面の仕様 (`docs/specs/screen/`) に載せるスクリーンショットを撮る仕組み。ルートとは別の npm プロジェクト |
| `docs-site/` | `docs/` を GitHub Pages に公開する VitePress のサイト。ルートとは別の npm プロジェクト |
| `docs/` | 要件と仕様 |

core・web・batch・dev-sync は、ルートの `package.json` の npm workspaces で並べている。

## 開発

```sh
npm ci
npm run build --workspace=@nagiyu/stock-tracker-core  # web と batch は、ビルドした core を使う
npm run lint
npm run format:check
npm run test:coverage --workspace=@nagiyu/stock-tracker-web  # カバレッジがしきい値を下回ると失敗する
npm run test:e2e --workspace=@nagiyu/stock-tracker-web
```

core の契約テスト (`test:contract`) は、DynamoDB Local と、`infra/` の `npm ci` が要る。

`infra/` は `infra/` の中で `npm ci` してから、各 script を使う。

PR では `.github/workflows/check.yml` が検査を流す。

### web をローカルで起動する

E2E と同じく、`web/.env.test` を読ませて起動する。インメモリの DB (`USE_IN_MEMORY_DB`) とテストのユーザー (`SKIP_AUTH_CHECK`・`TEST_USER_ROLES`) を使うので、AWS と auth が無くても画面を触れる。`npm run dev` (`next dev`) は `.env.test` を読まないので、そのままでは DynamoDB に向かう。

```sh
npm ci
npm run build --workspace=@nagiyu/stock-tracker-core
cd web
NODE_ENV=development DOTENV_CONFIG_PATH=.env.test NODE_OPTIONS="--require dotenv/config" npm run dev
```

- http://localhost:3000 で開く。ポートを変えるときは `npm run dev -- -p 3100` のように渡す
- `dotenv` は、すでにある環境変数を上書きしない。`NODE_ENV=development` を先に付けて、`.env.test` の `NODE_ENV=test` を避ける
- `node --env-file` では起動できない。Next.js が子のプロセスへ `NODE_OPTIONS` で引き継ぐところで、`--env-file= is not allowed in NODE_OPTIONS` で止まる
- データは空で始まる。`POST /api/test/reset` で初期化し、seed を渡せる (`web/app/api/test/reset/`)
- ロールは、リクエストの `x-test-user-roles` ヘッダ (`stock-viewer`・`stock-user`・`stock-admin`) で変えられる

## 画面の撮影

`docs/images/screen/` の画像は、手で撮らず、`capture/` で撮る。web をビルドして起動し、インメモリの DB と差し替えた API の応答で状態を作って、スマホと PC の幅で撮る。web を動かすため、ルートと `capture/` の両方で `npm ci` が要る。

```sh
npm ci
npm run build --workspace=@nagiyu/stock-tracker-core
cd capture
npm ci
npm run capture                      # 全部の画面を撮り直す
npm run capture -- --screen tickers  # 画面を絞る (繰り返して複数指定できる)
```

| 環境変数 | 使いどころ |
|---|---|
| `CAPTURE_OUT_DIR` | 出力先を変える。撮り直して差分が出ないかを、今の画像と比べるとき |
| `CAPTURE_BASE_URL` | web を起動せず、その URL を撮る。シナリオを試すとき |
| `CAPTURE_CHROMIUM_PATH` | Playwright の版に合うブラウザが無い環境で、ほかの Chromium を使う |

- 画面と状態は `capture/src/stock-tracker.ts`、データは `capture/src/stock-tracker-data.ts` にある。状態を足したら、画面の仕様の「画面の見た目」にも同じ名前で足す
- ファイル名は `<画面>-<状態>-<端末>.png` で、画面の名前は `docs/specs/screen/` の文書の名前にそろえる
- 同じ環境なら同じ画像になるよう、見た目を固定している。ブラウザの版やフォントが違うと、文字の幅が変わって、折り返しの位置がずれることがある。差分が出たら、画面を変えたせいか、環境のせいかを分けてから載せる

## docs のサイト

`docs/` の文書は、`develop` と `integration/**` に入ると、`.github/workflows/docs-pages-deploy.yml` が https://nagiyu.github.io/stock-tracker/ に公開する。手元で見るときは、`docs-site/` で依存を入れて開く。

```sh
cd docs-site
npm ci
npm run dev
```

文書は `docs/layout.json` の配置のどれかに置く。当たらない場所に置くと、PR の検査とサイトのビルドが落ちる。

## ブランチとリリース

進め方は nagiyu-platform の [ブランチの規約](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/branching.md) のとおり。このリポジトリで違う点だけを書く。

- 版は、web と batch の `package.json` の `version` で、それぞれ持つ。`release/vX.Y.Z` の `X.Y.Z` は web の版にそろえる。デプロイで `APP_VERSION` として渡り、`/api/health` に出る版である
- develop と `integration/**` に入ると dev へ、master に入ると prod へ、`.github/workflows/deploy.yml` がデプロイする

## ライセンス

MIT と Apache-2.0 のどちらかを選んで使える (`MIT OR Apache-2.0`)。

- [MIT License](./MIT_LICENSE)
- [Apache License 2.0](./Apache_LICENSE)
