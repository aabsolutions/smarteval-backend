import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WordCloudSession, WordCloudSessionSchema } from './schemas/word-cloud.schema';
import { WordCloudsController } from './word-clouds.controller';
import { WordCloudsService } from './word-clouds.service';
import { WordCloudsReportService } from './word-clouds-report.service';
import { WordCloudGateway } from './word-cloud.gateway';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WordCloudSession.name, schema: WordCloudSessionSchema },
    ]),
    AuthModule,
    UsersModule,
    CloudinaryModule,
  ],
  controllers: [WordCloudsController],
  providers: [WordCloudsService, WordCloudsReportService, WordCloudGateway],
  exports: [WordCloudsService],
})
export class WordCloudsModule {}
