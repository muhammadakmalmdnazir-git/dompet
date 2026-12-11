# syntax=docker/dockerfile:1
# Dompet API image. Two stages: "build" has every tool; "runtime" has only what's needed to run.
#   docker build -t dompet-api .

# ─── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app

# Copy only the package files first: Docker caches this layer, so `npm ci` only re-runs
# when dependencies change — not on every code change.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
# prisma.config.ts requires DATABASE_URL even just to generate the client; no DB is contacted.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build

# ─── Stage 2: runtime ────────────────────────────────────────────────────────
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
# Production dependencies only. --omit=optional matters: @prisma/client lists the Prisma CLI as an
# OPTIONAL peer dependency, so npm would otherwise install the whole CLI (engines, TypeScript,
# Studio...) into the runtime image — hundreds of MB the running app never uses.
RUN npm ci --omit=dev --omit=optional && npm cache clean --force
COPY --from=build /app/dist ./dist

# Don't run as root: if the app were ever compromised, the attacker isn't root in the container.
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# Exec form (JSON array): node is PID 1 and receives SIGTERM from `docker stop`,
# so server.ts can shut down gracefully.
CMD ["node", "dist/server.js"]