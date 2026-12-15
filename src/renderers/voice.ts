import { audioDateText, formattedDuration } from "../dates";
import { blockEl, placeholderCard, registerManagedMedia } from "../dom";
import { createSvgEl, sfIcon } from "../icons";
import { BlockRenderer } from "./types";

interface TranscriptCue {
    startTime?: number;
    endTime?: number;
    text?: string;
}

const SAMPLE_COUNT = 30;
const WAVE_WIDTH = 89;
const WAVE_HEIGHT = 35;
const BAR_WIDTH = 1.65;
const MIN_BAR_HEIGHT = 2.4;
const FADE_BARS = 6;

/**
 * Exact port of `AudioBlockSummaryLayout.samples(from:)` (`AudioBlockDesign.swift` + `AudioBlockShared.swift`):
 * peak downsample → linear interpolation to 30 bars, clamped to `[0, 1]`.
 */
export function normalizeWaveformSamples(raw: unknown): number[] {
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const values: number[] = [];
    for (const item of raw) {
        const v = typeof item === "number" ? item : (item as { sample?: unknown })?.sample;
        if (typeof v === "number" && Number.isFinite(v)) {
            values.push(Math.max(0, v));
        }
    }
    if (values.length === 0) return [];

    // Peak reduction when longer than SAMPLE_COUNT
    let peaked = values;
    if (values.length > SAMPLE_COUNT) {
        peaked = [];
        for (let i = 0; i < SAMPLE_COUNT; i++) {
            const start = Math.floor((i * values.length) / SAMPLE_COUNT);
            const end = Math.max(start + 1, Math.floor(((i + 1) * values.length) / SAMPLE_COUNT));
            let m = 0;
            for (let j = start; j < end && j < values.length; j++) {
                if (values[j] > m) m = values[j];
            }
            peaked.push(m);
        }
    }

    // Linear interpolation to SAMPLE_COUNT
    const resampled: number[] = [];
    if (peaked.length === SAMPLE_COUNT) {
        resampled.push(...peaked);
    } else if (peaked.length === 1) {
        for (let i = 0; i < SAMPLE_COUNT; i++) resampled.push(peaked[0]);
    } else {
        const scale = (peaked.length - 1) / (SAMPLE_COUNT - 1);
        for (let i = 0; i < SAMPLE_COUNT; i++) {
            const pos = i * scale;
            const lo = Math.floor(pos);
            const hi = Math.min(peaked.length - 1, Math.ceil(pos));
            if (lo === hi) {
                resampled.push(peaked[lo]);
            } else {
                const w = pos - lo;
                resampled.push(peaked[lo] * (1 - w) + peaked[hi] * w);
            }
        }
    }

    // Normalize relative to peak if samples exceed 1 (legacy dB/raw samples)
    const maxVal = Math.max(...resampled, 0);
    const scaleNorm = maxVal > 1 ? 1 / maxVal : 1;
    return resampled.map((v) => Math.min(1, Math.max(0, v * scaleNorm)));
}

/**
 * Builds the 30-bar edge-faded waveform SVG matching `MarkdownToHTML.swift` lines 2986-2992.
 */
function buildWaveformSvg(samples: number[]): SVGElement {
    const svg = createSvgEl("svg", {
        viewBox: `0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`,
        preserveAspectRatio: "none",
        "aria-hidden": "true",
    });
    const width = Math.min(BAR_WIDTH, WAVE_WIDTH / SAMPLE_COUNT);
    const pitch = (WAVE_WIDTH - width) / (SAMPLE_COUNT - 1);

    samples.forEach((amp, index) => {
        const h = Math.max(MIN_BAR_HEIGHT, WAVE_HEIGHT * amp);
        const edgeDistance = Math.min(index, SAMPLE_COUNT - 1 - index);
        const progress = Math.min(1, edgeDistance / FADE_BARS);
        const fade = progress * progress * (3 - 2 * progress);
        svg.appendChild(
            createSvgEl("rect", {
                x: (index * pitch).toFixed(2),
                y: ((WAVE_HEIGHT - h) / 2).toFixed(2),
                width: width.toFixed(2),
                height: h.toFixed(2),
                rx: (width / 2).toFixed(2),
                opacity: fade.toFixed(3),
            })
        );
    });
    return svg;
}

/**
 * Renders `bn:voice` matching `MarkdownToHTML.swift` lines 2971-3022:
 * 30-bar waveform play button, recording title / date / duration / place metadata,
 * expandable HTML5 `<audio controls>`, and collapsible transcript (with seekable cues!).
 */
export const voice: BlockRenderer = (el, fields, ctx) => {
    if (fields.isPlaceholderOnly || fields.bool("placeholder") === true) {
        placeholderCard(el, "voice");
        return;
    }

    const audioUrl = ctx.assets.url(fields.str("audio"));
    const samples = normalizeWaveformSamples(fields.json<unknown>("waveform"));
    const title = fields.nonEmptyStr("recordingTitle");
    const recordedAt = fields.date("recordedAt") ?? fields.date("createdDate");
    const duration = fields.num("duration") ?? 0;
    const placeName = fields.nonEmptyStr("recordingPlaceName") ?? fields.nonEmptyStr("recordingShortPlaceName");
    const lat = fields.num("recordingLatitude");
    const lon = fields.num("recordingLongitude");
    const placeText =
        placeName ?? (lat !== null && lon !== null ? `${lat.toFixed(4)}, ${lon.toFixed(4)}` : null);

    const cues = (fields.json<TranscriptCue[]>("transcriptCues") ?? []).filter(
        (c) => typeof c.text === "string" && c.text.trim().length > 0
    );
    const rawTranscription = fields.nonEmptyStr("transcription");
    const hasTranscript = Boolean(rawTranscription || cues.length > 0);

    const hasSummary =
        Boolean(audioUrl) ||
        samples.length > 0 ||
        Boolean(title) ||
        Boolean(recordedAt) ||
        duration > 0 ||
        Boolean(placeText);

    if (!hasSummary && !hasTranscript) {
        placeholderCard(el, "voice");
        return;
    }

    let audioEl: HTMLAudioElement | null = null;
    let showControls: (() => void) | null = null;

    if (hasSummary) {
        const card = blockEl(el, "voice");

        if (audioUrl) {
            const btn = card.createEl("button", {
                cls: samples.length > 0 ? "voice-wave" : "voice-wave no-wave",
                attr: { type: "button", "aria-label": title ?? "Play audio", "aria-pressed": "false" },
            });
            if (samples.length > 0) {
                btn.appendChild(buildWaveformSvg(samples));
            }
            const badge = btn.createSpan({ cls: "voice-wave-badge" });
            const badgeIcon = badge.createSpan();
            sfIcon(badgeIcon, "play.fill", "▶");

            const info = renderVoiceInfo(card, { title, recordedAt, duration, placeText, hasAudio: true });
            audioEl = card.createEl("audio", {
                attr: { controls: "true", preload: "metadata", src: audioUrl },
            });
            registerManagedMedia(audioEl, card, ctx.postProcessorCtx);

            showControls = () => {
                audioEl?.addClass("voice-controls");
            };

            const syncState = () => {
                if (!audioEl) return;
                const playing = !audioEl.paused && !audioEl.ended;
                btn.setAttr("aria-pressed", String(playing));
                badgeIcon.empty();
                sfIcon(badgeIcon, playing ? "pause.fill" : "play.fill", playing ? "⏸" : "▶");
            };

            const durationSpan = info.durationSpan;
            const totalText = duration > 0 ? formattedDuration(duration) : "";
            audioEl.addEventListener("loadedmetadata", () => {
                if (durationSpan && !totalText && audioEl && Number.isFinite(audioEl.duration)) {
                    durationSpan.setText(formattedDuration(audioEl.duration));
                }
            });
            audioEl.addEventListener("timeupdate", () => {
                if (!durationSpan || !audioEl) return;
                const total = duration > 0 ? duration : Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
                if (audioEl.currentTime > 0 && total > 0) {
                    durationSpan.setText(`${formattedDuration(audioEl.currentTime)} / ${formattedDuration(total)}`);
                }
            });
            for (const ev of ["play", "pause", "ended", "error"]) {
                audioEl.addEventListener(ev, syncState);
            }

            btn.addEventListener("click", () => {
                if (!audioEl) return;
                audioEl.addClass("voice-controls");
                if (audioEl.paused) {
                    audioEl.play().catch(() => syncState());
                } else {
                    audioEl.pause();
                }
            });
        } else {
            if (samples.length > 0) {
                const wave = card.createSpan({ cls: "voice-wave" });
                wave.appendChild(buildWaveformSvg(samples));
            }
            renderVoiceInfo(card, { title, recordedAt, duration, placeText, hasAudio: false });
        }
    }

    if (hasTranscript) {
        const details = el.createEl("details", { cls: "voice-transcript" });
        if (fields.bool("showText") === true) {
            details.setAttr("open", "true");
        }
        details.createEl("summary", { text: "Transcription" });
        const box = blockEl(details, "transcript");

        if (cues.length > 0 && !rawTranscription) {
            renderTranscriptCues(box, cues, audioEl, showControls);
        } else if (cues.length > 0 && audioEl) {
            renderTranscriptCues(box, cues, audioEl, showControls);
        } else {
            box.setText(rawTranscription ?? cues.map((c) => c.text ?? "").join("\n"));
        }
    }
};

function renderVoiceInfo(
    card: HTMLElement,
    opts: {
        title: string | null;
        recordedAt: Date | null;
        duration: number;
        placeText: string | null;
        hasAudio: boolean;
    }
): { durationSpan: HTMLSpanElement | null } {
    const info = card.createDiv({ cls: "voice-info" });
    if (opts.title) {
        info.createDiv({ cls: "voice-title", text: opts.title });
    }
    const meta = info.createDiv({ cls: "voice-meta" });
    meta.createSpan({ text: opts.recordedAt ? audioDateText(opts.recordedAt) : "" });
    let durationSpan: HTMLSpanElement | null = null;
    if (opts.hasAudio || opts.duration > 0) {
        durationSpan = meta.createSpan({ text: opts.duration > 0 ? formattedDuration(opts.duration) : "00:00" });
    }
    if (opts.placeText) {
        info.createDiv({ cls: "voice-place", text: opts.placeText });
    }
    return { durationSpan };
}

function renderTranscriptCues(
    box: HTMLElement,
    cues: TranscriptCue[],
    audioEl: HTMLAudioElement | null,
    showControls: (() => void) | null
): void {
    for (const cue of cues) {
        const row = box.createDiv({ cls: audioEl ? "voice-cue bn-clickable" : "voice-cue" });
        const startSec = typeof cue.startTime === "number" && Number.isFinite(cue.startTime) ? cue.startTime : null;
        if (startSec !== null) {
            row.createSpan({ cls: "voice-cue-time", text: formattedDuration(startSec) });
        }
        row.createSpan({ cls: "voice-cue-text", text: cue.text ?? "" });
        if (audioEl && startSec !== null) {
            row.addEventListener("click", () => {
                showControls?.();
                audioEl.currentTime = startSec;
                audioEl.play().catch(() => {});
            });
        }
    }
}
