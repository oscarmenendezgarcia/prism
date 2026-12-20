# Prism 2.0 — the board, its API and the MCP server. Agents run in their own harness, not here.
#
#   docker run -p 3000:3000 -v prism-data:/data ghcr.io/oscarmenendezgarcia/prism:next
#
# The first run prints a link to create the admin account (`docker logs`); the code is also in
# /data/setup-code. Forgot the only admin's password: `docker exec <container> prism reset-password <email>`.

# ── Build: native SQLite binding and the frontend ────────────────────────────
FROM node:22-alpine AS builder

# better-sqlite3 compiles with node-gyp when there is no prebuilt binary for the platform.
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Lifecycle scripts cannot run yet: `prepare` builds the frontend, which is not copied.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm rebuild better-sqlite3

COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN cd frontend && npm ci
COPY frontend/ ./frontend/
RUN cd frontend && npm run build

# ── Runtime: what the npm package ships, and no build tools ──────────────────
FROM node:22-alpine

WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json server.js ./
COPY bin/ ./bin/
COPY src/ ./src/
COPY agents/ ./agents/
COPY mcp/mcp-server.js mcp/kanban-client.js mcp/agent-token.js mcp/tools.js mcp/tools.schema.json mcp/package.json ./mcp/

# `prism` on the PATH, for reset-password and doctor.
RUN ln -s /app/bin/cli.js /usr/local/bin/prism \
 && mkdir -p /data && chown node:node /data

USER node

# Listen on every interface of the container; publish the port on the host as you need.
# Pages are served same-origin, also behind a reverse proxy that keeps the Host header; any
# other browser origin goes in ALLOWED_ORIGINS.
ENV NODE_ENV=production \
    PORT=3000 \
    PRISM_HOST=0.0.0.0 \
    DATA_DIR=/data \
    PRISM_NO_UPDATE_CHECK=1

VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "server.js"]
