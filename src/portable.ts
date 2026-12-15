/**
 * Pure parser for Bloomnote's portable Markdown conventions outside `bn:` code fences.
 * Mirrors `Bloomnote/MarkDownParser/MarkdownParser.swift` lines 180-820 so both Reading View
 * (`postprocessor.ts`) and Live Preview (`live-preview.ts`) share identical parsing logic.
 */

import { encodeValue, SchemaBody } from "./fence";

export interface ImageGroupMatch {
    kind: "collage" | "slide";
    size: "small" | "medium" | "large" | null;
    startLine: number;
    endLine: number; // inclusive
    images: Array<{ alt: string; ref: string; line: number }>;
}

export interface PortableBlockMatch {
    kind:
        | "collage"
        | "slide"
        | "single-image"
        | "sketch"
        | "capit"
        | "link"
        | "voice"
        | "nestedpage"
        | "file"
        | "pdf"
        | "placeholder"
        | "pagetemplate";
    startLine: number;
    endLine: number; // inclusive
    tag?: string;
    fields?: SchemaBody;
    placeholderKind?: string;
    imageSize?: "small" | "medium" | "large" | null;
    imageGroup?: ImageGroupMatch;
}

export interface TaskCommentMeta {
    dueAt?: string;
    remindAt?: string;
    reminderOffsetMinutes?: number;
    priority?: "none" | "low" | "medium" | "high" | "urgent";
    isDue?: boolean;
}

export const PLACEHOLDER_KINDS = new Set([
    "text", "table", "divider", "code", "latex", "countdown", "podcast", "nestedpage",
    "file", "pdf", "sketch", "weather", "music", "mood", "health", "route", "logger",
    "media", "altitude", "capit", "link", "image", "photo", "video", "collage", "slide",
    "voice", "audio", "location", "map",
]);

/** Parses a standalone Markdown image line `![alt](dest)` (with optional `<...>` destination). */
export function parseStandaloneImageLine(line: string): { alt: string; ref: string; indent: number } | null {
    const indent = countIndentLevel(line);
    const trimmed = line.trim();
    if (!trimmed.startsWith("![")) return null;
    const parsed = parseBracketLink(trimmed.slice(1));
    if (!parsed || parsed.rest.trim() !== "") return null;
    return { alt: parsed.label, ref: unwrapDestination(parsed.dest), indent };
}

/** Parses a standalone Markdown link line `[label](dest)` (not an image). */
export function parseStandaloneLinkLine(line: string): { title: string; ref: string; indent: number } | null {
    const indent = countIndentLevel(line);
    const trimmed = line.trim();
    if (!trimmed.startsWith("[") || trimmed.startsWith("![")) return null;
    const parsed = parseBracketLink(trimmed);
    if (!parsed || parsed.rest.trim() !== "") return null;
    return { title: parsed.label, ref: unwrapDestination(parsed.dest), indent };
}

function parseBracketLink(text: string): { label: string; dest: string; rest: string } | null {
    if (!text.startsWith("[")) return null;
    let depth = 0;
    let closeBracket = -1;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === "\\" && i + 1 < text.length) {
            i++;
            continue;
        }
        if (ch === "[") depth++;
        else if (ch === "]") {
            depth--;
            if (depth === 0) {
                closeBracket = i;
                break;
            }
        }
    }
    if (closeBracket < 0 || text[closeBracket + 1] !== "(") return null;
    const label = unescapeMarkdownLabel(text.slice(1, closeBracket));

    let pos = closeBracket + 2;
    let dest = "";
    if (text[pos] === "<") {
        const closeAngle = text.indexOf(">", pos + 1);
        if (closeAngle < 0 || text[closeAngle + 1] !== ")") return null;
        dest = text.slice(pos + 1, closeAngle);
        return { label, dest, rest: text.slice(closeAngle + 2) };
    }

    let parenDepth = 0;
    let closeParen = -1;
    for (let i = pos; i < text.length; i++) {
        const ch = text[i];
        if (ch === "\\" && i + 1 < text.length) {
            i++;
            continue;
        }
        if (ch === "(") parenDepth++;
        else if (ch === ")") {
            if (parenDepth === 0) {
                closeParen = i;
                break;
            }
            parenDepth--;
        }
    }
    if (closeParen < 0) return null;
    dest = text.slice(pos, closeParen).trim();
    return { label, dest, rest: text.slice(closeParen + 1) };
}

function unescapeMarkdownLabel(s: string): string {
    return s.replace(/\\([\\`*_{}[\]()#+\-.!|<>])/g, "$1");
}

function unwrapDestination(dest: string): string {
    const trimmed = dest.trim();
    if (trimmed.startsWith("<") && trimmed.endsWith(">") && trimmed.length > 2) {
        return trimmed.slice(1, -1);
    }
    return trimmed;
}

export function countIndentLevel(line: string): number {
    let spaces = 0;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === " ") spaces += 1;
        else if (line[i] === "\t") spaces += 4;
        else break;
    }
    return Math.floor(spaces / 4);
}

/** Extracts comment inner text if `line` is a single-line `<!-- ... -->` without nested comments. */
function commentInner(line: string): string | null {
    const trimmed = line.trim();
    if (!trimmed.startsWith("<!--") || !trimmed.endsWith("-->")) return null;
    const inner = trimmed.slice(4, -3);
    if (inner.includes("<!--") || inner.includes("-->")) return null;
    return inner.trim();
}

/** Parses `key="value"` attributes inside a Bloomnote HTML comment. */
export function parseCommentAttributes(payload: string): Record<string, string> {
    const out: Record<string, string> = {};
    const seen = new Set<string>();
    const invalid = new Set<string>();
    const re = /([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(payload)) !== null) {
        const key = m[1];
        const value = m[2];
        if (seen.has(key)) {
            delete out[key];
            invalid.add(key);
        } else if (!invalid.has(key)) {
            seen.add(key);
            out[key] = value;
        }
    }
    return out;
}

export function parseImageGroupOpen(line: string): { kind: "collage" | "slide"; size: "small" | "medium" | "large" | null } | null {
    const body = commentInner(line);
    if (!body) return null;
    let kind: "collage" | "slide" | null = null;
    let rest = "";
    if (body === "bn:collage" || body.startsWith("bn:collage ") || body.startsWith("bn:collage\t")) {
        kind = "collage";
        rest = body.slice("bn:collage".length).trim();
    } else if (body === "bn:slide" || body.startsWith("bn:slide ") || body.startsWith("bn:slide\t")) {
        kind = "slide";
        rest = body.slice("bn:slide".length).trim();
    } else {
        return null;
    }
    const attrs = parseCommentAttributes(rest);
    const size = attrs.size === "small" || attrs.size === "medium" || attrs.size === "large" ? attrs.size : null;
    return { kind, size };
}

export function isImageGroupClose(line: string, kind: "collage" | "slide"): boolean {
    const body = commentInner(line);
    return body === (kind === "slide" ? "/bn:slide" : "/bn:collage");
}

export function parseSingleImageComment(line: string): { size: "small" | "medium" | "large" | null } | null {
    const body = commentInner(line);
    if (!body) return null;
    if (body !== "bn:image" && !body.startsWith("bn:image ") && !body.startsWith("bn:image\t")) return null;
    const attrs = parseCommentAttributes(body.slice("bn:image".length).trim());
    const size = attrs.size === "small" || attrs.size === "medium" || attrs.size === "large" ? attrs.size : null;
    return { size };
}

export function parseSketchComment(line: string): string | null {
    const body = commentInner(line);
    if (!body || (!body.startsWith("bn:sketch ") && !body.startsWith("bn:sketch\t"))) return null;
    const attrs = parseCommentAttributes(body.slice("bn:sketch".length).trim());
    return attrs.drawing && attrs.drawing.length > 0 ? attrs.drawing : null;
}

export function parseCapitComment(line: string): string | null {
    const body = commentInner(line);
    if (!body || (!body.startsWith("bn:capit ") && !body.startsWith("bn:capit\t"))) return null;
    const json = body.slice("bn:capit".length).trim();
    if (!json.startsWith("{") || !json.endsWith("}")) return null;
    return json;
}

export function parseLinkComment(line: string): Record<string, string> | null {
    const body = commentInner(line);
    if (!body) return null;
    if (body !== "bn:link" && !body.startsWith("bn:link ") && !body.startsWith("bn:link\t")) return null;
    const attrs = parseCommentAttributes(body.slice("bn:link".length).trim());
    const allowed: Record<string, string> = {};
    if (attrs.displayMode === "auto" || attrs.displayMode === "small" || attrs.displayMode === "large") {
        allowed.displayMode = attrs.displayMode;
    }
    if (attrs.success === "true" || attrs.success === "false") allowed.success = attrs.success;
    if (attrs.untitled === "true" || attrs.untitled === "false") allowed.untitled = attrs.untitled;
    if (attrs.icon) allowed.icon = attrs.icon;
    if (attrs.image) allowed.image = attrs.image;
    return allowed;
}

export function parseTaskComment(line: string): TaskCommentMeta | null {
    const body = commentInner(line);
    if (!body) return null;
    if (body !== "bn:task" && !body.startsWith("bn:task ") && !body.startsWith("bn:task\t")) return null;
    const attrs = parseCommentAttributes(body.slice("bn:task".length).trim());
    const meta: TaskCommentMeta = {};
    if (attrs.dueAt) meta.dueAt = attrs.dueAt;
    if (attrs.remindAt) meta.remindAt = attrs.remindAt;
    if (attrs.reminderOffsetMinutes && /^-?\d+$/.test(attrs.reminderOffsetMinutes)) {
        meta.reminderOffsetMinutes = Number(attrs.reminderOffsetMinutes);
    }
    if (attrs.priority && ["none", "low", "medium", "high", "urgent"].includes(attrs.priority)) {
        meta.priority = attrs.priority as TaskCommentMeta["priority"];
    }
    if (attrs.isDue === "true") meta.isDue = true;
    else if (attrs.isDue === "false") meta.isDue = false;
    return meta;
}

export function nestedPageIdFromLink(ref: string): string | null {
    const prefix = "bloomnote://page/";
    if (ref.length <= prefix.length || ref.slice(0, prefix.length).toLowerCase() !== prefix) return null;
    const tail = ref.slice(prefix.length);
    if (!tail || tail.includes("/") || tail.includes("?") || tail.includes("#")) return null;
    try {
        const decoded = decodeURIComponent(tail);
        return decoded || null;
    } catch {
        return tail;
    }
}

export function parsePlaceholderLine(line: string): string | null {
    const m = /^\[bn:([a-z]+)-placeholder\]$/.exec(line.trim());
    if (!m) return null;
    return PLACEHOLDER_KINDS.has(m[1]) ? m[1] : null;
}

export function isTableExplicitHeaderComment(line: string): boolean {
    return line.trim() === '<!-- bn:table header="true" -->';
}

export function isPageTemplateMarkerLine(line: string): boolean {
    const trimmed = line.trim();
    return trimmed === "bn:pagetemplate" || trimmed.startsWith("bn:pagetemplate-type:");
}

function buildVoiceSchemaBody(title: string, ref: string, commentLines: string[]): SchemaBody {
    let untitled = false;
    let hasTitle = false;
    let hasAudio = false;
    const body: string[] = [];
    for (const raw of commentLines) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        if (trimmed === "untitled: true") {
            untitled = true;
            continue;
        }
        if (trimmed.startsWith("recordingTitle:")) hasTitle = true;
        if (trimmed.startsWith("audio:")) hasAudio = true;
        body.push(raw.replace(/^[ \t]+/, ""));
    }
    const lines: string[] = [];
    if (!untitled && !hasTitle && title) {
        lines.push(`recordingTitle: ${encodeValue(title)}`);
    }
    lines.push(...body);
    if (!hasAudio) {
        lines.push(`audio: ${encodeValue(ref)}`);
    }
    return new SchemaBody(lines.join("\n"));
}

/**
 * Scans a Markdown document line-by-line (skipping fenced code blocks) and returns
 * all portable Bloomnote blocks with their exact 0-based inclusive line ranges.
 */
export function scanPortableBlocks(
    docText: string,
    opts: { includeStandaloneFileLinks?: boolean } = {}
): PortableBlockMatch[] {
    const lines = docText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const results: PortableBlockMatch[] = [];

    let inFence = false;
    let fenceChar = "";
    let fenceLen = 0;

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        // Track fenced code blocks so we never match inside code/bn: fences
        const fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
        if (fenceMatch) {
            const ch = fenceMatch[1][0];
            const len = fenceMatch[1].length;
            const info = fenceMatch[2];
            if (!inFence) {
                if (ch === "~" || !info.includes("`")) {
                    inFence = true;
                    fenceChar = ch;
                    fenceLen = len;
                }
                i++;
                continue;
            } else if (ch === fenceChar && len >= fenceLen && info.trim() === "") {
                inFence = false;
                fenceChar = "";
                fenceLen = 0;
                i++;
                continue;
            }
        }
        if (inFence) {
            i++;
            continue;
        }

        // 1. Page template bare marker lines (`bn:pagetemplate` / `bn:pagetemplate-type: ...`)
        if (isPageTemplateMarkerLine(line)) {
            let end = i;
            while (end + 1 < lines.length && isPageTemplateMarkerLine(lines[end + 1])) {
                end++;
            }
            results.push({ kind: "pagetemplate", startLine: i, endLine: end });
            i = end + 1;
            continue;
        }

        // 2. Placeholder line `[bn:<kind>-placeholder]`
        const placeholderKind = parsePlaceholderLine(line);
        if (placeholderKind) {
            results.push({ kind: "placeholder", startLine: i, endLine: i, placeholderKind });
            i++;
            continue;
        }

        // 3. `<!-- bn:collage ... -->` / `<!-- bn:slide ... -->` wrapper blocks
        const groupOpen = parseImageGroupOpen(line);
        if (groupOpen) {
            const openIndent = countIndentLevel(line);
            const images: Array<{ alt: string; ref: string; line: number }> = [];
            let closedAt = -1;
            let cursor = i + 1;
            while (cursor < lines.length) {
                const candidate = lines[cursor];
                if (countIndentLevel(candidate) === openIndent && isImageGroupClose(candidate, groupOpen.kind)) {
                    closedAt = cursor;
                    break;
                }
                if (candidate.trim() === "") {
                    cursor++;
                    continue;
                }
                const img = parseStandaloneImageLine(candidate);
                if (img) {
                    images.push({ alt: img.alt, ref: img.ref, line: cursor });
                    cursor++;
                    continue;
                }
                break;
            }
            if (closedAt >= 0 && images.length > 0) {
                const imageGroup: ImageGroupMatch = {
                    kind: groupOpen.kind,
                    size: groupOpen.size,
                    startLine: i,
                    endLine: closedAt,
                    images,
                };
                results.push({
                    kind: groupOpen.kind,
                    startLine: i,
                    endLine: closedAt,
                    imageSize: groupOpen.size,
                    imageGroup,
                });
                i = closedAt + 1;
                continue;
            }
        }

        // 4. Standalone image line followed by `<!-- bn:image/sketch/capit ... -->` OR legacy `![bn:collage]`/`![bn:slide]`
        const imgLine = parseStandaloneImageLine(line);
        if (imgLine) {
            if (i + 1 < lines.length && countIndentLevel(lines[i + 1]) === imgLine.indent) {
                const nextLine = lines[i + 1];
                const singleImg = parseSingleImageComment(nextLine);
                if (singleImg) {
                    results.push({
                        kind: "single-image",
                        startLine: i,
                        endLine: i + 1,
                        imageSize: singleImg.size,
                        fields: SchemaBody.fromEntries({
                            displayMode: "single",
                            imageSize: singleImg.size ? JSON.stringify({ [singleImg.size]: {} }) : null,
                            attachments: JSON.stringify([{ image: imgLine.ref }]),
                        }),
                    });
                    i += 2;
                    continue;
                }
                const sketchDrawing = parseSketchComment(nextLine);
                if (sketchDrawing) {
                    results.push({
                        kind: "sketch",
                        tag: "sketch",
                        startLine: i,
                        endLine: i + 1,
                        fields: SchemaBody.fromEntries({
                            drawing: sketchDrawing,
                            preview: imgLine.ref,
                        }),
                    });
                    i += 2;
                    continue;
                }
                const capitJson = parseCapitComment(nextLine);
                if (capitJson) {
                    // Inject imageRef from the markdown image if not already present inside JSON
                    let mergedJson = capitJson;
                    try {
                        const parsed = JSON.parse(capitJson) as Record<string, unknown>;
                        if (!parsed.imageRef && imgLine.ref) {
                            parsed.imageRef = imgLine.ref;
                            mergedJson = JSON.stringify(parsed);
                        }
                    } catch {
                        // keep raw
                    }
                    results.push({
                        kind: "capit",
                        tag: "capit",
                        startLine: i,
                        endLine: i + 1,
                        fields: new SchemaBody(`capit: ${mergedJson}`),
                    });
                    i += 2;
                    continue;
                }
            }

            // Legacy consecutive `![bn:collage](ref)` or `![bn:slide](ref)` lines
            if (imgLine.alt === "bn:collage" || imgLine.alt === "bn:slide") {
                const mode = imgLine.alt === "bn:slide" ? "slide" : "collage";
                const images: Array<{ alt: string; ref: string; line: number }> = [
                    { alt: imgLine.alt, ref: imgLine.ref, line: i },
                ];
                let end = i;
                while (end + 1 < lines.length) {
                    const nxt = parseStandaloneImageLine(lines[end + 1]);
                    if (nxt && nxt.alt === imgLine.alt) {
                        images.push({ alt: nxt.alt, ref: nxt.ref, line: end + 1 });
                        end++;
                    } else {
                        break;
                    }
                }
                if (images.length >= 1) {
                    results.push({
                        kind: mode,
                        startLine: i,
                        endLine: end,
                        imageSize: null,
                        imageGroup: { kind: mode, size: null, startLine: i, endLine: end, images },
                    });
                    i = end + 1;
                    continue;
                }
            }
        }

        // 5. Standalone link line: `bloomnote://page/`, `<!-- bn:link -->`, `<!-- bn:voice -->`, or local file/PDF sidecar
        const linkLine = parseStandaloneLinkLine(line);
        if (linkLine) {
            const pageId = nestedPageIdFromLink(linkLine.ref);
            if (pageId) {
                results.push({
                    kind: "nestedpage",
                    tag: "nestedpage",
                    startLine: i,
                    endLine: i,
                    fields: SchemaBody.fromEntries({ pageId, title: linkLine.title || "Untitled" }),
                });
                i++;
                continue;
            }

            // Check following `<!-- bn:voice -->` or multiline `<!-- bn:voice\n...\n-->`
            if (i + 1 < lines.length && countIndentLevel(lines[i + 1]) === linkLine.indent) {
                const nextTrimmed = lines[i + 1].trim();
                if (nextTrimmed === "<!-- bn:voice -->") {
                    results.push({
                        kind: "voice",
                        tag: "voice",
                        startLine: i,
                        endLine: i + 1,
                        fields: buildVoiceSchemaBody(linkLine.title, linkLine.ref, []),
                    });
                    i += 2;
                    continue;
                }
                if (nextTrimmed === "<!-- bn:voice") {
                    let closeIdx = -1;
                    for (let c = i + 2; c < lines.length; c++) {
                        if (lines[c].trim() === "-->") {
                            closeIdx = c;
                            break;
                        }
                    }
                    if (closeIdx >= 0) {
                        const commentLines = lines.slice(i + 2, closeIdx);
                        if (!commentLines.some((l) => l.includes("<!--") || l.includes("-->"))) {
                            results.push({
                                kind: "voice",
                                tag: "voice",
                                startLine: i,
                                endLine: closeIdx,
                                fields: buildVoiceSchemaBody(linkLine.title, linkLine.ref, commentLines),
                            });
                            i = closeIdx + 1;
                            continue;
                        }
                    }
                }

                // Check following `<!-- bn:link ... -->`
                const linkMeta = parseLinkComment(lines[i + 1]);
                if (linkMeta) {
                    const entries: Record<string, string | null> = {
                        url: linkLine.ref,
                        title: linkMeta.untitled === "true" ? null : linkLine.title || null,
                        displayMode: linkMeta.displayMode ? JSON.stringify({ [linkMeta.displayMode]: {} }) : null,
                        success: linkMeta.success ?? null,
                        icon: linkMeta.icon ?? null,
                        image: linkMeta.image ?? null,
                    };
                    results.push({
                        kind: "link",
                        tag: "link",
                        startLine: i,
                        endLine: i + 1,
                        fields: SchemaBody.fromEntries(entries),
                    });
                    i += 2;
                    continue;
                }
            }

            // Standalone relative local sidecar link `[Report](./report.pdf)` or `[Archive](./archive.zip)`
            if (opts.includeStandaloneFileLinks && linkLine.ref.startsWith("./")) {
                const ext = linkLine.ref.split(".").pop()?.toLowerCase() ?? "";
                if (ext && ext !== "md" && ext !== "markdown") {
                    if (ext === "pdf") {
                        results.push({
                            kind: "pdf",
                            tag: "pdf",
                            startLine: i,
                            endLine: i,
                            fields: SchemaBody.fromEntries({
                                title: linkLine.title || linkLine.ref.slice(2),
                                document: linkLine.ref,
                            }),
                        });
                        i++;
                        continue;
                    }
                    // Audio/video/image standalone links aren't file cards unless not an image
                    results.push({
                        kind: "file",
                        tag: "file",
                        startLine: i,
                        endLine: i,
                        fields: SchemaBody.fromEntries({
                            name: linkLine.title || linkLine.ref.slice(2),
                            data: linkLine.ref,
                        }),
                    });
                    i++;
                    continue;
                }
            }
        }

        i++;
    }

    return results;
}
