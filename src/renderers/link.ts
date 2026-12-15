import { safeHttpUrl } from "../assets";
import { placeholderCard } from "../dom";
import { sfIcon } from "../icons";
import { BlockRenderer } from "./types";

function parseDisplayMode(raw: string | null): "auto" | "small" | "large" {
    if (!raw) return "auto";
    const trimmed = raw.trim();
    if (trimmed === "small" || trimmed === "large" || trimmed === "auto") return trimmed;
    try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        if (obj && typeof obj === "object") {
            if ("small" in obj) return "small";
            if ("large" in obj) return "large";
            if ("auto" in obj) return "auto";
        }
    } catch {
        if (trimmed.includes("small")) return "small";
        if (trimmed.includes("large")) return "large";
    }
    return "auto";
}

/**
 * Renders `bn:link` matching `MarkdownToHTML.swift` lines 2912-2946:
 * `small` = compact horizontal card; `auto`/`large` = 16:9 hero card.
 */
export const link: BlockRenderer = (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "link");
        return;
    }

    const rawUrl = fields.str("url")?.trim() ?? "";
    const safeUrl = safeHttpUrl(rawUrl, false);
    let host = rawUrl;
    if (safeUrl) {
        try {
            host = new URL(safeUrl).host;
        } catch {
            host = rawUrl;
        }
    }

    const title = fields.nonEmptyStr("title");
    if (!rawUrl && !title) {
        placeholderCard(el, "link");
        return;
    }

    const mode = parseDisplayMode(fields.str("displayMode"));
    const isLarge = mode !== "small";
    const imageUrl = assets.url(fields.str("image")) ?? safeHttpUrl(fields.str("image"), true);
    const iconUrl = assets.url(fields.str("icon")) ?? safeHttpUrl(fields.str("icon"), true);

    const card: HTMLElement = safeUrl
        ? el.createEl("a", {
              cls: isLarge ? "block link large" : "block link",
              attr: { href: safeUrl, target: "_blank", rel: "noopener" },
          })
        : el.createDiv({ cls: isLarge ? "block link large" : "block link" });

    const appendFallback = (parent: HTMLElement, sf: string, cls: string, emoji: string) => {
        const span = parent.createSpan({ cls });
        span.setAttr("aria-hidden", "true");
        sfIcon(span, sf, emoji);
        return span;
    };

    const appendTextCol = (row: HTMLElement) => {
        const text = row.createDiv({ cls: "link-text" });
        if (title) {
            text.createDiv({ cls: "link-title", text: title });
        }
        text.createDiv({ cls: "link-host", text: host });
    };

    if (isLarge) {
        const imgWrap = card.createDiv({ cls: "link-image" });
        if (imageUrl) {
            const hero = imgWrap.createEl("img", { cls: "link-hero", attr: { src: imageUrl, alt: "" } });
            hero.addEventListener("error", () => {
                hero.remove();
                appendFallback(imgWrap, "link", "link-image-fallback", "🔗");
            });
            if (iconUrl) {
                const ic = imgWrap.createEl("img", { cls: "link-icon", attr: { src: iconUrl, alt: "" } });
                ic.addEventListener("error", () => ic.remove());
            }
        } else {
            appendFallback(imgWrap, "link", "link-image-fallback", "🔗");
        }

        const row = card.createDiv({ cls: "link-row" });
        appendTextCol(row);
        if (!imageUrl) {
            appendFallback(row, "arrow.up.forward.app.fill", "link-accessory", "↗");
        }
        return;
    }

    const row = card.createDiv({ cls: "link-row" });
    appendTextCol(row);
    if (imageUrl) {
        const thumb = row.createEl("img", { cls: "link-thumb", attr: { src: imageUrl, alt: "" } });
        thumb.addEventListener("error", () => {
            thumb.remove();
            appendFallback(row, "arrow.up.forward.app.fill", "link-accessory", "↗");
        });
    } else if (iconUrl) {
        const ic = row.createEl("img", { cls: "link-icon", attr: { src: iconUrl, alt: "" } });
        ic.addEventListener("error", () => {
            ic.remove();
            appendFallback(row, "arrow.up.forward.app.fill", "link-accessory", "↗");
        });
    } else {
        appendFallback(row, "arrow.up.forward.app.fill", "link-accessory", "↗");
    }
};
