# Multi-stage build for Stock Tracker Batch Lambda
# AWS Lambda 公式 Node.js 26 ベースイメージを使用

# ベースイメージ
# 版を固定せず主版のタグを使うのは、ベースイメージを取り直して作り直せば、そのとき出ている修正 (Node のパッチ版、OS の更新) が入るようにするため
FROM public.ecr.aws/lambda/nodejs:26 AS base

# ビルドステージ
FROM base AS builder
WORKDIR /app

# モノレポ全体のpackage.jsonとソースをコピー
COPY package*.json .npmrc ./
COPY core ./core/
COPY web ./web/
COPY batch ./batch/

# 依存関係をインストール（ソースコード存在下で実行）
RUN npm ci

# モノレポのルートからビルド
RUN npm run build --workspace=@nagiyu/stock-tracker-core
RUN npm run build --workspace=@nagiyu/stock-tracker-batch

# 実行ステージ
FROM base AS runner
WORKDIR ${LAMBDA_TASK_ROOT}

ENV NODE_ENV=production

# モノレポのルートnode_modulesをコピー（依存関係のホイスティングに対応）
COPY --from=builder /app/node_modules ./node_modules

# 必要なビルド成果物とpackage.jsonをコピー
COPY --from=builder /app/package*.json ./

# Core パッケージ
COPY --from=builder /app/core/package*.json ./core/
COPY --from=builder /app/core/dist ./core/dist

# Batch パッケージ
COPY --from=builder /app/batch/package*.json ./batch/
COPY --from=builder /app/batch/dist ./batch/dist

# Lambda ハンドラーを指定
# CMD は CDK の cmd オプションで上書きされる (例: batch/dist/src/minute.handler)
CMD ["batch/dist/src/minute.handler"]
