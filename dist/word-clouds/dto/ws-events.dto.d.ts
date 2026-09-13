import { AppearanceDto } from './appearance.dto';
export declare class JoinByPinDto {
    pin: string;
}
export declare class SessionIdDto {
    sessionId: string;
}
export declare class SubmitEntryDto {
    sessionId: string;
    word: string;
    explanation?: string;
}
export declare class WordDetailsDto {
    sessionId: string;
    wordKey: string;
}
export declare class RemoveEntryDto {
    sessionId: string;
    userId: string;
}
export declare class UpdateAppearanceWsDto {
    sessionId: string;
    appearance: AppearanceDto;
}
