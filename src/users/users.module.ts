import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { User, UserSchema } from './schemas/user.schema';
import { Institution, InstitutionSchema } from '../institutions/schemas/institution.schema';
import { Group, GroupSchema } from '../groups/schemas/group.schema';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { NotificationsModule } from '../notifications/notifications.module';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [
    // Institution/Group/Assessment se registran solo como schemas (no se importan
    // sus módulos) para que getStats pueda contar sin acoplar UsersModule a
    // sus servicios ni crear dependencias circulares.
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Institution.name, schema: InstitutionSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Assessment.name, schema: AssessmentSchema },
    ]),
    NotificationsModule,
    CloudinaryModule
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
