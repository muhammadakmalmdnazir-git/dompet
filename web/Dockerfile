# syntax=docker/dockerfile:1
# Dompet web app image: build the static site with Vite, then serve it with nginx.
#   docker build -t dompet-web web/

# ─── Stage 1: build ──────────────────────────────────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build          # -> /app/dist (plain HTML, CSS and JS files)

# ─── Stage 2: serve ──────────────────────────────────────────────────────────
FROM nginx:1.29-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1/healthz || exit 1