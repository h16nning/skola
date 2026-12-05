# Skola's sync server (and web app), as a Node container.
FROM node:22-slim AS build
RUN npm install -g pnpm@11
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm exec svelte-kit sync && pnpm build

FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm pkg delete scripts.prepare && npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY --from=build /app/build ./build
ENV NODE_ENV=production PORT=3000 SKOLA_DATA_DIR=/data
VOLUME /data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "build"]
