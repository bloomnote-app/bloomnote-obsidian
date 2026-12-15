import { Component, MarkdownRenderer } from "obsidian";
import { openImageLightbox, placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

interface CapitPayload {
    id?: string;
    imageRef?: string;
    note?: string;
    legacyNote?: string;
    name?: string;
    displaySize?: Record<string, unknown> | string;
    placeName?: string;
    stampShowsLocationLabel?: boolean;
}

function capitSidePx(displaySize?: Record<string, unknown> | string): number {
    let key: string | null = null;
    if (typeof displaySize === "string") {
        key = displaySize;
    } else if (displaySize && typeof displaySize === "object") {
        if ("small" in displaySize) key = "small";
        else if ("medium" in displaySize) key = "medium";
        else if ("large" in displaySize) key = "large";
    }
    // Matches NoteBlockStyle.CapIt.side(ratio:): maximumSide(150) * (0.6 | 0.8 | 1.0)
    if (key === "small") return 90;
    if (key === "large") return 150;
    return 120;
}

/**
 * Renders `bn:capit` matching `MarkdownToHTML.swift` lines 3368-3383:
 * sized sticker frame with drop-shadow + rich inline Markdown note beside it.
 */
export const capit: BlockRenderer = async (el, fields, { app, sourcePath, assets, component }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "capit");
        return;
    }

    const payload = fields.json<CapitPayload>("capit");
    if (!payload) {
        placeholderCard(el, "capit");
        return;
    }

    const url = assets.url(payload.imageRef);
    const noteText = (payload.note ?? "").trim();

    if (!url && !noteText) {
        placeholderCard(el, "capit", payload.imageRef ? "CapIt sticker not found" : undefined);
        return;
    }

    const row = el.createDiv({ cls: noteText ? "capit" : "capit image-only" });

    if (url) {
        const side = capitSidePx(payload.displaySize);
        const frame = row.createSpan({ cls: "capit-frame" });
        frame.style.width = `${side}px`;
        frame.style.height = `${side}px`;
        const img = frame.createEl("img", { attr: { src: url, alt: payload.name ?? "" } });
        img.style.cursor = "zoom-in";
        img.addEventListener("click", () => openImageLightbox(url, noteText || payload.name));
    }

    if (noteText) {
        const noteEl = row.createDiv({ cls: "capit-note" });
        const owner = component ?? new Component();
        try {
            await MarkdownRenderer.render(app, noteText, noteEl, sourcePath, owner);
        } catch {
            noteEl.setText(noteText);
        }
    }
};
