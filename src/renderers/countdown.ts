import { daysBetweenLocal, mediumDate } from "../dates";
import { blockEl, placeholderCard, ringSVG } from "../dom";
import { BlockRenderer } from "./types";

const VALID_COLORS = new Set([
    "seaSand", "mintBreeze", "sunBurst", "mysticMauve", "blushPetal", "lemonZest", "pinkie",
    "tint0", "tint1", "tint2", "tint3", "tint4", "tint5", "tint6", "tint7",
    "tint8", "tint9", "tint10", "tint11", "tint12", "tint13", "tint14", "tint15",
]);

function safeRingColor(raw: string | null, fallback: string): string {
    return raw && VALID_COLORS.has(raw) ? raw : fallback;
}

/** Matches `NoteBlockStyle.Countdown.ringFraction(remaining:total:)`. */
function ringFraction(remaining: number, total: number): number {
    if (remaining < 0 || total < 0) return 1;
    return total === 0 ? 0.01 : Math.min(1, remaining / total + 0.001);
}

/**
 * Renders `bn:countdown` matching `MarkdownToHTML.swift` lines 2822-2852:
 * left copy (ring + title) & date below, trailing days counter;
 * background image uses a 55% black veil with white text.
 */
export const countdown: BlockRenderer = (el, fields, { assets }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "countdown");
        return;
    }

    const title = fields.nonEmptyStr("text") ?? "Title";
    const ringColor = safeRingColor(fields.str("ringColor"), "blushPetal");
    const rawTitleColor = fields.str("titleColor");
    const titleColor = rawTitleColor && VALID_COLORS.has(rawTitleColor) ? rawTitleColor : "";
    const due = fields.date("dueDate");
    const bgURL = assets.url(fields.str("backgroundImage"));

    const card = blockEl(el, "countdown");
    if (bgURL) {
        card.addClass("has-background");
        card.createEl("img", { cls: "cd-bg", attr: { src: bgURL, alt: "" } });
        card.createSpan({ cls: "cd-veil" });
    }

    const left = card.createDiv({ cls: "cd-left" });
    const copy = left.createDiv({ cls: "cd-copy" });

    let dateText = "Set due date";
    const daysEl = document.createElement("div");
    daysEl.className = `cd-days ring-text-${ringColor}`;

    if (due) {
        dateText = mediumDate(due);
        const today = new Date();
        const remaining = daysBetweenLocal(today, due);
        const start = fields.date("startDate") ?? today;
        const total = daysBetweenLocal(start, due);

        if (remaining > 0) {
            copy.appendChild(ringSVG(ringFraction(remaining, total), `ring-${ringColor}`));
        }

        if (remaining === 0) {
            daysEl.createEl("b", { text: "Today’s the day!" });
        } else {
            const absDays = Math.abs(remaining);
            daysEl.createSpan({ cls: "cd-days-label", text: remaining > 0 ? "In" : "Already" });
            const val = daysEl.createSpan({ cls: "cd-days-value" });
            val.createEl("b", { text: String(absDays) });
            val.createSpan({ cls: "cd-days-label", text: absDays === 1 ? "day" : "days" });
        }
    }

    const titleCls = titleColor ? `cd-title ring-text-${titleColor}` : "cd-title";
    copy.createDiv({ cls: titleCls, text: title });

    const dateCls = titleColor ? `cd-date ring-date-${titleColor}` : "cd-date";
    left.createDiv({ cls: dateCls, text: dateText });

    card.appendChild(daysEl);
};
