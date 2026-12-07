/**
 * DevSyncStack の単体テスト
 *
 * コピー先の守り (-dev で終わること)、実行ロールの権限、スケジュールの input を検証する。
 */

import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { DevSyncStack } from '../../lib/dev-sync-stack';
import { MANIFEST } from '../../lib/dev-sync-manifest';
import type { ManifestEntry } from '../../lib/dev-sync-manifest';

const SOURCE_READER_ROLE_ARN =
  'arn:aws:iam::166562222746:role/nagiyu-stock-tracker-dev-sync-source-reader';

// コンテナイメージを使うスタックは IMAGE_TAG が無いと合成できないため、テストごとにダミーを渡す
const originalImageTag = process.env.IMAGE_TAG;

beforeEach(() => {
  process.env.IMAGE_TAG = 'test-tag';
});

afterEach(() => {
  if (originalImageTag === undefined) {
    delete process.env.IMAGE_TAG;
  } else {
    process.env.IMAGE_TAG = originalImageTag;
  }
});

function createStack(app: cdk.App, manifest: ManifestEntry[], id = 'TestStack'): DevSyncStack {
  return new DevSyncStack(app, id, {
    environment: 'dev',
    ecrRepositoryName: 'nagiyu-stock-tracker-dev-sync-ecr-dev',
    manifest,
    env: { account: '253388243634', region: 'ap-northeast-1' },
  });
}

function sampleEntry(overrides: Partial<ManifestEntry> = {}): ManifestEntry {
  return {
    sourceTable: 'nagiyu-test-main-prod',
    destTable: 'nagiyu-test-main-dev',
    strategy: 'mirror',
    scope: { pkPrefix: 'EXCHANGE#' },
    delete: 'on',
    schedule: 'rate(1 day)',
    ...overrides,
  };
}

describe('DevSyncStack', () => {
  let app: cdk.App;

  beforeEach(() => {
    app = new cdk.App();
  });

  describe('Lambda と実行ロール', () => {
    it('固定名の Lambda 関数と、SOURCE_READER_ROLE_ARN・ERROR_EVENTS_TABLE_NAME の環境変数を持つ', () => {
      const template = Template.fromStack(createStack(app, []));

      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: 'nagiyu-stock-tracker-dev-sync-dev',
        Environment: {
          Variables: Match.objectLike({
            SOURCE_READER_ROLE_ARN: SOURCE_READER_ROLE_ARN,
            ERROR_EVENTS_TABLE_NAME: 'nagiyu-error-events-dev',
          }),
        },
      });
    });

    it('実行ロールに固定名が付く', () => {
      const template = Template.fromStack(createStack(app, []));

      template.hasResourceProperties('AWS::IAM::Role', {
        RoleName: 'nagiyu-stock-tracker-dev-sync-dev-execution',
      });
    });

    it('実行ロールの AssumeRole の許可は、prod の読み取りロールの 1 つだけに向く', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));
      const allPolicies = JSON.stringify(template.findResources('AWS::IAM::Policy'));

      const assumeRoleCount = (allPolicies.match(/"sts:AssumeRole"/g) ?? []).length;
      expect(assumeRoleCount).toBe(1);
      expect(allPolicies).toContain(SOURCE_READER_ROLE_ARN);
    });

    it('error-events テーブルへの PutItem だけを、共有テーブルの ARN に対して許す', () => {
      const template = Template.fromStack(createStack(app, []));

      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            {
              Effect: 'Allow',
              Action: 'dynamodb:PutItem',
              Resource: { 'Fn::ImportValue': 'nagiyu-error-events-table-arn-dev' },
            },
          ]),
        },
      });
    });
  });

  describe('実行ロールの最小権限', () => {
    it('prod のテーブルへの直接の権限を持たない', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));
      const allPolicies = JSON.stringify(template.findResources('AWS::IAM::Policy'));

      expect(allPolicies).not.toContain('nagiyu-stock-tracker-main-prod');
      expect(allPolicies).not.toContain('dynamodb:Query');
      expect(allPolicies).not.toContain('dynamodb:GetItem');
    });

    it('コピー先の dev テーブルに PutItem、delete が on のとき DeleteItem と Scan を許す', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));
      const allPolicies = JSON.stringify(template.findResources('AWS::IAM::Policy'));

      expect(allPolicies).toContain('table/nagiyu-stock-tracker-main-dev');
      expect(allPolicies).toContain('dynamodb:PutItem');
      expect(allPolicies).toContain('dynamodb:DeleteItem');
      expect(allPolicies).toContain('dynamodb:Scan');
    });

    it('同じコピー先を持つ 2 エントリでも、コピー先の許可は 1 つずつにまとまる', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));
      const allPolicies = JSON.stringify(template.findResources('AWS::IAM::Policy'));

      // PutItem は、コピー先のテーブルと error-events テーブルの 2 件
      expect((allPolicies.match(/"dynamodb:PutItem"/g) ?? []).length).toBe(2);
      expect((allPolicies.match(/"dynamodb:DeleteItem"/g) ?? []).length).toBe(1);
    });

    it('delete が off のエントリのコピー先には、DeleteItem を許さない', () => {
      const template = Template.fromStack(createStack(app, [sampleEntry({ delete: 'off' })]));
      const allPolicies = JSON.stringify(template.findResources('AWS::IAM::Policy'));

      expect(allPolicies).not.toContain('dynamodb:DeleteItem');
    });
  });

  describe('スケジュール', () => {
    it('実際のマニフェストで、エントリ数 (2) のスケジュールが作られる', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));

      template.resourceCountIs('AWS::Scheduler::Schedule', 2);
      template.hasOutput('ManifestEntryCount', { Value: '2' });
    });

    it('スケジュールに名前・式・有効状態が設定される', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));

      for (const index of [0, 1]) {
        template.hasResourceProperties('AWS::Scheduler::Schedule', {
          Name: `nagiyu-stock-tracker-dev-sync-${index}`,
          ScheduleExpression: 'rate(1 day)',
          State: 'ENABLED',
        });
      }
    });

    it('スケジュールの input は、取引所と銘柄それぞれのジョブ設定になる', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));
      const schedules = Object.values(template.findResources('AWS::Scheduler::Schedule'));
      const inputs = schedules
        .map((schedule) => JSON.parse(schedule.Properties.Target.Input))
        .sort((a, b) => a.scope.pkPrefix.localeCompare(b.scope.pkPrefix));

      expect(inputs).toEqual([
        {
          sourceTable: 'nagiyu-stock-tracker-main-prod',
          destTable: 'nagiyu-stock-tracker-main-dev',
          strategy: 'mirror',
          scope: { pkPrefix: 'EXCHANGE#' },
          delete: 'on',
        },
        {
          sourceTable: 'nagiyu-stock-tracker-main-prod',
          destTable: 'nagiyu-stock-tracker-main-dev',
          strategy: 'mirror',
          scope: { pkPrefix: 'TICKER#' },
          delete: 'on',
        },
      ]);
    });

    it('gsiWindow のエントリの input に gsi が入り、scope のないエントリの input に scope が入らない', () => {
      const gsi = {
        indexName: 'GSI1',
        pkAttributeName: 'GSI1PK',
        pkValue: 'ALERT',
        skAttributeName: 'GSI1SK',
        windowDays: 7,
      };
      const template = Template.fromStack(
        createStack(app, [
          sampleEntry({ strategy: 'gsiWindow', scope: undefined, delete: 'off', gsi }),
        ])
      );
      const schedules = Object.values(template.findResources('AWS::Scheduler::Schedule'));
      const input = JSON.parse(schedules[0].Properties.Target.Input);

      expect(input.gsi).toEqual(gsi);
      expect(input).not.toHaveProperty('scope');
    });

    it('スケジューラーのロールは、この Lambda の InvokeFunction だけを許す', () => {
      const template = Template.fromStack(createStack(app, MANIFEST));

      template.hasResourceProperties('AWS::IAM::Role', {
        AssumeRolePolicyDocument: Match.objectLike({
          Statement: Match.arrayWith([
            Match.objectLike({ Principal: { Service: 'scheduler.amazonaws.com' } }),
          ]),
        }),
      });
      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({ Action: 'lambda:InvokeFunction', Effect: 'Allow' }),
          ]),
        },
      });
    });
  });

  describe('マニフェストの不変条件', () => {
    it('全エントリのコピー先が -dev で終わり、コピー元は prod テーブルである', () => {
      for (const entry of MANIFEST) {
        expect(entry.destTable.endsWith('-dev')).toBe(true);
        expect(entry.sourceTable).toBe('nagiyu-stock-tracker-main-prod');
      }
    });

    it('取引所 (EXCHANGE#) と銘柄 (TICKER#) の 2 エントリだけを、毎日、削除ありでミラーする', () => {
      expect(MANIFEST.map((entry) => entry.scope?.pkPrefix).sort()).toEqual([
        'EXCHANGE#',
        'TICKER#',
      ]);
      for (const entry of MANIFEST) {
        expect(entry.strategy).toBe('mirror');
        expect(entry.delete).toBe('on');
        expect(entry.schedule).toBe('rate(1 day)');
      }
    });
  });

  describe('synth 時の守り: コピー先が -dev で終わらないと止める', () => {
    it('コピー先が prod のテーブルのとき throw する', () => {
      expect(() => createStack(app, [sampleEntry({ destTable: 'nagiyu-test-main-prod' })])).toThrow(
        '-dev'
      );
    });

    it('コピー先が -dev を含むが末尾でないとき throw する', () => {
      expect(() =>
        createStack(app, [sampleEntry({ destTable: 'nagiyu-dev-test-main-prod' })])
      ).toThrow('-dev');
    });

    it('2 つ目のエントリだけが不正でも throw する', () => {
      expect(() =>
        createStack(app, [
          sampleEntry(),
          sampleEntry({ destTable: 'nagiyu-stock-tracker-main-prod' }),
        ])
      ).toThrow('-dev');
    });

    it('コピー先が -dev で終わるときは throw しない', () => {
      expect(() => createStack(app, [sampleEntry()])).not.toThrow();
    });
  });
});
