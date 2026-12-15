import {
    hourAndMinuteAbbr,
    longDate,
    parseFlexibleDate,
    shortTime,
    sleepHoursAndMinutes,
    workoutDateRange,
} from "../dates";
import { activityRingsSVG, blockEl, placeholderCard, spacer } from "../dom";
import { createSvgEl, sfIcon } from "../icons";
import { renderTiledMap } from "../map-tiles";
import { MapTileProvider } from "../settings";
import { BlockRenderer } from "./types";

interface LegacyWorkoutJSON {
    id?: string;
    type?: string;
    icon?: string;
    startDate?: number | string;
    endDate?: number | string;
    duration?: number; // minutes
    distance?: number; // km
    calories?: number; // kcal
    averageHeartRate?: number; // bpm
}

interface LegacySleepJSON {
    date?: number | string;
    totalSleepDuration?: number;
    awakeDuration?: number;
    coreDuration?: number;
    deepDuration?: number;
    remDuration?: number;
    sleepStartDate?: number | string;
    sleepEndDate?: number | string;
}

interface RoutePoint {
    latitude: number;
    longitude: number;
}

interface RouteArchiveJSON {
    segments?: RoutePoint[][];
}

interface JournalHealthDetailsJSON {
    title?: string;
    symbol?: string;
    workoutType?: string;
    icon?: string;
    interval?: { start?: number | string; duration?: number };
    duration?: number;
    steps?: number;
    kilometers?: number;
    kilocalories?: number;
    beatsPerMinute?: number;
    route?: RoutePoint[];
}

interface ResolvedWorkout {
    title: string;
    symbol: string;
    calories: number | null;
    durationMinutes: number | null;
    distance: number | null;
    heartRate: number | null;
    steps: number | null;
    startDate: Date | null;
    endDate: Date | null;
}

interface ResolvedSleep {
    date: Date | null;
    startDate: Date | null;
    endDate: Date | null;
    totalSeconds: number | null;
    stages: Array<{ name: string; cls: "awake" | "rem" | "core" | "deep"; seconds: number }>;
}

/** Matches `ActivityRingProgress.turns(current:goal:)` (`ActivityRing.swift`). */
function ringTurns(current: number | null, goal: number | null): number {
    if (current === null || goal === null || !Number.isFinite(current) || !Number.isFinite(goal)) return 0;
    if (goal <= 0 || current <= 0) return 0.001;
    const ratio = current / goal;
    return Number.isFinite(ratio) ? Math.max(0.001, ratio) : 1;
}

function validMeasurement(n: number | null | undefined): number | null {
    if (n === null || n === undefined || typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
    return n;
}

/**
 * Exact projection port of `JournalWorkoutRouteDrawing` (`JournalHealthDetails.swift` lines 303-330):
 * local tangent-plane projection with `cos(lat0)` longitude scaling and multi-segment breaks.
 */
export function buildWorkoutRouteSvg(segments: RoutePoint[][]): SVGElement | null {
    const validSegs = segments.filter(
        (seg) =>
            Array.isArray(seg) &&
            seg.length >= 2 &&
            seg.every(
                (p) =>
                    typeof p.latitude === "number" &&
                    typeof p.longitude === "number" &&
                    p.latitude >= -90 &&
                    p.latitude <= 90 &&
                    p.longitude >= -180 &&
                    p.longitude <= 180
            )
    );
    if (validSegs.length === 0) return null;

    const first = validSegs[0][0];
    const lonScale = Math.cos((first.latitude * Math.PI) / 180);
    const project = (p: RoutePoint): [number, number] => {
        let dLon = p.longitude - first.longitude;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        return [dLon * lonScale, first.latitude - p.latitude];
    };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const cmds: string[] = [];

    for (const seg of validSegs) {
        // Downsample very dense GPS tracks cleanly while keeping endpoints
        const maxPts = 128;
        const step = seg.length > maxPts ? (seg.length - 1) / (maxPts - 1) : 1;
        const count = seg.length > maxPts ? maxPts : seg.length;
        for (let i = 0; i < count; i++) {
            const idx = i === count - 1 ? seg.length - 1 : Math.round(i * step);
            const [x, y] = project(seg[idx]);
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
            cmds.push(`${i === 0 ? "M" : "L"}${x.toFixed(6)} ${y.toFixed(6)}`);
        }
    }

    const w = Math.max(maxX - minX, 0.000001);
    const h = Math.max(maxY - minY, 0.000001);
    const svg = createSvgEl("svg", {
        viewBox: `${minX.toFixed(6)} ${minY.toFixed(6)} ${w.toFixed(6)} ${h.toFixed(6)}`,
        "aria-hidden": "true",
    });
    svg.appendChild(
        createSvgEl("path", {
            d: cmds.join(" "),
            fill: "none",
            stroke: "currentColor",
            "stroke-width": 3,
            "vector-effect": "non-scaling-stroke",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
        })
    );
    return svg;
}

/**
 * Renders `bn:health` matching `MarkdownToHTML.swift` lines 3165-3243 and 3810-3929.
 * Supports flat & legacy Workout (with GPS route SVG), Sleep, Complete Activity Rings, and Partial Activity.
 */
export const health: BlockRenderer = async (el, fields, { assets, settings }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "health");
        return;
    }

    const titleOverride = fields.nonEmptyStr("titleOverride");
    const mapProvider = settings.mapTiles ?? "osm";

    // Load optional workout GPS route sidecars
    const routeSegments = await loadWorkoutRouteSegments(fields, assets);

    // 1. Workout branch (flat fields, legacy `workout` JSON, or `journalWorkout` sidecar)
    const workout = await resolveWorkout(fields, assets, titleOverride);
    if (workout) {
        renderWorkoutCard(el, workout, routeSegments, mapProvider);
        return;
    }

    if (fields.str("source") === "journalSuggestion") {
        const card = blockEl(el, "secondary");
        sfIcon(card.createSpan({ cls: "inline-symbol" }), "heart.text.square", "❤️");
        card.appendText(" Open Bloomnote on the device that imported this activity to sync its details.");
        if (routeSegments) appendWorkoutRoute(el, routeSegments, mapProvider);
        return;
    }

    // 2. Sleep branch (flat `sleep*` fields or legacy `sleep` JSON)
    const sleep = resolveSleep(fields);
    if (sleep) {
        renderSleepCard(el, sleep);
        return;
    }

    // 3. Activity Rings / Partial Activity branch
    const moveCur = validMeasurement(fields.num("moveCurrent"));
    const moveGoal = validMeasurement(fields.num("moveGoal"));
    const exCur = validMeasurement(fields.num("exerciseCurrent"));
    const exGoal = validMeasurement(fields.num("exerciseGoal"));
    const standCur = validMeasurement(fields.num("standCurrent"));
    const standGoal = validMeasurement(fields.num("standGoal"));
    const steps = validMeasurement(fields.num("stepCounting"));
    const dist = validMeasurement(fields.num("distance"));
    const date = fields.date("date");

    const hasRing =
        moveCur !== null || moveGoal !== null || exCur !== null || exGoal !== null || standCur !== null || standGoal !== null;
    const hasFooter = steps !== null || dist !== null;

    if (!hasRing && !hasFooter && !date) {
        placeholderCard(el, "health");
        return;
    }

    const hasComplete =
        moveCur !== null &&
        moveGoal !== null &&
        exCur !== null &&
        exGoal !== null &&
        standCur !== null &&
        standGoal !== null &&
        steps !== null &&
        dist !== null;
    const partial = (hasRing || hasFooter) && !hasComplete;

    const card = blockEl(el, partial ? "health-partial" : "health");

    if (date) {
        const dateEl = card.createDiv({ cls: "health-date" });
        if (!partial) {
            sfIcon(dateEl.createSpan({ cls: "inline-symbol" }), "calendar", "📅");
        }
        dateEl.createSpan({ text: longDate(date) });
    }

    const fmtWhole = (v: number | null) =>
        v === null ? "—" : Math.round(partial ? v : Math.trunc(v)).toLocaleString();

    const metricSpecs: Array<{ cls: string; label: string; cur: number | null; goal: number | null }> = [
        { cls: "move", label: "Move: ", cur: moveCur, goal: moveGoal },
        { cls: "exercise", label: "Exercise: ", cur: exCur, goal: exGoal },
        { cls: "stand", label: "Stand: ", cur: standCur, goal: standGoal },
    ];

    const renderRows = (parent: HTMLElement) => {
        for (const m of metricSpecs) {
            if (partial && m.cur === null && m.goal === null) continue;
            const reading = m.cur === null && m.goal === null ? "—" : `${fmtWhole(m.cur)}/${fmtWhole(m.goal)}`;
            parent.createDiv({ cls: `health-line ${m.cls}`, text: `${m.label}${reading}` });
        }
    };

    if (partial) {
        renderRows(card);
    } else {
        const main = card.createDiv({ cls: "health-main" });
        const rows = main.createDiv({ cls: "health-rows" });
        renderRows(rows);
        spacer(main);
        main.appendChild(
            activityRingsSVG(ringTurns(moveCur, moveGoal), ringTurns(exCur, exGoal), ringTurns(standCur, standGoal))
        );
    }

    if (!partial || hasFooter) {
        const foot = card.createDiv({ cls: "health-foot" });
        if (!partial || steps !== null) {
            const s = foot.createSpan();
            sfIcon(s.createSpan({ cls: "inline-symbol" }), "figure.walk", "🚶");
            s.createSpan({ text: `Steps: ${fmtWhole(steps)}` });
        }
        if (!partial || dist !== null) {
            const d = foot.createSpan();
            sfIcon(d.createSpan({ cls: "inline-symbol" }), "mappin.and.ellipse", "📍");
            d.createSpan({ text: `Distance: ${dist !== null ? `${dist.toFixed(2)} km` : "—"}` });
        }
    }
};

function renderWorkoutCard(
    el: HTMLElement,
    w: ResolvedWorkout,
    routeSegments: RoutePoint[][] | null,
    mapProvider: MapTileProvider
): void {
    const card = blockEl(el, "workout-card");
    const row = card.createDiv({ cls: "workout" });

    const iconWrap = row.createDiv({ cls: "workout-icon" });
    sfIcon(iconWrap, w.symbol, "🏃");

    const text = row.createDiv({ cls: "workout-text" });
    text.createDiv({ cls: "workout-title", text: w.title });

    if (w.steps !== null) {
        const stepsRow = text.createDiv({ cls: "workout-steps" });
        sfIcon(stepsRow.createSpan({ cls: "inline-symbol" }), "shoeprints.fill", "👣");
        stepsRow.createSpan({ text: `${Math.round(w.steps).toLocaleString()} steps` });
    }

    const metrics: Array<{ icon: string; fallback: string; colorVar: string; value: string | null }> = [
        {
            icon: "flame.fill",
            fallback: "🔥",
            colorVar: "var(--health-awake)",
            value: w.calories !== null ? `${Math.trunc(w.calories)} kcal` : null,
        },
        {
            icon: "clock.fill",
            fallback: "⏱",
            colorVar: "var(--health-exercise)",
            value: w.durationMinutes !== null ? `${Math.trunc(w.durationMinutes)} min` : null,
        },
        {
            icon: "point.topleft.down.to.point.bottomright.filled.curvepath",
            fallback: "📏",
            colorVar: "var(--health-move)",
            value: w.distance !== null ? `${w.distance.toFixed(2)} km` : null,
        },
        {
            icon: "heart.fill",
            fallback: "❤️",
            colorVar: "var(--health-stand)",
            value: w.heartRate !== null ? `${Math.round(w.heartRate)} bpm` : null,
        },
    ];

    const populated = metrics.filter((m) => m.value !== null);
    if (populated.length > 0) {
        const grid = text.createDiv({ cls: "workout-metrics" });
        metrics.forEach((m, index) => {
            if (m.value === null) return;
            const cell = grid.createSpan({ cls: `bn-wm-${index}` });
            const ic = cell.createSpan({ cls: `bn-wm-icon-${index}` });
            sfIcon(ic, m.icon, m.fallback);
            cell.createEl("b", { text: m.value });
        });
    }

    if (w.startDate && w.endDate) {
        text.createDiv({ cls: "workout-date", text: workoutDateRange(w.startDate, w.endDate) });
    }

    if (routeSegments) {
        appendWorkoutRoute(card, routeSegments, mapProvider);
    }
}

function appendWorkoutRoute(parent: HTMLElement, segments: RoutePoint[][], mapProvider: MapTileProvider): void {
    if (mapProvider !== "off") {
        const stage = renderTiledMap(parent, {
            provider: mapProvider,
            stageClass: "workout-map workout-map-stage",
            frameHeight: 152,
            fitWidth: 310,
            fitHeight: 76,
            centerOffsetY: 24,
            polylines: segments,
            strokeColor: "var(--health-move)",
            strokeWidth: 3.5,
            showEndpoints: true,
            ariaLabel: "Workout Route",
        });
        if (stage) return;
    }
    const svg = buildWorkoutRouteSvg(segments);
    if (!svg) return;
    const map = parent.createDiv({ cls: "workout-map workout-line" });
    map.setAttr("role", "img");
    map.setAttr("aria-label", "Workout Route");
    map.appendChild(svg);
}

function renderSleepCard(el: HTMLElement, s: ResolvedSleep): void {
    const card = blockEl(el, "health", "sleep");

    const head = card.createDiv({ cls: "sleep-head" });
    const bed = head.createSpan({ cls: "sleep-bed" });
    sfIcon(bed, "bed.double.fill", "🛏");
    head.createSpan({ text: "Sleep" });
    if (s.date) {
        head.createSpan({ cls: "sleep-date", text: longDate(s.date) });
    }

    const total = card.createDiv({ cls: "sleep-total" });
    if (s.totalSeconds !== null) {
        const { hours, minutes } = sleepHoursAndMinutes(s.totalSeconds);
        total.createEl("b", { text: String(hours) });
        total.createSpan({ text: "hr" });
        total.createEl("b", { text: String(minutes) });
        total.createSpan({ text: "min" });
    } else {
        total.setText("—");
    }

    if (s.startDate && s.endDate) {
        card.createDiv({
            cls: "sleep-range",
            text: `${shortTime(s.startDate)} - ${shortTime(s.endDate)}`,
        });
    }

    if (s.stages.length > 0) {
        const maxDur = Math.max(...s.stages.map((st) => st.seconds), 1);
        const list = card.createDiv({ cls: "sleep-stages" });
        for (const st of s.stages) {
            const row = list.createDiv({ cls: "sleep-stage" });
            const bar = row.createSpan({ cls: `sleep-bar ${st.cls}` });
            const pct = (st.seconds / maxDur) * 100;
            if (st.seconds <= 0) {
                bar.addClass("is-zero");
            } else {
                bar.setCssProps({ width: `${pct.toFixed(1)}%` });
            }

            const label = row.createSpan({ cls: "sleep-stage-label" });
            label.createSpan({ cls: `sleep-dot ${st.cls}` });
            label.appendText(`${st.name} ${hourAndMinuteAbbr(st.seconds)}`);
        }
    }
}

async function resolveWorkout(
    fields: Parameters<BlockRenderer>[1],
    assets: Parameters<BlockRenderer>[2]["assets"],
    titleOverride: string | null
): Promise<ResolvedWorkout | null> {
    // Flat workout fields (current format)
    const flatType = fields.nonEmptyStr("workoutType");
    if (flatType) {
        const startDate = fields.date("workoutStartDate");
        const endDate = fields.date("workoutEndDate");
        let durationMinutes = validMeasurement(fields.num("workoutDuration"));
        if (durationMinutes === null && startDate && endDate && endDate > startDate) {
            durationMinutes = (endDate.getTime() - startDate.getTime()) / 60000;
        }
        return {
            title: titleOverride ?? flatType,
            symbol: fields.nonEmptyStr("workoutIcon") ?? "figure.run",
            calories: validMeasurement(fields.num("workoutCalories")),
            durationMinutes,
            distance: validMeasurement(fields.num("workoutDistance")),
            heartRate: validMeasurement(fields.num("workoutAverageHeartRate")),
            steps: null,
            startDate,
            endDate,
        };
    }

    // Legacy `workout` JSON
    const legacy = fields.json<LegacyWorkoutJSON>("workout");
    if (legacy && (legacy.type || legacy.duration !== undefined)) {
        const startDate = parseFlexibleDate(legacy.startDate);
        const endDate = parseFlexibleDate(legacy.endDate);
        return {
            title: titleOverride ?? legacy.type ?? "Workout",
            symbol: legacy.icon ?? "figure.run",
            calories: validMeasurement(legacy.calories),
            durationMinutes: validMeasurement(legacy.duration),
            distance: validMeasurement(legacy.distance),
            heartRate: validMeasurement(legacy.averageHeartRate),
            steps: null,
            startDate,
            endDate,
        };
    }

    // Journal suggestion sidecar
    const journal = await assets.readJson<JournalHealthDetailsJSON>(fields.str("journalWorkout"));
    if (journal) {
        const start = parseFlexibleDate(journal.interval?.start);
        const durSec = validMeasurement(journal.interval?.duration ?? journal.duration);
        const end = start && durSec !== null ? new Date(start.getTime() + durSec * 1000) : null;
        return {
            title: titleOverride ?? journal.title ?? journal.workoutType ?? "Workout",
            symbol: journal.icon ?? journal.symbol ?? "figure.run",
            calories: validMeasurement(journal.kilocalories),
            durationMinutes: durSec !== null ? durSec / 60 : null,
            distance: validMeasurement(journal.kilometers),
            heartRate: validMeasurement(journal.beatsPerMinute),
            steps: validMeasurement(journal.steps),
            startDate: start,
            endDate: end,
        };
    }

    return null;
}

function resolveSleep(fields: Parameters<BlockRenderer>[1]): ResolvedSleep | null {
    // Parse optional `sleepStageMinutes` (`"awake=10, rem=90, core=240, deep=75"` or JSON)
    const stageMins = parseSleepStageMinutes(fields.str("sleepStageMinutes"));

    const flatTotal = validMeasurement(fields.num("sleepTotalDuration"));
    const flatAwake = validMeasurement(fields.num("sleepAwakeDuration")) ?? (stageMins.awake !== undefined ? stageMins.awake * 60 : null);
    const flatRem = validMeasurement(fields.num("sleepRemDuration")) ?? (stageMins.rem !== undefined ? stageMins.rem * 60 : null);
    const flatCore = validMeasurement(fields.num("sleepCoreDuration")) ?? (stageMins.core !== undefined ? stageMins.core * 60 : null);
    const flatDeep = validMeasurement(fields.num("sleepDeepDuration")) ?? (stageMins.deep !== undefined ? stageMins.deep * 60 : null);
    const flatStart = fields.date("sleepStartDate");
    const flatEnd = fields.date("sleepEndDate");
    const flatDate = fields.date("sleepDate") ?? fields.date("date");

    const hasFlatSleep =
        fields.has("sleepId") ||
        fields.has("sleepDate") ||
        flatStart !== null ||
        flatTotal !== null ||
        flatAwake !== null ||
        flatRem !== null ||
        flatCore !== null ||
        flatDeep !== null;

    if (hasFlatSleep) {
        const stages: ResolvedSleep["stages"] = [];
        if (flatAwake !== null) stages.push({ name: "Awake", cls: "awake", seconds: flatAwake });
        if (flatRem !== null) stages.push({ name: "REM", cls: "rem", seconds: flatRem });
        if (flatCore !== null) stages.push({ name: "Core", cls: "core", seconds: flatCore });
        if (flatDeep !== null) stages.push({ name: "Deep", cls: "deep", seconds: flatDeep });

        const inferredTotal =
            flatTotal ??
            (stages.length > 0
                ? (flatRem ?? 0) + (flatCore ?? 0) + (flatDeep ?? 0)
                : flatStart && flatEnd && flatEnd > flatStart
                ? (flatEnd.getTime() - flatStart.getTime()) / 1000
                : null);

        return {
            date: flatDate,
            startDate: flatStart,
            endDate: flatEnd,
            totalSeconds: inferredTotal,
            stages,
        };
    }

    // Legacy `sleep` JSON
    const legacy = fields.json<LegacySleepJSON>("sleep");
    if (!legacy) return null;

    const stages: ResolvedSleep["stages"] = [];
    if (validMeasurement(legacy.awakeDuration) !== null) {
        stages.push({ name: "Awake", cls: "awake", seconds: legacy.awakeDuration! });
    }
    if (validMeasurement(legacy.remDuration) !== null) {
        stages.push({ name: "REM", cls: "rem", seconds: legacy.remDuration! });
    }
    if (validMeasurement(legacy.coreDuration) !== null) {
        stages.push({ name: "Core", cls: "core", seconds: legacy.coreDuration! });
    }
    if (validMeasurement(legacy.deepDuration) !== null) {
        stages.push({ name: "Deep", cls: "deep", seconds: legacy.deepDuration! });
    }

    return {
        date: parseFlexibleDate(legacy.date) ?? fields.date("date"),
        startDate: parseFlexibleDate(legacy.sleepStartDate),
        endDate: parseFlexibleDate(legacy.sleepEndDate),
        totalSeconds: validMeasurement(legacy.totalSleepDuration),
        stages,
    };
}

function parseSleepStageMinutes(raw: string | null): Partial<Record<"awake" | "rem" | "core" | "deep", number>> {
    const out: Partial<Record<"awake" | "rem" | "core" | "deep", number>> = {};
    if (!raw) return out;
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
        try {
            const obj = JSON.parse(trimmed) as Record<string, unknown>;
            for (const key of ["awake", "rem", "core", "deep"] as const) {
                const v = obj[key];
                if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[key] = v;
            }
            return out;
        } catch {
            return out;
        }
    }
    for (const part of trimmed.split(",")) {
        const [k, v] = part.split("=").map((s) => s.trim());
        if ((k === "awake" || k === "rem" || k === "core" || k === "deep") && v !== undefined) {
            const n = Number(v);
            if (Number.isFinite(n) && n >= 0) out[k] = n;
        }
    }
    return out;
}

async function loadWorkoutRouteSegments(
    fields: Parameters<BlockRenderer>[1],
    assets: Parameters<BlockRenderer>[2]["assets"]
): Promise<RoutePoint[][] | null> {
    const archive = await assets.readJson<RouteArchiveJSON>(fields.str("workoutRoute"));
    if (archive?.segments && archive.segments.some((s) => s.length >= 2)) {
        return archive.segments;
    }
    const journalPts = await assets.readJson<RoutePoint[]>(fields.str("journalRoute"));
    if (Array.isArray(journalPts) && journalPts.length >= 2) {
        return [journalPts];
    }
    const journal = await assets.readJson<JournalHealthDetailsJSON>(fields.str("journalWorkout"));
    if (Array.isArray(journal?.route) && journal.route.length >= 2) {
        return [journal.route];
    }
    return null;
}
