import { Document, Types, Schema as MongooseSchema } from 'mongoose';
export declare enum WordCloudStatus {
    DRAFT = "draft",
    OPEN = "open",
    CLOSED = "closed",
    FINISHED = "finished"
}
export declare enum BackgroundType {
    COLOR = "color",
    IMAGE = "image",
    PRESET = "preset"
}
export declare class WordCloudEntry {
    userId: Types.ObjectId;
    name: string;
    username: string;
    displayText: string;
    normalizedText: string;
    explanation: string;
    submittedAt: Date;
    updatedAt: Date;
    editCount: number;
}
export declare class WordCloudParticipant {
    userId: Types.ObjectId;
    name: string;
    username: string;
    joinedAt: Date;
}
export declare class WordCloudAppearance {
    backgroundType: BackgroundType;
    backgroundColor: string;
    backgroundImageUrl?: string;
    backgroundImagePublicId?: string;
    backgroundPresetKey?: string;
    backgroundDim: number;
    fontFamily: string;
    baseFontSize: number;
    paletteKey: string;
    customPalette?: string[];
}
export declare const WordCloudAppearanceSchema: MongooseSchema<WordCloudAppearance, import("mongoose").Model<WordCloudAppearance, any, any, any, Document<unknown, any, WordCloudAppearance, any, {}> & WordCloudAppearance & {
    _id: Types.ObjectId;
} & {
    __v: number;
}, any>, {}, {}, {}, {}, import("mongoose").DefaultSchemaOptions, WordCloudAppearance, Document<unknown, {}, import("mongoose").FlatRecord<WordCloudAppearance>, {}, import("mongoose").DefaultSchemaOptions> & import("mongoose").FlatRecord<WordCloudAppearance> & {
    _id: Types.ObjectId;
} & {
    __v: number;
}>;
export declare class WordCloudSession extends Document {
    title: string;
    prompt: string;
    description?: string;
    pin: string;
    pinActive: boolean;
    teacherId: Types.ObjectId;
    groupIds: Types.ObjectId[];
    status: WordCloudStatus;
    appearance: WordCloudAppearance;
    entries: WordCloudEntry[];
    participants: WordCloudParticipant[];
    layoutSeed: number;
    version: number;
    maxWords: number;
    explanationRequired: boolean;
    openedAt?: Date;
    closedAt?: Date;
    finishedAt?: Date;
}
export declare const WordCloudSessionSchema: MongooseSchema<WordCloudSession, import("mongoose").Model<WordCloudSession, any, any, any, Document<unknown, any, WordCloudSession, any, {}> & WordCloudSession & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}, any>, {}, {}, {}, {}, import("mongoose").DefaultSchemaOptions, WordCloudSession, Document<unknown, {}, import("mongoose").FlatRecord<WordCloudSession>, {}, import("mongoose").DefaultSchemaOptions> & import("mongoose").FlatRecord<WordCloudSession> & Required<{
    _id: Types.ObjectId;
}> & {
    __v: number;
}>;
