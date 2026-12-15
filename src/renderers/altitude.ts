import { hourMinute24 } from "../dates";
import { blockEl, placeholderCard, spacer } from "../dom";
import { sfIcon } from "../icons";
import { BlockRenderer } from "./types";

type AltitudeUnit = "meter" | "feet";
type GpsDisplay = "dms" | "decimal";
type PressureUnit = "kPa" | "mBar" | "atm" | "mmHg";

interface LegacyPrefJSON {
    altitudeUnit?: string;
    gpsDisplayType?: string;
    pressureUnit?: string;
}

function formatDMS(value: number, isLat: boolean): string {
    const dir = isLat ? (value >= 0 ? "N" : "S") : value >= 0 ? "E" : "W";
    const abs = Math.abs(value);
    const deg = Math.trunc(abs);
    const min = Math.trunc((abs - deg) * 60);
    const sec = (abs - deg - min / 60) * 3600;
    return `${deg}°${min}'${sec.toFixed(2)}"${dir}`;
}

function formatCoord(lat: number, lon: number, mode: GpsDisplay): string {
    if (mode === "decimal") {
        return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
    }
    return `${formatDMS(lat, true)} ${formatDMS(lon, false)}`;
}

function formatAltitude(meters: number | null, unit: AltitudeUnit): string {
    if (meters === null) return "--";
    const converted = unit === "feet" ? meters / 0.3048 : meters;
    return Math.round(converted).toString();
}

function formatPressure(kPa: number | null, unit: PressureUnit): string {
    if (kPa === null) return "";
    switch (unit) {
        case "mBar":
            return `${(kPa * 10).toFixed(2)} mBar`;
        case "atm":
            return `${(kPa / 101.325).toFixed(4)} atm`;
        case "mmHg":
            return `${(kPa * 7.5006).toFixed(2)} mmHg`;
        default:
            return `${kPa.toFixed(2)} kPa`;
    }
}

function formatSpeed(mps: number | null): string {
    if (mps === null) return "";
    if (mps > 1000) return `${(mps / 1000).toFixed(1)} km/h`;
    return `${mps.toFixed(2)} m/s`;
}

/**
 * Renders `bn:altitude` matching `MarkdownToHTML.swift` lines 2855-2900
 * and `AltitudeDataConverter` (`AltitudeModel.swift`).
 */
export const altitude: BlockRenderer = (el, fields) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "altitude");
        return;
    }

    const legacyPref = fields.json<LegacyPrefJSON>("preference");
    const rawUnit = fields.str("altitudeUnit") ?? legacyPref?.altitudeUnit;
    const altUnit: AltitudeUnit = rawUnit === "feet" ? "feet" : "meter";

    const rawGps = fields.str("gpsDisplayType") ?? legacyPref?.gpsDisplayType;
    const gpsMode: GpsDisplay = rawGps === "decimal" ? "decimal" : "dms";

    const rawPressure = fields.str("pressureUnit") ?? legacyPref?.pressureUnit;
    const pressureUnit: PressureUnit =
        rawPressure === "mBar" || rawPressure === "atm" || rawPressure === "mmHg" ? rawPressure : "kPa";

    const style = fields.int("style") ?? 1;

    // Styles 4 & 5: single-row Sunrise / Sunset cards
    if (style === 4 || style === 5) {
        const isSunrise = style === 4;
        const row = blockEl(el, "alt-row");
        const icon = row.createSpan({ cls: "inline-symbol bn-tint" });
        sfIcon(icon, isSunrise ? "sunrise" : "sunset", isSunrise ? "🌅" : "🌇");
        row.createSpan({ cls: "alt-name", text: isSunrise ? "Sunrise" : "Sunset" });
        spacer(row);
        const d = fields.date(isSunrise ? "sunrise" : "sunset");
        if (d) {
            row.createEl("b", { text: hourMinute24(d) });
        } else {
            row.createSpan({ cls: "secondary", text: "Not Available" });
        }
        return;
    }

    const altVal = formatAltitude(fields.num("altitude"), altUnit);
    const unitLabel = altUnit === "feet" ? "ft" : "m";
    const lat = fields.num("latitude");
    const lon = fields.num("longitude");
    const place = fields.nonEmptyStr("titleOverride") ?? fields.nonEmptyStr("geocodeLocation");

    const buildReading = (parent: HTMLElement) => {
        const reading = parent.createDiv({ cls: "alt-reading" });
        reading.createSpan({ cls: "alt-value", text: altVal });
        reading.createEl("b", { cls: "alt-unit", text: unitLabel });
    };

    const appendLocationDetails = (subs: HTMLElement) => {
        const coordText = lat !== null && lon !== null ? formatCoord(lat, lon, gpsMode) : "N/A";
        subs.createDiv({ text: coordText });
        subs.createDiv({ cls: "alt-address", text: place ?? "Location not available" });
    };

    // Style 3: detailed altitude card with mountain icon + metrics row
    if (style >= 3) {
        const card = blockEl(el, "altitude", "detailed");
        const titleRow = card.createDiv({ cls: "alt-title" });
        const mIcon = titleRow.createSpan({ cls: "inline-symbol bn-tint" });
        sfIcon(mIcon, "mountain.2.fill", "⛰");
        titleRow.createSpan({ text: "Altitude" });

        buildReading(card);

        const subs = card.createDiv({ cls: "alt-subs" });
        appendLocationDetails(subs);

        const metrics = subs.createDiv({ cls: "alt-metrics" });
        const sr = fields.date("sunrise");
        const ss = fields.date("sunset");
        if (sr && ss) {
            const srSpan = metrics.createSpan();
            sfIcon(srSpan.createSpan({ cls: "inline-symbol" }), "sunrise", "🌅");
            srSpan.createSpan({ text: hourMinute24(sr) });

            const ssSpan = metrics.createSpan();
            sfIcon(ssSpan.createSpan({ cls: "inline-symbol" }), "sunset", "🌇");
            ssSpan.createSpan({ text: hourMinute24(ss) });
        }
        const pStr = formatPressure(fields.num("pressure"), pressureUnit);
        if (pStr) metrics.createSpan({ text: pStr });
        const sStr = formatSpeed(fields.num("speed"));
        if (sStr) metrics.createSpan({ text: sStr });
        return;
    }

    // Styles 1 & 2: horizontal header card
    const card = blockEl(el, "altitude");
    const head = card.createDiv({ cls: "alt-head" });
    const left = head.createDiv();
    left.createDiv({ cls: "alt-title", text: "Altitude" });
    if (style >= 2) {
        const subs = left.createDiv({ cls: "alt-subs" });
        appendLocationDetails(subs);
    }
    buildReading(head);
};
