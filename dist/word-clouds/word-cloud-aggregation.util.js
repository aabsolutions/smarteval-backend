"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hash32 = hash32;
exports.mulberry32 = mulberry32;
exports.resolveAppearance = resolveAppearance;
exports.buildPublicCloud = buildPublicCloud;
exports.buildTeacherCloud = buildTeacherCloud;
exports.buildWordDetails = buildWordDetails;
exports.buildFrequencies = buildFrequencies;
exports.formatFinishedAtLabel = formatFinishedAtLabel;
const text_normalize_util_1 = require("../common/utils/text-normalize.util");
const word_cloud_constants_1 = require("./word-cloud.constants");
const word_cloud_schema_1 = require("./schemas/word-cloud.schema");
const HORIZONTAL_SHARE = 0.7;
function hash32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
        t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function groupEntries(entries) {
    const groups = new Map();
    entries.forEach((entry, index) => {
        const key = entry.normalizedText || (0, text_normalize_util_1.normalizeText)(entry.displayText);
        let group = groups.get(key);
        if (!group) {
            group = { key, variantCounts: new Map(), variantFirstSeen: new Map(), entries: [] };
            groups.set(key, group);
        }
        const display = entry.displayText;
        group.variantCounts.set(display, (group.variantCounts.get(display) ?? 0) + 1);
        if (!group.variantFirstSeen.has(display)) {
            group.variantFirstSeen.set(display, index);
        }
        group.entries.push(entry);
    });
    return [...groups.values()];
}
function pickDisplayText(group) {
    let best = '';
    let bestCount = -1;
    let bestSeen = Number.MAX_SAFE_INTEGER;
    group.variantCounts.forEach((count, variant) => {
        const seen = group.variantFirstSeen.get(variant) ?? Number.MAX_SAFE_INTEGER;
        if (count > bestCount || (count === bestCount && seen < bestSeen)) {
            best = variant;
            bestCount = count;
            bestSeen = seen;
        }
    });
    return best;
}
function buildWords(entries, layoutSeed, paletteLength) {
    const groups = groupEntries(entries);
    const maxCount = groups.reduce((max, g) => Math.max(max, g.entries.length), 0);
    const words = groups.map((group) => {
        const count = group.entries.length;
        const rand = mulberry32((layoutSeed ^ hash32(group.key)) >>> 0);
        return {
            group,
            word: {
                key: group.key,
                text: pickDisplayText(group),
                count,
                weight: maxCount > 0 ? count / maxCount : 0,
                colorIndex: paletteLength > 0 ? hash32(group.key) % paletteLength : 0,
                rotation: (rand() < HORIZONTAL_SHARE ? 0 : 90),
            },
        };
    });
    words.sort((a, b) => b.word.count - a.word.count || a.word.key.localeCompare(b.word.key));
    return { words, maxCount };
}
function resolveAppearance(appearance) {
    const palette = appearance.customPalette?.length
        ? appearance.customPalette
        : word_cloud_constants_1.WORD_CLOUD_PALETTES[appearance.paletteKey] ?? word_cloud_constants_1.WORD_CLOUD_PALETTES[word_cloud_constants_1.DEFAULT_PALETTE_KEY];
    let backgroundImageUrl = appearance.backgroundImageUrl;
    let backgroundColor = appearance.backgroundColor;
    if (appearance.backgroundType === word_cloud_schema_1.BackgroundType.PRESET) {
        const preset = word_cloud_constants_1.BACKGROUND_PRESETS.find((p) => p.key === appearance.backgroundPresetKey);
        if (preset) {
            backgroundImageUrl = preset.url || undefined;
            backgroundColor = preset.fallbackColor;
        }
    }
    return {
        backgroundType: appearance.backgroundType,
        backgroundColor,
        backgroundImageUrl,
        backgroundPresetKey: appearance.backgroundPresetKey,
        backgroundDim: appearance.backgroundDim,
        fontFamily: appearance.fontFamily,
        fontStack: word_cloud_constants_1.FONT_STACKS[appearance.fontFamily] ?? word_cloud_constants_1.FONT_STACKS['Poppins'],
        baseFontSize: appearance.baseFontSize,
        paletteKey: appearance.paletteKey,
        palette,
    };
}
function buildPublicCloud(session) {
    const appearance = resolveAppearance(session.appearance);
    const { words, maxCount } = buildWords(session.entries, session.layoutSeed, appearance.palette.length);
    return {
        sessionId: session._id.toString(),
        version: session.version,
        totalEntries: session.entries.length,
        uniqueWords: words.length,
        maxCount,
        layoutSeed: session.layoutSeed,
        words: words.map(({ word }) => ({
            key: word.key,
            text: word.text,
            count: word.count,
            weight: word.weight,
            colorIndex: word.colorIndex,
            rotation: word.rotation,
        })),
    };
}
function buildTeacherCloud(session) {
    const appearance = resolveAppearance(session.appearance);
    const { words, maxCount } = buildWords(session.entries, session.layoutSeed, appearance.palette.length);
    return {
        sessionId: session._id.toString(),
        version: session.version,
        totalEntries: session.entries.length,
        uniqueWords: words.length,
        maxCount,
        layoutSeed: session.layoutSeed,
        words: words.map(({ group, word }) => ({
            key: word.key,
            text: word.text,
            count: word.count,
            weight: word.weight,
            colorIndex: word.colorIndex,
            rotation: word.rotation,
            variants: [...group.variantCounts.keys()],
            entries: group.entries.map((e) => ({
                userId: e.userId.toString(),
                name: e.name,
                username: e.username,
                displayText: e.displayText,
                explanation: e.explanation ?? '',
                updatedAt: e.updatedAt,
            })),
        })),
    };
}
function buildWordDetails(session, wordKey) {
    const teacherCloud = buildTeacherCloud(session);
    const word = teacherCloud.words.find((w) => w.key === wordKey);
    return {
        wordKey,
        text: word?.text ?? '',
        count: word?.count ?? 0,
        entries: word?.entries ?? [],
    };
}
function buildFrequencies(session) {
    const teacherCloud = buildTeacherCloud(session);
    const total = session.entries.length;
    return teacherCloud.words.map((w) => ({
        text: w.text,
        key: w.key,
        count: w.count,
        percentage: total > 0 ? (w.count / total) * 100 : 0,
        variants: w.variants,
    }));
}
function formatFinishedAtLabel(date) {
    const pad = (n) => n.toString().padStart(2, '0');
    return (`${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ` +
        `${pad(date.getHours())}:${pad(date.getMinutes())}`);
}
//# sourceMappingURL=word-cloud-aggregation.util.js.map