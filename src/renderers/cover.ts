import { placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:cover` matching `MarkdownToHTML.swift` lines 2712-2727.
 * Supports `header`, `background`, and `hidden` display modes.
 */
export const cover: BlockRenderer = (el, fields, { assets }) => {
    const mode = fields.str("displayMode") ?? "header";
    if (mode === "hidden") {
        el.addClass("bn-hidden");
        return;
    }

    const src = assets.url(fields.str("image"));
    const title = fields.nonEmptyStr("title");
    if (!src) {
        if (title) {
            const box = el.createDiv({ cls: "cover" });
            box.createDiv({ cls: "block", text: title });
        } else {
            placeholderCard(el, "image", "Cover image not found");
        }
        return;
    }

    const box = el.createDiv({ cls: mode === "background" ? "cover cover-background" : "cover" });
    box.createEl("img", { attr: { src, alt: title ?? "" } });
    if (title) {
        const tone = fields.str("titleColor") === "black" ? "black" : "white";
        box.createDiv({ cls: `cover-title ${tone}`, text: title });
    }
};
