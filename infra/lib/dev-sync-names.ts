/**
 * dev-sync の dev 側と prod 側のスタックが共有する、アカウント ID とロール名
 *
 * dev 側 (実行ロール) と prod 側 (読み取りロール) は、互いのロール名を信頼ポリシーと
 * AssumeRole の許可に書く。名前がずれると AssumeRole が通らなくなるため、1 か所に持つ。
 * アカウント ID は秘匿情報ではない。
 */

/** prod アカウントの ID */
export const PROD_ACCOUNT_ID = '166562222746';

/** dev アカウントの ID */
export const DEV_ACCOUNT_ID = '253388243634';

/** dev アカウントで動く dev-sync Lambda の実行ロール名 */
export const DEV_SYNC_EXECUTION_ROLE_NAME = 'nagiyu-stock-tracker-dev-sync-dev-execution';

/** prod アカウントに置く、dev-sync が prod のテーブルを読むために AssumeRole するロール名 */
export const DEV_SYNC_SOURCE_READER_ROLE_NAME = 'nagiyu-stock-tracker-dev-sync-source-reader';

/** 実行ロールの ARN。prod 側の信頼ポリシーが、この 1 ロールだけを許す */
export const DEV_SYNC_EXECUTION_ROLE_ARN = `arn:aws:iam::${DEV_ACCOUNT_ID}:role/${DEV_SYNC_EXECUTION_ROLE_NAME}`;

/** 読み取りロールの ARN。dev 側の実行ロールが、この 1 ロールだけへの AssumeRole を許す */
export const DEV_SYNC_SOURCE_READER_ROLE_ARN = `arn:aws:iam::${PROD_ACCOUNT_ID}:role/${DEV_SYNC_SOURCE_READER_ROLE_NAME}`;
