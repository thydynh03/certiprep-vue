FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY public/icon.svg public/
COPY src/ src/
COPY server/ server/
COPY data/scenarios.json data/scenarios.json
COPY scripts/generate-speedtest.mjs scripts/generate-speedtest.mjs
RUN npm run build

FROM node:24-bookworm-slim AS server-dependencies
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    CERTIPREP_HOST=0.0.0.0 \
    CERTIPREP_DB=/app/data/certiprep.sqlite

RUN install -d -o node -g node -m 0700 /app/data
COPY package.json ./
COPY --from=build /app/dist/ dist/
COPY --from=server-dependencies /app/server/node_modules/ server/node_modules/
COPY server/*.mjs server/
COPY src/exam.ts src/history.ts src/proctor-rules.ts src/relay-message.ts src/
COPY src/data/exams/ src/data/exams/

USER node
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=4s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz', { signal: AbortSignal.timeout(3000) }).then(r => { if (!r.ok) process.exitCode = 1 }).catch(() => { process.exitCode = 1 })"]
CMD ["node", "server/runtime.mjs"]
