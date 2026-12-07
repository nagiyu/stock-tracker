---
sources: []
---

# dev への同期

prod が正の取引所とティッカーのマスタを、定期に dev へ写す。dev を日常利用の場にしたときに、prod と同じ取引所と銘柄を dev で選べ、dev のバッチも同じ銘柄を対象にできるようにするためである。dev を日常利用の場にする方針と、写すデータの分類は、nagiyu-platform の [dev 環境のデータ](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/dev-data.md)にある。

## 要件

- 取引所とティッカー ([単一テーブル](../../specs/data/main-table.md)の Exchange と Ticker。マスタは[取引所・ティッカーの管理](master-data.md)で管理する) を、1 日 1 回、prod から dev へ写す ([同期バッチ](../../specs/batch/dev-sync.md))
- prod で削除した取引所とティッカーは、dev からも消す ([同期戦略](../../specs/term/sync-strategy.md))
- 何回・いつ流しても同じ結果になる。定期の実行と手で流す実行のどちらも同じである
- dev で写した取引所とティッカーを書き換えても、次の同期で prod の内容に戻る (後勝ち)
- 同期が失敗したときは、エラーイベントのテーブルに書かれ、Admin に通知が届く
- 同期の対象は、マニフェストのジョブとして宣言する。対象を足すときは、マニフェストへの追加で済む ([同期の実行環境](../../specs/resource/dev-sync-runtime.md)の「手順」)

### prod を壊さない

- prod には読むだけにする。prod への書き込みの権限を、どこにも発行しない
- コピー先は dev のテーブルに限る。合成時と実行時の両方で検査し、dev でないものは中止する ([同期の実行環境](../../specs/resource/dev-sync-runtime.md)の「合成時の検査」)
- prod への入口を、prod に置く読み取り専用のロール 1 つに絞る。dev の側は、そのロールを引き受ける権限だけを持ち、prod のテーブルを直接読む権限を持たない ([dev-sync の読み取りロール](../../specs/resource/dev-sync-source-reader.md))

## やらないこと

- **利用者ごとのデータ (保有株式・アラート) は写さない**: dev で動作確認のために自分で作り、dev で独立に運用するため。理由は nagiyu-platform の [dev 環境のデータ](https://github.com/nagiyu/nagiyu-platform/blob/develop/docs/platform/rules/dev-data.md)にある
- **dev から prod へ逆向きに写さない**: dev のデータは prod の正にならない
- **日次サマリーと確度は写さない**: dev のサマリーバッチと確度算出バッチが、dev で作る。日次サマリーの生成に高コストな処理が残っていないため ([日次サマリー](daily-summary.md)、[確度](forecast.md))
- **対象範囲に入らないアイテムは触らない**: 同じテーブルに、写さない利用者ごとのデータも入っている。範囲の外まで消すと、dev で自分で作ったものが消える
- **同期の仕組みを、共通のパッケージにしない**: 同期は、写すデータを持つサービスが自分で持つ。ほかのサービスで同じものが要るときは、このリポジトリの作りを参考にする
