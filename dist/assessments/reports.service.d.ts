import { Model, Types } from 'mongoose';
import { AssessmentAttemptDocument } from '../assessment-attempts/assessment-attempt.schema';
import { AssessmentDocument } from './assessment.schema';
import { Response } from 'express';
import { StudentsService } from '../students/students.service';
export declare class ReportsService {
    private attemptModel;
    private assessmentModel;
    private studentsService;
    constructor(attemptModel: Model<AssessmentAttemptDocument>, assessmentModel: Model<AssessmentDocument>, studentsService: StudentsService);
    getResults(assessmentId: string, teacherId: string): Promise<{
        assessment: {
            title: string;
            maxAttempts: number;
            isSimulator: boolean;
        };
        metrics: {
            totalRespondieron: number;
            promedio: number;
            aprobados: number;
        };
        results: any[];
    }>;
    getTeacherSummary(teacherId: string): Promise<{
        totalAssessments: number;
        activeAssessments: number;
        totalAttempts: number;
        averageScorePercentage: number;
        approvalRate: number;
        scoreTrend: {
            assessmentId: string;
            title: string;
            averagePercentage: number;
            date: Date;
        }[];
        topStudents: {
            studentId: string;
            name: string;
            averagePercentage: number;
            attemptsCount: number;
        }[];
        studentsNeedingSupport: {
            studentId: string;
            name: string;
            averagePercentage: number;
            attemptsCount: number;
        }[];
        recentAssessments: {
            id: Types.ObjectId;
            title: string;
            status: "scheduled" | "active" | "closed";
            startTime: Date;
            endTime: Date;
        }[];
    }>;
    getAttemptDetail(assessmentId: string, attemptId: string, teacherId: string): Promise<any>;
    getQuestionAnalytics(assessmentId: string, teacherId: string): Promise<{
        statement: string;
        type: string;
        correctCount: number;
        totalCount: number;
        percentage: number;
    }[]>;
    exportExcel(assessmentId: string, teacherId: string, res: Response): Promise<void>;
}
