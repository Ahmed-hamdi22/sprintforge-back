import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PageQuery {
  @IsOptional() @IsString() @MaxLength(100) cursor?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
}

export function before(anchor?: { id: string; createdAt: Date } | null) {
  return anchor ? { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] } : {};
}

export function page<T extends { id: string }>(items: T[], limit: number) {
  return { items: items.slice(0, limit), nextCursor: items.length > limit ? items[limit - 1].id : null };
}
