import { placeholderCard } from "../dom";
import { isEmojiLike, sfIcon } from "../icons";
import { BlockRenderer } from "./types";

const TEXT_SYMBOLS = new Set(["⊹", "▣", "◈", "", "✦", "✧", "•", "·", "★", "☆", "◆", "◇", "❖", "✿", "❀"]);

/**
 * Renders `bn:divider` matching `MarkdownToHTML.swift` lines 2792-2819.
 * Supports `regular`, `dash`, `thin`, `thick`, and `emoji` (single-line repeating strip).
 */
export const divider: BlockRenderer = (el, fields) => {
    if (fields.isPlaceholderOnly || fields.bool("placeholder") === true) {
        placeholderCard(el, "divider");
        return;
    }

    const style = fields.str("style") ?? "regular";
    if (style === "emoji") {
        const raw = fields.nonEmptyStr("emoji") ?? "✦";
        const row = el.createDiv({ cls: "divider-emoji" });
        row.setAttr("role", "separator");
        const isGlyph = isEmojiLike(raw) || TEXT_SYMBOLS.has(raw) || raw.length <= 2;
        for (let i = 0; i < 32; i++) {
            const cell = row.createSpan();
            if (isGlyph) {
                cell.setText(raw);
            } else {
                const iconHost = cell.createSpan();
                sfIcon(iconHost, raw, "✦");
            }
        }
        return;
    }

    const hr = el.createEl("hr");
    if (style === "dash" || style === "thin" || style === "thick") {
        hr.addClass(style);
    }
};
