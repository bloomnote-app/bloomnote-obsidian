import { finishRenderMath, loadMathJax, renderMath } from "obsidian";
import { blockEl, placeholderCard } from "../dom";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:latex` using Obsidian's built-in MathJax renderer, styled with
 * Bloomnote's `.block.latex` geometry (`MarkdownToHTML.swift` lines 2901-2909).
 */
export const latex: BlockRenderer = async (el, fields) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "latex");
        return;
    }
    const text = fields.nonEmptyStr("text");
    if (!text) {
        placeholderCard(el, "latex");
        return;
    }

    const card = blockEl(el, "latex");
    try {
        await loadMathJax();
        const mathEl = renderMath(text, true);
        card.appendChild(mathEl);
        await finishRenderMath();
    } catch {
        card.createEl("code", { text });
    }
};
