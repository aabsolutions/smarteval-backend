import { Model, Types } from 'mongoose';
import { LiveQuiz } from './schemas/live-quiz.schema';
import { CreateLiveQuizDto } from './dto/create-live-quiz.dto';
import { UpdateLiveQuizDto } from './dto/update-live-quiz.dto';
import { ImportQuestionsDto } from './dto/import-questions.dto';
import { Question } from '../questions/question.schema';
export declare class LiveQuizzesService {
    private liveQuizModel;
    private questionModel;
    constructor(liveQuizModel: Model<LiveQuiz>, questionModel: Model<Question>);
    create(createDto: CreateLiveQuizDto, teacherId: string): Promise<LiveQuiz>;
    findAllByTeacher(teacherId: string): Promise<LiveQuiz[]>;
    findOne(id: string): Promise<LiveQuiz>;
    findOneByTeacher(id: string, teacherId: string): Promise<LiveQuiz>;
    findByPin(pin: string): Promise<LiveQuiz>;
    update(id: string, updateDto: UpdateLiveQuizDto, teacherId: string): Promise<LiveQuiz>;
    delete(id: string, teacherId: string): Promise<void>;
    importQuestionsFromBank(quizId: string, dto: ImportQuestionsDto, teacherId: string): Promise<LiveQuiz>;
    private shuffle;
    getReport(id: string, teacherId: string): Promise<{
        quizId: Types.ObjectId;
        title: string;
        startedAt: Date;
        finishedAt: Date;
        totalQuestions: number;
        totalParticipants: number;
        ranking: {
            rank: number;
            userId: string;
            name: string;
            totalScore: number;
            correctAnswers: number;
            totalResponseTimeMs: number;
        }[];
        perQuestion: {
            questionIndex: number;
            statement: string;
            type: string;
            totalAnswered: number;
            correctCount: number;
            correctPercentage: number;
            averageResponseTimeMs: number;
        }[];
    }>;
    generateUniquePin(): Promise<string>;
}
