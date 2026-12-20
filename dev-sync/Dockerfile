# dev-sync Lambda（prod の DynamoDB を dev へ写す同期）のイメージ
# AWS Lambda 公式 Node.js 26 ベースイメージを使用

# 版を固定せず主版のタグを使うのは、ベースイメージを取り直して作り直せば、そのとき出ている修正 (Node のパッチ版、OS の更新) が入るようにするため
FROM public.ecr.aws/lambda/nodejs:26 AS base

# ビルドステージ
FROM base AS builder
WORKDIR /app

# ルートの package.json と、使うワークスペースをコピーする。.npmrc は engine-strict を npm ci に効かせるために要る
COPY package*.json .npmrc ./
COPY dev-sync ./dev-sync/

# 依存関係をインストール（ソースコード存在下で実行）
RUN npm ci

# dev-sync をビルド（core には依存しない）
RUN npm run build --workspace=@nagiyu/stock-tracker-dev-sync

# 実行ステージ
FROM base AS runner
WORKDIR ${LAMBDA_TASK_ROOT}

ENV NODE_ENV=production

# ルートの node_modules をコピー（依存関係のホイスティングに対応）
COPY --from=builder /app/node_modules ./node_modules

# 必要なビルド成果物と package.json をコピー
COPY --from=builder /app/package*.json ./

# dev-sync
COPY --from=builder /app/dev-sync/package*.json ./dev-sync/
COPY --from=builder /app/dev-sync/dist ./dev-sync/dist

# Lambda ハンドラーは CDK 側の cmd で指定する
# - sync-handler: dev-sync/dist/src/sync-handler.handler
CMD ["dev-sync/dist/src/sync-handler.handler"]
