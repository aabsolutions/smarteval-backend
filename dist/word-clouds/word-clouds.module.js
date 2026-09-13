"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WordCloudsModule = void 0;
const common_1 = require("@nestjs/common");
const mongoose_1 = require("@nestjs/mongoose");
const word_cloud_schema_1 = require("./schemas/word-cloud.schema");
const word_clouds_controller_1 = require("./word-clouds.controller");
const word_clouds_service_1 = require("./word-clouds.service");
const word_clouds_report_service_1 = require("./word-clouds-report.service");
const word_cloud_gateway_1 = require("./word-cloud.gateway");
const auth_module_1 = require("../auth/auth.module");
const users_module_1 = require("../users/users.module");
const cloudinary_module_1 = require("../cloudinary/cloudinary.module");
let WordCloudsModule = class WordCloudsModule {
};
exports.WordCloudsModule = WordCloudsModule;
exports.WordCloudsModule = WordCloudsModule = __decorate([
    (0, common_1.Module)({
        imports: [
            mongoose_1.MongooseModule.forFeature([
                { name: word_cloud_schema_1.WordCloudSession.name, schema: word_cloud_schema_1.WordCloudSessionSchema },
            ]),
            auth_module_1.AuthModule,
            users_module_1.UsersModule,
            cloudinary_module_1.CloudinaryModule,
        ],
        controllers: [word_clouds_controller_1.WordCloudsController],
        providers: [word_clouds_service_1.WordCloudsService, word_clouds_report_service_1.WordCloudsReportService, word_cloud_gateway_1.WordCloudGateway],
        exports: [word_clouds_service_1.WordCloudsService],
    })
], WordCloudsModule);
//# sourceMappingURL=word-clouds.module.js.map