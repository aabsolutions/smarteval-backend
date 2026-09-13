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
exports.WordCloudsReportService = void 0;
const common_1 = require("@nestjs/common");
const ExcelJS = require("exceljs");
const word_clouds_service_1 = require("./word-clouds.service");
const word_cloud_aggregation_util_1 = require("./word-cloud-aggregation.util");
let WordCloudsReportService = class WordCloudsReportService {
    constructor(wordCloudsService) {
        this.wordCloudsService = wordCloudsService;
    }
    async getReport(id, teacherId) {
        const session = await this.wordCloudsService.findOneByTeacher(id, teacherId);
        return this.buildReport(session);
    }
    buildReport(session) {
        const cloud = (0, word_cloud_aggregation_util_1.buildTeacherCloud)(session);
        const frequencies = (0, word_cloud_aggregation_util_1.buildFrequencies)(session);
        return {
            sessionId: session._id.toString(),
            title: session.title,
            prompt: session.prompt,
            pin: session.pin,
            status: session.status,
            openedAt: session.openedAt,
            closedAt: session.closedAt,
            finishedAt: session.finishedAt,
            finishedAtLabel: this.wordCloudsService.finishedAtLabel(session),
            totalParticipants: session.participants?.length ?? 0,
            totalContributions: session.entries.length,
            uniqueWords: cloud.uniqueWords,
            appearance: (0, word_cloud_aggregation_util_1.resolveAppearance)(session.appearance),
            topWords: frequencies.slice(0, 10),
            frequencies,
            words: cloud.words,
            participations: this.buildParticipations(session),
        };
    }
    buildParticipations(session) {
        const entriesByUser = new Map(session.entries.map((e) => [e.userId.toString(), e]));
        const roster = session.participants?.length
            ? session.participants.map((p) => ({
                userId: p.userId.toString(),
                name: p.name,
                username: p.username,
                joinedAt: p.joinedAt,
            }))
            : session.entries.map((e) => ({
                userId: e.userId.toString(),
                name: e.name,
                username: e.username,
                joinedAt: e.submittedAt,
            }));
        return roster
            .map((person) => {
            const entry = entriesByUser.get(person.userId);
            return {
                userId: person.userId,
                name: person.name,
                username: person.username,
                joinedAt: person.joinedAt,
                participated: !!entry,
                displayText: entry?.displayText ?? '',
                normalizedText: entry?.normalizedText ?? '',
                explanation: entry?.explanation ?? '',
                submittedAt: entry?.submittedAt ?? null,
                updatedAt: entry?.updatedAt ?? null,
                editCount: entry?.editCount ?? 0,
            };
        })
            .sort((a, b) => Number(b.participated) - Number(a.participated) || a.name.localeCompare(b.name));
    }
    async exportExcel(id, teacherId, res) {
        const session = await this.wordCloudsService.findOneByTeacher(id, teacherId);
        const report = this.buildReport(session);
        const workbook = new ExcelJS.Workbook();
        const summary = workbook.addWorksheet('Resumen');
        summary.columns = [
            { header: 'Campo', key: 'field', width: 28 },
            { header: 'Valor', key: 'value', width: 60 },
        ];
        const rows = [
            ['Título', report.title],
            ['Consigna', report.prompt],
            ['PIN', report.pin],
            ['Estado', report.status],
            ['Apertura', report.openedAt ? this.fmt(report.openedAt) : 'N/A'],
            ['Cierre de envíos', report.closedAt ? this.fmt(report.closedAt) : 'N/A'],
            ['Finalización', report.finishedAt ? this.fmt(report.finishedAt) : 'N/A'],
            ['Alumnos que entraron', report.totalParticipants],
            ['Alumnos que participaron', report.totalContributions],
            [
                'Sin participar',
                Math.max(0, report.totalParticipants - report.totalContributions),
            ],
            ['Palabras únicas', report.uniqueWords],
        ];
        rows.forEach(([field, value]) => summary.addRow({ field, value }));
        summary.addRow({});
        summary.addRow({ field: 'TOP 10 PALABRAS', value: '' }).font = { bold: true };
        report.topWords.forEach((w, i) => {
            summary.addRow({
                field: `${i + 1}. ${w.text}`,
                value: `${w.count} menciones (${w.percentage.toFixed(1)}%)`,
            });
        });
        const detail = workbook.addWorksheet('Participantes');
        detail.columns = [
            { header: 'Estudiante', key: 'name', width: 30 },
            { header: 'Usuario/Cédula', key: 'username', width: 20 },
            { header: 'Participó', key: 'participated', width: 12 },
            { header: 'Palabra', key: 'displayText', width: 25 },
            { header: 'Normalizada', key: 'normalizedText', width: 25 },
            { header: 'Explicación', key: 'explanation', width: 70 },
            { header: 'Entró', key: 'joinedAt', width: 20 },
            { header: 'Enviado', key: 'submittedAt', width: 20 },
            { header: 'Última edición', key: 'updatedAt', width: 20 },
            { header: 'Nº ediciones', key: 'editCount', width: 14 },
        ];
        report.participations.forEach((p) => {
            const row = detail.addRow({
                name: p.name || 'N/A',
                username: p.username || 'N/A',
                participated: p.participated ? 'Sí' : 'No',
                displayText: p.participated ? p.displayText : '—',
                normalizedText: p.participated ? p.normalizedText : '—',
                explanation: p.participated
                    ? p.explanation || '(sin explicación)'
                    : '(no participó)',
                joinedAt: p.joinedAt ? this.fmt(p.joinedAt) : '—',
                submittedAt: p.submittedAt ? this.fmt(p.submittedAt) : '—',
                updatedAt: p.updatedAt ? this.fmt(p.updatedAt) : '—',
                editCount: p.participated ? p.editCount : '—',
            });
            if (!p.participated) {
                row.font = { color: { argb: 'FF94A3B8' } };
            }
        });
        detail.getColumn('explanation').alignment = { wrapText: true, vertical: 'top' };
        const freq = workbook.addWorksheet('Frecuencias');
        freq.columns = [
            { header: 'Palabra', key: 'text', width: 30 },
            { header: 'Ocurrencias', key: 'count', width: 15 },
            { header: 'Porcentaje (%)', key: 'percentage', width: 16 },
            { header: 'Variantes escritas', key: 'variants', width: 50 },
        ];
        report.frequencies.forEach((f) => {
            freq.addRow({
                text: f.text,
                count: f.count,
                percentage: Number(f.percentage.toFixed(2)),
                variants: f.variants.join(', '),
            });
        });
        [summary, detail, freq].forEach((sheet) => {
            sheet.getRow(1).font = { bold: true };
        });
        const safeTitle = (report.title || 'nube-de-palabras')
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/\s+/g, '-');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.xlsx"`);
        await workbook.xlsx.write(res);
        res.end();
    }
    fmt(date) {
        const d = new Date(date);
        const pad = (n) => n.toString().padStart(2, '0');
        return (`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ` +
            `${pad(d.getHours())}:${pad(d.getMinutes())}`);
    }
};
exports.WordCloudsReportService = WordCloudsReportService;
exports.WordCloudsReportService = WordCloudsReportService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [word_clouds_service_1.WordCloudsService])
], WordCloudsReportService);
//# sourceMappingURL=word-clouds-report.service.js.map