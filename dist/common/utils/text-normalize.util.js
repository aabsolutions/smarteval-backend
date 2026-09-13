"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeText = normalizeText;
function normalizeText(str) {
    return (str || '')
        .normalize('NFD')
        .replace(new RegExp('[\\u0300-\\u036f]', 'g'), '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, ' ');
}
//# sourceMappingURL=text-normalize.util.js.map