# Build from the repository root:  docker build -f apps/server/Dockerfile .
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
RUN npm ci --workspace @game/server --include-workspace-root
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN npm run build --workspace @game/server

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
RUN npm ci --workspace @game/server --omit=dev && npm cache clean --force
COPY --from=build /app/apps/server/dist apps/server/dist
USER node
EXPOSE 8080
CMD ["node", "apps/server/dist/index.js"]
