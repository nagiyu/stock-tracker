---
sources:
  - infra/lib/dev-sync-source-reader-stack.ts
  - infra/lib/dev-sync-names.ts
  - infra/lib/dev-sync-manifest.ts
sources_hash: 16480ef255391854f4484c16a4eac32c90d6c4b3e8926fcd7e520b1b596b9337
---

# dev-sync の読み取りロール

dev アカウントの dev-sync の Lambda が、prod アカウントの DynamoDB テーブルを読むために引き受ける IAM ロール。prod アカウントにだけ作る。

## リソース

| 名前 | 種類 | 置くアカウント | 用途 |
|---|---|---|---|
| `nagiyu-stock-tracker-dev-sync-source-reader` | IAM ロール | prod | dev-sync が prod のテーブルを読むときの身元。読み取りの権限しか持たない |

- スタックは `NagiyuStockTrackerDevSyncSourceReaderProd` で、prod へのデプロイで作られる ([デプロイ先](../deploy.md))
- スタックの Output `SourceReaderRoleArnExport` に、ロールの ARN を出す。dev 側の Lambda は、この Output を参照せず、ロール名から組み立てた ARN を環境変数で受け取る ([同期の実行環境](./dev-sync-runtime.md))
- prod と dev のアカウント ID と、このロールと dev 側の実行ロールの名前は、両方のスタックが同じ定数を使う。名前が食い違って引き受けられなくなることがない

## 信頼ポリシー

| 項目 | 値 |
|---|---|
| 信頼する主体 | dev アカウントのアカウントプリンシパル |
| 条件 | `aws:PrincipalArn` が `nagiyu-stock-tracker-dev-sync-dev-execution` (dev-sync の Lambda の実行ロール) の ARN と等しい (`ArnEquals`) |

条件により、dev アカウントのうち、dev-sync の実行ロールだけがこのロールを引き受けられる。最大セッション時間は指定しない。

## 権限

| 対象 | 許可する操作 |
|---|---|
| マニフェストのコピー元のテーブルと、そのインデックスすべて (`{テーブルの ARN}/index/*`) | `dynamodb:Scan`、`dynamodb:Query`、`dynamodb:GetItem` |

- 対象のテーブルは、マニフェストのコピー元 (`sourceTable`) の一覧から作る。今は `nagiyu-stock-tracker-main-prod` の 1 つだけである (マニフェストの 2 件が同じテーブルを読む)
- テーブルごとに 1 つの文 (`AllowReadTable…`) を持つ
- 書き込み・削除の操作は許さない

## 理由

- AssumeRole でアカウントの境界を越えるのは、対象のテーブルが AWS マネージドキーで暗号化されているため。DynamoDB のリソースポリシーでクロスアカウントの読み取りを許可する方法が使えない
- ロールを prod 側に置くのは、読み取られるデータを持つアカウントの側で、ロールと権限を管理するため。prod のデータへの経路を、prod 側だけで把握できる
- prod への入口をこの 1 ロールに絞る。dev 側の実行ロールが持つのは、このロールを引き受ける権限だけである。dev アカウントを prod に依存させない方針は、nagiyu-platform の [AWS アカウントとアクセス](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/aws-accounts.md)にある
- 信頼ポリシーの主体を、実行ロールの ARN の直書きにせず、アカウントのプリンシパルと `aws:PrincipalArn` の条件にする。IAM は、存在しないロールをプリンシパルに書くとロールの作成を拒否する。条件にしておけば、prod へのデプロイで、このロールを dev の実行ロールより先に作れる
- 対象のテーブルをマニフェストから作るのは、マニフェストにコピー元を足したときに、読み取りの許可を足し忘れないため。ただし、このロールは prod へのデプロイでしか更新されないので、新しいコピー元のジョブは、prod へリリースするまで読み取りの権限エラーで失敗する
