import { safeHttpUrl } from "../assets";
import { catalogMediaLine, mediaFallbackSymbol, MediaTypeRaw, normalizeMediaType } from "../catalog";
import { formattedDuration, hourAndMinute } from "../dates";
import { mediaArt, placeholderCard } from "../dom";
import { SchemaBody } from "../fence";
import { BlockRenderer, RenderContext } from "./types";

/**
 * Shared renderer for `bn:media` and `bn:podcast` matching `MarkdownToHTML.swift` lines 3292-3327.
 */
export function renderMediaCard(
    el: HTMLElement,
    fields: SchemaBody,
    { assets }: RenderContext,
    forcePodcast: boolean
): void {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, forcePodcast ? "podcast" : "media");
        return;
    }

    const rawType = fields.plainOrQuotedStr("mediaType");
    const type: MediaTypeRaw = forcePodcast ? "podcast" : normalizeMediaType(rawType, "");

    const title = fields.nonEmptyStr("title");
    const mediaId = fields.nonEmptyStr("mediaId");
    const rawViewUrl = fields.nonEmptyStr("viewURL");
    const safeViewUrl = safeHttpUrl(rawViewUrl, true);

    if (!title && !mediaId && !rawViewUrl) {
        placeholderCard(el, forcePodcast ? "podcast" : "media");
        return;
    }

    const artUrl = assets.url(fields.str("artwork")) ?? safeHttpUrl(fields.str("artworkUrl"), true);
    const storedSource = fields.has("sourceName") ? fields.plainOrQuotedStr("sourceName") : null;
    const badge = catalogMediaLine(type, storedSource, safeViewUrl);

    let subtitle = fields.nonEmptyStr("subtitle") ?? "";
    const trackCount = fields.int("trackCount");
    if (type === "album" && trackCount !== null && trackCount > 0) {
        subtitle = `${trackCount} Songs`;
    } else if (type === "tvSeason" && trackCount !== null && trackCount > 0) {
        subtitle = `${trackCount} Episodes`;
    }

    const artist = fields.nonEmptyStr("artist");
    const duration = fields.num("duration");
    const credits: string[] = [];
    if (artist) credits.push(artist);
    if (type !== "podcast" && duration !== null && Number.isFinite(duration) && duration >= 0) {
        credits.push(type === "movie" ? hourAndMinute(duration) : formattedDuration(duration));
    }

    const card: HTMLElement = safeViewUrl
        ? el.createEl("a", {
              cls: "block media-card",
              attr: { href: safeViewUrl, target: "_blank", rel: "noopener" },
          })
        : el.createDiv({ cls: "block media-card" });

    const fb = mediaFallbackSymbol(type);
    mediaArt(card, artUrl, fb.symbol, fb.emoji);

    const text = card.createDiv({ cls: "media-text" });
    text.createDiv({ cls: "media-title", text: title ?? "Untitled" });

    if (subtitle) {
        text.createDiv({ cls: "media-sub", text: subtitle });
    }
    if (credits.length > 0) {
        const footer = text.createDiv({ cls: "media-footer" });
        for (const c of credits) footer.createSpan({ text: c });
    }
    if (badge) {
        text.createSpan({ cls: "media-badge", text: badge });
    }
}

export const media: BlockRenderer = (el, fields, ctx) => {
    renderMediaCard(el, fields, ctx, false);
};
