import { safeHttpUrl } from "../assets";
import { catalogMusicLine } from "../catalog";
import { formattedDuration } from "../dates";
import { mediaArt, placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

interface SongJSON {
    id?: string;
    type?: string;
    attributes?: {
        name?: string;
        artistName?: string;
        albumName?: string;
        durationInMillis?: number;
        url?: string;
        artwork?: {
            url?: string;
            bgColor?: string;
            textColor1?: string;
            textColor2?: string;
        };
    };
    _bloomnoteSong?: {
        metadata?: {
            title?: string;
            artistName?: string;
            albumTitle?: string;
            duration?: number;
            url?: string;
            sourceName?: string;
            isManual?: boolean;
        };
    };
}

function hex6(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const clean = raw.trim().replace(/^#/, "");
    return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean}` : null;
}

function resolveAppleArtworkTemplate(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const expanded = raw.replace(/\{w\}/g, "260").replace(/\{h\}/g, "260").replace(/\{f\}/g, "jpg");
    return safeHttpUrl(expanded, true);
}

/**
 * Renders `bn:music` matching `MarkdownToHTML.swift` lines 3246-3290.
 * Supports all 3 Bloomnote export formats:
 *   1. Manual music flat fields (`title`, `artist`, `album`, `duration`, `url`, `sourceName`, `notes`)
 *   2. Apple Music catalog flat fields (`title`, `artist`, `album`, `songId`, `catalogId`, `artworkUrl`, `artworkBgColor`, ...)
 *   3. Full Apple Music resource JSON (`song`)
 */
export const music: BlockRenderer = (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "music");
        return;
    }

    const song = fields.json<SongJSON>("song");
    const attrs = song?.attributes;
    const digest = song?._bloomnoteSong?.metadata;

    const titleOverride = fields.nonEmptyStr("titleOverride");
    const title =
        titleOverride ??
        fields.nonEmptyStr("title") ??
        digest?.title ??
        attrs?.name ??
        null;
    const artist = fields.nonEmptyStr("artist") ?? digest?.artistName ?? attrs?.artistName ?? null;
    const album = fields.nonEmptyStr("album") ?? digest?.albumTitle ?? attrs?.albumName ?? null;

    const duration =
        fields.num("duration") ??
        digest?.duration ??
        (typeof attrs?.durationInMillis === "number" ? attrs.durationInMillis / 1000 : null);

    const songId = fields.nonEmptyStr("catalogId") ?? fields.nonEmptyStr("songId") ?? song?.id ?? null;
    const rawUrl =
        fields.nonEmptyStr("url") ??
        digest?.url ??
        attrs?.url ??
        (songId ? `https://music.apple.com/song/${encodeURIComponent(songId)}` : null);
    const safeUrl = safeHttpUrl(rawUrl, true);

    const isManual =
        digest?.isManual === true ||
        (!song && !fields.has("songId") && !fields.has("catalogId") && !fields.has("artworkUrl"));

    const storedSource = fields.has("sourceName")
        ? fields.plainOrQuotedStr("sourceName")
        : digest?.sourceName ?? null;
    const badge = catalogMusicLine(storedSource, safeUrl, isManual);
    const notes = fields.nonEmptyStr("notes");

    const artUrl =
        assets.url(fields.str("artwork")) ??
        resolveAppleArtworkTemplate(fields.str("artworkUrl") ?? attrs?.artwork?.url);

    if (!title && !artist && !album && !safeUrl && !artUrl) {
        placeholderCard(el, "music");
        return;
    }

    const bg = hex6(fields.str("artworkBgColor") ?? attrs?.artwork?.bgColor);
    const primary = hex6(fields.str("artworkPrimaryColor") ?? attrs?.artwork?.textColor1);
    const secondary = hex6(fields.str("artworkSecondaryColor") ?? attrs?.artwork?.textColor2);

    const card: HTMLElement = safeUrl
        ? el.createEl("a", {
              cls: "block media-card",
              attr: { href: safeUrl, target: "_blank", rel: "noopener" },
          })
        : el.createDiv({ cls: "block media-card" });

    card.style.setProperty(
        "--bn-music-shadow",
        "color-mix(in srgb, var(--music-secondary, var(--secondary)) var(--bn-music-shadow-opacity), transparent)"
    );
    if (bg) {
        card.style.setProperty("--media-background", bg);
        card.style.background = bg;
    }
    if (secondary) {
        card.style.setProperty("--music-secondary", secondary);
    }

    mediaArt(card, artUrl, "music.note", "🎵");

    const text = card.createDiv({ cls: "media-text" });
    const titleEl = text.createDiv({ cls: "media-title", text: title ?? "Music" });
    if (primary) titleEl.style.color = primary;

    if (album) {
        const subEl = text.createDiv({ cls: "media-sub", text: album });
        if (secondary) subEl.style.color = secondary;
    }

    const credits: string[] = [];
    if (artist) credits.push(artist);
    if (duration !== null && Number.isFinite(duration) && duration >= 0) {
        credits.push(formattedDuration(duration));
    }
    if (credits.length > 0) {
        const footer = text.createDiv({ cls: "media-footer" });
        if (secondary) footer.style.color = secondary;
        for (const c of credits) footer.createSpan({ text: c });
    }

    if (badge) {
        text.createSpan({ cls: "media-badge", text: badge });
    }
    if (notes) {
        const n = text.createDiv({ cls: "media-notes", text: notes });
        if (secondary) n.style.color = secondary;
    }
};
