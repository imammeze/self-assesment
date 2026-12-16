-- CreateEnum
CREATE TYPE "OrgUnitType" AS ENUM ('DIRECTORATE', 'DIVISION', 'DEPARTMENT');

-- CreateTable
CREATE TABLE "org_units" (
    "id" TEXT NOT NULL,
    "parent_id" TEXT,
    "type" "OrgUnitType" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_auditable" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_org_units" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "org_unit_id" TEXT NOT NULL,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_org_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_target_units" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "org_unit_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_target_units_pkey" PRIMARY KEY ("id")
);

-- Migrate existing organization hierarchy data without losing rows
INSERT INTO "org_units" ("id", "parent_id", "type", "code", "name", "is_auditable", "is_active", "created_by_id", "created_at", "updated_at")
SELECT "id", NULL, 'DIRECTORATE'::"OrgUnitType", "code", "name", false, "is_active", "created_by_id", "created_at", "updated_at"
FROM "directorates";

INSERT INTO "org_units" ("id", "parent_id", "type", "code", "name", "is_auditable", "is_active", "created_by_id", "created_at", "updated_at")
SELECT "id", "directorate_id", 'DIVISION'::"OrgUnitType", "code", "name", false, "is_active", "created_by_id", "created_at", "updated_at"
FROM "divisions";

INSERT INTO "org_units" ("id", "parent_id", "type", "code", "name", "is_auditable", "is_active", "created_by_id", "created_at", "updated_at")
SELECT "id", "division_id", 'DEPARTMENT'::"OrgUnitType", "code", "name", true, "is_active", "created_by_id", "created_at", "updated_at"
FROM "departments";

INSERT INTO "user_org_units" ("id", "user_id", "org_unit_id", "created_by_id", "created_at", "updated_at")
SELECT "id", "user_id", "department_id", "created_by_id", "created_at", "updated_at"
FROM "user_departments";

INSERT INTO "question_target_units" ("id", "question_id", "org_unit_id", "created_at", "updated_at")
SELECT "id", "question_id", "department_id", "created_at", "updated_at"
FROM "question_target_departments";

-- Drop old constraints & indexes on assessments
ALTER TABLE "assessments" DROP CONSTRAINT "assessments_department_id_fkey";
DROP INDEX "assessments_department_id_status_idx";
DROP INDEX "assessments_period_id_standard_id_department_id_key";

-- Preserve column data via rename
ALTER TABLE "assessments" RENAME COLUMN "department_id" TO "org_unit_id";
ALTER TABLE "questions" RENAME COLUMN "all_departments" TO "all_units";

-- Drop old tables
DROP TABLE "user_departments";
DROP TABLE "question_target_departments";
DROP TABLE "departments";
DROP TABLE "divisions";
DROP TABLE "directorates";

-- CreateIndex
CREATE UNIQUE INDEX "org_units_code_key" ON "org_units"("code");
CREATE INDEX "org_units_parent_id_idx" ON "org_units"("parent_id");
CREATE INDEX "org_units_type_is_auditable_is_active_idx" ON "org_units"("type", "is_auditable", "is_active");

CREATE INDEX "user_org_units_org_unit_id_idx" ON "user_org_units"("org_unit_id");
CREATE UNIQUE INDEX "user_org_units_user_id_org_unit_id_key" ON "user_org_units"("user_id", "org_unit_id");

CREATE INDEX "question_target_units_org_unit_id_idx" ON "question_target_units"("org_unit_id");
CREATE UNIQUE INDEX "question_target_units_question_id_org_unit_id_key" ON "question_target_units"("question_id", "org_unit_id");

CREATE INDEX "assessments_org_unit_id_status_idx" ON "assessments"("org_unit_id", "status");
CREATE UNIQUE INDEX "assessments_period_id_standard_id_org_unit_id_key" ON "assessments"("period_id", "standard_id", "org_unit_id");

-- AddForeignKey
ALTER TABLE "org_units" ADD CONSTRAINT "org_units_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "org_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_org_units" ADD CONSTRAINT "user_org_units_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_org_units" ADD CONSTRAINT "user_org_units_org_unit_id_fkey" FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_target_units" ADD CONSTRAINT "question_target_units_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "question_target_units" ADD CONSTRAINT "question_target_units_org_unit_id_fkey" FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_org_unit_id_fkey" FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
