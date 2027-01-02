import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Question, QuestionSchema } from '../questions/question.schema';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';
import { ActivitySharingService } from './activity-sharing.service';
import { PublicActivitiesController } from './public-activities.controller';
import { ActivityPlay, ActivityPlaySchema } from './schemas/activity-play.schema';
import { Activity, ActivitySchema } from './schemas/activity.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Activity.name, schema: ActivitySchema },
      { name: ActivityPlay.name, schema: ActivityPlaySchema },
      { name: Question.name, schema: QuestionSchema },
    ]),
  ],
  controllers: [ActivitiesController, PublicActivitiesController],
  providers: [ActivitiesService, ActivitySharingService],
  exports: [ActivitiesService],
})
export class ActivitiesModule {}
