import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';
import { WebRuntimePolicy } from './policies/web-runtime-policy';
import { BatchRuntimePolicy } from './policies/batch-runtime-policy';
import { createEcrImageFunction, getServiceUrl, grantCloudFrontInvoke } from '@nagiyu/infra-common';

export interface LambdaStackProps extends cdk.StackProps {
  environment: string;
  appVersion: string;
  webEcrRepositoryName: string;
  batchEcrRepositoryName: string;
  dynamoTable: dynamodb.ITable;
  vapidPublicKey: string; // VAPID 公開鍵（デプロイ時に Secrets Manager から取得）
  vapidPrivateKey: string; // VAPID 秘密鍵（デプロイ時に Secrets Manager から取得）
  finnhubApiKey: string; // Finnhub API Key（デプロイ時に Secrets Manager から取得）
  nextAuthSecret: string; // NextAuth Secret (Auth サービスから取得)
  /**
   * forecast バッチの通常モードで、この日付より前の DailySummary にだけ過去データ除外を
   * 適用する境界日（YYYY-MM-DD）。未指定なら通常モードでは除外を適用しない。
   */
  forecastLegacyExclusionBefore?: string;
}

/**
 * Stock Tracker Lambda Stack
 *
 * Web Lambda 1関数と Batch Lambda 6関数（minute, hourly, summary, daily, temporary-alert-expiry,
 * forecast）の合計7関数を作成します。
 * また、マネージドポリシー（WebRuntimePolicy, BatchRuntimePolicy）を作成し、
 * Lambda 実行ロールに付与します。
 */
export class LambdaStack extends cdk.Stack {
  public readonly webFunction: lambda.Function;
  public readonly batchMinuteFunction: lambda.Function;
  public readonly batchHourlyFunction: lambda.Function;
  public readonly batchSummaryFunction: lambda.Function;
  public readonly batchDailyFunction: lambda.Function;
  public readonly batchTemporaryAlertExpiryFunction: lambda.Function;
  public readonly batchForecastFunction: lambda.Function;
  public readonly functionUrl: lambda.FunctionUrl;
  public readonly webRuntimePolicy: iam.IManagedPolicy;
  public readonly batchRuntimePolicy: iam.IManagedPolicy;

  constructor(scope: Construct, id: string, props: LambdaStackProps) {
    super(scope, id, props);

    const {
      environment,
      appVersion,
      webEcrRepositoryName,
      batchEcrRepositoryName,
      dynamoTable,
      vapidPublicKey,
      vapidPrivateKey,
      finnhubApiKey,
      nextAuthSecret,
      forecastLegacyExclusionBefore,
    } = props;

    const deployEnvironment = environment as 'dev' | 'prod';

    // ECR リポジトリの参照
    const webRepository = ecr.Repository.fromRepositoryName(
      this,
      'WebRepository',
      webEcrRepositoryName
    );
    const batchRepository = ecr.Repository.fromRepositoryName(
      this,
      'BatchRepository',
      batchEcrRepositoryName
    );

    // マネージドポリシーの作成
    // Web Lambda 実行ロールに付与
    this.webRuntimePolicy = new WebRuntimePolicy(this, 'WebRuntimePolicy', {
      dynamoTable,
      envName: environment,
    });

    // Batch Lambda 実行ロールに付与
    this.batchRuntimePolicy = new BatchRuntimePolicy(this, 'BatchRuntimePolicy', {
      dynamoTable,
      envName: environment,
    });

    // Web Lambda 用の実行ロール
    const webExecutionRole = new iam.Role(this, 'WebExecutionRole', {
      roleName: `nagiyu-stock-tracker-web-execution-role-${environment}`,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
        this.webRuntimePolicy,
      ],
    });

    // Web Lambda Function の作成
    this.webFunction = createEcrImageFunction(this, 'WebFunction', {
      functionName: `nagiyu-stock-tracker-web-${environment}`,
      serviceName: 'stock-tracker',
      deployEnvironment,
      repository: webRepository,
      role: webExecutionRole,
      // CloudFormation 管理外の同名ロググループが既にあり、LogGroup を作ると名前が衝突するため
      // 既存のものを引き継ぐ。この関数が既存だから付けているもので、新しい関数では付けない。
      adoptExistingLogGroup: true,
      memorySize: 1024,
      timeout: cdk.Duration.seconds(30),
      environment: {
        NODE_ENV: environment,
        // NAGIYU_ENV: 共通ライブラリ (`@nagiyu/nextjs`) が、NextAuth の Cookie のドメインと名前を
        // dev / prod で切り替えるために読む。NODE_ENV は Next.js のビルド時に 'production' へ
        // 静的置換されるため、デプロイ後の dev/prod 判定には使えない。未設定は prod 扱いになる。
        NAGIYU_ENV: environment,
        APP_VERSION: appVersion,
        DYNAMODB_TABLE_NAME: dynamoTable.tableName,
        VAPID_PUBLIC_KEY: vapidPublicKey,
        VAPID_PRIVATE_KEY: vapidPrivateKey,
        AUTH_URL: getServiceUrl('auth', deployEnvironment),
        NEXT_PUBLIC_AUTH_URL: getServiceUrl('auth', deployEnvironment),
        APP_URL: getServiceUrl('stock-tracker', deployEnvironment),
        AUTH_SECRET: nextAuthSecret,
        STOCK_TRACKER_SUMMARY_BATCH_FUNCTION_NAME: `nagiyu-stock-tracker-batch-summary-${environment}`,
      },
    });

    // Function URL の作成（Lambda Web Adapter 用）
    this.functionUrl = this.webFunction.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.AWS_IAM,
      cors: {
        allowedOrigins: ['*'],
        allowedMethods: [lambda.HttpMethod.ALL],
        allowedHeaders: ['*'],
        maxAge: cdk.Duration.seconds(86400),
      },
    });

    // CloudFront (OAC) の署名付きアクセスを許可する。配信は別スタックで後から作られるため、
    // アカウント内の全配信で許可する。
    grantCloudFrontInvoke(this.webFunction);

    // Batch Lambda 用の実行ロール
    const batchExecutionRole = new iam.Role(this, 'BatchExecutionRole', {
      roleName: `nagiyu-stock-tracker-batch-execution-role-${environment}`,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
        this.batchRuntimePolicy,
      ],
    });

    // Batch Lambda - Minute（1分間隔、MINUTE_LEVEL アラート処理）
    this.batchMinuteFunction = createEcrImageFunction(this, 'BatchMinuteFunction', {
      functionName: `nagiyu-stock-tracker-batch-minute-${environment}`,
      serviceName: 'stock-tracker',
      deployEnvironment,
      repository: batchRepository,
      cmd: ['batch/dist/src/minute.handler'],
      role: batchExecutionRole,
      // 既存の関数で、CloudFormation 管理外の同名ロググループを引き継ぐために付けている。
      adoptExistingLogGroup: true,
      memorySize: 1024,
      timeout: cdk.Duration.seconds(50),
      reservedConcurrentExecutions: 1,
      environment: {
        NODE_ENV: environment,
        DYNAMODB_TABLE_NAME: dynamoTable.tableName,
        BATCH_TYPE: 'MINUTE',
        VAPID_PUBLIC_KEY: vapidPublicKey,
        VAPID_PRIVATE_KEY: vapidPrivateKey,
        FINNHUB_API_KEY: finnhubApiKey,
        MINUTE_BATCH_CONCURRENCY: '3',
        MINUTE_BATCH_TIME_BUDGET_MS: '30000',
        MINUTE_BATCH_FIRST_ATTEMPT_TIMEOUT_MS: '4000',
        MINUTE_BATCH_RETRY_TIMEOUT_MS: '8000',
        MINUTE_BATCH_RETRY_DELAY_MS: '500',
      },
    });

    // Batch Lambda - Hourly（1時間間隔、HOURLY_LEVEL アラート処理）
    this.batchHourlyFunction = createEcrImageFunction(this, 'BatchHourlyFunction', {
      functionName: `nagiyu-stock-tracker-batch-hourly-${environment}`,
      serviceName: 'stock-tracker',
      deployEnvironment,
      repository: batchRepository,
      cmd: ['batch/dist/src/hourly.handler'],
      role: batchExecutionRole,
      // 既存の関数で、CloudFormation 管理外の同名ロググループを引き継ぐために付けている。
      adoptExistingLogGroup: true,
      memorySize: 512,
      timeout: cdk.Duration.minutes(5),
      environment: {
        NODE_ENV: environment,
        DYNAMODB_TABLE_NAME: dynamoTable.tableName,
        BATCH_TYPE: 'HOURLY',
        VAPID_PUBLIC_KEY: vapidPublicKey,
        VAPID_PRIVATE_KEY: vapidPrivateKey,
        FINNHUB_API_KEY: finnhubApiKey,
      },
    });

    // Batch Lambda - Summary（1時間間隔、日次サマリー生成）
    this.batchSummaryFunction = createEcrImageFunction(this, 'BatchSummaryFunction', {
      functionName: `nagiyu-stock-tracker-batch-summary-${environment}`,
      serviceName: 'stock-tracker',
      deployEnvironment,
      repository: batchRepository,
      cmd: ['batch/dist/src/summary.handler'],
      role: batchExecutionRole,
      // 既存の関数で、CloudFormation 管理外の同名ロググループを引き継ぐために付けている。
      adoptExistingLogGroup: true,
      memorySize: 512,
      timeout: cdk.Duration.minutes(5),
      environment: {
        NODE_ENV: environment,
        DYNAMODB_TABLE_NAME: dynamoTable.tableName,
        BATCH_TYPE: 'SUMMARY',
        // 毎時の起動を待たずに、サマリーができた直後に確度算出へ進められるようにするため
        STOCK_TRACKER_FORECAST_BATCH_FUNCTION_NAME: `nagiyu-stock-tracker-batch-forecast-${environment}`,
      },
    });

    // Batch Lambda - Daily（日次、データクリーンアップ）
    this.batchDailyFunction = createEcrImageFunction(this, 'BatchDailyFunction', {
      functionName: `nagiyu-stock-tracker-batch-daily-${environment}`,
      serviceName: 'stock-tracker',
      deployEnvironment,
      repository: batchRepository,
      cmd: ['batch/dist/src/daily.handler'],
      role: batchExecutionRole,
      // 既存の関数で、CloudFormation 管理外の同名ロググループを引き継ぐために付けている。
      adoptExistingLogGroup: true,
      memorySize: 512,
      timeout: cdk.Duration.minutes(10),
      environment: {
        NODE_ENV: environment,
        DYNAMODB_TABLE_NAME: dynamoTable.tableName,
        BATCH_TYPE: 'DAILY',
      },
    });

    // Batch Lambda - Forecast（1時間間隔、確度算出。summary バッチからも非同期起動される）
    // タイムアウトは、手動起動する初期値算出（リプレイ）が Lambda の上限 15 分に収まる想定で設定する。
    this.batchForecastFunction = createEcrImageFunction(this, 'BatchForecastFunction', {
      functionName: `nagiyu-stock-tracker-batch-forecast-${environment}`,
      serviceName: 'stock-tracker',
      deployEnvironment,
      repository: batchRepository,
      cmd: ['batch/dist/src/forecast.handler'],
      role: batchExecutionRole,
      // 既存の関数で、CloudFormation 管理外の同名ロググループを引き継ぐために付けている。
      adoptExistingLogGroup: true,
      memorySize: 1024,
      timeout: cdk.Duration.minutes(15),
      // 通常モードは1回の実行につき処理する日数に上限を持つため多重実行を並列化する意味がなく、
      // リプレイ（手動起動）も同時に複数走らせると同じ市場・日付の書き込みが重複するだけなので、
      // 同時実行数を1に抑える。
      reservedConcurrentExecutions: 1,
      environment: {
        NODE_ENV: environment,
        DYNAMODB_TABLE_NAME: dynamoTable.tableName,
        BATCH_TYPE: 'FORECAST',
        ...(forecastLegacyExclusionBefore !== undefined
          ? { STOCK_TRACKER_LEGACY_EXCLUSION_BEFORE: forecastLegacyExclusionBefore }
          : {}),
      },
    });

    // Batch Lambda - Temporary Alert Expiry（1時間間隔、一時通知の期限切れ無効化）
    this.batchTemporaryAlertExpiryFunction = createEcrImageFunction(
      this,
      'BatchTemporaryAlertExpiryFunction',
      {
        functionName: `nagiyu-stock-tracker-batch-temporary-alert-expiry-${environment}`,
        serviceName: 'stock-tracker',
        deployEnvironment,
        repository: batchRepository,
        cmd: ['batch/dist/src/temporary-alert-expiry.handler'],
        role: batchExecutionRole,
        // 既存の関数で、CloudFormation 管理外の同名ロググループを引き継ぐために付けている。
        adoptExistingLogGroup: true,
        memorySize: 512,
        timeout: cdk.Duration.minutes(5),
        environment: {
          NODE_ENV: environment,
          DYNAMODB_TABLE_NAME: dynamoTable.tableName,
          BATCH_TYPE: 'TEMPORARY_ALERT_EXPIRY',
        },
      }
    );

    // CloudFormation Outputs
    new cdk.CfnOutput(this, 'WebFunctionArn', {
      value: this.webFunction.functionArn,
      description: 'Web Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'FunctionUrl', {
      value: this.functionUrl.url,
      description: 'Web Lambda Function URL',
    });

    new cdk.CfnOutput(this, 'BatchMinuteFunctionArn', {
      value: this.batchMinuteFunction.functionArn,
      description: 'Batch Minute Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'BatchHourlyFunctionArn', {
      value: this.batchHourlyFunction.functionArn,
      description: 'Batch Hourly Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'BatchSummaryFunctionArn', {
      value: this.batchSummaryFunction.functionArn,
      description: 'Batch Summary Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'BatchDailyFunctionArn', {
      value: this.batchDailyFunction.functionArn,
      description: 'Batch Daily Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'BatchTemporaryAlertExpiryFunctionArn', {
      value: this.batchTemporaryAlertExpiryFunction.functionArn,
      description: 'Batch Temporary Alert Expiry Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'BatchForecastFunctionArn', {
      value: this.batchForecastFunction.functionArn,
      description: 'Batch Forecast Lambda Function ARN',
    });

    // Runtime Policies (IAM スタックで参照するため Export)
    new cdk.CfnOutput(this, 'WebRuntimePolicyArn', {
      value: this.webRuntimePolicy.managedPolicyArn,
      description: 'Web Runtime Managed Policy ARN',
    });

    new cdk.CfnOutput(this, 'BatchRuntimePolicyArn', {
      value: this.batchRuntimePolicy.managedPolicyArn,
      description: 'Batch Runtime Managed Policy ARN',
    });
  }
}
