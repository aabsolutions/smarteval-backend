import { PartialType } from '@nestjs/mapped-types';
import { CreateWordCloudDto } from './create-word-cloud.dto';

export class UpdateWordCloudDto extends PartialType(CreateWordCloudDto) {}
