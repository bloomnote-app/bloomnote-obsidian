import { mapsUrl } from "../assets";
import { blockEl, placeholderCard } from "../dom";
import { sfIcon } from "../icons";
import { isValidCoord, renderTiledMap } from "../map-tiles";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:location` matching `MarkdownToHTML.swift` lines 2765-2782:
 * 90px tiled map preview strip (with offline grid fallback) and 30px frosted bottom caption bar.
 * Clicking anywhere on the card opens the coordinate in Maps without adding extra floating controls.
 */
export const location: BlockRenderer = (el, fields, { settings }) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "location");
        return;
    }

    const title = fields.nonEmptyStr("title");
    const subtitle = fields.nonEmptyStr("subtitle");
    const lat = fields.num("latitude");
    const lon = fields.num("longitude");
    const coord = lat !== null && lon !== null && isValidCoord({ latitude: lat, longitude: lon })
        ? { latitude: lat, longitude: lon }
        : null;

    if (!title && !subtitle && !coord) {
        placeholderCard(el, "location");
        return;
    }

    const label = title ?? subtitle ?? "Location";
    const card = coord ? blockEl(el, "map", "bn-clickable") : blockEl(el, "map");
    const provider = settings.mapTiles ?? "hot";

    if (coord && provider !== "off") {
        renderTiledMap(card, {
            provider,
            stageClass: "location-map-stage",
            frameHeight: 90,
            centerOffsetY: -14,
            singlePin: coord,
            singlePointZoom: 15,
            strokeColor: "var(--tint)",
            ariaLabel: title ? `Map of ${title}` : "Location map",
        });
    } else {
        const strip = card.createDiv({ cls: "map-strip" });
        const pin = strip.createSpan({ cls: "map-pin" });
        sfIcon(pin, "mappin.and.ellipse", "📍");

        if (coord) {
            strip.createSpan({ cls: "map-coords", text: `${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)}` });
        }
    }

    card.createDiv({ cls: "map-sub", text: label });

    if (coord) {
        card.createEl("a", {
            cls: "map-card-link",
            attr: {
                href: mapsUrl(coord.latitude, coord.longitude, title ?? subtitle),
                target: "_blank",
                rel: "noopener",
                title: "Open in Maps",
                "aria-label": `Open ${label} in Maps`,
            },
        });
    }
};
