import { BackgroundType, WordCloudAppearance, WordCloudEntry } from './schemas/word-cloud.schema';
export interface PublicWord {
    key: string;
    text: string;
    count: number;
    weight: number;
    colorIndex: number;
    rotation: 0 | 90;
}
export interface TeacherEntryView {
    userId: string;
    name: string;
    username: string;
    displayText: string;
    explanation: string;
    updatedAt: Date;
}
export interface TeacherWord extends PublicWord {
    variants: string[];
    entries: TeacherEntryView[];
}
export interface ResolvedAppearance {
    backgroundType: BackgroundType;
    backgroundColor: string;
    backgroundImageUrl?: string;
    backgroundPresetKey?: string;
    backgroundDim: number;
    fontFamily: string;
    fontStack: string;
    baseFontSize: number;
    paletteKey: string;
    palette: string[];
}
export declare function hash32(str: string): number;
export declare function mulberry32(seed: number): () => number;
export declare function resolveAppearance(appearance: WordCloudAppearance): ResolvedAppearance;
interface SessionLike {
    _id: any;
    entries: WordCloudEntry[];
    appearance: WordCloudAppearance;
    layoutSeed: number;
    version: number;
}
export declare function buildPublicCloud(session: SessionLike): {
    sessionId: any;
    version: number;
    totalEntries: number;
    uniqueWords: number;
    maxCount: number;
    layoutSeed: number;
    words: {
        key: string;
        text: string;
        count: number;
        weight: number;
        colorIndex: number;
        rotation: 0 | 90;
    }[];
};
export declare function buildTeacherCloud(session: SessionLike): {
    sessionId: any;
    version: number;
    totalEntries: number;
    uniqueWords: number;
    maxCount: number;
    layoutSeed: number;
    words: TeacherWord[];
};
export declare function buildWordDetails(session: SessionLike, wordKey: string): {
    wordKey: string;
    text: string;
    count: number;
    entries: TeacherEntryView[];
};
export declare function buildFrequencies(session: SessionLike): {
    text: string;
    key: string;
    count: number;
    percentage: number;
    variants: string[];
}[];
export declare function formatFinishedAtLabel(date: Date): string;
export {};
