import { blockEl, openImageLightbox, placeholderCard } from "../dom";
import { sfIcon } from "../icons";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:sketch` matching `MarkdownToHTML.swift` lines 3134-3160.
 * Displays the exported PNG preview (`preview` sidecar) when available (portable export),
 * or a styled placeholder when only the binary PencilKit `.drawing` sidecar is present.
 */
export const sketch: BlockRenderer = (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "sketch");
        return;
    }

    const previewUrl = assets.url(fields.str("preview"));
    const card = blockEl(el, "sketch");

    if (previewUrl) {
        const img = card.createEl("img", { cls: "sketch-img", attr: { src: previewUrl, alt: "Sketch" } });
        img.style.cursor = "zoom-in";
        img.addEventListener("click", () => openImageLightbox(previewUrl, "Sketch"));
        img.addEventListener("error", () => {
            img.remove();
            renderSketchFallback(card);
        });
        return;
    }

    renderSketchFallback(card);
};

function renderSketchFallback(card: HTMLElement): void {
    const wrap = card.createSpan({ cls: "sketch-placeholder" });
    const icon = wrap.createSpan({ cls: "bn-tint" });
    sfIcon(icon, "pencil.tip", "✏️");
    wrap.createSpan({ text: "Sketch — open in Bloomnote" });
}
