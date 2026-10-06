import { Controller, Get, Post, Patch, Body, Param, UseGuards, Request } from '@nestjs/common';
import { AssessmentAttemptsService } from './assessment-attempts.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('assessment-attempts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AssessmentAttemptsController {
  constructor(private readonly attemptsService: AssessmentAttemptsService) {}

  @Post('start/:assessmentId')
  @Roles('STUDENT')
  startAttempt(@Param('assessmentId') assessmentId: string, @Request() req) {
    return this.attemptsService.startAttempt(assessmentId, req.user.userId || req.user.sub);
  }

  @Post('submit/:attemptId')
  @Roles('STUDENT')
  submitAttempt(
    @Param('attemptId') attemptId: string,
    @Body('answers') answers: { questionId: string, answers: string[] }[],
    @Body('antiCheatLog') antiCheatLog: any,
    @Body('isTimeout') isTimeout: boolean,
    @Request() req
  ) {
    return this.attemptsService.submitAttempt(
      attemptId, 
      req.user.userId || req.user.sub, 
      answers,
      antiCheatLog,
      isTimeout
    );
  }

  @Post('generate-paper')
  @Roles('TEACHER', 'ADMIN')
  generatePaperAttempts(
    @Body('assessmentId') assessmentId: string,
    @Body('studentIds') studentIds: string[]
  ) {
    return this.attemptsService.generatePaperAttempts(assessmentId, studentIds);
  }

  @Get('eligible-students/:assessmentId')
  @Roles('TEACHER', 'ADMIN')
  getEligibleStudents(@Param('assessmentId') assessmentId: string) {
    return this.attemptsService.getEligibleStudentsForPaper(assessmentId);
  }

  @Post('submit-paper/:attemptId')
  @Roles('TEACHER', 'ADMIN', 'STUDENT')
  submitPaperAttempt(
    @Param('attemptId') attemptId: string,
    @Body('studentId') studentId: string,
    @Body('answers') answers: { questionId: string, answers: string[] }[]
  ) {
    return this.attemptsService.submitPaperAttempt(attemptId, studentId, answers);
  }

  @Get('student/leaderboard')
  @Roles('STUDENT')
  getStudentLeaderboard(@Request() req) {
    return this.attemptsService.getStudentLeaderboard(req.user.userId || req.user.sub);
  }

  @Get('student/history')
  @Roles('STUDENT')
  getStudentHistory(@Request() req) {
    return this.attemptsService.getStudentHistory(req.user.userId || req.user.sub);
  }

  @Get('teacher/student-history/:studentId')
  @Roles('TEACHER', 'ADMIN', 'SUPERADMIN')
  getStudentHistoryForTeacher(@Param('studentId') studentId: string, @Request() req) {
    return this.attemptsService.getStudentHistoryByProfileId(studentId, req.user);
  }

  @Get('status/:assessmentId')
  @Roles('STUDENT')
  getAttemptStatus(@Param('assessmentId') assessmentId: string, @Request() req) {
    return this.attemptsService.getAttemptStatus(assessmentId, req.user.userId || req.user.sub);
  }

  @Get('details/:attemptId')
  @Roles('STUDENT', 'TEACHER', 'ADMIN', 'SUPERADMIN')
  getAttemptDetails(@Param('attemptId') attemptId: string, @Request() req) {
    const roles = req.user.roles || [];
    const isOnlyStudent = roles.length === 1 && roles[0].name === 'STUDENT';
    
    if (!isOnlyStudent) {
      return this.attemptsService.getAttemptDetailsForTeacher(attemptId, req.user);
    }
    return this.attemptsService.getAttemptDetails(attemptId, req.user.userId || req.user.sub);
  }

  @Get('paper-attempt/:attemptId')
  @Roles('TEACHER', 'ADMIN', 'STUDENT')
  getPaperAttempt(@Param('attemptId') attemptId: string) {
    return this.attemptsService.getPaperAttemptById(attemptId);
  }

  @Patch(':id/archive')
  @Roles('TEACHER', 'ADMIN')
  archiveAttempt(@Param('id') id: string) {
    return this.attemptsService.archiveAttempt(id);
  }

  @Patch(':id/annul')
  @Roles('TEACHER', 'ADMIN', 'SUPERADMIN')
  annulAttempt(
    @Param('id') id: string,
    @Body('reason') reason: string,
    @Body('grade') grade: number,
    @Request() req
  ) {
    return this.attemptsService.annulAttempt(id, reason, grade, req.user);
  }

  @Patch(':id/unannul')
  @Roles('TEACHER', 'ADMIN', 'SUPERADMIN')
  unannulAttempt(@Param('id') id: string, @Request() req) {
    return this.attemptsService.unannulAttempt(id, req.user);
  }

  @Get(':assessmentId/archived')
  @Roles('TEACHER', 'ADMIN')
  getArchivedAttempts(@Param('assessmentId') assessmentId: string) {
    return this.attemptsService.getArchivedAttempts(assessmentId);
  }
}
