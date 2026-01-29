ALTER TABLE "Task" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0,
                   ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;

-- Preserve the previous newest-first ordering within each existing column.
WITH ranked AS (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY "projectId", "status" ORDER BY "createdAt" DESC, "id" ASC
  ) - 1 AS position FROM "Task"
)
UPDATE "Task" SET "position" = ranked.position FROM ranked WHERE "Task"."id" = ranked."id";

CREATE INDEX "Task_projectId_status_position_idx" ON "Task"("projectId", "status", "position");
