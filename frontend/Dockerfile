# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.14.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY apps/client/package.json ./apps/client/package.json
COPY apps/provider/package.json ./apps/provider/package.json
COPY packages/api/package.json ./packages/api/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/hooks/package.json ./packages/hooks/package.json
COPY packages/ui/package.json ./packages/ui/package.json

RUN pnpm install --frozen-lockfile

FROM deps AS build
ARG APP_NAME
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=""

ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_OUTPUT_STANDALONE=true
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=${NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}

COPY scripts ./scripts
COPY packages ./packages
COPY apps/${APP_NAME} ./apps/${APP_NAME}

RUN pnpm --filter @dispatch/${APP_NAME} build

FROM node:22-alpine AS runtime
ARG APP_NAME
ARG PORT=3000

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=${PORT}
ENV APP_NAME=${APP_NAME}

COPY --from=build --chown=node:node /app/apps/${APP_NAME}/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/${APP_NAME}/.next/static ./apps/${APP_NAME}/.next/static
COPY --from=build --chown=node:node /app/apps/${APP_NAME}/public ./apps/${APP_NAME}/public

USER node
EXPOSE ${PORT}

CMD ["sh", "-c", "exec node \"apps/${APP_NAME}/server.js\""]
