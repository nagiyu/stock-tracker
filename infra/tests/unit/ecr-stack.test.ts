/**
 * DevSyncEcrStack の単体テスト
 */

import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { DevSyncEcrStack } from '../../lib/ecr-stack';

describe('DevSyncEcrStack', () => {
  let app: cdk.App;

  beforeEach(() => {
    app = new cdk.App();
  });

  it('dev 環境で、サービス名を含む名前の ECR リポジトリが 1 つ作られる', () => {
    const stack = new DevSyncEcrStack(app, 'TestStack', { environment: 'dev' });
    const template = Template.fromStack(stack);

    template.resourceCountIs('AWS::ECR::Repository', 1);
    template.hasResourceProperties('AWS::ECR::Repository', {
      RepositoryName: 'nagiyu-stock-tracker-dev-sync-ecr-dev',
    });
  });

  it('dev 環境では DESTROY リムーバルポリシーが設定される', () => {
    const stack = new DevSyncEcrStack(app, 'TestStack', { environment: 'dev' });
    const template = Template.fromStack(stack);

    template.hasResource('AWS::ECR::Repository', {
      DeletionPolicy: 'Delete',
    });
  });

  it('prod 環境では RETAIN リムーバルポリシーが設定される', () => {
    const stack = new DevSyncEcrStack(app, 'TestStack', { environment: 'prod' });
    const template = Template.fromStack(stack);

    template.hasResource('AWS::ECR::Repository', {
      DeletionPolicy: 'Retain',
    });
  });
});
