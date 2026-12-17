---
sources:
  - web/app/holdings/page.tsx
  - web/components/HoldingFormDialog.tsx
  - web/components/HoldingDeleteDialog.tsx
  - web/lib/fetch-all-pages.ts
  - web/lib/holding-currency.ts
  - web/lib/number-format.ts
sources_hash: 280065b889699a9838d5b13eaafa2d6a454bd859240a5ca420981b23fb9859ac
---

# 保有株式画面

自分の保有株式の一覧と、登録、編集、削除、売りアラートの設定を行う。

## 入口

- パスは `/holdings`。ヘッダーの「保有株式」と、トップ画面のクイックアクションから来る

## 表示の条件

- 一覧は `stocks:read` で見られる。「新規登録」、売りアラート、編集、削除は `stocks:write-own` を持つときだけ出る ([権限とロール](../term/permission.md))

## 表示するもの

| 部分 | 内容 |
|---|---|
| 一覧 | 列は取引所、ティッカー (シンボルと銘柄名)、保有数 (小数 4 桁まで)、平均取得価格、通貨。書き込み権限があれば、アラートと操作の列が付く |
| アラートの列 | 有効な売りアラートがある銘柄は「アラート設定済」、なければ「売りアラート」のボタン |
| 登録・編集の入力 | 取引所、ティッカー、保有数、平均取得価格、通貨 |

- 登録では、取引所を選ぶとティッカーが絞られる。通貨は `USD` か `JPY` から選び、初期値は取引所の市場から決まる (日本は `JPY`、米国は `USD`、市場が未設定なら空)
- 編集では、取引所、ティッカー、通貨は表示のみで、保有数と平均取得価格を変えられる
- 入力は、保有数が 0.0001〜1,000,000,000 で小数 4 桁まで、平均取得価格が 0.01〜1,000,000 で小数 2 桁までの範囲でなければ登録できない

## 状態

- 読み込み中は読み込み表示を出す
- 0 件のときは「保有株式がありません」
- 削除の前に売りアラートを取っている間は「削除対象の売りアラートを確認しています...」を出し、削除を確定できない

## 操作

| 操作 | 結果 |
|---|---|
| 新規登録する | [保有株式 API](../api/holdings.md) に登録し、一覧を読み直す |
| 編集する | 保有数と平均取得価格を[保有株式 API](../api/holdings.md) で更新する |
| 削除する | その銘柄の売りアラートを[アラート API](../api/alerts.md) から取り、確認の中に並べる。確定すると保有株式を削除し、続けて売りアラートも削除する。売りアラートの削除に失敗したものがあれば、その旨を出す |
| 売りアラートを設定する | 売りのアラート設定ダイアログを開く。目標価格の初期値は平均取得価格の 1.2 倍を小数第 2 位で四捨五入した値、割合入力の基準は平均取得価格。登録は[アラート API](../api/alerts.md) |

- 保有株式の一覧と、売りアラートの有無・削除前の売りアラートに使うアラートの一覧は、API の続きがなくなるまで 1 回 100 件ずつ取り、全件を対象にする。同じ続きの位置が続けて返ったときは、取得を打ち切って失敗として扱う
- 売りアラートの有無を決めるアラートの一覧は、アラートの列を出すとき (`stocks:write-own` を持つとき) だけ取る
- 売りアラートの有無を決めるアラートの取得に失敗したときは、エラーを出さずに全銘柄を「売りアラート」のボタンにする

## 画面の見た目

### 通常表示

売りアラートがある銘柄は「アラート設定済」、ない銘柄は「売りアラート」のボタンになる。

| スマホ | PC |
|---|---|
| ![保有株式画面 通常表示 (スマホ)](../../images/screen/holdings-default-mobile.png) | ![保有株式画面 通常表示 (PC)](../../images/screen/holdings-default-desktop.png) |

### 保有株式がないとき

「保有株式がありません」を出す。

| スマホ | PC |
|---|---|
| ![保有株式画面 保有株式がないとき (スマホ)](../../images/screen/holdings-empty-mobile.png) | ![保有株式画面 保有株式がないとき (PC)](../../images/screen/holdings-empty-desktop.png) |

### 登録ダイアログ

取引所を選ぶとティッカーが絞られる。

| スマホ | PC |
|---|---|
| ![保有株式画面 登録ダイアログ (スマホ)](../../images/screen/holdings-create-dialog-mobile.png) | ![保有株式画面 登録ダイアログ (PC)](../../images/screen/holdings-create-dialog-desktop.png) |

### 入力エラーのとき

範囲外の保有数と平均取得価格で保存した例。欄ごとにエラーを出す。

| スマホ | PC |
|---|---|
| ![保有株式画面 入力エラーのとき (スマホ)](../../images/screen/holdings-create-error-mobile.png) | ![保有株式画面 入力エラーのとき (PC)](../../images/screen/holdings-create-error-desktop.png) |

### 編集ダイアログ

保有数と平均取得価格だけ変えられる。

| スマホ | PC |
|---|---|
| ![保有株式画面 編集ダイアログ (スマホ)](../../images/screen/holdings-edit-dialog-mobile.png) | ![保有株式画面 編集ダイアログ (PC)](../../images/screen/holdings-edit-dialog-desktop.png) |

### 削除の確認

その銘柄の売りアラートも合わせて削除されることを並べる。

| スマホ | PC |
|---|---|
| ![保有株式画面 削除の確認 (スマホ)](../../images/screen/holdings-delete-dialog-mobile.png) | ![保有株式画面 削除の確認 (PC)](../../images/screen/holdings-delete-dialog-desktop.png) |

### 売りアラートの設定

| スマホ | PC |
|---|---|
| ![保有株式画面 売りアラートの設定 (スマホ)](../../images/screen/holdings-alert-dialog-mobile.png) | ![保有株式画面 売りアラートの設定 (PC)](../../images/screen/holdings-alert-dialog-desktop.png) |

### 一覧の取得に失敗したとき

エラーを出す。

| スマホ | PC |
|---|---|
| ![保有株式画面 一覧の取得に失敗したとき (スマホ)](../../images/screen/holdings-fetch-error-mobile.png) | ![保有株式画面 一覧の取得に失敗したとき (PC)](../../images/screen/holdings-fetch-error-desktop.png) |

### 閲覧だけできるロール (`stock-viewer`)

「新規登録」と、アラート・操作の列が出ない。

| スマホ | PC |
|---|---|
| ![保有株式画面 閲覧だけできるロール (`stock-viewer`) (スマホ)](../../images/screen/holdings-viewer-mobile.png) | ![保有株式画面 閲覧だけできるロール (`stock-viewer`) (PC)](../../images/screen/holdings-viewer-desktop.png) |

## つながり

```mermaid
flowchart TD
    N[ヘッダー] --> S[保有株式画面]
    S -->|一覧・登録・更新・削除| A1[保有株式 API]
    S -->|売りアラートの取得・削除・登録| A2[アラート API]
    S -->|取引所とティッカーの選択肢| A3[取引所 API<br/>ティッカー API]
```
