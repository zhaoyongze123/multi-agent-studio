FROM node:24-alpine
WORKDIR /app
COPY . .
RUN corepack enable && pnpm install --frozen-lockfile
RUN pnpm --filter "./packages/*" build && pnpm --filter @studio/backend build
CMD ["node", "apps/backend/dist/main.js"]
