-- AlterTable
ALTER TABLE "answers" ADD COLUMN     "self_due_date" DATE,
ADD COLUMN     "self_mitigation_plan" TEXT,
ADD COLUMN     "self_nca_date" DATE;
