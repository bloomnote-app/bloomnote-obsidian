import { moodTimestamp, parseFlexibleDate } from "../dates";
import { blockEl, placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

/**
 * Matches `MoodExpression.ordered` (`MoodRecord.swift`) and `JournalMoodDetails` (`JournalMoodDetails.swift`).
 */
const FACES: Record<string, { emoji: string; valence: number }> = {
    face1: { emoji: "😠", valence: -0.68 },
    face2: { emoji: "😲", valence: 0.07 },
    face3: { emoji: "😁", valence: 0.6 },
    face4: { emoji: "🥰", valence: 0.68 },
    face5: { emoji: "😱", valence: 0.1 },
    face6: { emoji: "🤢", valence: -0.83 },
    face7: { emoji: "😮", valence: 0.04 },
    face8: { emoji: "😊", valence: 0.5 },
    face9: { emoji: "😰", valence: -0.61 },
    face10: { emoji: "🥳", valence: 0.95 },
    face11: { emoji: "😡", valence: -0.9 },
    face12: { emoji: "😭", valence: -0.95 },
    face13: { emoji: "🤩", valence: 0.87 },
    face14: { emoji: "😍", valence: 0.79 },
    face15: { emoji: "😔", valence: -0.27 },
    face16: { emoji: "😐", valence: 0.0 },
    face17: { emoji: "😵", valence: -0.04 },
    face18: { emoji: "😮‍💨", valence: -0.18 },
    face19: { emoji: "😢", valence: -0.54 },
    face20: { emoji: "😞", valence: -0.4 },
    face21: { emoji: "😳", valence: -0.2 },
    face22: { emoji: "😴", valence: -0.08 },
    face23: { emoji: "😟", valence: -0.34 },
    face24: { emoji: "🙂", valence: 0.26 },
    face25: { emoji: "🙁", valence: -0.48 },
};

const CLASSIFICATIONS = [
    "Very Unpleasant",
    "Unpleasant",
    "Slightly Unpleasant",
    "Neutral",
    "Slightly Pleasant",
    "Pleasant",
    "Very Pleasant",
];

const EMOTIONS = [
    "Amazed", "Amused", "Angry", "Anxious", "Ashamed", "Brave", "Calm", "Content",
    "Disappointed", "Discouraged", "Disgusted", "Embarrassed", "Excited", "Frustrated",
    "Grateful", "Guilty", "Happy", "Hopeless", "Irritated", "Jealous", "Joyful", "Lonely",
    "Passionate", "Peaceful", "Proud", "Relieved", "Sad", "Scared", "Stressed", "Surprised",
    "Worried", "Annoyed", "Confident", "Drained", "Hopeful", "Indifferent", "Overwhelmed",
    "Satisfied",
];

const FACTORS = [
    "Community", "Current Events", "Dating", "Education", "Family", "Fitness", "Friends",
    "Health", "Hobbies", "Identity", "Money", "Partner", "Self Care", "Spirituality",
    "Tasks", "Travel", "Work", "Weather",
];

interface LegacyMoodRecordJSON {
    date?: string | number;
    valence?: number;
    daily?: boolean;
    labels?: Array<number | string>;
    associations?: Array<number | string>;
    timeZoneID?: string;
}

interface JournalMoodDetailsJSON {
    date?: string | number;
    kind?: number; // 2 = daily
    valence?: number;
    classification?: number;
    labels?: Array<number | string>;
    associations?: Array<number | string>;
    timeZoneID?: string;
}

function classificationForValence(v: number): number {
    if (v <= -0.66) return 1;
    if (v <= -0.33) return 2;
    if (v < -0.1) return 3;
    if (v <= 0.1) return 4;
    if (v < 0.33) return 5;
    if (v < 0.66) return 6;
    return 7;
}

function closestFaceForValence(v: number): string {
    let best = "face16";
    let bestDiff = Infinity;
    for (const [id, info] of Object.entries(FACES)) {
        const diff = Math.abs(info.valence - v);
        if (diff < bestDiff) {
            bestDiff = diff;
            best = id;
        }
    }
    return best;
}

function lookupName(raw: number | string, table: string[]): string | null {
    if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= table.length) {
        return table[raw - 1];
    }
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        if (/^\d+$/.test(trimmed)) {
            const idx = Number(trimmed);
            if (idx >= 1 && idx <= table.length) return table[idx - 1];
        }
        return trimmed;
    }
    return null;
}

function parseListField(raw: string | null, table: string[]): string[] {
    if (!raw) return [];
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
        try {
            const arr = JSON.parse(trimmed) as Array<number | string>;
            if (Array.isArray(arr)) {
                return arr.map((x) => lookupName(x, table)).filter((x): x is string => Boolean(x));
            }
        } catch {
            // fall back to comma-separated
        }
    }
    return trimmed
        .split(",")
        .map((s) => lookupName(s, table))
        .filter((x): x is string => Boolean(x));
}

/**
 * Renders `bn:mood` matching `MarkdownToHTML.swift` lines 2749-2789.
 * Supports flat MoodRecord fields, legacy `moodDetails` JSON, and `journalMoodDetails` sidecar JSON.
 */
export const mood: BlockRenderer = async (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "mood");
        return;
    }

    const isJournal = fields.bool("journalMood") === true;
    const journalDetails = await assets.readJson<JournalMoodDetailsJSON>(fields.str("journalMoodDetails"));
    const legacyRecord = fields.json<LegacyMoodRecordJSON>("moodDetails");

    const rawText = fields.str("text")?.trim() ?? "";
    const emotionKey = fields.nonEmptyStr("emotion");

    if (isJournal && !journalDetails) {
        const card = blockEl(el, "mood");
        if (rawText) card.createDiv({ cls: "mood-text", text: rawText });
        card.createDiv({
            cls: "mood-date",
            text: "Open Bloomnote on the device that imported this mood to sync its details.",
        });
        return;
    }

    // Resolve valence, date, daily, labels, associations, timeZone
    const valence =
        journalDetails?.valence ??
        fields.num("valence") ??
        legacyRecord?.valence ??
        null;
    const date =
        parseFlexibleDate(journalDetails?.date) ??
        fields.date("date") ??
        parseFlexibleDate(legacyRecord?.date) ??
        fields.date("createdDate");
    const daily =
        journalDetails?.kind === 2 ||
        fields.bool("daily") === true ||
        legacyRecord?.daily === true;
    const timeZone =
        fields.nonEmptyStr("timeZone") ??
        journalDetails?.timeZoneID ??
        legacyRecord?.timeZoneID;

    const labels = journalDetails?.labels
        ? journalDetails.labels.map((x) => lookupName(x, EMOTIONS)).filter((x): x is string => Boolean(x))
        : fields.has("labels")
        ? parseListField(fields.str("labels"), EMOTIONS)
        : (legacyRecord?.labels ?? []).map((x) => lookupName(x, EMOTIONS)).filter((x): x is string => Boolean(x));

    const factors = journalDetails?.associations
        ? journalDetails.associations.map((x) => lookupName(x, FACTORS)).filter((x): x is string => Boolean(x))
        : fields.has("associations")
        ? parseListField(fields.str("associations"), FACTORS)
        : (legacyRecord?.associations ?? []).map((x) => lookupName(x, FACTORS)).filter((x): x is string => Boolean(x));

    const hasAnyContent =
        Boolean(emotionKey) ||
        Boolean(rawText) ||
        valence !== null ||
        labels.length > 0 ||
        factors.length > 0 ||
        Boolean(date) ||
        fields.bool("missingMoodRecord") === true;

    if (!hasAnyContent) {
        placeholderCard(el, "mood");
        return;
    }

    const faceId = emotionKey && FACES[emotionKey]
        ? emotionKey
        : valence !== null
        ? closestFaceForValence(valence)
        : null;
    const emoji = faceId ? FACES[faceId].emoji : "😊";

    let title = "Mood";
    if (journalDetails?.classification && journalDetails.classification >= 1 && journalDetails.classification <= CLASSIFICATIONS.length) {
        title = CLASSIFICATIONS[journalDetails.classification - 1];
    } else if (valence !== null) {
        title = CLASSIFICATIONS[classificationForValence(valence) - 1];
    } else if (emotionKey && FACES[emotionKey]) {
        title = CLASSIFICATIONS[classificationForValence(FACES[emotionKey].valence) - 1];
    }

    const card = blockEl(el, "mood");
    const heading = card.createDiv({ cls: "mood-heading" });
    heading.createSpan({ cls: "mood-face-emoji", text: emoji });
    heading.createSpan({ text: title });

    if (labels.length > 0) {
        card.createDiv({ cls: "mood-labels", text: labels.join(" · ") });
    }
    if (rawText) {
        card.createDiv({ cls: "mood-text", text: rawText });
    }
    if (factors.length > 0) {
        card.createDiv({ cls: "mood-factors", text: factors.join(" · ") });
    }
    if (date) {
        card.createDiv({ cls: "mood-date", text: moodTimestamp(date, daily, timeZone) });
    }
};
