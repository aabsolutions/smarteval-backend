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
exports.UpdateAppearanceWsDto = exports.RemoveEntryDto = exports.WordDetailsDto = exports.SubmitEntryDto = exports.SessionIdDto = exports.JoinByPinDto = void 0;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const appearance_dto_1 = require("./appearance.dto");
const word_cloud_constants_1 = require("../word-cloud.constants");
class JoinByPinDto {
}
exports.JoinByPinDto = JoinByPinDto;
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{6}$/, { message: 'El PIN debe tener 6 dígitos' }),
    __metadata("design:type", String)
], JoinByPinDto.prototype, "pin", void 0);
class SessionIdDto {
}
exports.SessionIdDto = SessionIdDto;
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], SessionIdDto.prototype, "sessionId", void 0);
class SubmitEntryDto {
}
exports.SubmitEntryDto = SubmitEntryDto;
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], SubmitEntryDto.prototype, "sessionId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Length)(1, word_cloud_constants_1.MAX_WORD_LENGTH),
    (0, class_validator_1.Matches)(/^[^\p{C}]+$/u, { message: 'La palabra contiene caracteres no permitidos' }),
    __metadata("design:type", String)
], SubmitEntryDto.prototype, "word", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(word_cloud_constants_1.MAX_EXPLANATION_LENGTH),
    __metadata("design:type", String)
], SubmitEntryDto.prototype, "explanation", void 0);
class WordDetailsDto {
}
exports.WordDetailsDto = WordDetailsDto;
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], WordDetailsDto.prototype, "sessionId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(word_cloud_constants_1.MAX_WORD_LENGTH),
    __metadata("design:type", String)
], WordDetailsDto.prototype, "wordKey", void 0);
class RemoveEntryDto {
}
exports.RemoveEntryDto = RemoveEntryDto;
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], RemoveEntryDto.prototype, "sessionId", void 0);
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], RemoveEntryDto.prototype, "userId", void 0);
class UpdateAppearanceWsDto {
}
exports.UpdateAppearanceWsDto = UpdateAppearanceWsDto;
__decorate([
    (0, class_validator_1.IsMongoId)(),
    __metadata("design:type", String)
], UpdateAppearanceWsDto.prototype, "sessionId", void 0);
__decorate([
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => appearance_dto_1.AppearanceDto),
    __metadata("design:type", appearance_dto_1.AppearanceDto)
], UpdateAppearanceWsDto.prototype, "appearance", void 0);
//# sourceMappingURL=ws-events.dto.js.map