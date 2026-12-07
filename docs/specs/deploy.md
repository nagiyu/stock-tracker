---
sources:
  - infra/bin/app.ts
  - infra/lib/cloudfront-stack.ts
  - infra/lib/github-actions-stack.ts
  - .github/workflows/deploy.yml
sources_hash: e9347c0a0d6c4d5ceae969c07e8a2b494b55878912e73ff117e61f8776ed61f5
---

# Stock Tracker のデプロイ先

Stock Tracker は、Web アプリ (Lambda の Function URL を CloudFront で配信) と、EventBridge のルールで定期的に起動するバッチ Lambda を AWS に載せる。dev と prod の両方にデプロイする。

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
| 10 | `NagiyuStockTrackerGitHubActions{Env}` | このリポジトリの GitHub Actions が AWS に入るためのロール | IAM ロール (dev のアカウントは `stock-tracker-github-actions-dev` と `-pr`、prod のアカウントは `-prod`) |

CloudFront のスタックは `us-east-1` に固定する (CloudFront の制約)。ほかのスタックのリージョンは、環境変数 `CDK_DEFAULT_REGION` で、未設定なら `us-east-1`。

### GitHub Actions のロール

ロールは、同じ名前の GitHub Environment (`dev` / `prod`) のジョブか、PR のジョブ (`-pr`) だけが引き受けられる。権限は、デプロイが実際に使う操作を、このサービスの資材に絞っている。どのロールにも同じ権限が付く。

| 権限 | 使うところ |
|---|---|
| CDK の bootstrap のロール (`cdk-hnb659fds-*`) の引き受け | `cdk diff` と `cdk deploy` |
| `nagiyu-stock-tracker-web-ecr-{env}` と `-batch-ecr-{env}` への push (push の最後に確かめるマニフェストの読み取りを含む) と、ECR のログイン | イメージの push |
| `nagiyu-auth-nextauth-secret-{env}`、`nagiyu-stock-tracker-vapid-{env}`、`nagiyu-stock-tracker-finnhub-api-key-{env}` の `secretsmanager:GetSecretValue` | `cdk diff` と `cdk deploy` に渡す context |
| `NagiyuStockTracker*` のスタックの `cloudformation:DescribeStacks` | スタックの出力の読み取り |
| public ECR のログイン | イメージのビルド (ベースイメージの pull) |

自分の資材の外に及ぶのは、auth の NextAuth のシークレットの読み取りだけである。

ロールができるまで CI は AWS に入れないため、スタックを最初に作るときは、合成したテンプレートを人が CloudFormation の画面から上げる。

## デプロイの流れ

`.github/workflows/deploy.yml` が行う。

| 項目 | 内容 |
|---|---|
| トリガー | develop・`integration/**`・master への push (文書と docs のサイト・テスト・検査と点検と docs の公開のワークフローなど、デプロイする資材に関わらないものだけの変更では走らない)。手動実行 (環境と、差分を見るだけ (`diff`) かデプロイまで行う (`deploy`) かを選ぶ) |
| デプロイ先の環境 | 手動実行は選んだ環境。master への push は prod、それ以外の push は dev |
| AWS の認証 | デプロイ先の環境と同じ名前の GitHub Environment の変数 `AWS_ROLE_ARN` のロール |
| 並行実行 | 環境ごとに直列化する。実行中の run は止めず、待機中は最新だけ残す |
| イメージのタグ | コミットの SHA。web と batch で同じ |
| 版 | web と batch の、それぞれの `package.json` の `version`。イメージのビルドの `APP_VERSION` に渡す。CDK に渡す `APP_VERSION` は web の版 |

```mermaid
flowchart TD
    A[diff<br/>全スタックの差分] --> B[infrastructure-base<br/>ロール・ECR 2 つ・Secrets]
    B --> C[build<br/>web と batch のイメージ]
    C --> D[infrastructure-app<br/>全スタック]
    D --> E[verify<br/>ヘルスチェック]
```

| ジョブ | 内容 |
|---|---|
| `diff` | シークレットを取り出し、全スタックの `cdk diff` をログに残す。手動実行で `diff` を選んだときは、ここで終わる |
| `infrastructure-base` | ロール・Web ECR・Batch ECR・Secrets のスタックをデプロイする。ロールに足した権限が、同じ実行の後続のジョブから効くよう、ロールのスタックを先に置く |
| `build` | ECR のスタックの出力からリポジトリを取り出し、web と batch のイメージを並行してビルドして push する |
| `infrastructure-app` | シークレットを取り出し、全スタックをデプロイする (`--all`) |
| `verify` | CloudFront のスタックの出力からディストリビューションのドメイン名を取り出し、そのドメインの `/api/health` が 200 を返すまで確かめる |

シークレットの値は、CDK の context で渡す ([シークレット](./resource/secrets.md#環境変数))。渡さないと仮の値 `PLACEHOLDER` で合成される。

CloudFront のキャッシュ削除は行わない。
