import { mapsUrl } from "../assets";
import { blockEl, externalLink, placeholderCard } from "../dom";
import { sfIcon } from "../icons";
import { BlockRenderer } from "./types";

/**
 * Renders `bn:location` matching `MarkdownToHTML.swift` lines 2729-2746:
 * 90px map preview strip with coordinate badge + "Open in Maps" link and 30px frosted bottom caption bar.
 */
export const location: BlockRenderer = (el, fields) => {
    if (fields.isPlaceholderOnly) {
        placeholderCard(el, "location");
        return;
    }

    const title = fields.nonEmptyStr("title");
    const subtitle = fields.nonEmptyStr("subtitle");
    const lat = fields.num("latitude");
    const lon = fields.num("longitude");

    if (!title && !subtitle && (lat === null || lon === null)) {
        placeholderCard(el, "location");
        return;
    }

    const card = blockEl(el, "map");
    const strip = card.createDiv({ cls: "map-strip" });
    const pin = strip.createSpan({ cls: "map-pin" });
    sfIcon(pin, "mappin.and.ellipse", "📍");

    if (lat !== null && lon !== null) {
        strip.createSpan({ cls: "map-coords", text: `${lat.toFixed(4)}, ${lon.toFixed(4)}` });
        externalLink(strip, mapsUrl(lat, lon, title), "Open in Maps ↗", "map-open-link");
    }

    const caption = card.createDiv({ cls: "map-sub" });
    caption.createSpan({ cls: "map-sub-title", text: title ?? subtitle ?? "Location" });
    if (subtitle && title && subtitle !== title) {
        caption.createSpan({ cls: "map-sub-detail", text: `· ${subtitle}` });
    }
};
