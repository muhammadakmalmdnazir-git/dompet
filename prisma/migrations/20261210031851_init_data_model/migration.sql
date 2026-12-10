-- CreateEnum
CREATE TYPE "WalletKind" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('TOPUP', 'TRANSFER');

-- CreateEnum
CREATE TYPE "EntryDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "password_hash" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ (3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ (3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallets" (
    "id" UUID NOT NULL,
    "kind" "WalletKind" NOT NULL DEFAULT 'USER',
    "user_id" UUID,
    "currency" CHAR(3) NOT NULL DEFAULT 'MYR',
    "balance" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ (3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ (3) NOT NULL,
    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "type" "TransactionType" NOT NULL,
    "amount" DECIMAL(12, 2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'MYR',
    "description" VARCHAR(140),
    "from_wallet_id" UUID NOT NULL,
    "to_wallet_id" UUID NOT NULL,
    "initiated_by_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ (3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" BIGSERIAL NOT NULL,
    "transaction_id" UUID NOT NULL,
    "wallet_id" UUID NOT NULL,
    "direction" "EntryDirection" NOT NULL,
    "amount" DECIMAL(12, 2) NOT NULL,
    "balance_after" DECIMAL(12, 2) NOT NULL,
    "created_at" TIMESTAMPTZ (3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_user_id_key" ON "wallets" ("user_id");

-- CreateIndex
CREATE INDEX "transactions_from_wallet_id_created_at_idx" ON "transactions" (
    "from_wallet_id",
    "created_at"
);

-- CreateIndex
CREATE INDEX "transactions_to_wallet_id_created_at_idx" ON "transactions" ("to_wallet_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_initiated_by_id_idempotency_key_key" ON "transactions" (
    "initiated_by_id",
    "idempotency_key"
);

-- CreateIndex
CREATE INDEX "ledger_entries_wallet_id_created_at_idx" ON "ledger_entries" ("wallet_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_transaction_id_wallet_id_key" ON "ledger_entries" ("transaction_id", "wallet_id");

-- AddForeignKey
ALTER TABLE "wallets"
ADD CONSTRAINT "wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions"
ADD CONSTRAINT "transactions_from_wallet_id_fkey" FOREIGN KEY ("from_wallet_id") REFERENCES "wallets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions"
ADD CONSTRAINT "transactions_to_wallet_id_fkey" FOREIGN KEY ("to_wallet_id") REFERENCES "wallets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions"
ADD CONSTRAINT "transactions_initiated_by_id_fkey" FOREIGN KEY ("initiated_by_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Custom SQL (Prisma's schema language can't express these) ─────────────

-- A USER wallet can never go below zero. The SYSTEM wallet can (it funds top-ups).
ALTER TABLE "wallets"
ADD CONSTRAINT "wallets_user_balance_non_negative" CHECK (
    "kind" = 'SYSTEM'
    OR "balance" >= 0
);

-- USER wallets must have an owner; the SYSTEM wallet must not.
ALTER TABLE "wallets"
ADD CONSTRAINT "wallets_kind_matches_user" CHECK (
    ("kind" = 'USER') = ("user_id" IS NOT NULL)
);

-- Money movements are always positive, between two different wallets.
ALTER TABLE "transactions"
ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "transactions"
ADD CONSTRAINT "transactions_different_wallets" CHECK (
    "from_wallet_id" <> "to_wallet_id"
);

ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_amount_positive" CHECK ("amount" > 0);

-- The one SYSTEM wallet, with a fixed id the app can refer to.
INSERT INTO
    "wallets" (
        "id",
        "kind",
        "user_id",
        "currency",
        "balance",
        "updated_at"
    )
VALUES (
        '00000000-0000-0000-0000-000000000001',
        'SYSTEM',
        NULL,
        'MYR',
        0,
        NOW()
    );