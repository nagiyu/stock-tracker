/**
 * DevSyncSourceReaderStack の単体テスト
 *
 * prod 側の読み取りロールが、信頼・許可アクション・対象テーブルを絞っていることを検証する。
 */

import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DevSyncSourceReaderStack } from '../../lib/dev-sync-source-reader-stack';

const DEV_EXECUTION_ROLE_ARN =
  'arn:aws:iam::253388243634:role/nagiyu-stock-tracker-dev-sync-dev-execution';

function createTemplate(): Template {
  const app = new cdk.App();
  const stack = new DevSyncSourceReaderStack(app, 'TestStack', {
    env: { account: '166562222746', region: 'ap-northeast-1' },
  });
  return Template.fromStack(stack);
}

describe('DevSyncSourceReaderStack', () => {
  let template: Template;

  beforeEach(() => {
    template = createTemplate();
  });

  it('固定名の読み取りロールが 1 つ作られる', () => {
    template.resourceCountIs('AWS::IAM::Role', 1);
    template.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'nagiyu-stock-tracker-dev-sync-source-reader',
    });
  });

  it('信頼は dev アカウントのプリンシパルに、dev の実行ロールだけを許す条件を付ける', () => {
    const roles = template.findResources('AWS::IAM::Role');
    const statements = Object.values(roles)[0].Properties.AssumeRolePolicyDocument.Statement;

    expect(statements).toHaveLength(1);
    expect(statements[0].Action).toBe('sts:AssumeRole');
    expect(statements[0].Effect).toBe('Allow');
    expect(JSON.stringify(statements[0].Principal)).toContain('253388243634');
    expect(statements[0].Condition).toEqual({
      ArnEquals: { 'aws:PrincipalArn': DEV_EXECUTION_ROLE_ARN },
    });
  });

  it('許可は Scan・Query・GetItem だけで、このサービスの prod テーブルとその index に限る', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const statements = Object.values(policies).flatMap(
      (policy) => policy.Properties.PolicyDocument.Statement as Array<Record<string, unknown>>
    );

    // マニフェストの 2 エントリは同じ prod テーブルを読むので、ステートメントは 1 つになる
    expect(statements).toHaveLength(1);
    expect(statements[0].Effect).toBe('Allow');
    expect([...(statements[0].Action as string[])].sort()).toEqual([
      'dynamodb:GetItem',
      'dynamodb:Query',
      'dynamodb:Scan',
    ]);

    const resources = JSON.stringify(statements[0].Resource);
    expect(resources).toContain('table/nagiyu-stock-tracker-main-prod');
    expect(resources).toContain('table/nagiyu-stock-tracker-main-prod/index/*');
    expect(resources).not.toContain('main-dev');
    expect(resources).not.toContain('"*"');
  });

  it('書き込み系のアクションを許可しない', () => {
    const allPolicies = JSON.stringify(template.findResources('AWS::IAM::Policy'));

    for (const action of ['PutItem', 'DeleteItem', 'UpdateItem', 'BatchWriteItem']) {
      expect(allPolicies).not.toContain(action);
    }
  });

  it('ロールの ARN を出力する', () => {
    template.hasOutput('SourceReaderRoleArnExport', {});
  });
});
