import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsIn, IsMongoId } from 'class-validator';
import { ContentType, MAX_ITEMS } from '../domain/activity-content';

export class ImportActivityQuestionsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ITEMS)
  @IsMongoId({ each: true })
  questionIds: string[];

  @IsIn(['questions', 'pairs', 'words'])
  contentType: ContentType;
}
