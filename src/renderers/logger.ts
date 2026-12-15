import { isSafeCssColor, mapsUrl, safeHttpUrl } from "../assets";
import { adaptiveDuration, mediumDateTime, parseFlexibleDate } from "../dates";
import { blockEl, openImageLightbox, placeholderCard } from "../dom";
import { isEmojiLike, sfIcon } from "../icons";
import { isValidCoord, renderTiledMap } from "../map-tiles";
import { MapTileProvider } from "../settings";
import { BlockRenderer } from "./types";

interface FieldDefinition {
    id: string;
    name: string;
    fieldType?: string;
    unit?: string;
    isRequired?: boolean;
    options?: string[];
    optionColors?: Record<string, string>;
}

interface FieldValueEntry {
    id?: string;
    name?: string;
    type: string;
    value: unknown;
}

interface LoggerTemplateJSON {
    id?: string;
    name?: string;
    iconName?: string;
    eventType?: string;
    customFieldDefinitions?: FieldDefinition[];
    customFieldDefinitionsBase64?: string;
}

interface LoggerCapitJSON {
    id?: string;
    imageRef?: string;
    kindRaw?: number;
}

function decodeBase64Json<T>(b64: string | null | undefined): T | null {
    if (!b64) return null;
    try {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const text = new TextDecoder().decode(bytes);
        return JSON.parse(text) as T;
    } catch {
        return null;
    }
}

/** Deterministic stamp tilt angle matching `NoteBlockStyle.Logger.stampAngle(id:)` (-5..+5 deg). */
function stampAngle(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return ((Math.abs(h) % 1000) / 1000) * 10 - 5;
}

/**
 * Renders `bn:logger` matching `MarkdownToHTML.swift` lines 3447-3535 and 3659-3723.
 * Supports current `field.1..N` entries, legacy `customFieldValues` (JSON/base64),
 * `template` snapshots, simple `title`/`subtitle`/`number`/`unit` fields, dot-rail
 * duration ranges, CapIt stickers/stamps, and all 10 custom field types.
 */
export const logger: BlockRenderer = (el, fields, { assets, settings }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "logger");
        return;
    }

    const template = fields.json<LoggerTemplateJSON>("template");
    const name =
        template?.name?.trim() ||
        fields.nonEmptyStr("templateName") ||
        fields.nonEmptyStr("title") ||
        null;
    const rawTitle = fields.nonEmptyStr("title");
    const subtitle = fields.nonEmptyStr("subtitle");
    const numberVal = fields.nonEmptyStr("number");
    const unitVal = fields.nonEmptyStr("unit");

    const start = fields.date("startDate");
    const end = fields.date("endDate");
    const isRange =
        template?.eventType === "timeRange" || fields.bool("isAddTimeRange") === true;

    const definitions: FieldDefinition[] =
        template?.customFieldDefinitions ??
        decodeBase64Json<FieldDefinition[]>(template?.customFieldDefinitionsBase64) ??
        fields.json<FieldDefinition[]>("customFieldDefinitions") ??
        decodeBase64Json<FieldDefinition[]>(fields.str("customFieldDefinitions")) ??
        [];

    // Merge values from `field.1..N` (preferred) and legacy `customFieldValues` (JSON or base64)
    const valuesById = new Map<string, FieldValueEntry>();
    const orderedIds: string[] = [];

    for (const rawEntry of fields.indexedStrings("field.")) {
        try {
            const entry = JSON.parse(rawEntry) as FieldValueEntry;
            if (entry && entry.id && entry.type) {
                valuesById.set(entry.id, entry);
                orderedIds.push(entry.id);
            }
        } catch {
            // ignore malformed field entry
        }
    }

    if (valuesById.size === 0) {
        const legacy =
            fields.json<Record<string, FieldValueEntry>>("customFieldValues") ??
            decodeBase64Json<Record<string, FieldValueEntry>>(fields.str("customFieldValues")) ??
            {};
        for (const [id, entry] of Object.entries(legacy)) {
            if (entry && entry.type) {
                valuesById.set(id, { ...entry, id });
                orderedIds.push(id);
            }
        }
    }

    const capits = (fields.json<LoggerCapitJSON[]>("capits") ?? [])
        .map((c) => {
            const url = assets.url(c.imageRef);
            return url ? { url, angle: c.kindRaw === 1 ? stampAngle(c.id ?? c.imageRef ?? "") : 0 } : null;
        })
        .filter((x): x is { url: string; angle: number } => x !== null);

    if (!name && !start && valuesById.size === 0 && capits.length === 0 && !numberVal && !subtitle) {
        placeholderCard(el, "logger");
        return;
    }

    const card = blockEl(el, "logger");
    const head = card.createDiv({ cls: "logger-head" });
    const headText = head.createDiv({ cls: "logger-headtext" });

    // Title row with 30px tinted icon circle
    const row = headText.createDiv({ cls: "logger-row" });
    const iconEl = row.createSpan({ cls: "logger-icon" });
    const iconName = template?.iconName ?? fields.nonEmptyStr("iconName") ?? "square.grid.2x2";
    if (isEmojiLike(iconName)) {
        iconEl.setText(iconName);
    } else {
        sfIcon(iconEl, iconName, "📝");
    }
    row.createSpan({ cls: "logger-name", text: name ?? "Logger" });

    // Optional legacy/simple summary row (when distinct title, subtitle, or scalar number/unit exist)
    const showScalarTitle = Boolean(rawTitle && rawTitle !== name);
    if (showScalarTitle || subtitle || numberVal) {
        const summary = headText.createDiv({ cls: "logger-summary" });
        if (showScalarTitle && rawTitle) summary.createSpan({ text: rawTitle });
        if (numberVal) {
            summary.createSpan({ cls: "logger-summary-value", text: numberVal });
            if (unitVal) summary.createSpan({ cls: "secondary", text: unitVal });
        }
        if (subtitle) summary.createSpan({ cls: "secondary", text: subtitle });
    }

    // Time / TimeRange row matching `loggerTimeHTML`
    if (start) {
        appendLoggerTime(headText, start, isRange ? end : null, capits.length > 0);
    }

    // CapIt stickers: 1 -> right of header; >1 -> gallery grid below time
    if (capits.length === 1) {
        const box = head.createSpan({ cls: "logger-capit-single" });
        const img = box.createEl("img", { cls: "bn-zoomable", attr: { src: capits[0].url, alt: "" } });
        if (capits[0].angle !== 0) img.setCssProps({ transform: `rotate(${capits[0].angle.toFixed(1)}deg)` });
        img.addEventListener("click", () => openImageLightbox(capits[0].url));
    } else if (capits.length > 1) {
        const cols = Math.min(5, Math.max(1, capits.length));
        const grid = headText.createDiv({ cls: "logger-capits" });
        grid.setCssProps({ "--columns": String(cols) });
        for (const c of capits) {
            const img = grid.createEl("img", { cls: "bn-zoomable", attr: { src: c.url, alt: "" } });
            if (c.angle !== 0) img.setCssProps({ transform: `rotate(${c.angle.toFixed(1)}deg)` });
            img.addEventListener("click", () => openImageLightbox(c.url));
        }
    }

    // Build ordered field rows (definitions first, then any extra field.N entries not in definitions)
    const renderedIds = new Set<string>();
    const rowsToRender: Array<{ def: FieldDefinition; entry: FieldValueEntry | null }> = [];

    for (const def of definitions) {
        renderedIds.add(def.id);
        const entry = valuesById.get(def.id) ?? null;
        if (entry !== null || def.isRequired) {
            rowsToRender.push({ def, entry });
        }
    }
    for (const id of orderedIds) {
        if (renderedIds.has(id)) continue;
        renderedIds.add(id);
        const entry = valuesById.get(id);
        if (!entry) continue;
        rowsToRender.push({
            def: { id, name: entry.name?.trim() || id, fieldType: entry.type },
            entry,
        });
    }

    if (rowsToRender.length > 0) {
        const table = card.createDiv({ cls: "logger-fields" });
        for (const { def, entry } of rowsToRender) {
            const fRow = table.createDiv({ cls: "lf-row" });
            fRow.createSpan({ cls: "lf-name", text: def.name });
            const valEl = fRow.createSpan({ cls: "lf-value" });
            if (!entry) {
                valEl.createSpan({ cls: "secondary", text: "—" });
            } else {
                renderFieldValue(valEl, def, entry, settings.mapTiles ?? "hot");
            }
        }
    }
};

function appendLoggerTime(parent: HTMLElement, start: Date, end: Date | null, durationBelow: boolean): void {
    const first = mediumDateTime(start);
    if (!end) {
        parent.createSpan({ cls: "logger-time", text: first });
        return;
    }
    const range = parent.createSpan({
        cls: durationBelow ? "logger-range duration-below" : "logger-range",
    });
    const times = range.createSpan({ cls: "logger-range-times" });
    times.createSpan({ text: first });
    times.createSpan({ text: mediumDateTime(end) });

    const dur = adaptiveDuration(start, end);
    if (dur) {
        range.createSpan({ cls: "logger-duration", text: dur });
    }
}

function renderFieldValue(
    parent: HTMLElement,
    def: FieldDefinition,
    entry: FieldValueEntry,
    mapProvider: MapTileProvider
): void {
    const addOption = (opt: string) => {
        if (!opt) return;
        const span = parent.createSpan({ cls: "lf-option" });
        const color = def.optionColors?.[opt];
        if (color && isSafeCssColor(color)) {
            const dot = span.createSpan({ cls: "lf-dot" });
            dot.setCssProps({ background: color.trim() });
        }
        span.appendText(opt);
    };

    switch (entry.type) {
        case "numerical": {
            const raw = entry.value;
            if (raw === null || raw === undefined || raw === "") {
                parent.createSpan({ cls: "secondary", text: "—" });
                return;
            }
            const n = Number(raw);
            if (!Number.isFinite(n)) {
                parent.setText(String(raw));
                return;
            }
            parent.appendText(n.toLocaleString());
            if (def.unit) {
                parent.createSpan({ cls: "secondary lf-unit", text: def.unit });
            }
            return;
        }
        case "singleSelection": {
            const v = typeof entry.value === "string" ? entry.value : "";
            if (!v) {
                parent.createSpan({ cls: "secondary", text: "—" });
                return;
            }
            addOption(v);
            return;
        }
        case "multiSelection": {
            const list = Array.isArray(entry.value) ? entry.value.map(String).filter(Boolean) : [];
            if (list.length === 0) {
                parent.createSpan({ cls: "secondary", text: "—" });
                return;
            }
            for (const opt of list) addOption(opt);
            return;
        }
        case "text": {
            const txt = typeof entry.value === "string" ? entry.value : "";
            if (!txt) {
                parent.createSpan({ cls: "secondary", text: "—" });
                return;
            }
            parent.setText(txt);
            return;
        }
        case "switch": {
            const on = Boolean(entry.value);
            parent.createEl("b", {
                cls: on ? "lf-switch-on" : "lf-switch-off",
                text: on ? "✓" : "✗",
            });
            return;
        }
        case "rating": {
            const n = Math.max(0, Math.min(5, Math.trunc(Number(entry.value) || 0)));
            for (let i = 1; i <= 5; i++) {
                parent.createSpan({
                    cls: i <= n ? "lf-star" : "lf-star dim",
                    text: i <= n ? "★" : "☆",
                });
            }
            return;
        }
        case "time": {
            const d = parseFlexibleDate(entry.value);
            if (d) appendLoggerTime(parent, d, null, false);
            else parent.createSpan({ cls: "secondary", text: "—" });
            return;
        }
        case "timeRange": {
            const arr = Array.isArray(entry.value) ? entry.value : [];
            const s = parseFlexibleDate(arr[0]);
            const e = parseFlexibleDate(arr[1]);
            if (s) appendLoggerTime(parent, s, e, false);
            else parent.createSpan({ cls: "secondary", text: "—" });
            return;
        }
        case "link": {
            const raw = typeof entry.value === "string" ? entry.value.trim() : "";
            if (!raw) {
                parent.createSpan({ cls: "secondary", text: "—" });
                return;
            }
            const safe = safeHttpUrl(raw, false);
            let host = raw;
            if (safe) {
                try {
                    host = new URL(safe).host;
                } catch {
                    host = raw;
                }
            }
            const card: HTMLElement = safe
                ? parent.createEl("a", {
                      cls: "logger-link",
                      attr: { href: safe, target: "_blank", rel: "noopener" },
                  })
                : parent.createSpan({ cls: "logger-link" });
            card.createSpan({ cls: "logger-link-fallback", text: "↗" });
            const info = card.createSpan();
            info.createEl("b", { text: host });
            if (safe && safe !== host) {
                info.createEl("small", { text: raw });
            }
            return;
        }
        case "location": {
            const loc = entry.value as { title?: string; subtitle?: string; latitude?: number; longitude?: number } | null;
            if (!loc || (!loc.title && typeof loc.latitude !== "number")) {
                parent.createSpan({ cls: "secondary", text: "—" });
                return;
            }
            const coord =
                typeof loc.latitude === "number" &&
                typeof loc.longitude === "number" &&
                isValidCoord({ latitude: loc.latitude, longitude: loc.longitude })
                    ? { latitude: loc.latitude, longitude: loc.longitude }
                    : null;
            const map = parent.createSpan({ cls: "logger-map" });
            if (coord && mapProvider !== "off") {
                const mapStage = renderTiledMap(map, {
                    provider: mapProvider,
                    stageClass: "logger-map-stage",
                    frameHeight: 70,
                    centerOffsetY: -10,
                    singlePin: coord,
                    singlePointZoom: 15,
                    strokeColor: "var(--tint)",
                    hideAttribution: true,
                    ariaLabel: loc.title ? `Map of ${loc.title}` : "Location map",
                });
                if (mapStage) {
                    mapStage.createEl("a", {
                        cls: "map-open-link",
                        text: "Maps ↗",
                        attr: {
                            href: mapsUrl(coord.latitude, coord.longitude, loc.title),
                            target: "_blank",
                            rel: "noopener",
                        },
                    });
                }
            } else {
                const strip = map.createDiv({ cls: "map-strip" });
                sfIcon(strip.createSpan({ cls: "map-pin" }), "mappin.and.ellipse", "📍");
                if (coord) {
                    strip.createEl("a", {
                        cls: "map-open-link",
                        text: "Maps ↗",
                        attr: {
                            href: mapsUrl(coord.latitude, coord.longitude, loc.title),
                            target: "_blank",
                            rel: "noopener",
                        },
                    });
                }
            }
            map.createSpan({ cls: "map-sub", text: loc.title || loc.subtitle || "Location" });
            return;
        }
        default: {
            parent.setText(entry.value === null || entry.value === undefined ? "—" : String(entry.value));
        }
    }
}
