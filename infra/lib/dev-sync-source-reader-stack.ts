import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import {
  DEV_ACCOUNT_ID,
  DEV_SYNC_EXECUTION_ROLE_ARN,
  DEV_SYNC_SOURCE_READER_ROLE_NAME,
} from './dev-sync-names';
import { MANIFEST } from './dev-sync-manifest';

/**
 * dev-sync が prod → dev コピー対象として読み取る DynamoDB テーブル。
 * マニフェストの `sourceTable` の一意な一覧から作るため、マニフェストと食い違わない。
 */
const SOURCE_TABLE_NAMES = [...new Set(MANIFEST.map((entry) => entry.sourceTable))];

/**
 * dev-sync 用 prod 読み取りロール Stack（prod アカウントにのみ作成）
 *
 * 設計意図:
 * - dev-sync（prod の DynamoDB を dev にコピーする Lambda）は dev アカウントで動かし、
 *   このロールを AssumeRole して prod テーブルを読み取る。
 * - なぜアカウント跨ぎ AssumeRole か: 対象テーブルは AWS マネージドキー（KMS）で
 *   暗号化されており、DynamoDB のリソースポリシーによるクロスアカウント読み取り許可が
 *   使えないため、IAM ロールの AssumeRole でアカウント境界を越える。
 * - なぜ prod 側に置くか: 読み取り対象（prod テーブル）を持つアカウント側でロールと
 *   権限を管理する方が、prod データへのアクセス経路を prod 側だけで完結して把握できる。
 * - 信頼ポリシーはアカウントプリンシパル + `aws:PrincipalArn` 条件にしている。
 *   dev 側の実行ロール ARN を直接プリンシパルに書くと、そのロールがまだ存在しない時点
 *   （実行ロールは dev 側のスタックが作るため、prod のこのロールを先に作れる必要がある）で
 *   IAM がロール作成を拒否するため。
 */
export class DevSyncSourceReaderStack extends cdk.Stack {
  public readonly role: iam.IRole;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    this.role = new iam.Role(this, 'SourceReaderRole', {
      roleName: DEV_SYNC_SOURCE_READER_ROLE_NAME,
      assumedBy: new iam.AccountPrincipal(DEV_ACCOUNT_ID).withConditions({
        ArnEquals: {
          'aws:PrincipalArn': DEV_SYNC_EXECUTION_ROLE_ARN,
        },
      }),
    });

    for (const tableName of SOURCE_TABLE_NAMES) {
      const tableArn = cdk.Stack.of(this).formatArn({
        service: 'dynamodb',
        resource: 'table',
        resourceName: tableName,
      });

      this.role.addToPrincipalPolicy(
        new iam.PolicyStatement({
          sid: `AllowReadTable${this.toPascalCase(tableName)}`,
          effect: iam.Effect.ALLOW,
          actions: ['dynamodb:Scan', 'dynamodb:Query', 'dynamodb:GetItem'],
          resources: [tableArn, `${tableArn}/index/*`],
        })
      );
    }

    new cdk.CfnOutput(this, 'SourceReaderRoleArnExport', {
      value: this.role.roleArn,
      description: 'dev-sync が prod テーブルを読み取る際に AssumeRole するロールの ARN',
    });
  }

  private toPascalCase(value: string): string {
    return value
      .split('-')
      .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
      .join('');
  }
}
