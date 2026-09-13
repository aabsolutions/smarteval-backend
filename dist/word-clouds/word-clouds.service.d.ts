import { Model } from 'mongoose';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { CreateWordCloudDto } from './dto/create-word-cloud.dto';
import { UpdateWordCloudDto } from './dto/update-word-cloud.dto';
import { AppearanceDto } from './dto/appearance.dto';
import { WordCloudSession } from './schemas/word-cloud.schema';
export type SubmitResult = {
    status: 'ok';
    session: WordCloudSession;
} | {
    status: 'error';
    code: 'SESSION_CLOSED' | 'MAX_WORDS_REACHED' | 'CONFLICT';
};
export declare class WordCloudsService {
    private sessionModel;
    private cloudinaryService;
    constructor(sessionModel: Model<WordCloudSession>, cloudinaryService: CloudinaryService);
    create(dto: CreateWordCloudDto, teacherId: string): Promise<WordCloudSession>;
    findAllByTeacher(teacherId: string): Promise<WordCloudSession[]>;
    findOne(id: string): Promise<WordCloudSession>;
    findRaw(id: string): Promise<WordCloudSession | null>;
    findOneByTeacher(id: string, teacherId: string): Promise<WordCloudSession>;
    update(id: string, dto: UpdateWordCloudDto, teacherId: string): Promise<WordCloudSession>;
    delete(id: string, teacherId: string): Promise<void>;
    mergeAppearance(session: WordCloudSession, dto: AppearanceDto): void;
    updateAppearance(id: string, dto: AppearanceDto, teacherId: string): Promise<WordCloudSession>;
    setBackgroundImage(id: string, file: Express.Multer.File, teacherId: string): Promise<WordCloudSession>;
    private safeDeleteImage;
    openSession(id: string): Promise<WordCloudSession>;
    setEntriesOpen(id: string, open: boolean): Promise<WordCloudSession>;
    finishSession(id: string): Promise<WordCloudSession>;
    findJoinableByPin(pin: string): Promise<WordCloudSession | null>;
    submitEntry(sessionId: string, user: {
        userId: string;
        name: string;
        username: string;
    }, word: string, explanation: string): Promise<SubmitResult>;
    registerParticipant(sessionId: string, user: {
        userId: string;
        name: string;
        username: string;
    }): Promise<void>;
    removeEntry(sessionId: string, userId: string): Promise<WordCloudSession | null>;
    findEntryOf(session: WordCloudSession, userId: string): import("./schemas/word-cloud.schema").WordCloudEntry;
    finishedAtLabel(session: WordCloudSession): string | null;
    private randomPin;
}
