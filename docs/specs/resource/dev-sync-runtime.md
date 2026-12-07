---
sources:
  - infra/lib/dev-sync-stack.ts
  - infra/lib/dev-sync-manifest.ts
  - infra/lib/dev-sync-names.ts
  - dev-sync/Dockerfile
sources_hash: 6f0bb722b1558781bbe99ea2b87e67c655dac2d81eda1b8d24f470bb0bd8c73a
---

# 同期の実行環境

prod のテーブルを dev へコピーする Lambda 関数と、その実行ロール、ジョブごとに関数を起動する EventBridge Scheduler のスケジュール。ジョブはマニフェストに並べて宣言する。dev アカウントにだけ作る。

## リソース

| 名前 | 種類 | 用途 |
|---|---|---|
| `nagiyu-stock-tracker-dev-sync-dev` | Lambda 関数 (ECR イメージ) | [同期バッチ](../batch/dev-sync.md)。1 回の起動で 1 ジョブを処理する |
| `nagiyu-stock-tracker-dev-sync-dev-execution` | IAM ロール | 関数の実行ロール |
| 名前は CDK が決める | IAM ロール | Scheduler が関数を起動するためのロール |
| `nagiyu-stock-tracker-dev-sync-{添字}` | EventBridge Scheduler のスケジュール | ジョブ 1 件につき 1 つ。添字はマニフェストでの位置 (0 から) |
| `/aws/lambda/nagiyu-stock-tracker-dev-sync-dev` | CloudWatch Logs のロググループ | 関数のログ |

- スタックは `NagiyuStockTrackerDevSyncDev`。関数のイメージの置き場は `NagiyuStockTrackerDevSyncECRDev` の ECR リポジトリ ([デプロイ先](../deploy.md))
- 関数の設定のうち、下で触れないものは [Lambda 関数の共通部品](https://github.com/nagiyu/nagiyu-infra-common/blob/develop/docs/lambda-function.md)のとおり
- スタックの Output は、`SyncFunctionArn`、`SyncFunctionName`、`ManifestEntryCount` (マニフェストのジョブ数)

## 設定値

### Lambda 関数

[Lambda 関数の共通部品](https://github.com/nagiyu/nagiyu-infra-common/blob/develop/docs/lambda-function.md)の既定値との差分は次のとおり。

| 項目 | 値 |
|---|---|
| メモリ | 256 MB |
| タイムアウト | 15 分 |
| イメージ | `dev-sync/Dockerfile` でビルドする。ベースは AWS Lambda の Node.js 26 のイメージ |
| 起動するハンドラー (`cmd`) | `dev-sync/dist/src/sync-handler.handler` |
| 実行ロール | このスタックで作る (下の「権限」) |

- 表にない項目は、共通部品の既定のまま。タグの `Service` は `stock-tracker-dev-sync`
- エラーイベントのテーブルへの書き込みは、共通部品の既定のまま有効。失敗は [同期バッチ](../batch/dev-sync.md)の「失敗したとき」のとおり報告される

### スケジュール

| 項目 | 値 |
|---|---|
| 名前 | `nagiyu-stock-tracker-dev-sync-{添字}` |
| 式 | マニフェストの `schedule` |
| `flexibleTimeWindow` | OFF |
| 状態 | ENABLED |
| 起動先 | 同期の Lambda 関数 (Scheduler のロールで起動する) |
| input | ジョブ設定の JSON。`sourceTable`、`destTable`、`strategy`、`delete`、と、あれば `scope`、`gsi` |

- スケジュールは、dev アカウントの既定のスケジュールグループに入る。名前はグループの中で一意で、64 文字までなので、サービスの名前と添字だけで作る

### ジョブ

マニフェストに、今は 2 件ある。戦略の意味は[同期戦略](../term/sync-strategy.md)にある。

| コピー元 (prod) | コピー先 (dev) | 戦略 | 対象の PK | 削除 | スケジュール |
|---|---|---|---|---|---|
| `nagiyu-stock-tracker-main-prod` | `nagiyu-stock-tracker-main-dev` | `mirror` | `EXCHANGE#` で始まる (取引所) | `on` | `rate(1 day)` |
| `nagiyu-stock-tracker-main-prod` | `nagiyu-stock-tracker-main-dev` | `mirror` | `TICKER#` で始まる (ティッカー) | `on` | `rate(1 day)` |

- 対象は取引所 (`EXCHANGE#`) とティッカー (`TICKER#`) だけ ([単一テーブル](../data/main-table.md))。利用者ごとのデータ (`USER#` 系の保有株式とアラート) は対象外
- 日次サマリー (`SUMMARY#`) と確度 (`FORECAST#`、`MARKETFORECAST#`、`MODEL#`、`PERF#`) も対象外。PK の接頭辞が上の 2 つに当たらないので、範囲に入らない。dev のバッチが自分で作る
- 削除 `on` は、prod で削除された取引所とティッカーを、dev からも消すため。削除の範囲も、それぞれの接頭辞の中に限られる
- 2 件とも、同じテーブルを全件走査する。DynamoDB は絞り込む前に読むので、読む量は対象の件数ではなくテーブル全体の大きさで決まる

### 合成時の検査

マニフェストの `destTable` が `-dev` で終わらないジョブがあると、CDK の合成 (synth) を中止する。同じ検査を、関数の実行時にも行う ([同期バッチ](../batch/dev-sync.md))。

- 合成時に止めるのは、prod のテーブルへの書き込み権限が、合成の時点で発行されること自体を防ぐため
- 実行時にも止めるのは、ジョブ設定を手で渡して関数を呼ばれたときに、合成時の検査では防げないため

## 環境変数

| 名前 | 意味 | 値の出どころ |
|---|---|---|
| `NODE_ENV` | 実行環境の名前 | `dev` |
| `SOURCE_READER_ROLE_ARN` | prod のテーブルを読むために引き受けるロールの ARN | [dev-sync の読み取りロール](./dev-sync-source-reader.md)の ARN。prod アカウントの ID とロール名の定数から、スタックが組み立てる |
| `ERROR_EVENTS_TABLE_NAME` | エラーイベントの書き込み先 | `nagiyu-error-events-dev`。共通部品が設定する |

## 権限

### 実行ロール

`nagiyu-stock-tracker-dev-sync-dev-execution`。Lambda が引き受ける。

| 対象 | 許可する操作 |
|---|---|
| prod の読み取りロール (`SOURCE_READER_ROLE_ARN`) | `sts:AssumeRole` だけ。prod のテーブルへ直接の権限はない |
| コピー先テーブル (マニフェストの `destTable`) | `dynamodb:PutItem` |
| コピー先テーブルのうち、削除 `on` のジョブのもの | `dynamodb:DeleteItem`、`dynamodb:Scan` |
| エラーイベントのテーブル | `dynamodb:PutItem` (共通部品の既定) |
| ログ | AWS 管理ポリシー `AWSLambdaBasicExecutionRole` |

- 権限はコピー先のテーブル単位 (インデックスは含まない) で、マニフェストの内容から決まる。マニフェストにないテーブルへ手で書き込むジョブは、権限エラーになる
- ロール名は、prod の読み取りロールの信頼ポリシーが条件に使う。名前を変えると、AssumeRole できなくなる

### Scheduler のロール

`scheduler.amazonaws.com` が引き受ける。許可する操作は、同期の Lambda 関数への `lambda:InvokeFunction` だけ。

## 理由

- ジョブをマニフェストで宣言するのは、同期の対象を足す作業を、マニフェストへの追加で終わらせるため。スケジュールと権限 (コピー先の書き込みと、prod 側の読み取り) は、マニフェストから生成される
- 権限を次のように分けて、prod を壊さないことを最優先にしている
    - prod には読むだけにする。実行ロールは、prod のテーブルへの権限を持たず、prod 側の読み取りロールの引き受けだけを持つ。prod への書き込みの権限は、そもそも発行しない
    - コピー先は dev のテーブルに限る。合成時と実行時の両方で `-dev` で終わることを検査する (理由は「合成時の検査」)
    - 削除の権限は、削除するジョブのコピー先にだけ付ける。削除しないジョブのコピー先に、余計な権限を与えない

## 手順

### 同期の対象を足す

1. 写すべきデータかを、nagiyu-platform の [dev 環境のデータ](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/dev-data.md)の分類で判断する。利用者ごとのデータは写さない
2. `infra/lib/dev-sync-manifest.ts` の `MANIFEST` に、ジョブ (コピー元・コピー先・戦略・削除・スケジュール) を足す。コピー先は `-dev` で終わるテーブルにする。戦略は[同期戦略](../term/sync-strategy.md)の「選び方」で決める
    - `mirror` の `scope.pkPrefix` は、マニフェストの型では省略できるが、実行時の検証では必須である。省略すると検証で失敗する。PK で絞らないときは、空文字を指定する
3. コピー元が新しいテーブルなら、prod へリリースするまで、そのジョブの読み取りは権限エラーで失敗する。読み取りロールの対象は、マニフェストから prod へのデプロイで作られる ([dev-sync の読み取りロール](./dev-sync-source-reader.md))
4. develop・`integration/**` に入れると、dev へデプロイされる ([デプロイ先](../deploy.md))。足した直後は、スケジュールを待たずに[同期バッチ](../batch/dev-sync.md)の「手順」で手で流して確かめられる
