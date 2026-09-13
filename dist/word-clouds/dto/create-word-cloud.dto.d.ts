import { AppearanceDto } from './appearance.dto';
export declare class CreateWordCloudDto {
    title: string;
    prompt: string;
    description?: string;
    groupIds?: string[];
    explanationRequired?: boolean;
    maxWords?: number;
    appearance?: AppearanceDto;
}
