import { App, Plugin, PluginSettingTab, Setting } from "obsidian";

export type BloomnoteThemeId =
    | "obsidian"
    | "theme0"
    | "theme1"
    | "theme2"
    | "theme3"
    | "theme4"
    | "theme5"
    | "theme6"
    | "theme7"
    | "theme8"
    | "theme9"
    | "theme10"
    | "theme11"
    | "theme12"
    | "theme13"
    | "theme14"
    | "theme15";

export type CardSurfaceMode = "bloomnote" | "obsidian";
export type TemperatureUnitPref = "auto" | "celsius" | "fahrenheit";
export type MapTileProvider = "osm" | "hot" | "topo" | "off";

export interface BloomnoteSettings {
    theme: BloomnoteThemeId;
    surface: CardSurfaceMode;
    temperatureUnit: TemperatureUnitPref;
    mapTiles: MapTileProvider;
    renderPortableBlocks: boolean;
    renderStandaloneFileLinks: boolean;
    invertSketchesInDarkMode: boolean;
}

export const DEFAULT_SETTINGS: BloomnoteSettings = {
    theme: "theme0",
    surface: "bloomnote",
    temperatureUnit: "auto",
    mapTiles: "hot",
    renderPortableBlocks: true,
    renderStandaloneFileLinks: true,
    invertSketchesInDarkMode: true,
};

export const THEME_LABELS: Record<BloomnoteThemeId, string> = {
    theme0: "Bloomnote default (slate blue)",
    theme1: "Terracotta",
    theme2: "Rose petal",
    theme3: "Sage teal",
    theme4: "Crimson coral",
    theme5: "Mystic mauve",
    theme6: "Honey amber",
    theme7: "Pine mint",
    theme8: "Ocean cerulean",
    theme9: "Blush salmon",
    theme10: "Warm cocoa",
    theme11: "Golden sun",
    theme12: "Sky azure",
    theme13: "Autumn ochre",
    theme14: "Clay rose",
    theme15: "Forest pine",
    obsidian: "Follow Obsidian accent",
};

const ALL_THEME_CLASSES = (Object.keys(THEME_LABELS) as BloomnoteThemeId[]).map((id) => `bn-theme-${id}`);

export function applySettingsToBody(settings: BloomnoteSettings): void {
    const body = document.body;
    if (!body) return;
    body.classList.remove(...ALL_THEME_CLASSES, "bn-surface-obsidian", "bn-sketch-invert");
    if (settings.theme !== "theme0") {
        body.classList.add(`bn-theme-${settings.theme}`);
    }
    if (settings.surface === "obsidian") {
        body.classList.add("bn-surface-obsidian");
    }
    if (settings.invertSketchesInDarkMode) {
        body.classList.add("bn-sketch-invert");
    }
}

export function removeSettingsFromBody(): void {
    const body = document.body;
    if (!body) return;
    body.classList.remove(...ALL_THEME_CLASSES, "bn-surface-obsidian", "bn-sketch-invert");
}

export interface BloomnotePluginHost extends Plugin {
    settings: BloomnoteSettings;
    saveSettings(): Promise<void>;
}

export class BloomnoteSettingTab extends PluginSettingTab {
    constructor(app: App, private readonly plugin: BloomnotePluginHost) {
        super(app, plugin);
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        new Setting(containerEl)
            .setName("Theme palette")
            .setDesc("Accent and health ring palette reused from Bloomnote HTML exports.")
            .addDropdown((dd) => {
                for (const [id, label] of Object.entries(THEME_LABELS)) {
                    dd.addOption(id, label);
                }
                dd.setValue(this.plugin.settings.theme).onChange(async (value) => {
                    this.plugin.settings.theme = value as BloomnoteThemeId;
                    await this.plugin.saveSettings();
                });
            });

        new Setting(containerEl)
            .setName("Card surface")
            .setDesc("Match Bloomnote exported HTML card surfaces or blend with your Obsidian theme.")
            .addDropdown((dd) => {
                dd.addOption("bloomnote", "Bloomnote HTML export")
                    .addOption("obsidian", "Follow Obsidian theme")
                    .setValue(this.plugin.settings.surface)
                    .onChange(async (value) => {
                        this.plugin.settings.surface = value as CardSurfaceMode;
                        await this.plugin.saveSettings();
                    });
            });

        new Setting(containerEl)
            .setName("Temperature unit")
            .setDesc("Unit displayed on weather cards.")
            .addDropdown((dd) => {
                dd.addOption("auto", "Automatic (locale)")
                    .addOption("celsius", "Celsius (°C)")
                    .addOption("fahrenheit", "Fahrenheit (°F)")
                    .setValue(this.plugin.settings.temperatureUnit)
                    .onChange(async (value) => {
                        this.plugin.settings.temperatureUnit = value as TemperatureUnitPref;
                        await this.plugin.saveSettings();
                    });
            });

        new Setting(containerEl)
            .setName("Map tiles")
            .setDesc(
                "Load map background tiles for route, location, and workout cards from OpenStreetMap or OpenTopoMap. Choose off to stay strictly offline."
            )
            .addDropdown((dd) => {
                dd.addOption("hot", "OpenStreetMap (soft)")
                    .addOption("osm", "OpenStreetMap (standard)")
                    .addOption("topo", "OpenTopoMap (terrain)")
                    .addOption("off", "Off (offline grid)")
                    .setValue(this.plugin.settings.mapTiles)
                    .onChange(async (value) => {
                        this.plugin.settings.mapTiles = value as MapTileProvider;
                        await this.plugin.saveSettings();
                    });
            });

        new Setting(containerEl)
            .setName("Render portable Bloomnote Markdown blocks")
            .setDesc(
                "Render HTML-comment annotated exports (collages, slides, link cards, voice memos, sketches, CapIt stickers, timed tasks, and placeholders) in reading view and live preview."
            )
            .addToggle((toggle) => {
                toggle.setValue(this.plugin.settings.renderPortableBlocks).onChange(async (value) => {
                    this.plugin.settings.renderPortableBlocks = value;
                    await this.plugin.saveSettings();
                });
            });

        new Setting(containerEl)
            .setName("Render standalone sidecar links as cards")
            .setDesc("Render standalone relative file/PDF links and bloomnote://page/ links as Bloomnote cards.")
            .addToggle((toggle) => {
                toggle.setValue(this.plugin.settings.renderStandaloneFileLinks).onChange(async (value) => {
                    this.plugin.settings.renderStandaloneFileLinks = value;
                    await this.plugin.saveSettings();
                });
            });

        new Setting(containerEl)
            .setName("Adapt sketch previews in dark mode")
            .setDesc("Invert light-mode PNG sketch previews when Obsidian uses a dark theme so dark ink stays readable.")
            .addToggle((toggle) => {
                toggle.setValue(this.plugin.settings.invertSketchesInDarkMode).onChange(async (value) => {
                    this.plugin.settings.invertSketchesInDarkMode = value;
                    await this.plugin.saveSettings();
                });
            });
    }
}
