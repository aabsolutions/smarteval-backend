import { Response } from 'express';
import { WordCloudsService } from './word-clouds.service';
export declare class WordCloudsReportService {
    private readonly wordCloudsService;
    constructor(wordCloudsService: WordCloudsService);
    getReport(id: string, teacherId: string): Promise<{
        sessionId: string;
        title: string;
        prompt: string;
        pin: string;
        status: import("./schemas/word-cloud.schema").WordCloudStatus;
        openedAt: Date;
        closedAt: Date;
        finishedAt: Date;
        finishedAtLabel: string;
        totalParticipants: number;
        totalContributions: number;
        uniqueWords: number;
        appearance: import("./word-cloud-aggregation.util").ResolvedAppearance;
        topWords: {
            text: string;
            key: string;
            count: number;
            percentage: number;
            variants: string[];
        }[];
        frequencies: {
            text: string;
            key: string;
            count: number;
            percentage: number;
            variants: string[];
        }[];
        words: import("./word-cloud-aggregation.util").TeacherWord[];
        participations: {
            userId: string;
            name: string;
            username: string;
            joinedAt: Date;
            participated: boolean;
            displayText: string;
            normalizedText: string;
            explanation: string;
            submittedAt: Date;
            updatedAt: Date;
            editCount: number;
        }[];
    }>;
    private buildReport;
    private buildParticipations;
    exportExcel(id: string, teacherId: string, res: Response): Promise<void>;
    private fmt;
}
