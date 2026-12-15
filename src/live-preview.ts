import { EditorState, Range, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { App, Component, editorInfoField, editorLivePreviewField } from "obsidian";
import { AssetResolver } from "./assets";
import {
    countIndentLevel,
    parseTaskComment,
    PortableBlockMatch,
    scanPortableBlocks,
    TaskCommentMeta,
} from "./portable";
import { renderPortableMatch } from "./postprocessor";
import { appendTaskMetadata } from "./renderers/task";
import { BloomnoteSettings } from "./settings";

class PortableBlockWidget extends WidgetType {
    private component: Component | null = null;
    private rootEl: HTMLElement | null = null;

    constructor(
        private readonly app: App,
        private readonly sourcePath: string,
        private readonly match: PortableBlockMatch,
        private readonly settings: BloomnoteSettings,
        private readonly key: string
    ) {
        super();
    }

    eq(other: PortableBlockWidget): boolean {
        return this.key === other.key;
    }

    toDOM(): HTMLElement {
        const container = document.createElement("div");
        container.className = "bn-container bn-lp-widget";
        this.rootEl = container;
        this.component = new Component();
        this.component.load();

        const assets = new AssetResolver(this.app, this.sourcePath);
        void renderPortableMatch(container, this.match, {
            app: this.app,
            sourcePath: this.sourcePath,
            assets,
            settings: this.settings,
            component: this.component,
        });
        return container;
    }

    destroy(dom: HTMLElement): void {
        dom.querySelectorAll<HTMLMediaElement>("audio, video").forEach((m) => {
            try {
                m.pause();
            } catch {
                // ignore
            }
        });
        this.component?.unload();
        this.component = null;
        this.rootEl = null;
    }

    ignoreEvent(event: Event): boolean {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        // Let interactive controls (links, buttons, media, lightbox images, details) handle clicks directly
        return Boolean(
            target.closest("a, button, audio, video, summary, .bn-clickable, img")
        );
    }
}

class TaskMetaWidget extends WidgetType {
    constructor(
        private readonly meta: TaskCommentMeta,
        private readonly checked: boolean,
        private readonly indentPx: number,
        private readonly key: string
    ) {
        super();
    }

    eq(other: TaskMetaWidget): boolean {
        return this.key === other.key;
    }

    toDOM(): HTMLElement {
        const wrap = document.createElement("div");
        wrap.style.marginLeft = `${this.indentPx + 24}px`;
        appendTaskMetadata(wrap, this.meta, this.checked, false);
        return wrap;
    }

    ignoreEvent(): boolean {
        return false;
    }
}

function selectionOverlaps(state: EditorState, from: number, to: number): boolean {
    for (const range of state.selection.ranges) {
        if (range.from <= to && range.to >= from) return true;
    }
    return false;
}

/**
 * CodeMirror 6 `StateField` that renders Bloomnote's portable HTML-comment blocks
 * (`<!-- bn:collage -->`, `<!-- bn:slide -->`, `<!-- bn:link -->`, `<!-- bn:voice -->`,
 * `<!-- bn:sketch -->`, `<!-- bn:capit -->`, `<!-- bn:image -->`, `<!-- bn:task -->`,
 * `bloomnote://page/`, `[bn:*-placeholder]`, and local sidecar links) seamlessly in Live Preview.
 * Entering a block with the cursor or switching to Source Mode reveals the raw Markdown.
 */
export function createLivePreviewExtension(app: App, getSettings: () => BloomnoteSettings) {
    const buildDecorations = (state: EditorState): DecorationSet => {
        const isLivePreview = state.field(editorLivePreviewField, false);
        if (!isLivePreview) return Decoration.none;

        const settings = getSettings();
        if (!settings.renderPortableBlocks) return Decoration.none;

        const fileInfo = state.field(editorInfoField, false);
        const sourcePath = fileInfo?.file?.path ?? "";
        const docText = state.doc.toString();

        // Quick bail-out when document has no Bloomnote portable markers and no relative file links
        const hasMarker =
            docText.includes("bn:") ||
            docText.includes("bloomnote://page/") ||
            (settings.renderStandaloneFileLinks && docText.includes("](./"));
        if (!hasMarker) return Decoration.none;

        const assets = new AssetResolver(app, sourcePath);
        const matches = scanPortableBlocks(docText, {
            includeStandaloneFileLinks: settings.renderStandaloneFileLinks,
        });

        const decorations: Range<Decoration>[] = [];
        const settingsSig = `${settings.theme}|${settings.surface}|${settings.temperatureUnit}|${settings.invertSketchesInDarkMode}`;

        for (const match of matches) {
            if (match.kind === "pagetemplate") continue;

            // Validate standalone local file/pdf link exists before replacing in Live Preview
            if ((match.kind === "file" || match.kind === "pdf") && match.fields) {
                const ref = match.kind === "pdf" ? match.fields.str("document") : match.fields.str("data");
                if (!assets.file(ref)) continue;
            }
            if ((match.kind === "collage" || match.kind === "slide") && match.imageGroup) {
                const anyResolved = match.imageGroup.images.some((img) => Boolean(assets.file(img.ref)));
                if (!anyResolved) continue;
            }

            const startLineNum = match.startLine + 1;
            const endLineNum = match.endLine + 1;
            if (startLineNum < 1 || endLineNum > state.doc.lines) continue;

            const from = state.doc.line(startLineNum).from;
            const to = state.doc.line(endLineNum).to;
            if (selectionOverlaps(state, from, to)) continue;

            const rawSlice = state.doc.sliceString(from, to);
            const key = `${sourcePath}|${match.kind}|${settingsSig}|${rawSlice}`;
            decorations.push(
                Decoration.replace({
                    widget: new PortableBlockWidget(app, sourcePath, match, settings, key),
                    block: true,
                }).range(from, to)
            );
        }

        // Also decorate `<!-- bn:task ... -->` comment lines below checkboxes in Live Preview
        if (docText.includes("<!-- bn:task")) {
            for (let lineNum = 2; lineNum <= state.doc.lines; lineNum++) {
                const line = state.doc.line(lineNum);
                const meta = parseTaskComment(line.text);
                if (!meta) continue;
                const prev = state.doc.line(lineNum - 1);
                const taskMatch = /^[ \t]*(?:[-*+]|\d+\.)\s+\[([ xX])\]\s/.exec(prev.text);
                if (!taskMatch) continue;
                const indent = countIndentLevel(prev.text);
                if (countIndentLevel(line.text) !== indent) continue;
                if (selectionOverlaps(state, line.from, line.to)) continue;

                const checked = taskMatch[1].toLowerCase() === "x";
                const key = `task|${checked}|${indent}|${line.text}`;
                decorations.push(
                    Decoration.replace({
                        widget: new TaskMetaWidget(meta, checked, indent * 20, key),
                        block: true,
                    }).range(line.from, line.to)
                );
            }
        }

        decorations.sort((a, b) => a.from - b.from || a.to - b.to);
        return Decoration.set(decorations, true);
    };

    return StateField.define<DecorationSet>({
        create(state) {
            return buildDecorations(state);
        },
        update(value, tr) {
            if (
                tr.docChanged ||
                tr.selection ||
                tr.startState.field(editorLivePreviewField, false) !== tr.state.field(editorLivePreviewField, false)
            ) {
                return buildDecorations(tr.state);
            }
            return value;
        },
        provide(field) {
            return EditorView.decorations.from(field);
        },
    });
}
