import { setIcon } from "obsidian";

const SVG_NS = "http://www.w3.org/2000/svg";

const SF_TO_LUCIDE: Record<string, string> = {
    // Health & fitness
    "figure.run": "footprints",
    "figure.walk": "footprints",
    "figure.outdoor.cycle": "bike",
    "figure.indoor.cycle": "bike",
    "figure.pool.swim": "waves",
    "figure.open.water.swim": "waves",
    "figure.hiking": "mountain",
    "figure.yoga": "flower-2",
    "figure.mind.and.body": "flower-2",
    "figure.strengthtraining.traditional": "dumbbell",
    "figure.strengthtraining.functional": "dumbbell",
    "figure.core.training": "dumbbell",
    "figure.elliptical": "activity",
    "figure.rowing": "activity",
    "figure.stair.stepper": "activity",
    "figure.dance": "music",
    "figure.basketball": "circle-dot",
    "figure.tennis": "circle-dot",
    "figure.badminton": "circle-dot",
    "figure.soccer": "circle-dot",
    "bed.double": "bed-double",
    "heart": "heart",
    "heart.text.square": "heart-pulse",
    "flame": "flame",
    "bolt": "zap",
    "drop": "droplet",
    "shoeprints": "footprints",
    // Media & files
    "play": "play",
    "play.circle": "play-circle",
    "pause": "pause",
    "mic": "mic",
    "mic.badge.plus": "mic",
    "waveform": "audio-waveform",
    "music.note": "music",
    "headphones": "headphones",
    "film": "film",
    "tv": "tv",
    "book": "book-open",
    "doc": "file-text",
    "doc.text": "file-text",
    "doc.viewfinder": "file-scan",
    "append.page": "file-plus-2",
    "folder": "folder",
    "paperclip": "paperclip",
    "link": "link",
    "link.badge.plus": "link",
    "arrow.up.forward.app": "external-link",
    "photo": "image",
    "photo.badge.plus": "image-plus",
    "plus.app": "image-plus",
    "camera": "camera",
    "video": "video",
    "cube": "box",
    "antenna.radiowaves.left.and.right": "radio",
    // Navigation & maps
    "mappin": "map-pin",
    "mappin.and.ellipse": "map-pin",
    "map": "map",
    "location": "navigation",
    "compass": "compass",
    "mountain.2": "mountain",
    "point.topleft.down.to.point.bottomright.filled.curvepath": "route",
    "arrow.trianglehead.merge": "chevron-down",
    "chevron.forward.circle": "chevron-right",
    "chevron.right": "chevron-right",
    "car": "car",
    "tram": "train-front",
    "bus": "bus",
    // Time & weather
    "calendar": "calendar",
    "clock": "clock",
    "alarm": "alarm-clock",
    "timer": "timer",
    "hourglass": "hourglass",
    "bell": "bell",
    "sun.max": "sun",
    "sunrise": "sunrise",
    "sunset": "sunset",
    "moon": "moon",
    "moon.stars": "moon-star",
    "cloud": "cloud",
    "cloud.sun": "cloud-sun",
    "cloud.moon": "cloud-moon",
    "cloud.rain": "cloud-rain",
    "cloud.heavyrain": "cloud-rain",
    "cloud.drizzle": "cloud-drizzle",
    "cloud.snow": "cloud-snow",
    "cloud.sleet": "cloud-hail",
    "cloud.hail": "cloud-hail",
    "cloud.bolt": "cloud-lightning",
    "cloud.bolt.rain": "cloud-lightning",
    "cloud.fog": "cloud-fog",
    "wind": "wind",
    "snowflake": "snowflake",
    "thermometer": "thermometer",
    // Logger / general / placeholders
    "square.grid.2x2": "layout-grid",
    "tablecells": "table",
    "function": "sigma",
    "minus": "minus",
    "face.smiling": "smile",
    "pencil": "pencil",
    "pencil.tip": "pen-tool",
    "scribble": "pen-tool",
    "sparkles": "sparkles",
    "star": "star",
    "bookmark": "bookmark",
    "tag": "tag",
    "flag": "flag",
    "checkmark": "check",
    "checkmark.circle": "check-circle-2",
    "xmark": "x",
    "plus": "plus",
    "cup.and.saucer": "coffee",
    "fork.knife": "utensils",
    "cart": "shopping-cart",
    "bag": "shopping-bag",
    "creditcard": "credit-card",
    "banknote": "banknote",
    "house": "home",
    "building.2": "building-2",
    "airplane": "plane",
    "briefcase": "briefcase",
    "graduationcap": "graduation-cap",
    "laptopcomputer": "laptop",
    "iphone": "smartphone",
    "gamecontroller": "gamepad-2",
    "paintbrush": "paintbrush",
    "wrench": "wrench",
    "leaf": "leaf",
    "pawprint": "paw-print",
    "pill": "pill",
    "cross.case": "briefcase-medical",
    "lightbulb": "lightbulb",
    "note.text": "sticky-note",
    "list.bullet": "list",
    "checklist": "list-checks",
    "person": "user",
    "person.2": "users",
    "message": "message-circle",
    "envelope": "mail",
    "phone": "phone",
    "gift": "gift",
    "trophy": "trophy",
    "target": "target",
    "chart.bar": "bar-chart-2",
    "chart.line.uptrend.xyaxis": "trending-up",
    "square.and.arrow.down": "download",
};

/** Maps SF Symbol name to Lucide icon name, stripping stacked `.fill`/`.circle`/`.square` suffixes. */
export function lucideName(sfName: string | null | undefined): string | null {
    if (!sfName) return null;
    if (SF_TO_LUCIDE[sfName]) return SF_TO_LUCIDE[sfName];
    let candidate = sfName;
    for (let i = 0; i < 3; i++) {
        const stripped = candidate.replace(/\.(fill|circle|square|badge\.plus)$/, "");
        if (stripped === candidate) break;
        candidate = stripped;
        if (SF_TO_LUCIDE[candidate]) return SF_TO_LUCIDE[candidate];
    }
    if (sfName.startsWith("figure.")) return "activity";
    if (sfName.includes("cloud") && sfName.includes("bolt")) return "cloud-lightning";
    if (sfName.includes("cloud") && sfName.includes("snow")) return "cloud-snow";
    if (sfName.includes("cloud") && sfName.includes("rain")) return "cloud-rain";
    if (sfName.includes("cloud") && sfName.includes("sun")) return "cloud-sun";
    if (sfName.includes("cloud") && sfName.includes("moon")) return "cloud-moon";
    if (sfName.includes("cloud")) return "cloud";
    if (sfName.includes("sun")) return "sun";
    if (sfName.includes("moon")) return "moon";
    if (sfName.includes("wind")) return "wind";
    return null;
}

/** Renders an SF Symbol via Lucide inside `el` (adding `.bn-icon`), falling back to `fallback`. */
export function sfIcon(el: HTMLElement, sfName: string | null | undefined, fallback = "•"): void {
    el.addClass("bn-icon");
    const name = lucideName(sfName);
    if (name) {
        try {
            setIcon(el, name);
            if (el.querySelector("svg")) return;
        } catch {
            // fallback below
        }
    }
    el.setText(fallback);
}

/** Returns true if a string is a single grapheme emoji / pictograph rather than an asset identifier. */
export function isEmojiLike(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    return /\p{Extended_Pictographic}/u.test(trimmed);
}

/**
 * Creates a clean weather icon element matching Bloomnote's `NoteBlockStyle.Weather.symbolTone`:
 * pure sun/moon symbols are system orange (#FF9500); cloudy/precip symbols use primary/secondary
 * with warm sun accent where appropriate.
 */
export function weatherIconEl(parent: HTMLElement, symbolName: string, cls = "weather-symbol"): HTMLElement {
    const s = symbolName.toLowerCase();
    const isSunOrMoonOnly =
        s === "sun.max" ||
        s === "sun.max.fill" ||
        s === "moon" ||
        s === "moon.fill" ||
        s === "moon.stars" ||
        s === "moon.stars.fill";
    let toneCls = "bn-weather-muted";
    if (isSunOrMoonOnly || s.includes("bolt") || s.includes("lightning")) {
        toneCls = "bn-weather-sun";
    } else if (
        s.includes("rain") ||
        s.includes("drizzle") ||
        s.includes("snow") ||
        s.includes("sleet") ||
        s.includes("hail")
    ) {
        toneCls = "bn-weather-precip";
    } else if (s.includes("sun")) {
        toneCls = "bn-weather-sun";
    }
    const host = parent.createSpan({ cls: [cls, toneCls] });
    sfIcon(host, symbolName, weatherEmoji(symbolName));
    return host;
}

export function weatherEmoji(symbol: string): string {
    const s = symbol.toLowerCase();
    if (s.includes("bolt") || s.includes("thunder")) return "⛈️";
    if (s.includes("snow") || s.includes("sleet") || s.includes("hail")) return "❄️";
    if (s.includes("rain") || s.includes("drizzle")) return "🌧️";
    if (s.includes("fog") || s.includes("haze")) return "🌫️";
    if (s.includes("wind") || s.includes("tornado")) return "💨";
    if (s.includes("cloud") && s.includes("sun")) return "⛅";
    if (s.includes("cloud")) return "☁️";
    if (s.includes("moon")) return "🌙";
    if (s.includes("sun")) return "☀️";
    return "🌤️";
}

export function createSvgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
    }
    return el;
}

/** Inline calendar SVG matching `MarkdownToHTML.swift` line 2624. */
export function taskCalendarSvg(): SVGElement {
    const svg = createSvgEl("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
    svg.appendChild(createSvgEl("rect", { x: 2, y: 3.5, width: 12, height: 11, rx: 2 }));
    svg.appendChild(createSvgEl("path", { d: "M2 7h12M5 2v3M11 2v3" }));
    return svg;
}

/** Inline bell SVG matching `MarkdownToHTML.swift` line 2628. */
export function taskBellSvg(): SVGElement {
    const svg = createSvgEl("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" });
    svg.appendChild(
        createSvgEl("path", {
            d: "M3 10.5c1.4-1.3 1.3-2.5 1.3-4a3.7 3.7 0 0 1 7.4 0c0 1.5-.1 2.7 1.3 4l.6.9H2.4zM6.5 13.1a1.7 1.7 0 0 0 3 0",
        })
    );
    return svg;
}

/** Inline video play or Live Photo SVG badge matching `MarkdownToHTML.swift` lines 3605-3607. */
export function videoBadgeSvg(isLivePhoto: boolean, sidePx: number, insetPx = 10): SVGElement {
    const svg = createSvgEl("svg", {
        class: "video-play",
        "aria-hidden": "true",
        viewBox: "0 0 24 24",
    });
    svg.setCssProps({
        width: `${sidePx}px`,
        height: `${sidePx}px`,
        top: `${insetPx}px`,
        left: `${insetPx}px`,
    });

    if (isLivePhoto) {
        const g = createSvgEl("g", {
            class: "video-live",
            fill: "none",
            stroke: "currentColor",
            "stroke-width": 1.6,
        });
        g.appendChild(createSvgEl("circle", { cx: 12, cy: 12, r: 10, "stroke-dasharray": "1.3 2" }));
        g.appendChild(createSvgEl("circle", { cx: 12, cy: 12, r: 7 }));
        g.appendChild(createSvgEl("circle", { cx: 12, cy: 12, r: 3.5 }));
        svg.appendChild(g);
    } else {
        svg.appendChild(createSvgEl("circle", { cx: 12, cy: 12, r: 11, fill: "currentColor", opacity: 0.38 }));
        svg.appendChild(
            createSvgEl("path", {
                d: "M9 7.7a.65.65 0 0 1 1-.55l7 4.3a.65.65 0 0 1 0 1.1l-7 4.3a.65.65 0 0 1-1-.55z",
                fill: "currentColor",
            })
        );
    }
    return svg;
}
