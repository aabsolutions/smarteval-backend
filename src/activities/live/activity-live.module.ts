import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../../auth/auth.module';
import { UsersModule } from '../../users/users.module';
import { ActivitiesModule } from '../activities.module';
import {
  ActivitySession,
  ActivitySessionAnswer,
  ActivitySessionAnswerSchema,
  ActivitySessionSchema,
} from './activity-session.schema';
import { ActivitySessionsController } from './activity-sessions.controller';
import { ActivitySessionsGateway } from './activity-sessions.gateway';
import { ActivitySessionsService } from './activity-sessions.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActivitySession.name, schema: ActivitySessionSchema },
      { name: ActivitySessionAnswer.name, schema: ActivitySessionAnswerSchema },
    ]),
    ActivitiesModule,
    AuthModule,
    UsersModule,
  ],
  controllers: [ActivitySessionsController],
  providers: [ActivitySessionsService, ActivitySessionsGateway],
})
export class ActivityLiveModule {}
