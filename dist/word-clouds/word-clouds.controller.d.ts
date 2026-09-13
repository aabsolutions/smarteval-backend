import { Response } from 'express';
import { WordCloudsService } from './word-clouds.service';
import { WordCloudsReportService } from './word-clouds-report.service';
import { CreateWordCloudDto } from './dto/create-word-cloud.dto';
import { UpdateWordCloudDto } from './dto/update-word-cloud.dto';
import { AppearanceDto } from './dto/appearance.dto';
export declare class WordCloudsController {
    private readonly wordCloudsService;
    private readonly reportService;
    constructor(wordCloudsService: WordCloudsService, reportService: WordCloudsReportService);
    getAppearanceOptions(): {
        palettes: {
            key: string;
            colors: string[];
        }[];
        fonts: readonly ["Outfit", "Poppins", "Montserrat", "Roboto", "Lora", "Bebas Neue", "Caveat"];
        presets: import("./word-cloud.constants").BackgroundPreset[];
    };
    create(dto: CreateWordCloudDto, req: any): Promise<import("./schemas/word-cloud.schema").WordCloudSession>;
    findAllByTeacher(req: any): Promise<import("./schemas/word-cloud.schema").WordCloudSession[]>;
    findOne(id: string, req: any): Promise<import("./schemas/word-cloud.schema").WordCloudSession>;
    getReport(id: string, req: any): Promise<{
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
    exportExcel(id: string, req: any, res: Response): Promise<void>;
    update(id: string, dto: UpdateWordCloudDto, req: any): Promise<import("./schemas/word-cloud.schema").WordCloudSession>;
    updateAppearance(id: string, dto: AppearanceDto, req: any): Promise<import("./schemas/word-cloud.schema").WordCloudSession>;
    uploadBackground(id: string, file: Express.Multer.File, req: any): Promise<import("./schemas/word-cloud.schema").WordCloudSession>;
    remove(id: string, req: any): Promise<void>;
}
