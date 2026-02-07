CREATE TABLE "GitHubRepository" (
  "projectId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "secretCiphertext" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GitHubRepository_pkey" PRIMARY KEY ("projectId")
);
CREATE UNIQUE INDEX "GitHubRepository_fullName_key" ON "GitHubRepository"("fullName");
ALTER TABLE "GitHubRepository" ADD CONSTRAINT "GitHubRepository_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "GitHubEvent" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "deliveryId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GitHubEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GitHubEvent_deliveryId_key" ON "GitHubEvent"("deliveryId");
CREATE INDEX "GitHubEvent_projectId_createdAt_id_idx" ON "GitHubEvent"("projectId", "createdAt", "id");
ALTER TABLE "GitHubEvent" ADD CONSTRAINT "GitHubEvent_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "GitHubRepository"("projectId") ON DELETE CASCADE ON UPDATE CASCADE;
