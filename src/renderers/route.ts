import { mapsUrl } from "../assets";
import { formatDistance, mediumDate, mediumDateTime, parseFlexibleDate } from "../dates";
import { blockEl, externalLink, placeholderCard, taskBox } from "../dom";
import { sfIcon } from "../icons";
import { isValidCoord, MapCoord, renderTiledMap } from "../map-tiles";
import { BlockRenderer } from "./types";

interface RouteChecklistJSON {
    text?: string;
    isComplete?: boolean;
    date?: number | string;
    startDate?: number | string;
    endDate?: number | string;
}

interface RouteStopJSON {
    name?: string;
    address?: string;
    coordinate?: MapCoord;
    note?: string;
    time?: number | string;
    startTime?: number | string;
    endTime?: number | string;
    checklists?: RouteChecklistJSON[];
}

const TRANSPORT_META: Record<string, { label: string; symbol: string; emoji: string }> = {
    driving: { label: "Driving", symbol: "car", emoji: "🚗" },
    walking: { label: "Walking", symbol: "figure.walk", emoji: "🚶" },
    transit: { label: "Transit", symbol: "tram", emoji: "🚇" },
};

/**
 * Renders `bn:route` matching `MarkdownToHTML.swift` lines 3425-3490.
 * Supports current `stop.1..N`, legacy `locations` JSON, `transport`, `tripStartDate`/`tripEndDate`,
 * `polyline` sidecar JSON, Web Mercator map tiles with offline SVG fallback, collapsible `isExpand`,
 * stop checklists, and Total Distance summary card.
 */
export const route: BlockRenderer = async (el, fields, { assets, settings }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "route");
        return;
    }

    // Parse stops from `stop.1..N` first, falling back to legacy `locations` JSON
    const stops: RouteStopJSON[] = [];
    for (const raw of fields.indexedStrings("stop.")) {
        try {
            const parsed = JSON.parse(raw) as RouteStopJSON;
            if (parsed && typeof parsed === "object") stops.push(parsed);
        } catch {
            // skip malformed stop
        }
    }
    if (stops.length === 0) {
        const legacy = fields.json<RouteStopJSON[]>("locations");
        if (Array.isArray(legacy)) stops.push(...legacy);
    }

    const distances = (fields.json<number[]>("distances") ?? []).filter(
        (d) => typeof d === "number" && Number.isFinite(d) && d >= 0
    );
    const title = fields.nonEmptyStr("title");
    const transport = fields.nonEmptyStr("transport");
    const tripStart = fields.date("tripStartDate");
    const tripEnd = fields.date("tripEndDate");
    const isExpand = fields.bool("isExpand") !== false;

    if (stops.length === 0 && !title) {
        placeholderCard(el, "route");
        return;
    }

    const polylines = (await assets.readJson<MapCoord[][]>(fields.str("polyline"))) ?? [];

    const wrap = el.createDiv({ cls: "route" });

    // Header card
    const head = blockEl(wrap, "route-head");
    const mapLabel = head.createDiv({ cls: "route-maplabel" });
    sfIcon(
        mapLabel.createSpan({ cls: "inline-symbol bn-tint" }),
        "point.topleft.down.to.point.bottomright.filled.curvepath",
        "🗺"
    );
    mapLabel.createSpan({ text: "Route Map" });

    const headMeta = mapLabel.createSpan({ cls: "route-head-meta" });
    if (transport && TRANSPORT_META[transport]) {
        const tm = TRANSPORT_META[transport];
        const badge = headMeta.createSpan({ cls: "route-transport-badge" });
        sfIcon(badge.createSpan(), tm.symbol, tm.emoji);
        badge.createSpan({ text: tm.label });
    }
    if (tripStart) {
        const rangeText = tripEnd ? `${mediumDate(tripStart)} – ${mediumDate(tripEnd)}` : mediumDate(tripStart);
        headMeta.createSpan({ text: rangeText });
    }
    const firstCoord = stops.find((s) => isValidCoord(s.coordinate))?.coordinate;
    if (firstCoord) {
        externalLink(
            headMeta,
            mapsUrl(firstCoord.latitude, firstCoord.longitude, title ?? stops[0]?.name),
            "Open in Maps ↗",
            "route-maplink"
        );
    }

    if (title) {
        head.createDiv({ cls: "route-title", text: title });
    }

    // Web Mercator tiled map preview with aligned SVG polyline & numbered stop pins
    const numberedCoords = stops
        .map((s, idx) => (isValidCoord(s.coordinate) ? { index: idx + 1, coord: s.coordinate } : null))
        .filter((x): x is { index: number; coord: MapCoord } => x !== null);
    renderTiledMap(head, {
        provider: settings.mapTiles ?? "osm",
        stageClass: "route-svg-map route-map-stage",
        frameHeight: 200,
        fitWidth: 320,
        fitHeight: 152,
        polylines: Array.isArray(polylines) ? polylines : [],
        stops: numberedCoords,
        strokeColor: "var(--tint)",
        strokeWidth: 3.5,
        dashedIfNoPolylines: true,
        ariaLabel: title ? `Route map: ${title}` : "Route map",
    });

    if (stops.length === 0) return;

    // Collapsible merge chevron between header and stops
    const merge = wrap.createDiv({ cls: isExpand ? "voice-merge route-merge" : "voice-merge route-merge is-collapsed" });
    merge.setAttr("role", "button");
    merge.setAttr("tabindex", "0");
    merge.setAttr("aria-expanded", String(isExpand));
    const chevron = merge.createSpan();
    sfIcon(chevron, "arrow.trianglehead.merge", "⌄");
    merge.createSpan({
        cls: "secondary route-count",
        text: `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`,
    });

    const stopsContainer = wrap.createDiv({ cls: isExpand ? "route-stops" : "route-stops is-collapsed" });
    const toggleStops = () => {
        const collapsed = stopsContainer.hasClass("is-collapsed");
        stopsContainer.toggleClass("is-collapsed", !collapsed);
        merge.toggleClass("is-collapsed", !collapsed);
        merge.setAttr("aria-expanded", String(collapsed));
    };
    merge.addEventListener("click", toggleStops);
    merge.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggleStops();
        }
    });

    stops.forEach((loc, i) => {
        const stop = blockEl(stopsContainer, "route-stop");
        const row = stop.createDiv({ cls: "route-row" });
        row.createSpan({ cls: "route-index", text: String(i + 1) });
        const cell = row.createDiv({ cls: "route-cell" });
        cell.createDiv({ cls: "route-name", text: loc.name ?? `Stop ${i + 1}` });
        if (loc.address) {
            cell.createDiv({ cls: "route-addr", text: loc.address });
        }

        const singleTime = parseFlexibleDate(loc.time);
        const startTime = parseFlexibleDate(loc.startTime);
        const endTime = parseFlexibleDate(loc.endTime);
        const hasTimes = Boolean(singleTime || (startTime && endTime));
        const hasNote = Boolean(loc.note && loc.note.trim());
        const checklists = Array.isArray(loc.checklists) ? loc.checklists : [];

        if (hasTimes || hasNote || checklists.length > 0) {
            const body = stop.createDiv({ cls: "route-body" });
            if (singleTime) {
                body.createSpan({ cls: "route-time", text: mediumDateTime(singleTime) });
            } else if (startTime && endTime) {
                body.createSpan({ cls: "route-time", text: mediumDateTime(startTime) });
                body.createSpan({ cls: "route-timebar" });
                body.createSpan({ cls: "route-time", text: mediumDateTime(endTime) });
            }
            if (hasNote) {
                body.createDiv({ cls: "route-note", text: loc.note! });
            }
            for (const c of checklists) {
                const done = c.isComplete === true;
                const item = body.createDiv({ cls: done ? "task route-check done" : "task route-check" });
                taskBox(item, done);
                const content = item.createSpan({ cls: "route-check-content" });
                content.createSpan({ cls: "route-check-text", text: c.text ?? "" });

                const cDate = parseFlexibleDate(c.date);
                const cStart = parseFlexibleDate(c.startDate);
                const cEnd = parseFlexibleDate(c.endDate);
                if (cDate) {
                    const t = content.createDiv({ cls: "route-check-time" });
                    t.createSpan({ cls: "route-time", text: mediumDateTime(cDate) });
                } else if (cStart && cEnd) {
                    const t = content.createDiv({ cls: "route-check-time" });
                    t.createSpan({ cls: "route-time", text: mediumDateTime(cStart) });
                    t.createSpan({ cls: "route-timebar" });
                    t.createSpan({ cls: "route-time", text: mediumDateTime(cEnd) });
                }
            }
        }

        if (i < stops.length - 1) {
            const gap = stopsContainer.createDiv({ cls: "route-gap" });
            gap.createSpan({ cls: "route-bar" });
            if (i < distances.length) {
                gap.createSpan({ cls: "route-dist", text: formatDistance(distances[i]) });
            }
        }
    });

    if (distances.length > 0) {
        const total = distances.reduce((acc, d) => acc + d, 0);
        const gap = stopsContainer.createDiv({ cls: "route-gap route-summary-gap" });
        gap.createSpan({ cls: "route-bar" });
        const summary = blockEl(stopsContainer, "route-summary");
        summary.createEl("b", { text: "Total Distance" });
        summary.createSpan({ cls: "route-total", text: formatDistance(total) });
    }
};
