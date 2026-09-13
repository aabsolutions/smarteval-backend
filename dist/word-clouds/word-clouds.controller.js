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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WordCloudsController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const jwt_auth_guard_1 = require("../auth/guards/jwt-auth.guard");
const roles_guard_1 = require("../auth/guards/roles.guard");
const roles_decorator_1 = require("../auth/decorators/roles.decorator");
const multer_image_config_1 = require("../common/config/multer-image.config");
const word_clouds_service_1 = require("./word-clouds.service");
const word_clouds_report_service_1 = require("./word-clouds-report.service");
const create_word_cloud_dto_1 = require("./dto/create-word-cloud.dto");
const update_word_cloud_dto_1 = require("./dto/update-word-cloud.dto");
const appearance_dto_1 = require("./dto/appearance.dto");
const word_cloud_constants_1 = require("./word-cloud.constants");
let WordCloudsController = class WordCloudsController {
    constructor(wordCloudsService, reportService) {
        this.wordCloudsService = wordCloudsService;
        this.reportService = reportService;
    }
    getAppearanceOptions() {
        return {
            palettes: Object.entries(word_cloud_constants_1.WORD_CLOUD_PALETTES).map(([key, colors]) => ({ key, colors })),
            fonts: word_cloud_constants_1.ALLOWED_FONTS,
            presets: word_cloud_constants_1.BACKGROUND_PRESETS,
        };
    }
    create(dto, req) {
        return this.wordCloudsService.create(dto, req.user.userId);
    }
    findAllByTeacher(req) {
        return this.wordCloudsService.findAllByTeacher(req.user.userId);
    }
    findOne(id, req) {
        return this.wordCloudsService.findOneByTeacher(id, req.user.userId);
    }
    getReport(id, req) {
        return this.reportService.getReport(id, req.user.userId);
    }
    exportExcel(id, req, res) {
        return this.reportService.exportExcel(id, req.user.userId, res);
    }
    update(id, dto, req) {
        return this.wordCloudsService.update(id, dto, req.user.userId);
    }
    updateAppearance(id, dto, req) {
        return this.wordCloudsService.updateAppearance(id, dto, req.user.userId);
    }
    uploadBackground(id, file, req) {
        if (!file) {
            throw new common_1.BadRequestException('No se recibió ninguna imagen');
        }
        return this.wordCloudsService.setBackgroundImage(id, file, req.user.userId);
    }
    remove(id, req) {
        return this.wordCloudsService.delete(id, req.user.userId);
    }
};
exports.WordCloudsController = WordCloudsController;
__decorate([
    (0, common_1.Get)('appearance-options'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "getAppearanceOptions", null);
__decorate([
    (0, common_1.Post)(),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [create_word_cloud_dto_1.CreateWordCloudDto, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "create", null);
__decorate([
    (0, common_1.Get)('teacher'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "findAllByTeacher", null);
__decorate([
    (0, common_1.Get)(':id'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "findOne", null);
__decorate([
    (0, common_1.Get)(':id/report'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "getReport", null);
__decorate([
    (0, common_1.Get)(':id/export/excel'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Request)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "exportExcel", null);
__decorate([
    (0, common_1.Put)(':id'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, update_word_cloud_dto_1.UpdateWordCloudDto, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "update", null);
__decorate([
    (0, common_1.Put)(':id/appearance'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, appearance_dto_1.AppearanceDto, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "updateAppearance", null);
__decorate([
    (0, common_1.Post)(':id/background'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('image', multer_image_config_1.multerImageConfig)),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.UploadedFile)()),
    __param(2, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "uploadBackground", null);
__decorate([
    (0, common_1.Delete)(':id'),
    (0, roles_decorator_1.Roles)('TEACHER', 'ADMIN'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Request)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], WordCloudsController.prototype, "remove", null);
exports.WordCloudsController = WordCloudsController = __decorate([
    (0, common_1.Controller)('word-clouds'),
    (0, common_1.UseGuards)(jwt_auth_guard_1.JwtAuthGuard, roles_guard_1.RolesGuard),
    __metadata("design:paramtypes", [word_clouds_service_1.WordCloudsService,
        word_clouds_report_service_1.WordCloudsReportService])
], WordCloudsController);
//# sourceMappingURL=word-clouds.controller.js.map