---
sources:
  - .github/workflows/inspection.yml
  - .github/workflows/scripts/prepare-inspection-issue.sh
  - .github/workflows/templates/inspection-body.md
  - .github/workflows/templates/inspection-mkt-section.md
  - .github/workflows/templates/inspection-no-mkt-section.md
sources_hash: 43e307b8cb2e6c1d5d4687641e46fa72818d50d7e977155157848a58d9217db7
---

# 確度の定期点検の起票

確度の点検を依頼する Issue を、毎月自動で起票するワークフロー。点検が要ることと、システムに組み込まず Issue で行う理由は、[確度の整合性](../../requirements/non-functional/forecast-integrity.md)にある。

## 起点

| ワークフロー | 起点 (cron) | 手動実行 |
|---|---|---|
| `.github/workflows/inspection.yml` | `0 0 1 * *` (毎月 1 日 9:00 JST) | できる (入力 `include_mkt`、既定 `false`) |

権限は `issues: write` と `contents: read`。

## 処理

```mermaid
flowchart TD
    A["重複確認"] -->|open な Issue がある| S["飛ばす (Summary に既存の Issue を書く)"]
    A -->|ない| B["本文を生成する"]
    B --> C["起票する"]
```

1. 範囲を決める。定期実行では、JST の月が 1、4、7、10 のときに Q-MKT を含め、それ以外の月は含めない。手動実行では、入力 `include_mkt` で選ぶ。
2. タイトルを組み立てる。`[Stock Tracker 点検] <年>年<月>月 確度の定期点検`。Q-MKT を含むときは `(四半期: Q-MKT を含む)` を足す。
3. ラベル `stock-tracker-inspection` の open な Issue を 1 件探す。あれば Summary に既存の Issue の番号と URL を書いて、以降のステップを飛ばす。
4. `prepare-inspection-issue.sh` が本文を作る。`INCLUDE_MKT` が `true` なら対象を `Q-DIR・Q-VOL・Q-MKT (四半期点検)`、それ以外は `Q-DIR・Q-VOL` にし、テンプレート `inspection-body.md` の `{{CREATE_TIME}}` (起票の日時。JST) と `{{TARGETS}}` を置換する。`{{MKT_SECTION}}` の行は、Q-MKT を含めるなら `inspection-mkt-section.md`、含めないなら `inspection-no-mkt-section.md` の中身で置き換える。
5. ラベル `stock-tracker-inspection` が無ければ作り (すでにあってもエラーにしない)、そのラベルを付けて起票する。Assignee とマイルストーンは付けない (人が付ける)。
6. 起票した Issue に、ラベル `claude` を付ける。点検は、このラベルで立つ Issue の窓口のセッションが行う。Summary に、タイトル、Issue の URL、Q-MKT を含むかを書く。

月は JST で数える。起動は UTC の月初 0:00 で、JST でも同じ日の 9:00 にあたる。

## 失敗したとき

| 場面 | 結果 |
|---|---|
| 同じラベルの open な Issue がある | 起票を飛ばす。失敗ではない |
| 本文の生成、起票の失敗 | その run が失敗する。再実行は手動で行う |

## 理由

- 重複確認は、点検の Issue が open のまま積み上がらないようにする。open な Issue が残っているうちは、新しく起票しない。
- `claude` は、起票とは別の操作で最後に付ける。窓口のきっかけは、ラベルを付けるたびに飛び、Issue に付いているラベル全体で絞られる。起票と一緒に付けると、付けたラベルの数だけ窓口が立つ。

### 頻度と異常の基準

頻度は、件数で決める。

- 毎月 1 日に起票する。Q-VOL は 1 か月で約 2,700 件溜まり、確率帯ごとの実績が読める
- Q-MKT は四半期 (1・4・7・10 月) の点検だけで扱う。Q-MKT は市場ごとに 1 日 1 件しか溜まらず、月に 1 回では 20 件ほどになり、実績ではなくぶれしか見えない
- 軸を追加したときは、月次の点検 Issue で、追加した軸の点灯回数が 100 件・400 件に達しているかを確かめ、達していれば軸の点検も行う。軸の判断に要る件数が足りるかで決める。的中率の誤差は、100 件で約 ±10pt、400 件で約 ±5pt。点灯回数を測って点検を起票する仕組みは持たない

異常の基準は、次の考え方で決める。基準の値は点検 Issue のテンプレート (`.github/workflows/templates/inspection-body.md`) が持つ。

- 基準は、結果を見る前に決め、結果を見てから動かさない。あとから動かすと、異常を見逃す方向に寄せられるため。動かしたくなったら、その点検では変えず、別の Issue で人と決める
- 基準は、dev のさかのぼり (2026-05 から 09 まで) に当てはめて確かめた。Q-VOL の基準に当たったのは、荒れが減って言いすぎになった 8 月 (実現率 28% に対して予測の平均 36%) だけだった
- Q-VOL は、全体のずれ (ECE)、件数 100 件以上の確率帯のずれ、最上位と最下位の帯の実現率の差 (並べ分けられているか)、基準値の動きで見る
    - 件数の少ない帯のぶれを異常と取り違えないよう、帯は件数で絞る
    - AUC は、確率帯の表から出せず、点検が成績画面と同じ数字で完結しなくなるため使わない
    - 中立の割合は、中立帯の見直しで自然に大きく動くため、割合の変化は異常に含めない
- Q-DIR は、予測力がなく全件が中立になる前提なので、数値の基準を置かない。寄りありが出たら、別の期間でも再現するかを確かめる
- Q-MKT は、「参考値」の間は数値の基準を置かない。少ない件数に基準を置くと、ぶれを異常と取り違える。「参考値」が外れた最初の四半期点検で、人と基準を決める
