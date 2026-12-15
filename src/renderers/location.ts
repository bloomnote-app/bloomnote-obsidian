import { mapsUrl } from "../assets";
import { blockEl, externalLink, placeholderCard } from "../dom";
import { sfIcon } from "../icons";
import { isValidCoord, renderTiledMap } from "../map-tiles";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:location` matching `MarkdownToHTML.swift` lines 2729-2746:
 * 90px tiled map preview strip (with offline grid fallback), "Open in Maps" link, and 30px frosted bottom caption bar.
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

    const card = blockEl(el, "map");
    const provider = settings.mapTiles ?? "osm";

    if (coord && provider !== "off") {
        const mapStage = renderTiledMap(card, {
            provider,
            stageClass: "location-map-stage",
            frameHeight: 90,
            centerOffsetY: -14,
            singlePin: coord,
            singlePointZoom: 15,
            strokeColor: "var(--tint)",
            ariaLabel: title ? `Map of ${title}` : "Location map",
        });
        if (mapStage) {
            externalLink(mapStage, mapsUrl(coord.latitude, coord.longitude, title), "Open in Maps ↗", "map-open-link");
        }
    } else {
        const strip = card.createDiv({ cls: "map-strip" });
        const pin = strip.createSpan({ cls: "map-pin" });
        sfIcon(pin, "mappin.and.ellipse", "📍");

        if (coord) {
            strip.createSpan({ cls: "map-coords", text: `${coord.latitude.toFixed(4)}, ${coord.longitude.toFixed(4)}` });
            externalLink(strip, mapsUrl(coord.latitude, coord.longitude, title), "Open in Maps ↗", "map-open-link");
        }
    }

    const caption = card.createDiv({ cls: "map-sub" });
    caption.createSpan({ cls: "map-sub-title", text: title ?? subtitle ?? "Location" });
    if (subtitle && title && subtitle !== title) {
        caption.createSpan({ cls: "map-sub-detail", text: `· ${subtitle}` });
    }
};
