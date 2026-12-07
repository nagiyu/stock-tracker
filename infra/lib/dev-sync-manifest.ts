/**
 * dev-sync のジョブマニフェスト
 *
 * prod → dev へ写すテーブルとジョブ設定を宣言的に持つ。dev 側のスタックが、
 * エントリごとに EventBridge Scheduler のスケジュールと dest テーブルの権限を作る。
 * prod 側の読み取りロールが読めるテーブルも、エントリの `sourceTable` から作る。
 * そのため、source テーブルを足すときは、ここにエントリを足して prod へリリースする。
 *
 * ## エントリの形
 *
 * ### mirror 戦略（PK/SK プレフィックスで全件コピー＋差分削除）
 *
 * ```ts
 * {
 *   sourceTable: 'nagiyu-stock-tracker-main-prod',
 *   destTable: 'nagiyu-stock-tracker-main-dev',
 *   strategy: 'mirror',
 *   scope: { pkPrefix: 'EXCHANGE#' },
 *   delete: 'on',
 *   schedule: 'rate(1 day)',
 * },
 * ```
 *
 * ### gsiWindow 戦略（GSI の直近 N 日分をコピー、削除なし）
 *
 * ```ts
 * {
 *   sourceTable: 'nagiyu-example-main-prod',
 *   destTable: 'nagiyu-example-main-dev',
 *   strategy: 'gsiWindow',
 *   delete: 'off',
 *   gsi: {
 *     indexName: 'GSI1',
 *     pkAttributeName: 'GSI1PK',
 *     pkValue: 'ALERT',
 *     skAttributeName: 'GSI1SK',
 *     windowDays: 7,
 *   },
 *   schedule: 'rate(6 hours)',
 * },
 * ```
 */

/**
 * mirror 戦略のスコープ設定
 */
export interface MirrorScope {
  /** PK プレフィックス（例: "USER#"）。省略時は全件スキャン */
  pkPrefix?: string;
  /** SK プレフィックス（オプション） */
  skPrefix?: string;
}

/**
 * GSI ウィンドウ設定（gsiWindow 戦略で使用）
 */
export interface GsiWindowConfig {
  /** GSI 名（例: "GSI1"） */
  indexName: string;
  /** GSI パーティションキーの属性名 */
  pkAttributeName: string;
  /** GSI パーティションキーの値 */
  pkValue: string;
  /**
   * GSI ソートキーの属性名
   *
   * ソートキーの値形式は skPrefix・dateGranularity の組み合わせで決まる。
   * 例: ISO 8601 日時文字列（既定）、`DATE#{YYYY-MM-DD}#{id}` 形式（skPrefix='DATE#'・dateGranularity='date'）
   */
  skAttributeName: string;
  /** 直近何日分をコピーするか */
  windowDays: number;
  /**
   * ソートキー下限の先頭に付与する固定プレフィックス（省略時は付与なし）
   *
   * 例: `'DATE#'` → ウィンドウ下限が `DATE#2026-06-06` 形式になる
   */
  skPrefix?: string;
  /**
   * ウィンドウ下限日付の整形粒度（省略時は 'datetime'）
   *
   * - `'datetime'`: ISO 8601 日時形式 `YYYY-MM-DDTHH:mm:ss.sssZ`（既定・後方互換）
   * - `'date'`: 日付のみ `YYYY-MM-DD`
   */
  dateGranularity?: 'date' | 'datetime';
}

/**
 * マニフェストエントリの型
 */
export interface ManifestEntry {
  /** コピー元テーブル名（prod テーブル） */
  sourceTable: string;
  /**
   * コピー先テーブル名（dev テーブル）
   * 必ず "-dev" で終わる必要がある
   */
  destTable: string;
  /** コピー戦略 */
  strategy: 'mirror' | 'gsiWindow';
  /**
   * mirror 戦略のスコープ設定（strategy="mirror" で使用）
   * 省略時は全件スキャン
   */
  scope?: MirrorScope;
  /**
   * 差分削除モード
   * - "on": prod に存在しない dev item を削除（mirror 向け）
   * - "off": 削除しない
   */
  delete: 'on' | 'off';
  /**
   * GSI ウィンドウ設定（strategy="gsiWindow" で使用）
   */
  gsi?: GsiWindowConfig;
  /**
   * EventBridge Scheduler のスケジュール式
   * 例: "rate(1 day)", "rate(6 hours)", "cron(0 2 * * ? *)"
   */
  schedule: string;
}

/**
 * dev-sync のジョブマニフェスト
 *
 * 取引所 (PK=EXCHANGE#) と銘柄 (PK=TICKER#) だけを、prod から dev へ毎日ミラーする。
 * USER# 系 (ユーザーごとの保有・アラート) は対象にしない。
 * DailySummary (PK=SUMMARY#) も対象にしない。dev のサマリーバッチが自分で作る。
 */
export const MANIFEST: ManifestEntry[] = [
  {
    sourceTable: 'nagiyu-stock-tracker-main-prod',
    destTable: 'nagiyu-stock-tracker-main-dev',
    strategy: 'mirror',
    scope: { pkPrefix: 'EXCHANGE#' },
    delete: 'on',
    schedule: 'rate(1 day)',
  },
  {
    sourceTable: 'nagiyu-stock-tracker-main-prod',
    destTable: 'nagiyu-stock-tracker-main-dev',
    strategy: 'mirror',
    scope: { pkPrefix: 'TICKER#' },
    delete: 'on',
    schedule: 'rate(1 day)',
  },
];
