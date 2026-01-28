import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // Remote, multi-statement audit/notification writes need more than Prisma's
    // five-second default, while still bounding lock and transaction lifetimes.
    super({ transactionOptions: { maxWait: 5000, timeout: 15000 } });
  }
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
