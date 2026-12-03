# stock-tracker

Stock Tracker は、株価のチャートとアラートの通知、保有株式の管理、翌営業日の確度の提示で、個人投資家の売買の判断を支えるサービス。目的と要件は [`docs/`](./docs/) にある。

運用ルール・skill・agent・docs の正本は [nagiyu-platform](https://github.com/nagiyu/nagiyu-platform) にある。

## 作った直後にやること

<!-- やり終えたら、この節は消す -->

### AWS と Environment

ロールができるまで CI は AWS に入れないので、ロールのスタックは、最初の 1 回だけ人が画面から作る。

1. `infra/` で、ロールのスタックのテンプレートを合成する: `npx cdk synth --context env=dev <接頭辞>GitHubActionsDev`
2. dev のアカウントの us-east-1 で、CloudFormation の画面からスタックを作る
    - スタック名は、合成したスタックの名前にそろえる
    - パラメータ `BootstrapVersion` は既定のまま
    - 「機能」で、IAM のカスタム名の承認 (`CAPABILITY_NAMED_IAM`) にチェックを入れる
    - ロール `<リポジトリ名>-github-actions-dev` と `-pr` ができる (サービス名ではなく、リポジトリ名から作られる)
3. Settings → Environments に `dev` を作り、変数 `AWS_ROLE_ARN` に dev のロールの ARN を置く
4. Settings → Secrets and variables → Actions → Variables (リポジトリの変数) に、`AWS_PR_ROLE_ARN` として pr のロールの ARN を置く。PR の Docker のビルドが、public ECR へのログインに使う。PR のジョブは Environment を使わないので、Environment ではなくリポジトリの変数にする
5. prod も、prod のアカウントで 1〜3 を同じように行う (`env=prod`、Environment `prod`)。pr のロールは dev のアカウントにだけできる
6. Actions から `deploy` を手で起動し、`mode: diff` で、変数とロールが正しいことを確かめる

### 版を持つ場所を決める

版は、今は web と batch の `package.json` がそれぞれ持ち、イメージの `APP_VERSION` もそれぞれから読む。リリースでどの版を使うかを決め、`deploy.yml`・`check.yml` と、下の「ブランチとリリース」を合わせる。

## 構成

| 場所 | 中身 |
|---|---|
| `core/` | web と batch が共有するロジック (`@nagiyu/stock-tracker-core`)。publish しない |
| `web/` | Next.js のアプリ (`@nagiyu/stock-tracker-web`)。Lambda で動かす |
| `batch/` | アラートの判定・日次サマリー・確度の算出などのバッチ (`@nagiyu/stock-tracker-batch`)。Lambda で動かす |
| `infra/` | AWS CDK のアプリ。ルートとは別の npm プロジェクト |
| `docs/` | 要件と仕様 |

core・web・batch は、ルートの `package.json` の npm workspaces で並べている。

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

## ブランチとリリース

進め方は nagiyu-platform の [ブランチの規約](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/branching.md) のとおり。このリポジトリで違う点だけを書く。

<!-- 版を持つ package.json を書く -->
- 版は、`package.json` の `version` で持つ。`release/vX.Y.Z` の `X.Y.Z` はこの版にそろえる
- develop と `integration/**` に入ると dev へ、master に入ると prod へ、`.github/workflows/deploy.yml` がデプロイする

## ライセンス

MIT と Apache-2.0 のどちらかを選んで使える (`MIT OR Apache-2.0`)。

- [MIT License](./MIT_LICENSE)
- [Apache License 2.0](./Apache_LICENSE)
