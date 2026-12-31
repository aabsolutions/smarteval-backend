import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { Question, QuestionDocument } from '../questions/question.schema';
import { ContentError, ContentItem, ContentType, parseContent } from './domain/activity-content';
import { importQuestions, ImportResult } from './domain/import-questions';
import { acceptsContent } from './domain/template-registry';
import { ImportActivityQuestionsDto } from './dto/import-activity-questions.dto';
import { SaveActivityDto } from './dto/save-activity.dto';
import { ActivityPlay, ActivityPlayDocument } from './schemas/activity-play.schema';
import { Activity, ActivityDocument } from './schemas/activity.schema';

const MAX_TITLE_LENGTH = 120;

@Injectable()
export class ActivitiesService {
  constructor(
    @InjectModel(Activity.name) private activityModel: Model<ActivityDocument>,
    @InjectModel(ActivityPlay.name) private playModel: Model<ActivityPlayDocument>,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
  ) {}

  async create(dto: SaveActivityDto, teacherId: string) {
    return this.activityModel.create({ ...this.toData(dto), teacherId: new Types.ObjectId(teacherId) });
  }

  /** El listado no necesita el contenido: solo cuántos elementos tiene. */
  async findAllByTeacher(teacherId: string) {
    return this.activityModel
      .aggregate([
        { $match: { teacherId: new Types.ObjectId(teacherId) } },
        { $sort: { updatedAt: -1 } },
        {
          $project: {
            title: 1,
            contentType: 1,
            templateKey: 1,
            updatedAt: 1,
            share: 1,
            itemCount: { $size: '$content' },
          },
        },
      ])
      .exec();
  }

  async findOne(id: string, teacherId: string) {
    const activity = await this.activityModel.findOne(this.ownedBy(id, teacherId)).exec();
    if (!activity) throw this.notFound();
    return activity;
  }

  async update(id: string, dto: SaveActivityDto, teacherId: string) {
    const activity = await this.activityModel
      .findOneAndUpdate(this.ownedBy(id, teacherId), { $set: this.toData(dto) }, { new: true })
      .exec();
    if (!activity) throw this.notFound();
    return activity;
  }

  async duplicate(id: string, teacherId: string) {
    const { title, contentType, content, templateKey, settings } = await this.findOne(id, teacherId);
    const suffix = ' (copia)';
    return this.activityModel.create({
      title: title.slice(0, MAX_TITLE_LENGTH - suffix.length) + suffix,
      contentType,
      content,
      templateKey,
      settings,
      teacherId: new Types.ObjectId(teacherId),
    });
  }

  async remove(id: string, teacherId: string): Promise<void> {
    const { deletedCount } = await this.activityModel.deleteOne(this.ownedBy(id, teacherId)).exec();
    if (!deletedCount) throw this.notFound();
    await this.playModel.deleteMany({ activityId: new Types.ObjectId(id) }).exec();
  }

  /** No persiste: devuelve el contenido convertido para que el editor lo sume. */
  async importFromBank(dto: ImportActivityQuestionsDto, teacherId: string): Promise<ImportResult> {
    const questions = await this.questionModel
      .find({
        _id: { $in: dto.questionIds.map((id) => new Types.ObjectId(id)) },
        teacherId: new Types.ObjectId(teacherId),
      })
      .exec();

    return importQuestions(
      questions.map((q) => ({
        id: q._id.toString(),
        type: q.type,
        statement: q.statement,
        options: q.options,
        correctAnswers: q.correctAnswers,
        imageUrl: q.imageUrl,
      })),
      dto.contentType,
    );
  }

  private toData(dto: SaveActivityDto) {
    if (!acceptsContent(dto.templateKey, dto.contentType)) {
      throw new BadRequestException('Esa plantilla no se puede usar con este tipo de contenido');
    }
    return {
      title: dto.title.trim(),
      contentType: dto.contentType,
      content: this.parse(dto.contentType, dto.content),
      templateKey: dto.templateKey,
      settings: { timerSeconds: dto.settings.timerSeconds, shuffle: dto.settings.shuffle },
    };
  }

  private parse(type: ContentType, content: unknown): ContentItem[] {
    try {
      return parseContent(type, content);
    } catch (err) {
      if (err instanceof ContentError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  /** 404 también si es de otro docente: no se confirma que la actividad existe. */
  private ownedBy(id: string, teacherId: string) {
    if (!isValidObjectId(id)) throw this.notFound();
    return { _id: new Types.ObjectId(id), teacherId: new Types.ObjectId(teacherId) };
  }

  private notFound() {
    return new NotFoundException('Actividad no encontrada');
  }
}
