-- AlterTable
ALTER TABLE "evidences" ADD COLUMN     "file_hash" TEXT;

-- CreateIndex
CREATE INDEX "evidences_file_hash_idx" ON "evidences"("file_hash");

-- CreateIndex
CREATE INDEX "evidences_storage_key_idx" ON "evidences"("storage_key");
