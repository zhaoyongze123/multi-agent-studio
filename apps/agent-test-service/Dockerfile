FROM node:24-alpine
WORKDIR /app
COPY . .
RUN corepack enable && pnpm install --frozen-lockfile
RUN pnpm --filter @studio/agent-test-service build
CMD ["node", "apps/agent-test-service/dist/main.js"]
