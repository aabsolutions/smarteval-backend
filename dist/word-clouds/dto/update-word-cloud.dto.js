"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpdateWordCloudDto = void 0;
const mapped_types_1 = require("@nestjs/mapped-types");
const create_word_cloud_dto_1 = require("./create-word-cloud.dto");
class UpdateWordCloudDto extends (0, mapped_types_1.PartialType)(create_word_cloud_dto_1.CreateWordCloudDto) {
}
exports.UpdateWordCloudDto = UpdateWordCloudDto;
//# sourceMappingURL=update-word-cloud.dto.js.map