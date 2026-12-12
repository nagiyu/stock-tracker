---
sources:
  - infra/bin/app.ts
  - infra/lib/ecr-stack.ts
  - infra/lib/cloudfront-stack.ts
  - infra/lib/github-actions-stack.ts
  - .github/workflows/deploy.yml
sources_hash: ca1cb6a5adff97328edd6624634cfbe9970a02555b077f5578530d94fdf49362
---

# Stock Tracker のデプロイ先

Stock Tracker は、Web アプリ (Lambda の Function URL を CloudFront で配信) と、EventBridge のルールで定期的に起動するバッチ Lambda を AWS に載せる。dev と prod の両方にデプロイする。加えて、prod の取引所とティッカーを dev へ写す同期 ([dev への同期](../requirements/functional/dev-sync.md)) を持ち、その Lambda は dev に、prod のテーブルを読むロールは prod にだけ置く。

## ホスト名

| 環境 | ホスト名 |
|---|---|
| dev | `stock-tracker.dev.nagiyu.com` |
| prod | `stock-tracker.nagiyu.com` |

DNS レコードは、dev は CloudFront の基底スタックが、prod は shared の CNAME が作る。詳しくは nagiyu-platform の [DNS レコードの作り方](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/specs/deploy.md#dns-レコードの作り方) を参照。

## スタック

`infra/bin/app.ts` が、次の順に作る。環境は CDK の context `env` (既定は `dev`) で決まり、`{Env}` は `Dev` または `Prod`。dev と prod は別の AWS アカウントにある。

| 順 | スタック | 役割 | 含むリソース |
|---|---|---|---|
| 1 | `NagiyuStockTrackerSecrets{Env}` | シークレット | Secrets Manager のシークレット ([シークレット](./resource/secrets.md)) |
| 2 | `NagiyuStockTrackerWebECR{Env}` | Web アプリのイメージの置き場 | ECR リポジトリ |
| 3 | `NagiyuStockTrackerBatchECR{Env}` | バッチのイメージの置き場 | ECR リポジトリ |
| 4 | `NagiyuStockTrackerDynamoDB{Env}` | データの保存 | DynamoDB テーブル |
| 5 | `NagiyuStockTrackerSNS{Env}` | アラームの通知先 | SNS トピック |
| 6 | `NagiyuStockTrackerLambda{Env}` | Web アプリとバッチの実行 | Lambda (Web は Function URL つき) |
| 7 | `NagiyuStockTrackerCloudFront{Env}` | Web アプリの配信 | CloudFront、Route53 の ALIAS (dev のみ) |
| 8 | `NagiyuStockTrackerEventBridge{Env}` | バッチの起動 | EventBridge のルール |
| 9 | `NagiyuStockTrackerAlarms{Env}` | 監視 | CloudWatch アラーム |
| 10 | `NagiyuStockTrackerDevSyncECRDev` | 同期の Lambda のイメージの置き場 (dev のみ) | ECR リポジトリ |
| 11 | `NagiyuStockTrackerDevSyncDev` | 同期の実行と起動 (dev のみ) | Lambda、EventBridge Scheduler のスケジュール ([同期の実行環境](./resource/dev-sync-runtime.md))。DevSync ECR のスタックに依存する |
| 12 | `NagiyuStockTrackerDevSyncSourceReaderProd` | 同期が prod のテーブルを読むためのロール (prod のみ) | IAM ロール ([dev-sync の読み取りロール](./resource/dev-sync-source-reader.md)) |
| 13 | `NagiyuStockTrackerGitHubActions{Env}` | このリポジトリの GitHub Actions が AWS に入るためのロール | IAM ロール (dev のアカウントは `stock-tracker-github-actions-dev` と `-pr`、prod のアカウントは `-prod`) |

CloudFront のスタックは `us-east-1` に固定する (CloudFront の制約)。ほかのスタックのリージョンは、環境変数 `CDK_DEFAULT_REGION` で、未設定なら `us-east-1`。

### GitHub Actions のロール

ロールは、同じ名前の GitHub Environment (`dev` / `prod`) のジョブか、PR のジョブ (`-pr`) だけが引き受けられる。権限は、デプロイが実際に使う操作を、このサービスの資材に絞っている。同じアカウントのロールには同じ権限が付く。

| 権限 | 使うところ |
|---|---|
| CDK の bootstrap のロール (`cdk-hnb659fds-*`) の引き受け | `cdk diff` と `cdk deploy` |
| `nagiyu-stock-tracker-web-ecr-{env}` と `-batch-ecr-{env}`、dev は `-dev-sync-ecr-dev` への push (push の最後に確かめるマニフェストの読み取りを含む) と、ECR のログイン | イメージの push |
| `nagiyu-auth-nextauth-secret-{env}`、`nagiyu-stock-tracker-vapid-{env}`、`nagiyu-stock-tracker-finnhub-api-key-{env}` の `secretsmanager:GetSecretValue` | `cdk diff` と `cdk deploy` に渡す context |
| `NagiyuStockTracker*` のスタックの `cloudformation:DescribeStacks` | スタックの出力の読み取り |
| public ECR のログイン | イメージのビルド (ベースイメージの pull) |

自分の資材の外に及ぶのは、auth の NextAuth のシークレットの読み取りだけである。

ロールができるまで CI は AWS に入れないため、スタックを最初に作るときは、合成したテンプレートを人が CloudFormation の画面から上げる。

## デプロイの流れ

`.github/workflows/deploy.yml` が行う。

| 項目 | 内容 |
|---|---|
| トリガー | develop・`integration/**`・master への push (文書と docs のサイト・テスト・検査と点検と docs の公開のワークフローなど、デプロイする資材に関わらないものだけの変更では走らない)。手動実行 (環境と、差分を見るだけ (`diff`) かデプロイまで行う (`deploy`) かを選ぶ。dev へデプロイするときは、対象の PR 番号と、ロックを持ち越すかを渡す。デプロイせずにロックを持ち越しへ付け替えるだけ (`hold-only`) も選べる) |
| デプロイ先の環境 | 手動実行は選んだ環境。master への push は prod、それ以外の push は dev |
| AWS の認証 | デプロイ先の環境と同じ名前の GitHub Environment の変数 `AWS_ROLE_ARN` のロール |
| 並行実行 | 環境ごとに直列化する。実行中の run は止めず、待機中は最新だけ残す。dev のロックの判定と書き込みも、この直列化の中で行う |
| dev の排他 | dev へのデプロイは、ロックで、ほかのブランチのデプロイと排他する (下の「dev のロック」) |
| イメージのタグ | コミットの SHA。web・batch・dev-sync で同じ |
| 版 | web と batch の、それぞれの `package.json` の `version`。イメージのビルドの `APP_VERSION` に渡す。CDK に渡す `APP_VERSION` は web の版。dev-sync は版を使わず、空を渡す |

```mermaid
flowchart TD
    A[diff<br/>dev のロック・全スタックの差分] --> B[infrastructure-base<br/>ロール・ECR・Secrets]
    B --> C[build<br/>web・batch・dev-sync のイメージ]
    C --> D[infrastructure-app<br/>全スタック]
    D --> E[verify<br/>ヘルスチェック]
```

| ジョブ | 内容 |
|---|---|
| `diff` | dev へデプロイするときは、先にロックを取る (下の「dev のロック」)。シークレットを取り出し、全スタックの `cdk diff` をログに残す。手動実行で `diff` を選んだときは、ここで終わる |
| `infrastructure-base` | ロール・Web ECR・Batch ECR・Secrets のスタックと、dev では DevSync ECR のスタックをデプロイする。ロールに足した権限が、同じ実行の後続のジョブから効くよう、ロールのスタックを先に置く |
| `build` | ECR のスタックの出力からリポジトリを取り出し、web と batch のイメージ (dev では dev-sync のイメージも) を並行してビルドして push する。prod には dev-sync の ECR が無いので、prod では dev-sync を外す |
| `infrastructure-app` | シークレットを取り出し、全スタックをデプロイする (`--all`) |
| `verify` | CloudFront のスタックの出力からディストリビューションのドメイン名を取り出し、そのドメインの `/api/health` が 200 を返すまで確かめる。dev では、載せたブランチとコミットを、ロックの置き場の `stock-tracker/current` に書く |

シークレットの値は、CDK の context で渡す ([シークレット](./resource/secrets.md#環境変数))。渡さないと仮の値 `PLACEHOLDER` で合成される。

CloudFront のキャッシュ削除は行わない。

### dev のロック

dev へのデプロイ (push と、手動実行の `deploy`) と、手動実行の `hold-only` では、`diff` の初めに nagiyu-workflows の dev のロックの部品を呼ぶ。ロックの置き場は dev のアカウントの S3 バケット `nagiyu-dev-lock` で、キーの形と部品の振る舞いは [nagiyu-workflows の dev のロック](https://github.com/nagiyu/nagiyu-workflows/blob/develop/docs/dev-lock.md) にある。手動実行の `diff` と、prod へのデプロイでは、ロックを使わない。

| 場面 | 振る舞い |
|---|---|
| push で、先頭のコミットをマージコミットに持つ PR を引けない | デプロイせずに、成功で終わる (`diff` の後続のジョブは走らない) |
| ほかのブランチのロックがある | 持ち主を警告に出し、デプロイせずに、成功で終わる。ロックが消えたら、手動実行で流し直す |
| 手動実行 | 渡した PR 番号をロックの持ち主にし、実行したブランチの最新を載せる。持ち越しを選ぶと、ロックのキーを `pr-{PR 番号}.hold` にする |
| 手動実行の `hold-only` | デプロイせずに、渡した PR 番号のロックを持ち越しに付け替える。環境は dev を選ぶ (prod を選ぶと失敗する) |
| develop で走る | ロックを取る前に、マージ元の integration のロックを、持ち越しを含めてすべて消す |

ロックで止まっても run は成功で終わるので、dev に載ったかは、run の色ではなく `stock-tracker/current` で確かめる。

ロックへの読み書きは、dev のロール (`stock-tracker-github-actions-dev`) で行う。権限はロックのバケットのポリシーが与えるので、ロールのスタックには足さない ([dev のロックの置き場](https://github.com/nagiyu/nagiyu-shared-infra/blob/develop/docs/specs/resource/dev-lock.md))。
