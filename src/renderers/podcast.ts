import { renderMediaCard } from "./media";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:podcast` using the dedicated podcast card layout matching `MarkdownToHTML.swift`.
 */
export const podcast: BlockRenderer = (el, fields, ctx) => {
    renderMediaCard(el, fields, ctx, true);
};
