import { MarkdownPostProcessorContext, MarkdownRenderChild } from "obsidian";
import { formatBytes, mediumDateTime } from "./dates";
import { createSvgEl, sfIcon } from "./icons";
import { safeHttpUrl } from "./assets";

let ringGradientSeq = 0;
let activeAudioEl: HTMLAudioElement | null = null;

/** Registers a media element so it pauses when the note closes or another Bloomnote audio plays. */
export function registerManagedMedia(
    media: HTMLMediaElement,
    containerEl: HTMLElement,
    ctx?: MarkdownPostProcessorContext
): void {
    if (media.tagName === "AUDIO") {
        media.addEventListener("play", () => {
            if (activeAudioEl && activeAudioEl !== media && !activeAudioEl.paused) {
                activeAudioEl.pause();
            }
            activeAudioEl = media as HTMLAudioElement;
        });
    }
    if (ctx) {
        const child = new (class extends MarkdownRenderChild {
            onunload(): void {
                try {
                    media.pause();
                    if (activeAudioEl === media) activeAudioEl = null;
                } catch {
                    // ignore
                }
            }
        })(containerEl);
        ctx.addChild(child);
    }
}

/** Creates a Bloomnote `.block` card container matching `MarkdownToHTML.swift`. */
export function blockEl(parent: HTMLElement, ...cls: string[]): HTMLDivElement {
    return parent.createDiv({ cls: ["block", ...cls] });
}

export function spacer(parent: HTMLElement): HTMLSpanElement {
    return parent.createSpan({ cls: "spacer" });
}

/**
 * Matches `MarkdownToHTML.swift` `taskBoxHTML(checked:)` — circular tinted checkbox
 * with inline white SVG checkmark.
 */
export function taskBox(parent: HTMLElement, checked: boolean): HTMLSpanElement {
    const box = parent.createSpan({ cls: "task-box" });
    box.setAttr("aria-hidden", "true");
    if (checked) {
        const svg = createSvgEl("svg", { viewBox: "0 0 20 20" });
        svg.appendChild(
            createSvgEl("path", {
                d: "M5.5 10.5l3 3L14.5 7.5",
                fill: "none",
                stroke: "white",
                "stroke-width": 2.2,
                "stroke-linecap": "round",
                "stroke-linejoin": "round",
            })
        );
        box.appendChild(svg);
    }
    return box;
}

/**
 * Matches `MarkdownToHTML.swift` `ringSVG(progress:cssClass:)` (42×42 viewBox, stroke 10.5).
 */
export function ringSVG(progress: number, colorClass: string): SVGElement {
    const size = 42;
    const stroke = size / 4; // NoteBlockStyle.Countdown.ringStroke(diameter: 42) = 10.5
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const clamped = Math.min(Math.max(progress, 0), 1);
    const dash = c * clamped;
    const cx = size / 2;

    const svg = createSvgEl("svg", {
        class: `ring ${colorClass}`,
        width: size,
        height: size,
        viewBox: `0 0 ${size} ${size}`,
        "aria-hidden": "true",
    });
    svg.appendChild(createSvgEl("circle", { class: "ring-bg", cx, cy: cx, r, "stroke-width": stroke }));
    if (clamped > 0) {
        svg.appendChild(
            createSvgEl("circle", {
                class: "ring-fg",
                cx,
                cy: cx,
                r,
                "stroke-width": stroke,
                "stroke-dasharray": `${dash.toFixed(1)} ${c.toFixed(1)}`,
                transform: `rotate(-90 ${cx} ${cx})`,
            })
        );
    }
    return svg;
}

/**
 * Matches `MarkdownToHTML.swift` `activityRingsSVG(move:exercise:stand:)` (70×70, gap 2,
 * stroke 7.75, with multi-lap overlap radial shadow gradient when progress >= 1).
 */
export function activityRingsSVG(move: number, exercise: number, stand: number): SVGElement {
    const diameter = 70;
    const gap = 2;
    const stroke = Math.max(0, (diameter - gap * 4) / 8); // 7.75
    const center = diameter / 2;
    const cap = stroke / 2;
    const gradientId = `bn-ring-shadow-${++ringGradientSeq}`;

    const svg = createSvgEl("svg", {
        class: "rings",
        width: diameter,
        height: diameter,
        viewBox: `0 0 ${diameter} ${diameter}`,
        "aria-hidden": "true",
    });

    const defs = createSvgEl("defs", {});
    const grad = createSvgEl("radialGradient", {
        id: gradientId,
        gradientUnits: "userSpaceOnUse",
        cx: 0,
        cy: 0,
        r: 1.5 * stroke,
    });
    grad.appendChild(createSvgEl("stop", { offset: "33.33%", "stop-opacity": 0.18 }));
    grad.appendChild(createSvgEl("stop", { offset: "60%", "stop-opacity": 0.04 }));
    grad.appendChild(createSvgEl("stop", { offset: "100%", "stop-opacity": 0 }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    const outer = center - cap;
    const spacing = stroke + gap;
    const rings: Array<[number, number, string]> = [
        [move, outer, "hr-move"],
        [exercise, outer - spacing, "hr-exercise"],
        [stand, outer - 2 * spacing, "hr-stand"],
    ];

    for (const [rawProgress, radius, cls] of rings) {
        const progress = Number.isFinite(rawProgress) && rawProgress > 0 ? rawProgress : 0;
        const circumference = 2 * Math.PI * radius;
        if (progress >= 1) {
            const angle = 360 * (progress % 1);
            const outerR = radius + cap;
            const innerR = radius - cap;
            const d = `M 0 ${-cap} a ${outerR} ${outerR} 0 0 1 0 ${2 * outerR} v ${-stroke} a ${innerR} ${innerR} 0 0 0 0 ${-2 * innerR} a ${cap} ${cap} 0 0 0 0 ${-stroke} Z`;
            svg.appendChild(
                createSvgEl("circle", {
                    class: cls,
                    cx: center,
                    cy: center,
                    r: radius,
                    "stroke-width": stroke,
                    fill: "none",
                })
            );
            const g = createSvgEl("g", { transform: `rotate(${angle} ${center} ${center})` });
            g.appendChild(
                createSvgEl("path", {
                    transform: `translate(${center} ${center - radius})`,
                    d,
                    fill: `url(#${gradientId})`,
                })
            );
            svg.appendChild(g);
        } else {
            svg.appendChild(
                createSvgEl("circle", {
                    class: `${cls}-bg`,
                    cx: center,
                    cy: center,
                    r: radius,
                    "stroke-width": stroke,
                    fill: "none",
                })
            );
            if (progress > 0) {
                const dash = circumference * progress;
                svg.appendChild(
                    createSvgEl("circle", {
                        class: cls,
                        cx: center,
                        cy: center,
                        r: radius,
                        "stroke-width": stroke,
                        fill: "none",
                        "stroke-linecap": "round",
                        "stroke-dasharray": `${dash.toFixed(1)} ${circumference.toFixed(1)}`,
                        transform: `rotate(-90 ${center} ${center})`,
                    })
                );
            }
        }
    }
    return svg;
}

export interface FileCardOpts {
    name: string;
    kind: string | null;
    byteCount: number | null;
    thumbnailSrc?: string | null;
    createdDate?: Date | null;
    fallbackSymbol?: string;
    missing?: boolean;
    onClick?: () => void;
}

/** Matches `MarkdownToHTML.swift` `fileCardHTML`. */
export function fileCard(parent: HTMLElement, opts: FileCardOpts): HTMLDivElement {
    const card = blockEl(parent, "file");
    if (opts.thumbnailSrc) {
        const img = card.createEl("img", { cls: "file-thumb-img", attr: { src: opts.thumbnailSrc, alt: "" } });
        img.addEventListener("error", () => {
            img.remove();
            const fallback = createSpanFallback(opts.fallbackSymbol ?? "photo.fill");
            card.prepend(fallback);
        });
    } else {
        const thumb = card.createSpan({ cls: "file-thumb" });
        thumb.setAttr("aria-hidden", "true");
        sfIcon(thumb, opts.fallbackSymbol ?? "photo.fill", "📄");
    }

    const text = card.createDiv({ cls: "file-text" });
    text.createDiv({ cls: "file-name", text: opts.name });

    const metas: string[] = [];
    if (opts.kind) metas.push(opts.kind);
    if (opts.byteCount !== null) metas.push(formatBytes(opts.byteCount));
    if (metas.length > 0) {
        text.createDiv({ cls: "file-meta", text: metas.join(" · ") });
    }
    if (opts.createdDate) {
        text.createDiv({ cls: "file-meta", text: mediumDateTime(opts.createdDate) });
    }
    if (opts.missing) {
        card.createSpan({ cls: "file-missing", text: "Missing" });
    }

    if (opts.onClick) {
        card.addClass("bn-clickable");
        card.setAttr("role", "button");
        card.setAttr("tabindex", "0");
        card.addEventListener("click", opts.onClick);
        card.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                opts.onClick?.();
            }
        });
    }
    return card;
}

function createSpanFallback(symbol: string): HTMLSpanElement {
    const thumb = document.createElement("span");
    thumb.className = "file-thumb";
    thumb.setAttribute("aria-hidden", "true");
    sfIcon(thumb, symbol, "📄");
    return thumb;
}

/** Matches `MarkdownToHTML.swift` `mediaArtHTML` (65×65 artwork with fallback). */
export function mediaArt(
    parent: HTMLElement,
    src: string | null,
    fallbackSymbol: string,
    fallbackEmoji: string
): HTMLDivElement {
    const art = parent.createDiv({ cls: "media-art" });
    const fb = art.createSpan({ cls: "media-art-fallback" });
    fb.setAttr("aria-hidden", "true");
    sfIcon(fb, fallbackSymbol, fallbackEmoji);

    if (src) {
        const img = art.createEl("img", { attr: { src, alt: "" } });
        img.addEventListener("load", () => art.addClass("has-image"));
        img.addEventListener("error", () => {
            art.removeClass("has-image");
            img.remove();
        });
    }
    return art;
}

export interface PlaceholderMeta {
    title: string;
    symbol: string;
    emoji: string;
}

const PLACEHOLDER_META: Record<string, PlaceholderMeta> = {
    table: { title: "Add Table", symbol: "tablecells", emoji: "⊞" },
    image: { title: "Add Image", symbol: "plus.app.fill", emoji: "🖼" },
    photo: { title: "Add Image", symbol: "plus.app.fill", emoji: "🖼" },
    video: { title: "Add Image", symbol: "video", emoji: "🎬" },
    collage: { title: "Add Image", symbol: "plus.app.fill", emoji: "🖼" },
    slide: { title: "Add Image", symbol: "plus.app.fill", emoji: "🖼" },
    latex: { title: "Add Formula", symbol: "function", emoji: "∑" },
    health: { title: "Add Health Data", symbol: "heart.fill", emoji: "❤️" },
    location: { title: "Add Location", symbol: "mappin.and.ellipse", emoji: "📍" },
    map: { title: "Add Location", symbol: "mappin.and.ellipse", emoji: "📍" },
    link: { title: "Add Link", symbol: "link.badge.plus", emoji: "🔗" },
    pdf: { title: "Add PDF", symbol: "doc.fill", emoji: "📄" },
    file: { title: "Add File", symbol: "paperclip", emoji: "📎" },
    divider: { title: "Add Divider", symbol: "minus", emoji: "—" },
    mood: { title: "Add Mood", symbol: "face.smiling", emoji: "😊" },
    countdown: { title: "Create Countdown", symbol: "timer", emoji: "⏳" },
    voice: { title: "Add Recording", symbol: "mic.badge.plus", emoji: "🎙" },
    audio: { title: "Add Recording", symbol: "mic.badge.plus", emoji: "🎙" },
    weather: { title: "Add Weather", symbol: "cloud.sun.fill", emoji: "⛅" },
    nestedpage: { title: "Select nested page", symbol: "append.page", emoji: "📄" },
    sketch: { title: "Add Drawing", symbol: "pencil.tip", emoji: "✏️" },
    music: { title: "Add Music", symbol: "music.note", emoji: "🎵" },
    media: { title: "Add Media", symbol: "cube.fill", emoji: "🎬" },
    podcast: { title: "Add Media", symbol: "antenna.radiowaves.left.and.right", emoji: "🎙" },
    logger: { title: "Set up Logger", symbol: "square.grid.2x2", emoji: "📝" },
    altitude: { title: "Add Altitude", symbol: "mountain.2.fill", emoji: "⛰" },
    route: { title: "Create Route", symbol: "point.topleft.down.to.point.bottomright.filled.curvepath", emoji: "🗺" },
    capit: { title: "Add from CapIt", symbol: "photo.badge.plus", emoji: "🏷" },
    text: { title: "Text", symbol: "note.text", emoji: "📝" },
    code: { title: "Code", symbol: "doc.text", emoji: "💻" },
};

/** Matches `MarkdownToHTML.swift` `placeholderHTML` (`.placeholder-card.placeholder-<kind>`). */
export function placeholderCard(parent: HTMLElement, kind: string, customLabel?: string): HTMLDivElement {
    const normalized = kind.toLowerCase();
    const meta = PLACEHOLDER_META[normalized] ?? {
        title: customLabel ?? `Empty ${kind}`,
        symbol: "cube.fill",
        emoji: "⬜",
    };
    const card = parent.createDiv({ cls: ["placeholder-card", `placeholder-${normalized}`] });

    const addSegment = (title: string, symbol: string, emoji: string) => {
        const seg = card.createSpan({ cls: "placeholder-segment" });
        const icon = seg.createSpan({ cls: "placeholder-symbol" });
        sfIcon(icon, symbol, emoji);
        seg.createSpan({ text: title });
    };

    addSegment(customLabel ?? meta.title, meta.symbol, meta.emoji);
    if ((normalized === "voice" || normalized === "audio") && !customLabel) {
        card.createSpan({ cls: "placeholder-separator" });
        addSegment("Import Audio", "square.and.arrow.down", "⬇");
    }
    return card;
}

export function externalLink(
    parent: HTMLElement,
    url: string,
    text: string,
    cls?: string
): HTMLAnchorElement | HTMLSpanElement {
    const safe = safeHttpUrl(url, true);
    if (safe) {
        return parent.createEl("a", {
            cls,
            text,
            attr: { href: safe, target: "_blank", rel: "noopener" },
        });
    }
    return parent.createSpan({ cls, text });
}

let activeLightboxCleanup: (() => void) | null = null;

/** Closes any open Bloomnote lightbox modal (called on plugin unload). */
export function closeImageLightbox(): void {
    activeLightboxCleanup?.();
    activeLightboxCleanup = null;
}

/** Opens a full-screen image lightbox modal on click. */
export function openImageLightbox(src: string, caption?: string | null): void {
    closeImageLightbox();

    const overlay = document.createElement("div");
    overlay.className = "bn-lightbox";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");

    const closeBtn = document.createElement("button");
    closeBtn.className = "bn-lightbox-close";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "×";

    const img = document.createElement("img");
    img.src = src;
    img.alt = caption ?? "";
    img.addEventListener("click", (e) => e.stopPropagation());

    overlay.appendChild(closeBtn);
    overlay.appendChild(img);
    if (caption && caption.trim()) {
        const cap = document.createElement("div");
        cap.className = "bn-lightbox-caption";
        cap.textContent = caption;
        cap.addEventListener("click", (e) => e.stopPropagation());
        overlay.appendChild(cap);
    }

    const cleanup = () => {
        document.removeEventListener("keydown", onKey);
        overlay.remove();
        if (activeLightboxCleanup === cleanup) activeLightboxCleanup = null;
    };
    const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") cleanup();
    };
    activeLightboxCleanup = cleanup;
    overlay.addEventListener("click", cleanup);
    closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        cleanup();
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
}
