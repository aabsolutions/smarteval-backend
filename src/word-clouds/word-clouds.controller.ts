import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Request,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { multerImageConfig } from '../common/config/multer-image.config';
import { WordCloudsService } from './word-clouds.service';
import { WordCloudsReportService } from './word-clouds-report.service';
import { CreateWordCloudDto } from './dto/create-word-cloud.dto';
import { UpdateWordCloudDto } from './dto/update-word-cloud.dto';
import { AppearanceDto } from './dto/appearance.dto';
import { BACKGROUND_PRESETS, ALLOWED_FONTS, WORD_CLOUD_PALETTES } from './word-cloud.constants';

/**
 * REST solo del docente. El alumno no tiene endpoints: entra por socket con el
 * PIN, igual que en Live Quiz.
 */
@Controller('word-clouds')
@UseGuards(JwtAuthGuard, RolesGuard)
export class WordCloudsController {
  constructor(
    private readonly wordCloudsService: WordCloudsService,
    private readonly reportService: WordCloudsReportService,
  ) {}

  /** Catálogo de apariencia: paletas resueltas, fuentes y presets. */
  @Get('appearance-options')
  @Roles('TEACHER', 'ADMIN')
  getAppearanceOptions() {
    return {
      palettes: Object.entries(WORD_CLOUD_PALETTES).map(([key, colors]) => ({ key, colors })),
      fonts: ALLOWED_FONTS,
      presets: BACKGROUND_PRESETS,
    };
  }

  @Post()
  @Roles('TEACHER', 'ADMIN')
  create(@Body() dto: CreateWordCloudDto, @Request() req) {
    return this.wordCloudsService.create(dto, req.user.userId);
  }

  @Get('teacher')
  @Roles('TEACHER', 'ADMIN')
  findAllByTeacher(@Request() req) {
    return this.wordCloudsService.findAllByTeacher(req.user.userId);
  }

  @Get(':id')
  @Roles('TEACHER', 'ADMIN')
  findOne(@Param('id') id: string, @Request() req) {
    return this.wordCloudsService.findOneByTeacher(id, req.user.userId);
  }

  @Get(':id/report')
  @Roles('TEACHER', 'ADMIN')
  getReport(@Param('id') id: string, @Request() req) {
    return this.reportService.getReport(id, req.user.userId);
  }

  @Get(':id/export/excel')
  @Roles('TEACHER', 'ADMIN')
  exportExcel(@Param('id') id: string, @Request() req, @Res() res: Response) {
    return this.reportService.exportExcel(id, req.user.userId, res);
  }

  @Put(':id')
  @Roles('TEACHER', 'ADMIN')
  update(@Param('id') id: string, @Body() dto: UpdateWordCloudDto, @Request() req) {
    return this.wordCloudsService.update(id, dto, req.user.userId);
  }

  @Put(':id/appearance')
  @Roles('TEACHER', 'ADMIN')
  updateAppearance(@Param('id') id: string, @Body() dto: AppearanceDto, @Request() req) {
    return this.wordCloudsService.updateAppearance(id, dto, req.user.userId);
  }

  @Post(':id/background')
  @Roles('TEACHER', 'ADMIN')
  @UseInterceptors(FileInterceptor('image', multerImageConfig))
  uploadBackground(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
  ) {
    if (!file) {
      throw new BadRequestException('No se recibió ninguna imagen');
    }
    return this.wordCloudsService.setBackgroundImage(id, file, req.user.userId);
  }

  @Delete(':id')
  @Roles('TEACHER', 'ADMIN')
  remove(@Param('id') id: string, @Request() req) {
    return this.wordCloudsService.delete(id, req.user.userId);
  }
}
