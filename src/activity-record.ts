import { Prisma } from '@prisma/client';

export type AuditEntry = Pick<Prisma.ActivityLogUncheckedCreateInput, 'workspaceId' | 'projectId' | 'taskId' | 'actorId' | 'kind' | 'summary'>;

// Call from the mutation's transaction so failed writes never leave audit entries.
export function recordActivity(tx: Prisma.TransactionClient, entry: AuditEntry) {
  return tx.activityLog.create({ data: entry });
}
