import { altitude } from "./altitude";
import { capit } from "./capit";
import { countdown } from "./countdown";
import { cover } from "./cover";
import { divider } from "./divider";
import { file } from "./file";
import { health } from "./health";
import { image } from "./image";
import { latex } from "./latex";
import { link } from "./link";
import { location } from "./location";
import { logger } from "./logger";
import { media } from "./media";
import { mood } from "./mood";
import { music } from "./music";
import { nestedpage } from "./nestedpage";
import { pdf } from "./pdf";
import { podcast } from "./podcast";
import { route } from "./route";
import { sketch } from "./sketch";
import { task } from "./task";
import { BlockRenderer } from "./types";
import { voice } from "./voice";
import { weather } from "./weather";

const hidden: BlockRenderer = (el) => {
    el.addClass("bn-hidden");
};

/**
 * Tag → renderer registry (`bn:<tag>`).
 * Covers all 24 Bloomnote block types plus page-level and metadata tags.
 */
export const RENDERERS: Record<string, BlockRenderer> = {
    cover,
    mood,
    divider,
    countdown,
    altitude,
    latex,
    link,
    pdf,
    voice,
    weather,
    sketch,
    health,
    music,
    media,
    podcast,
    image,
    file,
    capit,
    location,
    route,
    logger,
    nestedpage,
    task,
    loggertemplate: hidden,
    pagetemplate: hidden,
    "template-info": hidden,
    "page-info": hidden,
};
