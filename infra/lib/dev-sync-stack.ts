import * as cdk from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import { Construct } from 'constructs';
import { createEcrImageFunction } from '@nagiyu/infra-common';
import { DEV_SYNC_EXECUTION_ROLE_NAME, DEV_SYNC_SOURCE_READER_ROLE_ARN } from './dev-sync-names';
import type { ManifestEntry } from './dev-sync-manifest';

export interface DevSyncStackProps extends cdk.StackProps {
  /** dev-sync は dev アカウントでだけ動かす */
  environment: 'dev';
  /**
   * dev-sync ECR リポジトリ名
   */
  ecrRepositoryName: string;
  /**
   * ジョブマニフェスト
   */
  manifest: ManifestEntry[];
}

/**
 * dev-sync メインスタック (dev アカウントにのみ作成)
 *
 * - 汎用 DynamoDB コピー Lambda（Docker イメージ）を 1 つデプロイ
 * - マニフェストの各エントリに対して EventBridge Scheduler スケジュールを作成
 *   - Lambda の input にジョブ設定を渡す
 * - IAM:
 *   - source（prod）テーブルへの直接の読み取り権限は付与しない。
 *     prod テーブルは AWS マネージドキー暗号化のためリソースポリシーによる
 *     クロスアカウント許可が使えないため、prod 側の読み取り専用ロール
 *     （`nagiyu-stock-tracker-dev-sync-source-reader`）を AssumeRole して読み取る。
 *     AssumeRole 先はこの 1 ロールの ARN に固定し、Lambda の環境変数
 *     `SOURCE_READER_ROLE_ARN` で渡す。
 *   - dest（自アカウントの `-dev` テーブル）には必要な操作だけを自アカウントに付与（最小権限）
 */
export class DevSyncStack extends cdk.Stack {
  public readonly syncFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: DevSyncStackProps) {
    super(scope, id, props);

    const { environment, ecrRepositoryName, manifest } = props;

    // ─────────────────────────────────────────
    // synth 時の安全ガード: dest テーブルが "-dev" で終わることを確認する
    // Lambda の実行時の同じ検査と合わせた多層防御により、
    // prod テーブルへの IAM 書込権限が CDK 合成時点で発行されることを防ぐ。
    // ─────────────────────────────────────────
    for (const entry of manifest) {
      if (!entry.destTable.endsWith('-dev')) {
        throw new Error(
          `マニフェストのコピー先テーブル "${entry.destTable}" が "-dev" で終わっていません。` +
            `prod テーブルへの IAM 書込権限発行を防ぐため、synth を中止します。`
        );
      }
    }

    // 既存 ECR リポジトリの参照
    const repository = ecr.Repository.fromRepositoryName(this, 'EcrRepository', ecrRepositoryName);

    const region = cdk.Stack.of(this).region;
    const account = cdk.Stack.of(this).account;

    // ─────────────────────────────────────────
    // Lambda 実行ロール（最小権限）
    // ─────────────────────────────────────────
    const executionRole = new iam.Role(this, 'SyncFunctionExecutionRole', {
      roleName: DEV_SYNC_EXECUTION_ROLE_NAME,
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: `Execution role for dev-sync Lambda (${environment})`,
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    // source（prod）テーブルへの直接の読み取り権限は付与せず、
    // prod 側の読み取り専用ロール（DEV_SYNC_SOURCE_READER_ROLE_ARN）への AssumeRole のみを許可する。
    // このロール自身が manifest の source テーブルに対する Scan/Query/GetItem を
    // 最小権限で制御するため、実行ロール側でテーブル単位のポリシーは持たない。
    executionRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['sts:AssumeRole'],
        resources: [DEV_SYNC_SOURCE_READER_ROLE_ARN],
      })
    );

    // マニフェストのエントリごとに dest 側の IAM ポリシーを付与（最小権限）
    // dest テーブルは PutItem 付与済みかどうかをキャッシュ
    const processedDestsPut = new Set<string>();
    // dest テーブルは DeleteItem/Scan 付与済みかどうかをキャッシュ（delete=on エントリにのみ付与）
    const processedDestsDelete = new Set<string>();

    for (const entry of manifest) {
      // dest テーブル: PutItem は常時付与
      if (!processedDestsPut.has(entry.destTable)) {
        processedDestsPut.add(entry.destTable);
        const destArn = `arn:aws:dynamodb:${region}:${account}:table/${entry.destTable}`;
        executionRole.addToPolicy(
          new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:PutItem'],
            resources: [destArn],
          })
        );
      }

      // dest テーブル: DeleteItem/Scan は delete='on' のエントリの dest にのみ付与
      // （gsiWindow や delete=off のエントリの dest に不要な権限を与えない最小権限設計）
      if (entry.delete === 'on' && !processedDestsDelete.has(entry.destTable)) {
        processedDestsDelete.add(entry.destTable);
        const destArn = `arn:aws:dynamodb:${region}:${account}:table/${entry.destTable}`;
        executionRole.addToPolicy(
          new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['dynamodb:DeleteItem', 'dynamodb:Scan'],
            resources: [destArn],
          })
        );
      }
    }

    // ─────────────────────────────────────────
    // Lambda 関数（Docker イメージ）
    // ─────────────────────────────────────────
    // 失敗時のエラーイベントは、共通部品が自アカウントの共有 error-events テーブルへ
    // 書き込めるように実行ロールへ権限を付与する。
    this.syncFunction = createEcrImageFunction(this, 'SyncFunction', {
      functionName: `nagiyu-stock-tracker-dev-sync-${environment}`,
      serviceName: 'stock-tracker-dev-sync',
      deployEnvironment: environment,
      repository,
      cmd: ['dev-sync/dist/src/sync-handler.handler'],
      role: executionRole,
      memorySize: 256,
      timeout: cdk.Duration.minutes(15),
      environment: {
        NODE_ENV: environment,
        SOURCE_READER_ROLE_ARN: DEV_SYNC_SOURCE_READER_ROLE_ARN,
      },
      description: 'prod → dev DynamoDB 汎用同期 Lambda（dev-sync）',
    });

    // ─────────────────────────────────────────
    // EventBridge Scheduler 用ロール
    // ─────────────────────────────────────────
    const schedulerRole = new iam.Role(this, 'SchedulerRole', {
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
      description: `Execution role for dev-sync EventBridge Scheduler (${environment})`,
    });
    schedulerRole.addToPolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['lambda:InvokeFunction'],
        resources: [this.syncFunction.functionArn],
      })
    );

    // ─────────────────────────────────────────
    // EventBridge Scheduler スケジュール
    // ─────────────────────────────────────────
    manifest.forEach((entry, index) => {
      // スケジュール名は、同じアカウントの default グループにある nagiyu-platform の dev-sync の
      // スケジュール (`dev-sync-...`) と衝突しないよう、サービス名を入れる。上限の 64 文字に収まる
      const scheduleName = `nagiyu-stock-tracker-dev-sync-${index}`;

      // EventBridge Scheduler の input: ジョブ設定 JSON
      const jobInput = JSON.stringify({
        sourceTable: entry.sourceTable,
        destTable: entry.destTable,
        strategy: entry.strategy,
        ...(entry.scope !== undefined ? { scope: entry.scope } : {}),
        delete: entry.delete,
        ...(entry.gsi !== undefined ? { gsi: entry.gsi } : {}),
      });

      new scheduler.CfnSchedule(this, `Schedule${index}`, {
        name: scheduleName,
        scheduleExpression: entry.schedule,
        flexibleTimeWindow: {
          mode: 'OFF',
        },
        target: {
          arn: this.syncFunction.functionArn,
          roleArn: schedulerRole.roleArn,
          input: jobInput,
        },
        description: `dev-sync: ${entry.sourceTable} → ${entry.destTable}`,
        state: 'ENABLED',
      });
    });

    // ─────────────────────────────────────────
    // Outputs
    // ─────────────────────────────────────────
    new cdk.CfnOutput(this, 'SyncFunctionArn', {
      value: this.syncFunction.functionArn,
      description: 'dev-sync Lambda Function ARN',
    });

    new cdk.CfnOutput(this, 'SyncFunctionName', {
      value: this.syncFunction.functionName,
      description: 'dev-sync Lambda Function 名',
    });

    new cdk.CfnOutput(this, 'ManifestEntryCount', {
      value: String(manifest.length),
      description: 'マニフェストに登録されたジョブ数',
    });
  }
}
