import { openImageLightbox, placeholderCard, registerManagedMedia } from "../dom";
import { videoBadgeSvg } from "../icons";
import { BlockRenderer, RenderContext } from "./types";

interface AttachmentPayload {
    image?: string;
    video?: string;
    livePhotoStill?: string;
    poster?: string;
    isLivePhoto?: boolean;
    description?: string;
    recognizedText?: string;
    opacity?: number;
}

export interface ResolvedMediaItem {
    url: string;
    isVideo: boolean;
    isLivePhoto: boolean;
    posterUrl: string | null;
    description: string | null;
    opacity: number | null;
}

/** Matches `NoteBlockStyle.Photo.groups(count:)`. */
export function collageGroups(count: number): Array<[number, number]> {
    if (count === 1) return [[0, 1]];
    if (count >= 2 && count <= 5) return [[0, 1], [1, count]];
    if (count === 6) return [[0, 1], [1, 5], [5, 6]];
    if (count >= 7 && count <= 10) return [[0, 1], [1, 5], [5, count - 1], [count - 1, count]];
    if (count >= 11 && count <= 13) return [[0, 1], [1, 5], [5, 9], [9, count]];
    return [];
}

function parseImageSizeRatio(raw: unknown): number {
    let token: string | null = null;
    if (typeof raw === "string") {
        token = raw.trim();
        if (token.startsWith("{")) {
            try {
                const obj = JSON.parse(token) as Record<string, unknown>;
                if ("small" in obj) token = "small";
                else if ("medium" in obj) token = "medium";
                else if ("large" in obj) token = "large";
            } catch {
                // ignore
            }
        }
    } else if (raw && typeof raw === "object") {
        if ("small" in raw) token = "small";
        else if ("medium" in raw) token = "medium";
        else if ("large" in raw) token = "large";
    }
    // Matches macOS/desktop ImageSize.ratio (0.4 / 0.7 / 1.0) with generous readability (0.5 / 0.75 / 1.0)
    if (token === "small") return 0.5;
    if (token === "medium") return 0.75;
    return 1.0;
}

const VIDEO_EXT_RE = /\.(mov|mp4|m4v|webm|mkv)$/i;

/**
 * Renders an image/video/Live-Photo group (single, collage, or slide) matching
 * `MarkdownToHTML.swift` lines 3330-3350 and 3598-3655.
 */
export function renderImageGroup(
    el: HTMLElement,
    items: ResolvedMediaItem[],
    mode: "single" | "collage" | "slide",
    sizeRatio: number,
    description: string | null,
    ctx: RenderContext
): void {
    if (items.length === 0) {
        placeholderCard(el, "image", "Images not found");
        return;
    }

    const wrap = el.createDiv({ cls: "image-block" });
    if (sizeRatio < 1) {
        const innerPadding = mode === "collage" || mode === "slide" ? 5 : 0;
        const adjustment = 2 * innerPadding * (1 - sizeRatio);
        wrap.setCssProps({
            "--image-width": `${sizeRatio * 100}%`,
            "--image-adjustment": `${adjustment}px`,
        });
    }

    if (mode === "collage" && items.length > 0) {
        renderCollage(wrap, items, ctx);
    } else if (mode === "slide" && items.length > 1) {
        renderSlide(wrap, items, ctx);
    } else {
        const single = wrap.createDiv({ cls: "single-image" });
        for (const item of items) {
            appendMedia(single, item, false, ctx);
        }
    }

    if (description) {
        wrap.createDiv({ cls: "image-desc", text: description });
    }
}

export const image: BlockRenderer = (el, fields, ctx) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "image");
        return;
    }

    const payloads = fields.json<AttachmentPayload[]>("attachments") ?? [];
    const rawMode = fields.str("displayMode") ?? "collage";
    const mode: "single" | "collage" | "slide" =
        rawMode === "slide" ? "slide" : rawMode === "single" ? "single" : "collage";
    const sizeRatio = parseImageSizeRatio(fields.str("imageSize"));

    const items: ResolvedMediaItem[] = [];
    for (const p of payloads) {
        const isLivePhoto = p.isLivePhoto === true || Boolean(p.livePhotoStill && p.video);
        const videoRef = p.video ?? (p.image && VIDEO_EXT_RE.test(p.image) ? p.image : null);
        if (videoRef) {
            const url = ctx.assets.url(videoRef);
            if (!url) continue;
            const posterUrl = ctx.assets.url(p.poster ?? p.livePhotoStill);
            items.push({
                url,
                isVideo: true,
                isLivePhoto,
                posterUrl,
                description: p.description?.trim() || null,
                opacity: typeof p.opacity === "number" && Number.isFinite(p.opacity) ? p.opacity : null,
            });
            continue;
        }
        if (p.image) {
            const url = ctx.assets.url(p.image);
            if (!url) continue;
            items.push({
                url,
                isVideo: false,
                isLivePhoto: false,
                posterUrl: null,
                description: p.description?.trim() || null,
                opacity: typeof p.opacity === "number" && Number.isFinite(p.opacity) ? p.opacity : null,
            });
        }
    }

    if (items.length === 0) {
        placeholderCard(el, "image", payloads.length > 0 ? "Images not found" : undefined);
        return;
    }

    const effectiveMode = items.length === 1 && mode !== "collage" ? "single" : mode;
    renderImageGroup(el, items, effectiveMode, sizeRatio, fields.nonEmptyStr("description"), ctx);
};

function renderCollage(parent: HTMLElement, items: ResolvedMediaItem[], ctx: RenderContext): void {
    const grid = parent.createDiv({ cls: "collage" });
    const groups = collageGroups(items.length);

    if (groups.length === 1) {
        const wide = grid.createDiv({ cls: "wide" });
        appendMedia(wide, items[0], true, ctx);
        return;
    }
    if (groups.length === 0) {
        for (const item of items) {
            const quad = grid.createDiv({ cls: "quad n1" });
            appendMedia(quad, item, true, ctx);
        }
        return;
    }

    groups.forEach(([start, end], index) => {
        if (groups.length === 3 && index === 2) {
            const wide = grid.createDiv({ cls: "wide" });
            appendMedia(wide, items[start], true, ctx);
        } else {
            const slice = items.slice(start, end);
            const quad = grid.createDiv({ cls: `quad n${slice.length}` });
            for (const item of slice) {
                appendMedia(quad, item, true, ctx);
            }
        }
    });
}

function renderSlide(parent: HTMLElement, items: ResolvedMediaItem[], ctx: RenderContext): void {
    const wrap = parent.createDiv({ cls: "bn-slide-wrap" });
    const track = wrap.createDiv({ cls: "slide" });
    const pages: HTMLDivElement[] = [];

    for (const item of items) {
        const page = track.createDiv({ cls: "slide-page" });
        appendMedia(page, item, false, ctx);
        pages.push(page);
    }

    // Interactive prev/next buttons & pager dots (styled like NoteBlockStyle.Photo.Pager)
    const prevBtn = wrap.createEl("button", {
        cls: "bn-slide-nav prev",
        attr: { type: "button", "aria-label": "Previous image" },
        text: "‹",
    });
    const nextBtn = wrap.createEl("button", {
        cls: "bn-slide-nav next",
        attr: { type: "button", "aria-label": "Next image" },
        text: "›",
    });

    const dotsWrap = parent.createDiv({ cls: "bn-slide-dots" });
    const dots: HTMLButtonElement[] = [];
    let current = 0;

    const updateActive = (index: number) => {
        current = Math.max(0, Math.min(items.length - 1, index));
        dots.forEach((dot, i) => dot.toggleClass("active", i === current));
    };

    const scrollToPage = (index: number) => {
        const clamped = Math.max(0, Math.min(items.length - 1, index));
        const target = pages[clamped];
        if (target) {
            track.scrollTo({ left: target.offsetLeft - track.offsetLeft, behavior: "smooth" });
        }
        updateActive(clamped);
    };

    items.forEach((_, idx) => {
        const dot = dotsWrap.createEl("button", {
            cls: idx === 0 ? "bn-slide-dot active" : "bn-slide-dot",
            attr: { type: "button", "aria-label": `Slide ${idx + 1}` },
        });
        dot.addEventListener("click", () => scrollToPage(idx));
        dots.push(dot);
    });

    prevBtn.addEventListener("click", () => scrollToPage(current - 1));
    nextBtn.addEventListener("click", () => scrollToPage(current + 1));

    let rafId = 0;
    track.addEventListener("scroll", () => {
        if (rafId) return;
        rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            const width = track.clientWidth || 1;
            const idx = Math.round(track.scrollLeft / width);
            if (idx !== current) updateActive(idx);
        });
    });
}

function appendMedia(
    parent: HTMLElement,
    item: ResolvedMediaItem,
    inCollage: boolean,
    ctx: RenderContext
): void {
    if (!item.isVideo) {
        const img = parent.createEl("img", {
            attr: { src: item.url, alt: item.description ?? "" },
        });
        if (item.opacity !== null && item.opacity < 1) {
            img.setCssProps({ opacity: String(Math.max(0, item.opacity)) });
        }
        img.addEventListener("click", () => openImageLightbox(item.url, item.description));
        return;
    }

    const box = parent.createDiv({ cls: inCollage ? "video-item collage-video" : "video-item" });
    const videoAttr: Record<string, string> = {
        src: item.url,
        preload: "metadata",
        playsinline: "true",
    };
    if (item.posterUrl) videoAttr.poster = item.posterUrl;
    const video = box.createEl("video", { attr: videoAttr });
    video.controls = true;
    registerManagedMedia(video, box, ctx.postProcessorCtx);

    if (inCollage) {
        const cover = box.createEl("a", {
            cls: "video-print",
            attr: { href: item.url, "aria-label": item.isLivePhoto ? "Live Photo" : "Video" },
        });
        if (item.posterUrl) {
            cover.createEl("img", { attr: { src: item.posterUrl, alt: "" } });
        } else {
            cover.createSpan({ cls: "video-placeholder", text: item.isLivePhoto ? "Live Photo" : "Video" });
        }
        cover.appendChild(videoBadgeSvg(item.isLivePhoto, 22, 10));
        cover.addEventListener("click", (e) => {
            e.preventDefault();
            box.addClass("opened");
            video.focus();
            video.play().catch(() => {});
        });
    } else if (item.isLivePhoto) {
        // Subtle Live Photo indicator badge in top-left corner of single/slide video
        box.appendChild(videoBadgeSvg(true, 26, 10));
    }
}
