import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { ActivitySessionsService } from './activity-sessions.service';
import { CreateSessionDto } from './session.dto';

@Controller('activities/:id/sessions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('TEACHER', 'ADMIN')
export class ActivitySessionsController {
  constructor(private readonly sessionsService: ActivitySessionsService) {}

  @Post()
  create(@Param('id') id: string, @Body() dto: CreateSessionDto, @Request() req) {
    return this.sessionsService.create(id, dto, req.user.userId);
  }

  @Get('active')
  findActive(@Param('id') id: string, @Request() req) {
    return this.sessionsService.findActive(id, req.user.userId);
  }
}
