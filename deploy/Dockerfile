FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm pkg delete scripts.prepare && npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY build ./build
ENV NODE_ENV=production PORT=3000 DUVA_DATA_DIR=/data
VOLUME /data
CMD ["node", "--disable-warning=ExperimentalWarning", "build"]
