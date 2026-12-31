import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ActivitySharingService } from './activity-sharing.service';
import { FinishPlayDto, StartPlayDto } from './dto/public-play.dto';

/**
 * SIN autenticación: se entra solo con el link.
 *
 * El límite global es de 100 por minuto por IP, y un colegio entero suele salir
 * por una sola. Acá se sube para que entren varias aulas a la vez.
 */
@Controller('public')
@Throttle({ default: { ttl: 60000, limit: 600 } })
export class PublicActivitiesController {
  constructor(private readonly sharingService: ActivitySharingService) {}

  @Get('activities/:slug')
  getActivity(@Param('slug') slug: string) {
    return this.sharingService.getPublic(slug);
  }

  @Get('activities/:slug/leaderboard')
  getLeaderboard(@Param('slug') slug: string) {
    return this.sharingService.getLeaderboard(slug);
  }

  @Post('activities/:slug/plays')
  @Throttle({ default: { ttl: 60000, limit: 300 } })
  startPlay(@Param('slug') slug: string, @Body() dto: StartPlayDto) {
    return this.sharingService.startPlay(slug, dto.nickname);
  }

  @Post('plays/:playId/finish')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60000, limit: 300 } })
  finishPlay(@Param('playId') playId: string, @Body() dto: FinishPlayDto) {
    return this.sharingService.finishPlay(playId, dto);
  }
}
