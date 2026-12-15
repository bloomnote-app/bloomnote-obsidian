import { isSameDay, isToday, mediumDate, mediumDateTime, monthDay, parseFlexibleDate, yearMonthDay } from "../dates";
import { blockEl, placeholderCard, spacer } from "../dom";
import { sfIcon, weatherIconEl } from "../icons";
import { TemperatureUnitPref } from "../settings";
import { BlockRenderer } from "./types";

interface BNWeatherCurrent {
    date: Date;
    temperatureC: number;
    condition: string;
    symbolName: string;
}

interface BNWeatherDay {
    date: Date;
    lowTemperatureC: number;
    highTemperatureC: number;
    condition: string;
    symbolName: string;
}

interface BNWeatherHour {
    date: Date;
    temperatureC: number;
    condition: string;
    symbolName: string;
}

interface WeatherSnapshot {
    current: BNWeatherCurrent | null;
    daily: BNWeatherDay[];
    hourly: BNWeatherHour[];
}

interface MeasurementJSON {
    value: number;
    unit?: { converter?: { coefficient?: number; constant?: number } };
}

interface LegacyStaticsJSON {
    currentWeather?: {
        temperature?: MeasurementJSON;
        symbolName?: string;
        condition?: string;
        date?: number | string;
    };
    dailyForecast?: {
        forecast?: Array<{
            date?: number | string;
            highTemperature?: MeasurementJSON;
            lowTemperature?: MeasurementJSON;
            symbolName?: string;
            condition?: string;
        }>;
    };
    hourlyForecast?: {
        forecast?: Array<{
            date?: number | string;
            temperature?: MeasurementJSON;
            symbolName?: string;
            condition?: string;
        }>;
    };
}

function measurementToC(m: MeasurementJSON | undefined): number | null {
    if (!m || typeof m.value !== "number" || !Number.isFinite(m.value)) return null;
    const conv = m.unit?.converter;
    if (!conv) return m.value;
    const coeff = conv.coefficient ?? 1;
    const constant = conv.constant ?? 0;
    return m.value * coeff + constant - 273.15;
}

function shouldUseFahrenheit(pref: TemperatureUnitPref): boolean {
    if (pref === "fahrenheit") return true;
    if (pref === "celsius") return false;
    const locale = typeof navigator !== "undefined" ? navigator.language : "en-GB";
    return /-(US|BS|BZ|KY|PW|LR)\b/i.test(locale);
}

function formatTemp(celsius: number, useF: boolean): string {
    const val = useF ? (celsius * 9) / 5 + 32 : celsius;
    return `${Math.round(val)}°`;
}

function parsePipeDay(raw: string): BNWeatherDay | null {
    const parts = raw.split("|").map((p) => p.trim());
    if (parts.length < 4) return null;
    const date = parseFlexibleDate(parts[0]);
    const rangeMatch = /^(-?\d+(?:\.\d+)?)\s*(?:°C|°)?\s*\.\.\s*(-?\d+(?:\.\d+)?)\s*(?:°C|°)?$/.exec(parts[1]);
    if (!date || !rangeMatch) return null;
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
    return {
        date,
        lowTemperatureC: low,
        highTemperatureC: high,
        condition: parts[2] || "",
        symbolName: parts[3] || "cloud",
    };
}

function parsePipeHour(raw: string): BNWeatherHour | null {
    const parts = raw.split("|").map((p) => p.trim());
    if (parts.length < 4) return null;
    const date = parseFlexibleDate(parts[0]);
    const tempMatch = /^(-?\d+(?:\.\d+)?)\s*(?:°C|°)?$/.exec(parts[1]);
    if (!date || !tempMatch) return null;
    const temp = Number(tempMatch[1]);
    if (!Number.isFinite(temp)) return null;
    return {
        date,
        temperatureC: temp,
        condition: parts[2] || "",
        symbolName: parts[3] || "cloud",
    };
}

// ---------------------------------------------------------------------------
// Exact port of `WeatherTemperatureScale` from `TemperatureBarView.swift`
// ---------------------------------------------------------------------------

interface Anchor {
    degrees: number;
    r: number;
    g: number;
    b: number;
    w: number; // themeWeight
}

function makeAnchor(degrees: number, r: number, g: number, b: number, theme: number): Anchor {
    return { degrees, r: r * (1 - theme), g: g * (1 - theme), b: b * (1 - theme), w: theme };
}

const TEMP_ANCHORS: Anchor[] = [
    makeAnchor(-10, 84, 107, 221, 0.08),
    makeAnchor(0, 40, 147, 235, 0.12),
    makeAnchor(10, 42, 186, 196, 0.3),
    makeAnchor(18, 107, 176, 153, 0.85),
    makeAnchor(26, 255, 174, 37, 0.32),
    makeAnchor(32, 255, 114, 30, 0.15),
    makeAnchor(38, 235, 66, 63, 0.08),
];

function anchorAt(degrees: number): { baseR: number; baseG: number; baseB: number; themeWeight: number } {
    let a = TEMP_ANCHORS[0];
    if (!Number.isFinite(degrees) || degrees <= a.degrees) {
        return toTint(a);
    }
    for (let i = 1; i < TEMP_ANCHORS.length; i++) {
        const b = TEMP_ANCHORS[i];
        if (degrees <= b.degrees) {
            if (degrees === b.degrees) return toTint(b);
            const f = (degrees - a.degrees) / (b.degrees - a.degrees);
            return toTint({
                degrees,
                r: a.r + (b.r - a.r) * f,
                g: a.g + (b.g - a.g) * f,
                b: a.b + (b.b - a.b) * f,
                w: a.w + (b.w - a.w) * f,
            });
        }
        a = b;
    }
    return toTint(TEMP_ANCHORS[TEMP_ANCHORS.length - 1]);
}

function toTint(a: Anchor) {
    const inv = 1 - a.w;
    return {
        baseR: Math.round(a.r / inv),
        baseG: Math.round(a.g / inv),
        baseB: Math.round(a.b / inv),
        themeWeight: a.w,
    };
}

function buildForecastGradient(low: number, high: number): string {
    const stops: Array<{ loc: number; tint: ReturnType<typeof anchorAt> }> = [{ loc: 0, tint: anchorAt(low) }];
    const delta = high - low;
    if (Number.isFinite(delta) && delta > 0) {
        for (const anc of TEMP_ANCHORS) {
            if (anc.degrees > low && anc.degrees < high) {
                stops.push({ loc: (anc.degrees - low) / delta, tint: toTint(anc) });
            }
        }
        stops.push({ loc: 1, tint: anchorAt(high) });
    } else {
        stops.push({ loc: 1, tint: anchorAt(low) });
    }
    const cssStops = stops
        .map(
            (s) =>
                `color-mix(in srgb, var(--tint) ${(s.tint.themeWeight * 100).toFixed(1)}%, rgb(${s.tint.baseR},${s.tint.baseG},${s.tint.baseB})) ${(s.loc * 100).toFixed(1)}%`
        )
        .join(", ");
    return `linear-gradient(90deg, ${cssStops})`;
}

/**
 * Renders `bn:weather` matching `MarkdownToHTML.swift` lines 3025-3130.
 * Supports all 4 styles (`current`, `day`, `forecast`, `hour`) across both
 * current flat/pipe fields and legacy `statics`/`weather`/`current`/`place` JSON.
 */
export const weather: BlockRenderer = async (el, fields, { assets, settings }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "weather");
        return;
    }

    const legacyPlace = fields.json<{ title?: string }>("place");
    const savedCity =
        fields.nonEmptyStr("placeName") ??
        fields.nonEmptyStr("placeTitle") ??
        legacyPlace?.title?.trim() ??
        null;
    const city = savedCity ?? "Unknown City";

    // Build unified WeatherSnapshot from flat fields first, falling back to legacy JSON / sidecar
    const snapshot = await resolveWeatherSnapshot(fields, assets);
    if (!snapshot || (!snapshot.current && snapshot.daily.length === 0 && snapshot.hourly.length === 0)) {
        const card = blockEl(el, "weather");
        if (savedCity) card.createDiv({ cls: "weather-city", text: savedCity });
        card.createDiv({ cls: "weather-unavailable", text: "No available Weather Data" });
        return;
    }

    const useF = shouldUseFahrenheit(settings.temperatureUnit);
    const style = resolveWeatherStyle(fields.str("style"), snapshot);
    const origin = fields.str("source") ?? fields.str("dataOrigin");

    const appendDayRange = (parent: HTMLElement, day: BNWeatherDay) => {
        const wrap = parent.createSpan({ cls: "weather-day-range" });
        const hi = wrap.createSpan();
        hi.createEl("small", { text: "H" });
        hi.appendText(` ${formatTemp(day.highTemperatureC, useF)}`);
        const lo = wrap.createSpan();
        lo.createEl("small", { text: "L" });
        lo.appendText(` ${formatTemp(day.lowTemperatureC, useF)}`);
    };

    const appendOrigin = (card: HTMLElement) => {
        if (origin === "user") {
            card.createDiv({ cls: "weather-origin", text: "User supplied" });
        }
    };

    if (style === "forecast" && snapshot.daily.length > 0) {
        const card = blockEl(el, "weather", "weather-forecast");
        const heading = card.createDiv({ cls: "forecast-title" });
        sfIcon(heading.createSpan({ cls: "inline-symbol" }), "calendar", "📅");
        heading.createSpan({ text: "10-DAYS FORECAST" });

        let minC = Infinity;
        let maxC = -Infinity;
        for (const d of snapshot.daily) {
            if (d.lowTemperatureC <= d.highTemperatureC) {
                minC = Math.min(minC, d.lowTemperatureC);
                maxC = Math.max(maxC, d.highTemperatureC);
            }
        }
        const span = maxC - minC;
        const pos = (v: number) => (Number.isFinite(span) && span > 0 ? Math.min(1, Math.max(0, (v - minC) / span)) : 0.5);

        for (const day of snapshot.daily) {
            const today = isToday(day.date);
            const row = card.createDiv({ cls: "forecast-day" });
            row.createSpan({ text: today ? "Today" : monthDay(day.date) });
            weatherIconEl(row, day.symbolName, "forecast-symbol");

            const range = row.createSpan({ cls: "forecast-range" });
            range.createSpan({ cls: "weather-low", text: formatTemp(day.lowTemperatureC, useF) });

            const bar = range.createSpan({ cls: "range-bar" });
            const start = pos(day.lowTemperatureC);
            const end = Math.max(start, pos(day.highTemperatureC));
            const fill = bar.createSpan();
            fill.style.setProperty("--left", `${start * 100}%`);
            fill.style.setProperty("--width", `${(end - start) * 100}%`);
            fill.style.background = buildForecastGradient(day.lowTemperatureC, day.highTemperatureC);

            if (snapshot.current && isSameDay(snapshot.current.date, day.date)) {
                const markerPos = Math.min(end, Math.max(start, pos(snapshot.current.temperatureC)));
                const dot = bar.createEl("i");
                dot.style.setProperty("--position", `${markerPos * 100}%`);
            }

            range.createSpan({ cls: "weather-high", text: formatTemp(day.highTemperatureC, useF) });
        }
        appendOrigin(card);
        return;
    }

    if (style === "day") {
        const card = blockEl(el, "weather", "weather-single-day");
        const day = snapshot.daily[0];
        if (day) {
            const row = card.createDiv({ cls: "weather-day" });
            row.createSpan({
                cls: "weather-day-date",
                text: isToday(day.date) ? "Today" : yearMonthDay(day.date),
            });
            weatherIconEl(row, day.symbolName, "weather-symbol");
            appendDayRange(row, day);
        } else {
            card.createDiv({ text: `${city} —` });
        }
        appendOrigin(card);
        return;
    }

    if (style === "hour" && snapshot.hourly.length > 0) {
        const card = blockEl(el, "weather", "weather-hourly");
        const label = card.createDiv({ cls: "weather-label" });
        sfIcon(label.createSpan({ cls: "inline-symbol" }), "clock", "🕐");
        label.createSpan({ text: "HOURLY FORECAST" });
        if (snapshot.hourly[0]) {
            label.createSpan({ cls: "weather-label-date", text: mediumDate(snapshot.hourly[0].date) });
        }

        const list = card.createDiv({ cls: "weather-hours" });
        for (const h of snapshot.hourly.slice(0, 24)) {
            const col = list.createDiv({ cls: "weather-hour" });
            col.createSpan({ text: String(h.date.getHours()) });
            weatherIconEl(col, h.symbolName, "weather-symbol");
            col.createSpan({ text: formatTemp(h.temperatureC, useF) });
        }
        appendOrigin(card);
        return;
    }

    // Default: "current" style
    const card = blockEl(el, "weather");
    const curRow = card.createDiv({ cls: "weather-current" });
    const left = curRow.createDiv({ cls: "weather-left" });
    left.createDiv({
        cls: "weather-temp",
        text: snapshot.current ? formatTemp(snapshot.current.temperatureC, useF) : "—",
    });
    if (snapshot.current) {
        left.createDiv({ cls: "weather-date", text: mediumDateTime(snapshot.current.date) });
    }

    spacer(curRow);

    const right = curRow.createDiv({ cls: "weather-right" });
    const cityRow = right.createDiv({ cls: "weather-city" });
    if (snapshot.current) {
        weatherIconEl(cityRow, snapshot.current.symbolName, "weather-symbol");
    }
    cityRow.createSpan({ text: city });

    if (snapshot.daily[0]) {
        const rangeRow = right.createDiv({ cls: "weather-range" });
        appendDayRange(rangeRow, snapshot.daily[0]);
    }
    appendOrigin(card);
};

function resolveWeatherStyle(raw: string | null, snapshot: WeatherSnapshot): "current" | "day" | "forecast" | "hour" {
    let token = raw?.trim() ?? "";
    if (token.startsWith("{")) {
        try {
            const obj = JSON.parse(token) as Record<string, unknown>;
            if ("forecast" in obj) token = "forecast";
            else if ("hour" in obj) token = "hour";
            else if ("day" in obj) token = "day";
            else if ("current" in obj) token = "current";
        } catch {
            // ignore
        }
    }
    if (token === "forecast" && snapshot.daily.length > 0) return "forecast";
    if (token === "hour" && snapshot.hourly.length > 0) return "hour";
    if (token === "day" && snapshot.daily.length > 0) return "day";
    if (token === "current" && snapshot.current) return "current";

    if (snapshot.current) return "current";
    if (snapshot.daily.length > 1) return "forecast";
    if (snapshot.daily.length === 1) return "day";
    if (snapshot.hourly.length > 0) return "hour";
    return "current";
}

async function resolveWeatherSnapshot(
    fields: Parameters<BlockRenderer>[1],
    assets: Parameters<BlockRenderer>[2]["assets"]
): Promise<WeatherSnapshot | null> {
    // 1. Current flat/pipe fields
    let current: BNWeatherCurrent | null = null;
    const flatTemp = fields.num("temperatureC");
    const flatDate = fields.date("date");
    if (flatTemp !== null && flatDate) {
        current = {
            date: flatDate,
            temperatureC: flatTemp,
            condition: fields.nonEmptyStr("condition") ?? "",
            symbolName: fields.nonEmptyStr("symbolName") ?? "cloud",
        };
    } else {
        const curJson = fields.json<{ date?: string | number; temperatureC?: number; condition?: string; symbolName?: string }>("current");
        if (curJson && typeof curJson.temperatureC === "number") {
            const d = parseFlexibleDate(curJson.date);
            if (d) {
                current = {
                    date: d,
                    temperatureC: curJson.temperatureC,
                    condition: curJson.condition ?? "",
                    symbolName: curJson.symbolName ?? "cloud",
                };
            }
        }
    }

    const daily: BNWeatherDay[] = [];
    for (const raw of fields.indexedStrings("day.")) {
        const parsed = parsePipeDay(raw);
        if (parsed) daily.push(parsed);
    }
    if (daily.length === 0) {
        const dailyJson = fields.json<Array<{ date?: string | number; lowTemperatureC?: number; highTemperatureC?: number; condition?: string; symbolName?: string }>>("daily");
        if (Array.isArray(dailyJson)) {
            for (const item of dailyJson) {
                const d = parseFlexibleDate(item.date);
                if (d && typeof item.lowTemperatureC === "number" && typeof item.highTemperatureC === "number") {
                    daily.push({
                        date: d,
                        lowTemperatureC: item.lowTemperatureC,
                        highTemperatureC: item.highTemperatureC,
                        condition: item.condition ?? "",
                        symbolName: item.symbolName ?? "cloud",
                    });
                }
            }
        }
    }

    const hourly: BNWeatherHour[] = [];
    for (const raw of fields.indexedStrings("hour.")) {
        const parsed = parsePipeHour(raw);
        if (parsed) hourly.push(parsed);
    }
    if (hourly.length === 0) {
        const hourlyJson = fields.json<Array<{ date?: string | number; temperatureC?: number; condition?: string; symbolName?: string }>>("hourly");
        if (Array.isArray(hourlyJson)) {
            for (const item of hourlyJson) {
                const d = parseFlexibleDate(item.date);
                if (d && typeof item.temperatureC === "number") {
                    hourly.push({
                        date: d,
                        temperatureC: item.temperatureC,
                        condition: item.condition ?? "",
                        symbolName: item.symbolName ?? "cloud",
                    });
                }
            }
        }
    }

    if (current || daily.length > 0 || hourly.length > 0) {
        return { current, daily, hourly };
    }

    // 2. Legacy `statics` or `weather` sidecar JSON
    const sidecar =
        (await assets.readJson<LegacyStaticsJSON>(fields.str("statics"))) ??
        (await assets.readJson<LegacyStaticsJSON>(fields.str("weather")));
    if (!sidecar) return null;

    if (sidecar.currentWeather) {
        const temp = measurementToC(sidecar.currentWeather.temperature);
        const d = parseFlexibleDate(sidecar.currentWeather.date);
        if (temp !== null && d) {
            current = {
                date: d,
                temperatureC: temp,
                condition: sidecar.currentWeather.condition ?? "",
                symbolName: sidecar.currentWeather.symbolName ?? "cloud",
            };
        }
    }
    for (const f of sidecar.dailyForecast?.forecast ?? []) {
        const d = parseFlexibleDate(f.date);
        const low = measurementToC(f.lowTemperature);
        const high = measurementToC(f.highTemperature);
        if (d && low !== null && high !== null) {
            daily.push({
                date: d,
                lowTemperatureC: low,
                highTemperatureC: high,
                condition: f.condition ?? "",
                symbolName: f.symbolName ?? "cloud",
            });
        }
    }
    for (const h of sidecar.hourlyForecast?.forecast ?? []) {
        const d = parseFlexibleDate(h.date);
        const temp = measurementToC(h.temperature);
        if (d && temp !== null) {
            hourly.push({
                date: d,
                temperatureC: temp,
                condition: h.condition ?? "",
                symbolName: h.symbolName ?? "cloud",
            });
        }
    }

    return { current, daily, hourly };
}
