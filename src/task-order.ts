import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export const taskOrder = [{ position: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }] satisfies Prisma.TaskOrderByWithRelationInput[];
export const taskInclude = { assignee: { select: { id: true, name: true } } } satisfies Prisma.TaskInclude;

export async function lockProject(tx: Prisma.TransactionClient, projectId: string) {
  await tx.$queryRaw`SELECT id FROM "Project" WHERE id = ${projectId} FOR UPDATE`;
}

export async function assertMutableStatus(tx: Prisma.TransactionClient, sprintId: string | null) {
  if (sprintId && (await tx.sprint.findUnique({ where: { id: sprintId } }))?.status === 'COMPLETED') {
    throw new ConflictException('Completed sprint task status and order cannot be changed');
  }
}
