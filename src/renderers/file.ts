import { fileCard, placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:file` matching `MarkdownToHTML.swift` lines 3353-3365.
 */
export const file: BlockRenderer = (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "file");
        return;
    }

    const ref = fields.str("data");
    const name = fields.nonEmptyStr("name") ?? (ref ? ref.replace(/^\.\//, "") : null);
    if (!name && !ref) {
        placeholderCard(el, "file");
        return;
    }

    const displayName = name ?? "File";
    const dot = displayName.lastIndexOf(".");
    const kind = dot > 0 && dot < displayName.length - 1 ? displayName.slice(dot + 1).toUpperCase() : null;
    const found = assets.file(ref);
    const thumbnailSrc = assets.url(fields.str("thumbnail"));

    fileCard(el, {
        name: displayName,
        kind,
        byteCount: assets.byteCount(ref),
        thumbnailSrc,
        createdDate: fields.date("createdDate"),
        fallbackSymbol: "photo.fill",
        missing: Boolean(ref && !found),
        onClick: found ? () => assets.open(ref) : undefined,
    });
};
