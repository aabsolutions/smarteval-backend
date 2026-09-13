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
exports.WordCloudSessionSchema = exports.WordCloudSession = exports.WordCloudAppearanceSchema = exports.WordCloudAppearance = exports.WordCloudParticipant = exports.WordCloudEntry = exports.BackgroundType = exports.WordCloudStatus = void 0;
const mongoose_1 = require("@nestjs/mongoose");
const mongoose_2 = require("mongoose");
const word_cloud_constants_1 = require("../word-cloud.constants");
var WordCloudStatus;
(function (WordCloudStatus) {
    WordCloudStatus["DRAFT"] = "draft";
    WordCloudStatus["OPEN"] = "open";
    WordCloudStatus["CLOSED"] = "closed";
    WordCloudStatus["FINISHED"] = "finished";
})(WordCloudStatus || (exports.WordCloudStatus = WordCloudStatus = {}));
var BackgroundType;
(function (BackgroundType) {
    BackgroundType["COLOR"] = "color";
    BackgroundType["IMAGE"] = "image";
    BackgroundType["PRESET"] = "preset";
})(BackgroundType || (exports.BackgroundType = BackgroundType = {}));
let WordCloudEntry = class WordCloudEntry {
};
exports.WordCloudEntry = WordCloudEntry;
__decorate([
    (0, mongoose_1.Prop)({ type: mongoose_2.Schema.Types.ObjectId, ref: 'User', required: true }),
    __metadata("design:type", mongoose_2.Types.ObjectId)
], WordCloudEntry.prototype, "userId", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudEntry.prototype, "name", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudEntry.prototype, "username", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, maxlength: word_cloud_constants_1.MAX_WORD_LENGTH }),
    __metadata("design:type", String)
], WordCloudEntry.prototype, "displayText", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudEntry.prototype, "normalizedText", void 0);
__decorate([
    (0, mongoose_1.Prop)({ maxlength: word_cloud_constants_1.MAX_EXPLANATION_LENGTH, default: '' }),
    __metadata("design:type", String)
], WordCloudEntry.prototype, "explanation", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: Date.now }),
    __metadata("design:type", Date)
], WordCloudEntry.prototype, "submittedAt", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: Date.now }),
    __metadata("design:type", Date)
], WordCloudEntry.prototype, "updatedAt", void 0);
__decorate([
    (0, mongoose_1.Prop)({ default: 0 }),
    __metadata("design:type", Number)
], WordCloudEntry.prototype, "editCount", void 0);
exports.WordCloudEntry = WordCloudEntry = __decorate([
    (0, mongoose_1.Schema)({ _id: false })
], WordCloudEntry);
let WordCloudParticipant = class WordCloudParticipant {
};
exports.WordCloudParticipant = WordCloudParticipant;
__decorate([
    (0, mongoose_1.Prop)({ type: mongoose_2.Schema.Types.ObjectId, ref: 'User', required: true }),
    __metadata("design:type", mongoose_2.Types.ObjectId)
], WordCloudParticipant.prototype, "userId", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudParticipant.prototype, "name", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudParticipant.prototype, "username", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: Date.now }),
    __metadata("design:type", Date)
], WordCloudParticipant.prototype, "joinedAt", void 0);
exports.WordCloudParticipant = WordCloudParticipant = __decorate([
    (0, mongoose_1.Schema)({ _id: false })
], WordCloudParticipant);
let WordCloudAppearance = class WordCloudAppearance {
};
exports.WordCloudAppearance = WordCloudAppearance;
__decorate([
    (0, mongoose_1.Prop)({ required: true, enum: BackgroundType, default: BackgroundType.COLOR }),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "backgroundType", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: '#F3F2FF' }),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "backgroundColor", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "backgroundImageUrl", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "backgroundImagePublicId", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "backgroundPresetKey", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: 0, min: 0, max: 0.7 }),
    __metadata("design:type", Number)
], WordCloudAppearance.prototype, "backgroundDim", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: word_cloud_constants_1.DEFAULT_FONT }),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "fontFamily", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: word_cloud_constants_1.DEFAULT_BASE_FONT_SIZE }),
    __metadata("design:type", Number)
], WordCloudAppearance.prototype, "baseFontSize", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: word_cloud_constants_1.DEFAULT_PALETTE_KEY }),
    __metadata("design:type", String)
], WordCloudAppearance.prototype, "paletteKey", void 0);
__decorate([
    (0, mongoose_1.Prop)({ type: [String], default: undefined }),
    __metadata("design:type", Array)
], WordCloudAppearance.prototype, "customPalette", void 0);
exports.WordCloudAppearance = WordCloudAppearance = __decorate([
    (0, mongoose_1.Schema)({ _id: false })
], WordCloudAppearance);
exports.WordCloudAppearanceSchema = mongoose_1.SchemaFactory.createForClass(WordCloudAppearance);
let WordCloudSession = class WordCloudSession extends mongoose_2.Document {
};
exports.WordCloudSession = WordCloudSession;
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudSession.prototype, "title", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudSession.prototype, "prompt", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", String)
], WordCloudSession.prototype, "description", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", String)
], WordCloudSession.prototype, "pin", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: false }),
    __metadata("design:type", Boolean)
], WordCloudSession.prototype, "pinActive", void 0);
__decorate([
    (0, mongoose_1.Prop)({ type: mongoose_2.Schema.Types.ObjectId, ref: 'User', required: true }),
    __metadata("design:type", mongoose_2.Types.ObjectId)
], WordCloudSession.prototype, "teacherId", void 0);
__decorate([
    (0, mongoose_1.Prop)({ type: [{ type: mongoose_2.Schema.Types.ObjectId, ref: 'Group' }], default: [] }),
    __metadata("design:type", Array)
], WordCloudSession.prototype, "groupIds", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, enum: WordCloudStatus, default: WordCloudStatus.DRAFT }),
    __metadata("design:type", String)
], WordCloudSession.prototype, "status", void 0);
__decorate([
    (0, mongoose_1.Prop)({ type: exports.WordCloudAppearanceSchema, default: () => ({}) }),
    __metadata("design:type", WordCloudAppearance)
], WordCloudSession.prototype, "appearance", void 0);
__decorate([
    (0, mongoose_1.Prop)({ type: [WordCloudEntry], default: [] }),
    __metadata("design:type", Array)
], WordCloudSession.prototype, "entries", void 0);
__decorate([
    (0, mongoose_1.Prop)({ type: [WordCloudParticipant], default: [] }),
    __metadata("design:type", Array)
], WordCloudSession.prototype, "participants", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true }),
    __metadata("design:type", Number)
], WordCloudSession.prototype, "layoutSeed", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: 0 }),
    __metadata("design:type", Number)
], WordCloudSession.prototype, "version", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: word_cloud_constants_1.DEFAULT_MAX_WORDS }),
    __metadata("design:type", Number)
], WordCloudSession.prototype, "maxWords", void 0);
__decorate([
    (0, mongoose_1.Prop)({ required: true, default: false }),
    __metadata("design:type", Boolean)
], WordCloudSession.prototype, "explanationRequired", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", Date)
], WordCloudSession.prototype, "openedAt", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", Date)
], WordCloudSession.prototype, "closedAt", void 0);
__decorate([
    (0, mongoose_1.Prop)(),
    __metadata("design:type", Date)
], WordCloudSession.prototype, "finishedAt", void 0);
exports.WordCloudSession = WordCloudSession = __decorate([
    (0, mongoose_1.Schema)({ timestamps: true })
], WordCloudSession);
exports.WordCloudSessionSchema = mongoose_1.SchemaFactory.createForClass(WordCloudSession);
exports.WordCloudSessionSchema.index({ pin: 1 }, { unique: true, partialFilterExpression: { pinActive: true } });
exports.WordCloudSessionSchema.index({ teacherId: 1, createdAt: -1 });
exports.WordCloudSessionSchema.index({ status: 1, pin: 1 });
exports.WordCloudSessionSchema.index({ 'entries.userId': 1 });
exports.WordCloudSessionSchema.index({ 'participants.userId': 1 });
//# sourceMappingURL=word-cloud.schema.js.map