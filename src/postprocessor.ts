import { App, Component, MarkdownPostProcessorContext } from "obsidian";
import { AssetResolver } from "./assets";
import { placeholderCard } from "./dom";
import { SchemaBody } from "./fence";
import {
    countIndentLevel,
    isTableExplicitHeaderComment,
    nestedPageIdFromLink,
    parsePlaceholderLine,
    parseTaskComment,
    PortableBlockMatch,
    scanPortableBlocks,
    TaskCommentMeta,
} from "./portable";
import { RENDERERS } from "./renderers";
import { renderImageGroup, ResolvedMediaItem } from "./renderers/image";
import { appendTaskMetadata } from "./renderers/task";
import { RenderContext } from "./renderers/types";
import { BloomnoteSettings } from "./settings";

const VIDEO_EXT_RE = /\.(mov|mp4|m4v|webm|mkv)$/i;

interface CachedScan {
    text: string;
    includeFiles: boolean;
    matches: PortableBlockMatch[];
    lines: string[];
}

let lastScan: CachedScan | null = null;

function getDocumentScan(text: string, includeFiles: boolean): CachedScan {
    if (lastScan && lastScan.text === text && lastScan.includeFiles === includeFiles) {
        return lastScan;
    }
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const matches = scanPortableBlocks(text, { includeStandaloneFileLinks: includeFiles });
    lastScan = { text, includeFiles, matches, lines };
    return lastScan;
}

function sizeTokenToRatio(size: "small" | "medium" | "large" | null | undefined): number {
    if (size === "small") return 0.5;
    if (size === "medium") return 0.75;
    return 1.0;
}

/**
 * Renders a `PortableBlockMatch` into `container` (which must already have `.bn-container`).
 * Returns `false` if the match should be left untouched (e.g. a bare file link whose target is absent).
 */
export async function renderPortableMatch(
    container: HTMLElement,
    match: PortableBlockMatch,
    ctx: RenderContext
): Promise<boolean> {
    if (match.kind === "pagetemplate") {
        container.addClass("bn-hidden");
        return true;
    }

    if (match.kind === "placeholder" && match.placeholderKind) {
        placeholderCard(container, match.placeholderKind);
        return true;
    }

    if ((match.kind === "collage" || match.kind === "slide") && match.imageGroup) {
        const items: ResolvedMediaItem[] = [];
        for (const img of match.imageGroup.images) {
            const url = ctx.assets.url(img.ref);
            if (!url) continue;
            const isVideo = img.alt === "bn:video" || VIDEO_EXT_RE.test(img.ref);
            items.push({
                url,
                isVideo,
                isLivePhoto: img.alt === "bn:livephoto",
                posterUrl: null,
                description: null,
                opacity: null,
            });
        }
        if (items.length === 0) return false;
        const ratio = sizeTokenToRatio(match.imageGroup.size);
        renderImageGroup(container, items, match.kind, ratio, null, ctx);
        return true;
    }

    if (match.kind === "single-image" && match.fields) {
        const renderer = RENDERERS.image;
        await renderer(container, match.fields, ctx);
        return true;
    }

    // For bare `./file` / `./doc.pdf` links (not explicit HTML-comment blocks), only convert if the file exists in vault
    if ((match.kind === "file" || match.kind === "pdf") && match.fields) {
        const ref = match.kind === "pdf" ? match.fields.str("document") : match.fields.str("data");
        if (!ctx.assets.file(ref)) return false;
    }

    if (match.tag && match.fields) {
        const renderer = RENDERERS[match.tag];
        if (!renderer) return false;
        await renderer(container, match.fields, ctx);
        return true;
    }

    return false;
}

/**
 * Creates the Reading View `MarkdownPostProcessor` that handles Bloomnote's portable
 * Markdown blocks outside `bn:` code fences.
 */
export function createPortablePostProcessor(
    app: App,
    getSettings: () => BloomnoteSettings,
    component: Component
) {
    return async (el: HTMLElement, ctx: MarkdownPostProcessorContext): Promise<void> => {
        const settings = getSettings();
        if (!settings.renderPortableBlocks) return;

        // Skip blocks already rendered by a `bn:` code block processor
        if (el.hasClass("bn-container") || el.querySelector(":scope > .bn-container")) return;

        const info = ctx.getSectionInfo(el);
        const assets = new AssetResolver(app, ctx.sourcePath);
        const renderCtx: RenderContext = {
            app,
            sourcePath: ctx.sourcePath,
            assets,
            settings,
            postProcessorCtx: ctx,
            component,
        };

        if (!info) {
            // Fallback when section info is unavailable (e.g. callout or embed sub-block)
            await enhanceDetachedElement(el, renderCtx);
            return;
        }

        const scan = getDocumentScan(info.text, settings.renderStandaloneFileLinks);

        // 1. Check portable block matches overlapping [lineStart, lineEnd]
        const overlapping = scan.matches.filter(
            (m) => m.startLine <= info.lineEnd && m.endLine >= info.lineStart
        );

        if (overlapping.length === 1) {
            const match = overlapping[0];

            // Collage / Slide: anchor on the FIRST image line (since Obsidian may omit HTML comment sections)
            if ((match.kind === "collage" || match.kind === "slide") && match.imageGroup) {
                const firstImgLine = match.imageGroup.images[0]?.line ?? match.startLine;
                if (info.lineStart <= firstImgLine && info.lineEnd >= firstImgLine) {
                    const host = document.createElement("div");
                    host.className = "bn-container";
                    const rendered = await renderPortableMatch(host, match, renderCtx);
                    if (rendered) {
                        el.empty();
                        el.appendChild(host);
                    }
                    return;
                }
                // Hide subsequent image paragraphs belonging to the same collage/slide block
                const hasOtherImage = match.imageGroup.images.some(
                    (img) => img.line >= info.lineStart && img.line <= info.lineEnd
                );
                if (hasOtherImage) {
                    el.empty();
                    el.addClass("bn-hidden");
                }
                return;
            }

            // Other portable blocks: anchor on `match.startLine` when this section is solely this block
            if (info.lineStart === match.startLine && info.lineEnd <= match.endLine) {
                const host = document.createElement("div");
                host.className = "bn-container";
                const rendered = await renderPortableMatch(host, match, renderCtx);
                if (rendered) {
                    el.empty();
                    el.appendChild(host);
                    if (host.hasClass("bn-hidden")) {
                        el.addClass("bn-hidden");
                    }
                }
                return;
            }
        }

        // 2. Timed Task metadata comments (`<!-- bn:task ... -->`) inside lists
        const taskItems = el.querySelectorAll<HTMLLIElement>("li.task-list-item");
        if (taskItems.length > 0) {
            enhanceTaskList(taskItems, scan.lines, info.lineStart, info.lineEnd);
        }

        // 3. Headerless GFM tables (all-empty `<thead>` without `<!-- bn:table header="true" -->`)
        const table = el.querySelector<HTMLTableElement>("table");
        if (table) {
            enhanceHeaderlessTable(table, scan.lines, info.lineEnd);
        }
    };
}

async function enhanceDetachedElement(el: HTMLElement, ctx: RenderContext): Promise<void> {
    const p = el.querySelector<HTMLParagraphElement>(":scope > p");
    if (!p || el.children.length !== 1) return;

    const text = p.textContent?.trim() ?? "";
    const placeholderKind = parsePlaceholderLine(text);
    if (placeholderKind) {
        el.empty();
        const host = el.createDiv({ cls: "bn-container" });
        placeholderCard(host, placeholderKind);
        return;
    }

    if (p.children.length === 1 && p.children[0].tagName === "A") {
        const a = p.children[0] as HTMLAnchorElement;
        const href = a.getAttribute("href") ?? "";
        const pageId = nestedPageIdFromLink(href);
        if (pageId) {
            const host = document.createElement("div");
            host.className = "bn-container";
            await RENDERERS.nestedpage(
                host,
                SchemaBody.fromEntries({ pageId, title: a.textContent?.trim() || "Untitled" }),
                ctx
            );
            el.empty();
            el.appendChild(host);
        }
    }
}

function enhanceTaskList(
    taskItems: NodeListOf<HTMLLIElement>,
    lines: string[],
    lineStart: number,
    lineEnd: number
): void {
    // Collect all task lines in the list range (including 1 line past lineEnd in case trailing comment split out)
    const metas: Array<{ checked: boolean; meta: TaskCommentMeta | null }> = [];
    const maxLine = Math.min(lines.length - 1, lineEnd + 1);

    for (let i = lineStart; i <= Math.min(lines.length - 1, lineEnd); i++) {
        const line = lines[i];
        const m = /^[ \t]*(?:[-*+]|\d+\.)\s+\[([ xX])\]\s/.exec(line);
        if (!m) continue;
        const checked = m[1].toLowerCase() === "x";
        const taskIndent = countIndentLevel(line);
        let meta: TaskCommentMeta | null = null;
        if (i + 1 <= maxLine) {
            const nextLine = lines[i + 1];
            const nextIndent = countIndentLevel(nextLine);
            // Export writes `indentLevel * 4 + 2` spaces before `<!-- bn:task ... -->`, which floors to `taskIndent`
            if (nextIndent === taskIndent) {
                meta = parseTaskComment(nextLine);
            }
        }
        metas.push({ checked, meta });
    }

    taskItems.forEach((li, idx) => {
        const info = metas[idx];
        if (!info || !info.meta) return;
        if (li.querySelector(":scope > .bn-task-meta")) return;
        const checkbox = li.querySelector<HTMLInputElement>('input[type="checkbox"]');
        const checked = checkbox ? checkbox.checked : info.checked;
        // Insert before any nested <ul>/<ol> so chips appear right under this item's text
        const nestedList = li.querySelector(":scope > ul, :scope > ol");
        const tempHost = document.createElement("div");
        appendTaskMetadata(tempHost, info.meta, checked, false);
        const chipRow = tempHost.firstElementChild;
        if (chipRow) {
            if (nestedList) li.insertBefore(chipRow, nestedList);
            else li.appendChild(chipRow);
        }
    });
}

function enhanceHeaderlessTable(table: HTMLTableElement, lines: string[], lineEnd: number): void {
    const thead = table.querySelector(":scope > thead");
    if (!thead) return;
    const ths = Array.from(thead.querySelectorAll("th"));
    if (ths.length === 0) return;
    const allEmpty = ths.every((th) => (th.textContent ?? "").trim() === "");
    if (!allEmpty) return;

    const explicit =
        (lineEnd < lines.length && isTableExplicitHeaderComment(lines[lineEnd])) ||
        (lineEnd + 1 < lines.length && isTableExplicitHeaderComment(lines[lineEnd + 1]));
    if (!explicit) {
        table.addClass("bn-headerless-table");
    }
}
