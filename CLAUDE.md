# Dompet – Digital Wallet Simulation (portfolio project)
I am a final-year CS student building this to learn and to show on my CV.
I want to UNDERSTAND the code, not just get it working.

## Stack
- Node.js 20+, TypeScript (strict), Express 5
- Prisma ORM + PostgreSQL 16
- Zod for validation, JWT auth, bcryptjs for hashing
- Docker Compose runs all services: PostgreSQL (dev, port 5432), PostgreSQL (test, port 5433),
  and Adminer (DB viewer, port 8080). Later the API and web app also run in Docker Compose.
- Later: React (Vite + TypeScript) + Tailwind in /web, Jest + Supertest for tests

## Rules for you (Claude)
- Before writing code, explain your plan in a few bullet points and wait for my OK.
- Work in small steps. After each step, explain what the code does and why.
- Money is always DECIMAL(12,2), never float.
- Every money movement must use a DB transaction, row locking (SELECT ... FOR UPDATE),
  an idempotency key, and ledger entries (debit + credit).
- Never put secrets in code; use .env and keep .env.example updated.
- At the end of each task, tell me what to test manually and suggest a git commit message.
