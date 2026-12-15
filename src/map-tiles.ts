import { createSvgEl } from "./icons";
import { MapTileProvider } from "./settings";

export interface MapCoord {
    latitude: number;
    longitude: number;
}

export interface MapStopMarker {
    index: number;
    coord: MapCoord;
}

export interface TiledMapOptions {
    provider: MapTileProvider;
    stageClass?: string;
    frameWidth?: number;
    frameHeight: number;
    fitWidth?: number;
    fitHeight?: number;
    centerOffsetY?: number;
    polylines?: MapCoord[][];
    stops?: MapStopMarker[];
    singlePin?: MapCoord;
    strokeColor?: string;
    strokeWidth?: number;
    dashedIfNoPolylines?: boolean;
    showEndpoints?: boolean;
    singlePointZoom?: number;
    maxZoom?: number;
    minZoom?: number;
    ariaLabel?: string;
    hideAttribution?: boolean;
}

const TILE_SIZE = 256;
const MAX_LAT = 85.05112878;
const MAX_TILES_PER_MAP = 24;

export function isValidCoord(c: MapCoord | null | undefined): c is MapCoord {
    return Boolean(
        c &&
            typeof c.latitude === "number" &&
            typeof c.longitude === "number" &&
            Number.isFinite(c.latitude) &&
            Number.isFinite(c.longitude) &&
            c.latitude >= -90 &&
            c.latitude <= 90 &&
            c.longitude >= -180 &&
            c.longitude <= 180
    );
}

export function lonToWorldX(lon: number, zoom: number): number {
    return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

export function latToWorldY(lat: number, zoom: number): number {
    const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
    const rad = (clamped * Math.PI) / 180;
    const merc = Math.log(Math.tan(rad) + 1 / Math.cos(rad));
    return ((1 - merc / Math.PI) / 2) * TILE_SIZE * Math.pow(2, zoom);
}

export function buildTileUrl(provider: MapTileProvider, z: number, x: number, y: number): string | null {
    if (provider === "off") return null;
    if (provider === "hot") {
        const sub = ["a", "b", "c"][Math.abs(x + y) % 3];
        return `https://${sub}.tile.openstreetmap.fr/hot/${z}/${x}/${y}.png`;
    }
    if (provider === "topo") {
        const sub = ["a", "b", "c"][Math.abs(x + y) % 3];
        return `https://${sub}.tile.opentopomap.org/${z}/${x}/${y}.png`;
    }
    return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

interface MercatorViewport {
    zoom: number;
    originX: number;
    originY: number;
    frameWidth: number;
    frameHeight: number;
    project: (c: MapCoord) => [number, number];
}

function computeMercatorViewport(
    points: MapCoord[],
    frameWidth: number,
    frameHeight: number,
    fitWidth: number,
    fitHeight: number,
    centerOffsetY: number,
    minZoom: number,
    maxZoom: number,
    singlePointZoom: number
): MercatorViewport {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of points) {
        minLat = Math.min(minLat, p.latitude);
        maxLat = Math.max(maxLat, p.latitude);
        minLon = Math.min(minLon, p.longitude);
        maxLon = Math.max(maxLon, p.longitude);
    }

    const isSinglePoint = maxLat - minLat < 1e-6 && maxLon - minLon < 1e-6;
    let chosenZoom = singlePointZoom;

    if (!isSinglePoint) {
        chosenZoom = minZoom;
        for (let z = maxZoom; z >= minZoom; z--) {
            const x0 = lonToWorldX(minLon, z);
            const x1 = lonToWorldX(maxLon, z);
            const y0 = latToWorldY(maxLat, z);
            const y1 = latToWorldY(minLat, z);
            if (x1 - x0 <= fitWidth && y1 - y0 <= fitHeight) {
                chosenZoom = z;
                break;
            }
        }
    }

    const minX = lonToWorldX(minLon, chosenZoom);
    const maxX = lonToWorldX(maxLon, chosenZoom);
    const minY = latToWorldY(maxLat, chosenZoom);
    const maxY = latToWorldY(minLat, chosenZoom);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const originX = Math.round(centerX - frameWidth / 2);
    const originY = Math.round(centerY - (frameHeight / 2 + centerOffsetY));

    return {
        zoom: chosenZoom,
        originX,
        originY,
        frameWidth,
        frameHeight,
        project: (c: MapCoord): [number, number] => [
            lonToWorldX(c.longitude, chosenZoom) - originX,
            latToWorldY(c.latitude, chosenZoom) - originY,
        ],
    };
}

function buildOverlaySvg(
    viewW: number,
    viewH: number,
    project: (c: MapCoord) => [number, number],
    polylines: MapCoord[][],
    stops: MapStopMarker[],
    singlePin: MapCoord | undefined,
    opts: {
        strokeColor: string;
        strokeWidth: number;
        dashedIfNoPolylines: boolean;
        showEndpoints: boolean;
        hasTiles: boolean;
    }
): SVGElement {
    const svg = createSvgEl("svg", {
        class: "bn-map-overlay",
        viewBox: `0 0 ${viewW} ${viewH}`,
        preserveAspectRatio: "xMidYMid meet",
        "aria-hidden": "true",
    });

    const hasRealPolylines = polylines.some((line) => line.length >= 2);
    const linesToDraw = hasRealPolylines
        ? polylines
        : stops.length >= 2
          ? [stops.map((s) => s.coord)]
          : [];

    const dashAttr = hasRealPolylines || !opts.dashedIfNoPolylines ? "" : "6 4";

    for (const line of linesToDraw) {
        if (line.length < 2) continue;
        const maxPts = 180;
        const step = line.length > maxPts ? (line.length - 1) / (maxPts - 1) : 1;
        const count = line.length > maxPts ? maxPts : line.length;
        const dParts: string[] = [];
        for (let i = 0; i < count; i++) {
            const idx = i === count - 1 ? line.length - 1 : Math.round(i * step);
            const [sx, sy] = project(line[idx]);
            dParts.push(`${i === 0 ? "M" : "L"}${sx.toFixed(1)} ${sy.toFixed(1)}`);
        }
        const d = dParts.join(" ");

        if (opts.hasTiles) {
            const haloAttrs: Record<string, string | number> = {
                class: "bn-map-halo",
                d,
                fill: "none",
                "stroke-width": opts.strokeWidth + 3,
                "stroke-linecap": "round",
                "stroke-linejoin": "round",
            };
            if (dashAttr) haloAttrs["stroke-dasharray"] = dashAttr;
            svg.appendChild(createSvgEl("path", haloAttrs));
        }

        const pathAttrs: Record<string, string | number> = {
            class: "bn-map-path",
            d,
            fill: "none",
            stroke: opts.strokeColor,
            "stroke-width": opts.strokeWidth,
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
        };
        if (dashAttr) pathAttrs["stroke-dasharray"] = dashAttr;
        svg.appendChild(createSvgEl("path", pathAttrs));
    }

    if (opts.showEndpoints && linesToDraw.length > 0) {
        const firstLine = linesToDraw[0];
        const lastLine = linesToDraw[linesToDraw.length - 1];
        if (firstLine.length > 0 && lastLine.length > 0) {
            const [startX, startY] = project(firstLine[0]);
            const [endX, endY] = project(lastLine[lastLine.length - 1]);
            svg.appendChild(
                createSvgEl("circle", {
                    class: "bn-map-endpoint",
                    cx: startX.toFixed(1),
                    cy: startY.toFixed(1),
                    r: 4.5,
                    fill: opts.strokeColor,
                })
            );
            const distSq = (endX - startX) * (endX - startX) + (endY - startY) * (endY - startY);
            if (distSq > 36) {
                svg.appendChild(
                    createSvgEl("circle", {
                        class: "bn-map-endpoint",
                        cx: endX.toFixed(1),
                        cy: endY.toFixed(1),
                        r: 4.5,
                        fill: opts.strokeColor,
                    })
                );
            }
        }
    }

    for (const stop of stops) {
        const [sx, sy] = project(stop.coord);
        const g = createSvgEl("g", {
            class: "bn-map-pin",
            transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`,
        });
        g.appendChild(
            createSvgEl("circle", {
                class: "bn-map-pin-bg",
                r: 10.5,
                fill: opts.strokeColor,
            })
        );
        const label = createSvgEl("text", {
            x: 0,
            y: 3.5,
            "text-anchor": "middle",
            fill: "#FFFFFF",
            "font-size": 10,
            "font-weight": 700,
        });
        label.textContent = String(stop.index);
        g.appendChild(label);
        svg.appendChild(g);
    }

    if (singlePin && stops.length === 0) {
        const [sx, sy] = project(singlePin);
        const g = createSvgEl("g", {
            class: "bn-map-single-pin",
            transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`,
        });
        g.appendChild(
            createSvgEl("circle", {
                class: "bn-map-pin-pulse",
                r: 13,
                fill: opts.strokeColor,
            })
        );
        g.appendChild(
            createSvgEl("circle", {
                class: "bn-map-pin-bg",
                r: 6.5,
                fill: opts.strokeColor,
            })
        );
        svg.appendChild(g);
    }

    return svg;
}

/**
 * Renders a responsive Web Mercator tiled map stage with an aligned SVG route/pin overlay.
 * When `provider === "off"` (or tiles fail to load offline), falls back smoothly to a subtle grid.
 */
export function renderTiledMap(parent: HTMLElement, opts: TiledMapOptions): HTMLElement | null {
    const cleanPolylines = (opts.polylines ?? [])
        .map((line) => (Array.isArray(line) ? line.filter(isValidCoord) : []))
        .filter((line) => line.length >= 2);
    const cleanStops = (opts.stops ?? []).filter((s) => isValidCoord(s.coord));
    const singlePin = isValidCoord(opts.singlePin) ? opts.singlePin : undefined;

    const allPoints: MapCoord[] = [];
    for (const line of cleanPolylines) {
        for (const p of line) allPoints.push(p);
    }
    for (const s of cleanStops) allPoints.push(s.coord);
    if (singlePin) allPoints.push(singlePin);

    if (allPoints.length === 0) return null;

    const frameWidth = opts.frameWidth ?? 960;
    const frameHeight = opts.frameHeight;
    const fitWidth = opts.fitWidth ?? 310;
    const fitHeight = opts.fitHeight ?? Math.max(48, frameHeight - 48);
    const centerOffsetY = opts.centerOffsetY ?? 0;
    const minZoom = opts.minZoom ?? 2;
    const maxZoom = opts.maxZoom ?? 16;
    const singlePointZoom = opts.singlePointZoom ?? 15;
    const hasTiles = opts.provider !== "off";

    const stageCls = ["bn-map-stage", hasTiles ? "has-tiles" : "is-offline", opts.stageClass ?? ""]
        .filter(Boolean)
        .join(" ");
    const stage = parent.createDiv({ cls: stageCls });
    stage.setAttr("role", "img");
    stage.setAttr("aria-label", opts.ariaLabel ?? "Map");

    const frame = stage.createDiv({ cls: "bn-map-frame" });
    frame.setCssProps({
        "--bn-map-w": `${frameWidth}px`,
        "--bn-map-h": `${frameHeight}px`,
    });

    const viewport = computeMercatorViewport(
        allPoints,
        frameWidth,
        frameHeight,
        fitWidth,
        fitHeight,
        centerOffsetY,
        minZoom,
        maxZoom,
        singlePointZoom
    );

    if (hasTiles) {
        const tilesLayer = frame.createDiv({ cls: "bn-map-tiles" });
        const numTiles = Math.pow(2, viewport.zoom);
        const txMin = Math.floor(viewport.originX / TILE_SIZE);
        const txMax = Math.floor((viewport.originX + frameWidth - 0.001) / TILE_SIZE);
        const tyMin = Math.max(0, Math.floor(viewport.originY / TILE_SIZE));
        const tyMax = Math.min(numTiles - 1, Math.floor((viewport.originY + frameHeight - 0.001) / TILE_SIZE));

        let placed = 0;
        for (let ty = tyMin; ty <= tyMax; ty++) {
            for (let tx = txMin; tx <= txMax; tx++) {
                if (placed >= MAX_TILES_PER_MAP) break;
                const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
                const url = buildTileUrl(opts.provider, viewport.zoom, wrappedX, ty);
                if (!url) continue;

                const img = tilesLayer.createEl("img", {
                    cls: "bn-map-tile",
                    attr: {
                        src: url,
                        alt: "",
                        decoding: "async",
                        draggable: "false",
                        "data-bn-provider": opts.provider,
                    },
                });
                img.setCssProps({
                    "--bn-tx": `${Math.round(tx * TILE_SIZE - viewport.originX)}px`,
                    "--bn-ty": `${Math.round(ty * TILE_SIZE - viewport.originY)}px`,
                });
                img.addEventListener("load", () => img.addClass("is-loaded"));
                img.addEventListener("error", () => img.addClass("is-error"));
                if (img.complete && img.naturalWidth > 0) img.addClass("is-loaded");
                placed++;
            }
        }
    }

    const svg = buildOverlaySvg(frameWidth, frameHeight, viewport.project, cleanPolylines, cleanStops, singlePin, {
        strokeColor: opts.strokeColor ?? "var(--tint)",
        strokeWidth: opts.strokeWidth ?? 3.5,
        dashedIfNoPolylines: opts.dashedIfNoPolylines ?? true,
        showEndpoints: opts.showEndpoints ?? false,
        hasTiles,
    });
    frame.appendChild(svg);

    if (hasTiles && !opts.hideAttribution) {
        const attrText = opts.provider === "topo" ? "© OSM · OpenTopoMap" : "© OpenStreetMap";
        const attrHref = "https://www.openstreetmap.org/copyright";
        stage.createEl("a", {
            cls: "bn-map-attribution",
            text: attrText,
            attr: {
                href: attrHref,
                target: "_blank",
                rel: "noopener",
                title: "Map data © OpenStreetMap contributors",
            },
        });
    }

    return stage;
}
