#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { SecretsStack } from '../lib/secrets-stack';
import { WebEcrStack, BatchEcrStack, DevSyncEcrStack } from '../lib/ecr-stack';
import { DynamoDBStack } from '../lib/dynamodb-stack';
import { SNSStack } from '../lib/sns-stack';
import { LambdaStack } from '../lib/lambda-stack';
import { CloudFrontStack } from '../lib/cloudfront-stack';
import { EventBridgeStack } from '../lib/eventbridge-stack';
import { CloudWatchAlarmsStack } from '../lib/cloudwatch-alarms-stack';
import { GitHubActionsStack } from '../lib/github-actions-stack';
import { DevSyncStack } from '../lib/dev-sync-stack';
import { DevSyncSourceReaderStack } from '../lib/dev-sync-source-reader-stack';
import { MANIFEST } from '../lib/dev-sync-manifest';
import { service } from '../lib/service';

const app = new cdk.App();

// 環境パラメータを取得
const env = app.node.tryGetContext('env') || 'dev';

// 許可された環境値のチェック
const allowedEnvironments = ['dev', 'prod'];
if (!allowedEnvironments.includes(env)) {
  throw new Error(`Invalid environment: ${env}. Allowed values: ${allowedEnvironments.join(', ')}`);
}

// 環境変数からバージョンを取得（デフォルト: '1.0.0'）
const appVersion = process.env.APP_VERSION || '1.0.0';

const stackEnv = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION || 'us-east-1',
};

const { serviceName, stackPrefix, repository } = service;
const envSuffix = env.charAt(0).toUpperCase() + env.slice(1);

// 1. Secrets スタック（VAPID キー用）
const secretsStack = new SecretsStack(app, `NagiyuStockTrackerSecrets${envSuffix}`, {
  environment: env,
  env: stackEnv,
  description: `Stock Tracker Secrets - ${env} environment`,
});

// 2. ECR スタック（Web/Batch 用リポジトリ - 分割）
const webEcrStack = new WebEcrStack(app, `NagiyuStockTrackerWebECR${envSuffix}`, {
  environment: env,
  env: stackEnv,
  description: `Stock Tracker Web ECR Repository - ${env} environment`,
});

const batchEcrStack = new BatchEcrStack(app, `NagiyuStockTrackerBatchECR${envSuffix}`, {
  environment: env,
  env: stackEnv,
  description: `Stock Tracker Batch ECR Repository - ${env} environment`,
});

// 3. DynamoDB スタック（Single Table Design）
const dynamoStack = new DynamoDBStack(app, `NagiyuStockTrackerDynamoDB${envSuffix}`, {
  environment: env,
  env: stackEnv,
  description: `Stock Tracker DynamoDB - ${env} environment`,
});

// 4. SNS スタック（アラーム通知用）
const snsStack = new SNSStack(app, `NagiyuStockTrackerSNS${envSuffix}`, {
  environment: env,
  env: stackEnv,
  description: `Stock Tracker SNS - ${env} environment`,
});

// 5. Lambda スタック（Web + Batch 各関数）
// NextAuth Secret（Auth サービスから取得、未指定の場合はプレースホルダー）
const nextAuthSecret = app.node.tryGetContext('nextAuthSecret') || 'PLACEHOLDER';
// VAPID キー（デプロイ時に Secrets Manager から取得、未指定の場合はプレースホルダー）
const vapidPublicKey = app.node.tryGetContext('vapidPublicKey') || 'PLACEHOLDER';
const vapidPrivateKey = app.node.tryGetContext('vapidPrivateKey') || 'PLACEHOLDER';
const finnhubApiKey = app.node.tryGetContext('finnhubApiKey') || 'PLACEHOLDER';
// forecast バッチの通常モードで過去データ除外を適用する境界日。未指定なら適用しない
const forecastLegacyExclusionBefore = app.node.tryGetContext('forecastLegacyExclusionBefore') as
  string | undefined;

const lambdaStack = new LambdaStack(app, `NagiyuStockTrackerLambda${envSuffix}`, {
  environment: env,
  appVersion: appVersion,
  webEcrRepositoryName: webEcrStack.repository.repositoryName,
  batchEcrRepositoryName: batchEcrStack.repository.repositoryName,
  dynamoTable: dynamoStack.table,
  vapidPublicKey,
  vapidPrivateKey,
  finnhubApiKey,
  nextAuthSecret,
  forecastLegacyExclusionBefore,
  env: stackEnv,
  description: `Stock Tracker Lambda Functions - ${env} environment`,
});
lambdaStack.addDependency(webEcrStack);
lambdaStack.addDependency(batchEcrStack);
lambdaStack.addDependency(secretsStack);
lambdaStack.addDependency(dynamoStack);

// 6. CloudFront スタック
if (!lambdaStack.functionUrl) {
  throw new Error('Lambda function URL is not available');
}

const cloudFrontStack = new CloudFrontStack(app, `NagiyuStockTrackerCloudFront${envSuffix}`, {
  environment: env,
  functionUrl: lambdaStack.functionUrl.url,
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: 'us-east-1', // CloudFront は us-east-1 必須
  },
  crossRegionReferences: true,
  description: `Stock Tracker CloudFront - ${env} environment`,
});
cloudFrontStack.addDependency(lambdaStack);

// 7. EventBridge スタック（バッチ処理スケジューラ）
const eventBridgeStack = new EventBridgeStack(app, `NagiyuStockTrackerEventBridge${envSuffix}`, {
  environment: env,
  batchMinuteFunction: lambdaStack.batchMinuteFunction,
  batchHourlyFunction: lambdaStack.batchHourlyFunction,
  batchSummaryFunction: lambdaStack.batchSummaryFunction,
  batchDailyFunction: lambdaStack.batchDailyFunction,
  batchTemporaryAlertExpiryFunction: lambdaStack.batchTemporaryAlertExpiryFunction,
  batchForecastFunction: lambdaStack.batchForecastFunction,
  env: stackEnv,
  description: `Stock Tracker EventBridge Scheduler - ${env} environment`,
});
eventBridgeStack.addDependency(lambdaStack);

// 8. CloudWatch Alarms スタック（監視アラーム）
const alarmsStack = new CloudWatchAlarmsStack(app, `NagiyuStockTrackerAlarms${envSuffix}`, {
  environment: env,
  webFunction: lambdaStack.webFunction,
  batchMinuteFunction: lambdaStack.batchMinuteFunction,
  batchHourlyFunction: lambdaStack.batchHourlyFunction,
  batchSummaryFunction: lambdaStack.batchSummaryFunction,
  batchDailyFunction: lambdaStack.batchDailyFunction,
  batchTemporaryAlertExpiryFunction: lambdaStack.batchTemporaryAlertExpiryFunction,
  batchForecastFunction: lambdaStack.batchForecastFunction,
  dynamoTable: dynamoStack.table,
  alarmTopic: snsStack.alarmTopic,
  env: stackEnv,
  description: `Stock Tracker CloudWatch Alarms - ${env} environment`,
});
alarmsStack.addDependency(lambdaStack);
alarmsStack.addDependency(dynamoStack);
alarmsStack.addDependency(snsStack);

// 9. prod の DynamoDB を dev へ写す同期 (dev-sync)。Lambda と ECR は dev アカウントにだけ、
// prod のテーブルを読むロールは prod アカウントにだけ置く
if (env === 'dev') {
  const devSyncEcrStack = new DevSyncEcrStack(app, `NagiyuStockTrackerDevSyncECR${envSuffix}`, {
    environment: env,
    env: stackEnv,
    description: `Stock Tracker dev-sync ECR Repository - ${env} environment`,
  });

  const devSyncStack = new DevSyncStack(app, `NagiyuStockTrackerDevSync${envSuffix}`, {
    environment: 'dev',
    ecrRepositoryName: devSyncEcrStack.repository.repositoryName,
    manifest: MANIFEST,
    env: stackEnv,
    description: `Stock Tracker dev-sync Lambda + EventBridge Scheduler - ${env} environment`,
  });
  // dev-sync は dev-sync ECR のイメージを使う
  devSyncStack.addDependency(devSyncEcrStack);
}

if (env === 'prod') {
  new DevSyncSourceReaderStack(app, `NagiyuStockTrackerDevSyncSourceReader${envSuffix}`, {
    env: stackEnv,
    description: `Stock Tracker dev-sync source reader role - ${env} environment`,
  });
}

// このリポジトリの GitHub Actions 用のロール。ほかのスタックとは独立していて、最初の 1 回は画面から作る
new GitHubActionsStack(app, `${stackPrefix}GitHubActions${envSuffix}`, {
  environment: env as 'dev' | 'prod',
  env: stackEnv,
  description: `${serviceName} GitHub Actions Roles Stack - ${env} (IAM roles for ${repository})`,
});

app.synth();
