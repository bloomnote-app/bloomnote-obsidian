import { fileCard, placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:pdf` matching `MarkdownToHTML.swift` lines 2949-2968.
 */
export const pdf: BlockRenderer = (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "pdf");
        return;
    }

    const ref = fields.str("document");
    const title = fields.nonEmptyStr("title") ?? (ref ? ref.replace(/^\.\//, "") : null);
    if (!ref && !title) {
        placeholderCard(el, "pdf");
        return;
    }

    const found = assets.file(ref);
    fileCard(el, {
        name: title ?? "Scanned Doc",
        kind: "PDF",
        byteCount: assets.byteCount(ref),
        thumbnailSrc: assets.url(fields.str("thumbnail")),
        createdDate: fields.date("createdDate"),
        fallbackSymbol: "doc.fill",
        missing: Boolean(ref && !found),
        onClick: found ? () => assets.open(ref) : undefined,
    });
};
