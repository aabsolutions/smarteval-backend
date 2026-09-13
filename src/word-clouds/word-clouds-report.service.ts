import { Injectable } from '@nestjs/common';
import { Response } from 'express';
import * as ExcelJS from 'exceljs';
import { WordCloudsService } from './word-clouds.service';
import { WordCloudSession } from './schemas/word-cloud.schema';
import {
  buildFrequencies,
  buildTeacherCloud,
  resolveAppearance,
} from './word-cloud-aggregation.util';

/**
 * El sumario vive en el BACKEND y no en el cliente porque incluye las
 * explicaciones, que por diseño nunca viajan a un frontend de estudiante.
 * Así la protección es el mismo JwtAuthGuard + RolesGuard + ownership que
 * el resto del módulo, y no un "no lo muestres" del lado del navegador.
 */
@Injectable()
export class WordCloudsReportService {
  constructor(private readonly wordCloudsService: WordCloudsService) {}

  async getReport(id: string, teacherId: string) {
    const session = await this.wordCloudsService.findOneByTeacher(id, teacherId);
    return this.buildReport(session);
  }

  private buildReport(session: WordCloudSession) {
    const cloud = buildTeacherCloud(session);
    const frequencies = buildFrequencies(session);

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
      appearance: resolveAppearance(session.appearance),
      topWords: frequencies.slice(0, 10),
      frequencies,
      words: cloud.words,
      participations: this.buildParticipations(session),
    };
  }

  /**
   * El roster COMPLETO: todos los que entraron, participen o no.
   *
   * Un alumno que se conectó y no escribió nada es información de clase tan
   * válida como una palabra. Por eso se arma sobre `participants` y se le
   * adjunta su `entry` si existe, y no al revés.
   *
   * El fallback sobre `entries` cubre las sesiones creadas antes de que el
   * roster existiera: ahí `participants` está vacío y la única fuente es quién
   * escribió.
   */
  private buildParticipations(session: WordCloudSession) {
    const entriesByUser = new Map(session.entries.map((e) => [e.userId.toString(), e]));

    const roster: Array<{ userId: string; name: string; username: string; joinedAt: Date }> =
      session.participants?.length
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
      // Los que participaron primero; dentro de cada bloque, alfabético
      .sort(
        (a, b) =>
          Number(b.participated) - Number(a.participated) || a.name.localeCompare(b.name),
      );
  }

  async exportExcel(id: string, teacherId: string, res: Response) {
    const session = await this.wordCloudsService.findOneByTeacher(id, teacherId);
    const report = this.buildReport(session);

    const workbook = new ExcelJS.Workbook();

    // ── Hoja 1: Resumen ──
    const summary = workbook.addWorksheet('Resumen');
    summary.columns = [
      { header: 'Campo', key: 'field', width: 28 },
      { header: 'Valor', key: 'value', width: 60 },
    ];
    const rows: Array<[string, any]> = [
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

    // ── Hoja 2: Participantes (roster completo + su aporte) ──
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

      // Quien no participó va en gris: el docente escanea la columna de un vistazo
      if (!p.participated) {
        row.font = { color: { argb: 'FF94A3B8' } };
      }
    });
    detail.getColumn('explanation').alignment = { wrapText: true, vertical: 'top' };

    // ── Hoja 3: Frecuencias ──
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

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}.xlsx"`);

    await workbook.xlsx.write(res);
    res.end();
  }

  private fmt(date: Date | string): string {
    const d = new Date(date);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return (
      `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}`
    );
  }
}
