import { MarkdownView, Plugin } from "obsidian";
import { AssetResolver } from "./assets";
import { closeImageLightbox } from "./dom";
import { SchemaBody } from "./fence";
import { createLivePreviewExtension } from "./live-preview";
import { createPortablePostProcessor } from "./postprocessor";
import { RENDERERS } from "./renderers";
import {
    applySettingsToBody,
    BloomnotePluginHost,
    BloomnoteSettings,
    BloomnoteSettingTab,
    DEFAULT_SETTINGS,
    removeSettingsFromBody,
} from "./settings";

export default class BloomnoteBlocksPlugin extends Plugin implements BloomnotePluginHost {
    settings: BloomnoteSettings = { ...DEFAULT_SETTINGS };

    async onload(): Promise<void> {
        await this.loadSettings();
        applySettingsToBody(this.settings);
        this.addSettingTab(new BloomnoteSettingTab(this.app, this));

        // 1. Register code block processors for every `bn:<tag>` fenced block
        for (const [tag, renderer] of Object.entries(RENDERERS)) {
            try {
                this.registerMarkdownCodeBlockProcessor(`bn:${tag}`, async (source, el, ctx) => {
                    el.addClass("bn-container");
                    try {
                        await renderer(el, new SchemaBody(source), {
                            app: this.app,
                            sourcePath: ctx.sourcePath,
                            assets: new AssetResolver(this.app, ctx.sourcePath),
                            settings: this.settings,
                            postProcessorCtx: ctx,
                            component: this,
                        });
                    } catch (e) {
                        console.error(`bloomnote-blocks: bn:${tag} render failed`, e);
                        el.empty();
                        el.removeClass("bn-hidden");
                        el.createEl("pre").createEl("code", { text: source });
                    }
                });
            } catch (e) {
                console.warn(`bloomnote-blocks: could not register bn:${tag}`, e);
            }
        }

        // 2. Register Reading View post-processor for portable HTML-comment & link blocks
        this.registerMarkdownPostProcessor(
            createPortablePostProcessor(this.app, () => this.settings, this)
        );

        // 3. Register CodeMirror 6 Live Preview extension for portable Bloomnote blocks
        this.registerEditorExtension(
            createLivePreviewExtension(this.app, () => this.settings)
        );
    }

    onunload(): void {
        closeImageLightbox();
        removeSettingsFromBody();
    }

    async loadSettings(): Promise<void> {
        const saved = (await this.loadData()) as Partial<BloomnoteSettings> | null;
        this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
    }

    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
        applySettingsToBody(this.settings);
        // Trigger re-render of open Markdown views so temperature unit & toggle changes apply immediately
        this.app.workspace.iterateAllLeaves((leaf) => {
            if (leaf.view instanceof MarkdownView) {
                leaf.view.previewMode?.rerender(true);
            }
        });
    }
}
