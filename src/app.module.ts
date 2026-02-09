import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthController, AuthGuard } from './auth';
import { AccessService, WorkspacesController } from './workspaces';
import { ProjectsController } from './tasks';
import { BoardController } from './board';
import { PrismaService } from './prisma.service';
import { InvitationsController, WorkspaceInvitationsController } from './invitations';
import { SprintsController } from './sprints';
import { CommentsController } from './comments';
import { ActivityController, NotificationsController } from './feeds';
import { NotificationConnectionController, NotificationTickets } from './notification-tickets';
import { NotificationEvents } from './notification-events';
import { NotificationsGateway } from './notifications.gateway';
import { GitHubCrypto } from './github-crypto';
import { GitHubLinks, GitHubLinksController } from './github-link';
import { GitHubWebhookController } from './github-webhook';
import { AnalyticsController } from './analytics';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local', '.env'] }),
    JwtModule.registerAsync({ inject: [ConfigService], useFactory: (config: ConfigService) => ({ secret: config.getOrThrow<string>('JWT_SECRET'), signOptions: { expiresIn: '15m' } }) }),
  ],
  controllers: [AuthController, WorkspacesController, ProjectsController, WorkspaceInvitationsController, InvitationsController, SprintsController, CommentsController, ActivityController, NotificationsController, BoardController, NotificationConnectionController, GitHubLinksController, GitHubWebhookController, AnalyticsController],
  providers: [PrismaService, AuthGuard, AccessService, NotificationTickets, NotificationEvents, NotificationsGateway, GitHubCrypto, GitHubLinks],
})
export class AppModule {}
