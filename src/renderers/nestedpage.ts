import { TFile } from "obsidian";
import { blockEl, placeholderCard } from "../dom";
import { sfIcon } from "../icons";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:nestedpage` matching `MarkdownToHTML.swift` lines 3537-3563.
 * Clicking opens the linked note when a matching note exists in the vault (by `pageId` frontmatter or title).
 */
export const nestedpage: BlockRenderer = (el, fields, { app, sourcePath }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "nestedpage");
        return;
    }

    const pageId = fields.nonEmptyStr("pageId");
    const title = fields.nonEmptyStr("title");
    const subtitle = fields.nonEmptyStr("subtitle");
    if (!pageId && !title) {
        placeholderCard(el, "nestedpage");
        return;
    }

    const displayTitle = title ?? "Untitled";
    const card = blockEl(el, "nested");

    const icon = card.createSpan({ cls: "nested-icon" });
    sfIcon(icon, "append.page", "📄");

    const labels = card.createDiv({ cls: "nested-labels" });
    labels.createDiv({ cls: "nested-title", text: displayTitle });
    if (subtitle) {
        labels.createDiv({ cls: "nested-sub", text: subtitle });
    }

    // Try finding target note: first by matching frontmatter pageId, then by title linkpath
    let target: TFile | null = null;
    if (pageId) {
        for (const f of app.vault.getMarkdownFiles()) {
            const fm = app.metadataCache.getFileCache(f)?.frontmatter;
            if (fm && (fm.pageId === pageId || fm["bloomnote-page-id"] === pageId)) {
                target = f;
                break;
            }
        }
    }
    if (!target && title) {
        target = app.metadataCache.getFirstLinkpathDest(title, sourcePath);
    }

    const chevron = card.createSpan({ cls: target ? "nested-chevron" : "nested-chevron is-unlinked" });
    chevron.setAttr("aria-hidden", "true");
    sfIcon(chevron, "chevron.forward.circle.fill", "›");

    if (target) {
        const dest = target;
        card.addClass("bn-clickable");
        card.setAttr("role", "button");
        card.setAttr("tabindex", "0");
        const open = (): void => {
            void app.workspace.openLinkText(dest.path, sourcePath, false);
        };
        card.addEventListener("click", open);
        card.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                open();
            }
        });
    }
};
