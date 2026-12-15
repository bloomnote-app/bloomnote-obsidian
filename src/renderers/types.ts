import { App, Component, MarkdownPostProcessorContext } from "obsidian";
import { AssetResolver } from "../assets";
import { SchemaBody } from "../fence";
import { BloomnoteSettings } from "../settings";

export interface RenderContext {
    app: App;
    sourcePath: string;
    assets: AssetResolver;
    settings: BloomnoteSettings;
    postProcessorCtx?: MarkdownPostProcessorContext;
    component?: Component;
}

export type BlockRenderer = (
    el: HTMLElement,
    fields: SchemaBody,
    ctx: RenderContext
) => void | Promise<void>;
