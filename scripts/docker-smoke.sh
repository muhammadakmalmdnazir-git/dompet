#!/usr/bin/env bash
# Smoke test for the Docker stack (npm run app:up first).
# Checks the things that only exist in Docker: nginx serving the app, the /api proxy,
# the SPA fallback, security headers, and a real login + top-up end to end.
#   npm run app:smoke                 (default http://localhost:8000)
#   BASE=http://localhost:8010 bash scripts/docker-smoke.sh
set -euo pipefail

BASE="${BASE:-http://localhost:8000}"
# SEED_PASSWORD from the environment, or from .env
SEED_PASSWORD="${SEED_PASSWORD:-$(grep -E '^SEED_PASSWORD=' .env | cut -d= -f2-)}"

pass() { echo "  ✓ $1"; }
fail() { echo "  ✗ $1"; exit 1; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "Smoke-testing $BASE"

[ "$(status "$BASE/healthz")" = 200 ] && pass "nginx is up" || fail "nginx /healthz"
curl -s "$BASE/api/health" | grep -q '"db":"up"' && pass "API reachable through /api, database up" || fail "/api/health"
curl -s "$BASE/history" | grep -q '<div id="root">' && pass "deep link /history serves the app (SPA fallback)" || fail "SPA fallback"
[ "$(curl -sI "$BASE/" | grep -ciE 'x-content-type-options|x-frame-options|referrer-policy')" = 3 ] \
  && pass "security headers present" || fail "security headers"

echo "Seeding demo data (safe to repeat)…"
docker compose --profile app run --rm migrate npx tsx prisma/seed.ts > /dev/null 2>&1

login() {
  curl -s -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$SEED_PASSWORD\"}" | sed -nE 's/.*"accessToken":"([^"]+)".*/\1/p'
}
TOKEN="$(login alice@dompet.test)"
[ -n "$TOKEN" ] && pass "log in as alice@dompet.test" || fail "login"

curl -s -X POST "$BASE/api/wallet/topup" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: smoke-$(date +%s%N)" -d '{"amount":"1.00"}' | grep -q '"status":"SUCCESS"' \
  && pass "top-up RM1.00" || fail "top-up"

ADMIN="$(login admin@dompet.test)"
curl -s "$BASE/api/admin/summary" -H "Authorization: Bearer $ADMIN" | grep -q '"booksBalanced":true' \
  && pass "books balanced" || fail "books balanced"

echo "All smoke checks passed."