import { IsBoolean, IsISO8601, IsOptional } from 'class-validator';

export class ShareActivityDto {
  /** false revoca el link para siempre: al volver a compartir se genera otro. */
  @IsBoolean()
  enabled: boolean;

  @IsBoolean()
  showLeaderboard: boolean;

  /** Ausente o null = no vence. */
  @IsOptional()
  @IsISO8601({ strict: true })
  expiresAt?: string | null;
}
