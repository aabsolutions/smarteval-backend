"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppearanceDto = void 0;
const class_validator_1 = require("class-validator");
const word_cloud_schema_1 = require("../schemas/word-cloud.schema");
const word_cloud_constants_1 = require("../word-cloud.constants");
class AppearanceDto {
}
exports.AppearanceDto = AppearanceDto;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(word_cloud_schema_1.BackgroundType),
    __metadata("design:type", String)
], AppearanceDto.prototype, "backgroundType", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(word_cloud_constants_1.HEX_COLOR_REGEX, { message: 'backgroundColor debe ser un hex de 6 dígitos (#RRGGBB)' }),
    __metadata("design:type", String)
], AppearanceDto.prototype, "backgroundColor", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(word_cloud_constants_1.PRESET_KEYS),
    __metadata("design:type", String)
], AppearanceDto.prototype, "backgroundPresetKey", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(word_cloud_constants_1.MAX_BACKGROUND_DIM),
    __metadata("design:type", Number)
], AppearanceDto.prototype, "backgroundDim", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(word_cloud_constants_1.ALLOWED_FONTS),
    __metadata("design:type", String)
], AppearanceDto.prototype, "fontFamily", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(word_cloud_constants_1.MIN_BASE_FONT_SIZE),
    (0, class_validator_1.Max)(word_cloud_constants_1.MAX_BASE_FONT_SIZE),
    __metadata("design:type", Number)
], AppearanceDto.prototype, "baseFontSize", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(word_cloud_constants_1.PALETTE_KEYS),
    __metadata("design:type", String)
], AppearanceDto.prototype, "paletteKey", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(word_cloud_constants_1.MAX_CUSTOM_PALETTE_COLORS),
    (0, class_validator_1.IsHexColor)({ each: true }),
    __metadata("design:type", Array)
], AppearanceDto.prototype, "customPalette", void 0);
//# sourceMappingURL=appearance.dto.js.map