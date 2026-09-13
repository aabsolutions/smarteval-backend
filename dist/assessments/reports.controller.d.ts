import { ReportsService } from './reports.service';
import { Response } from 'express';
export declare class ReportsController {
    private readonly reportsService;
    constructor(reportsService: ReportsService);
    getTeacherSummary(req: any): Promise<{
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
            id: import("mongoose").Types.ObjectId;
            title: string;
            status: "scheduled" | "active" | "closed";
            startTime: Date;
            endTime: Date;
        }[];
    }>;
    getResults(id: string, req: any): Promise<{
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
    getAttemptDetail(id: string, attemptId: string, req: any): Promise<any>;
    getQuestionAnalytics(id: string, req: any): Promise<{
        statement: string;
        type: string;
        correctCount: number;
        totalCount: number;
        percentage: number;
    }[]>;
    exportExcel(id: string, req: any, res: Response): Promise<void>;
}
