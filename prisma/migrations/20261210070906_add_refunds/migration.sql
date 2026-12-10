/*
  Warnings:

  - A unique constraint covering the columns `[related_transaction_id]` on the table `transactions` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "TransactionType" ADD VALUE 'REFUND';

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "related_transaction_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "transactions_related_transaction_id_key" ON "transactions"("related_transaction_id");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_related_transaction_id_fkey" FOREIGN KEY ("related_transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
