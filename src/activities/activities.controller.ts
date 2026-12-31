import { Body, Controller, Delete, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ActivitiesService } from './activities.service';
import { ImportActivityQuestionsDto } from './dto/import-activity-questions.dto';
import { SaveActivityDto } from './dto/save-activity.dto';

@Controller('activities')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('TEACHER', 'ADMIN')
export class ActivitiesController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Post()
  create(@Body() dto: SaveActivityDto, @Request() req) {
    return this.activitiesService.create(dto, req.user.userId);
  }

  @Get()
  findAll(@Request() req) {
    return this.activitiesService.findAllByTeacher(req.user.userId);
  }

  @Post('import-questions')
  importQuestions(@Body() dto: ImportActivityQuestionsDto, @Request() req) {
    return this.activitiesService.importFromBank(dto, req.user.userId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.activitiesService.findOne(id, req.user.userId);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: SaveActivityDto, @Request() req) {
    return this.activitiesService.update(id, dto, req.user.userId);
  }

  @Post(':id/duplicate')
  duplicate(@Param('id') id: string, @Request() req) {
    return this.activitiesService.duplicate(id, req.user.userId);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Request() req) {
    return this.activitiesService.remove(id, req.user.userId);
  }
}
