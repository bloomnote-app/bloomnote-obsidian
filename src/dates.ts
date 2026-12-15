/**
 * Date conversion & formatting helpers matching Bloomnote's Swift export formatters.
 * Supports both ISO 8601 strings (`SchemaDate`) and Apple reference seconds (2001-01-01).
 */

import { parseIsoDate } from "./fence";

export const APPLE_EPOCH_OFFSET = 978307200; // 2001-01-01T00:00:00Z

export function appleDate(seconds: number | null | undefined): Date | null {
    if (seconds === null || seconds === undefined || typeof seconds !== "number" || !Number.isFinite(seconds)) {
        return null;
    }
    const d = new Date((seconds + APPLE_EPOCH_OFFSET) * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Accepts ISO 8601 strings, Apple-epoch numbers, or Date instances.
 * Matches Swift `SchemaDate.makeFlexibleDecoder()`.
 */
export function parseFlexibleDate(value: unknown): Date | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === "number") return appleDate(value);
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (!trimmed) return null;
        if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
            return appleDate(Number(trimmed));
        }
        return parseIsoDate(trimmed);
    }
    return null;
}

export function mediumDate(d: Date, timeZone?: string): string {
    return safeFormat(d, { dateStyle: "medium", timeZone });
}

export function longDate(d: Date, timeZone?: string): string {
    return safeFormat(d, { dateStyle: "long", timeZone });
}

export function mediumDateTime(d: Date, timeZone?: string): string {
    return safeFormat(d, { dateStyle: "medium", timeStyle: "short", timeZone });
}

export function shortTime(d: Date, timeZone?: string): string {
    return safeFormat(d, { timeStyle: "short", timeZone });
}

export function hourMinute24(d: Date): string {
    const h = String(d.getHours()).padStart(2, "0");
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
}

export function monthDay(d: Date): string {
    return safeFormat(d, { month: "2-digit", day: "2-digit" });
}

export function yearMonthDay(d: Date): string {
    return safeFormat(d, { year: "numeric", month: "short", day: "numeric" });
}

export function audioDateText(d: Date): string {
    return safeFormat(d, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function isSameDay(a: Date, b: Date, timeZone?: string): boolean {
    if (timeZone) {
        try {
            const fmt = new Intl.DateTimeFormat("en-CA", {
                timeZone,
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            });
            return fmt.format(a) === fmt.format(b);
        } catch {
            // fall back to local calendar
        }
    }
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

export function isToday(d: Date, timeZone?: string): boolean {
    return isSameDay(d, new Date(), timeZone);
}

/** Matches `MoodRecord.timestamp()` in `MoodRecord.swift`. */
export function moodTimestamp(d: Date, daily: boolean, timeZone?: string): string {
    const tz = validTimeZone(timeZone);
    const sameDay = isToday(d, tz);
    if (daily) {
        return safeFormat(d, { dateStyle: "medium", timeZone: tz });
    }
    if (sameDay) {
        return safeFormat(d, { timeStyle: "short", timeZone: tz });
    }
    return safeFormat(d, { dateStyle: "medium", timeStyle: "short", timeZone: tz });
}

/** Matches `WorkoutCard` interval formatting (`Date (HH:mm - HH:mm)`). */
export function workoutDateRange(start: Date, end: Date): string {
    return `${mediumDate(start)} (${shortTime(start)} - ${shortTime(end)})`;
}

export function formattedDuration(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
    const s = Math.floor(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

export function hourAndMinute(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return "0m";
    const totalMins = Math.round(seconds / 60);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
}

export function hourAndMinuteAbbr(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds <= 0) return "0 min";
    const totalMins = Math.round(seconds / 60);
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    if (h > 0 && m > 0) return `${h} hr ${m} min`;
    if (h > 0) return `${h} hr`;
    return `${m} min`;
}

export function sleepHoursAndMinutes(seconds: number): { hours: number; minutes: number } {
    if (!Number.isFinite(seconds) || seconds <= 0) return { hours: 0, minutes: 0 };
    const totalMinutes = Math.round(seconds / 60);
    return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/**
 * Matches Swift `DurationFormatter.adaptive(from:to:)`:
 * minute-aligned endpoints, up to 2 largest non-zero units in `[weeks, days, hours, minutes]`.
 */
export function adaptiveDuration(start: Date, end: Date): string | null {
    const startMin = Math.floor(start.getTime() / 60000);
    const endMin = Math.floor(end.getTime() / 60000);
    const diffMins = endMin - startMin;
    if (!Number.isFinite(diffMins) || diffMins <= 0) return null;

    let rem = diffMins;
    const weeks = Math.floor(rem / (7 * 24 * 60));
    rem %= 7 * 24 * 60;
    const days = Math.floor(rem / (24 * 60));
    rem %= 24 * 60;
    const hours = Math.floor(rem / 60);
    const mins = rem % 60;

    const parts: string[] = [];
    if (weeks > 0) parts.push(`${weeks}w`);
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (mins > 0) parts.push(`${mins}m`);
    return parts.slice(0, 2).join(" ") || null;
}

export function formatDistance(meters: number): string {
    if (!Number.isFinite(meters) || meters < 0) return "0 m";
    return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(2)} km`;
}

export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) return "0 KB";
    if (bytes < 1000) return `${bytes} bytes`;
    const units = ["KB", "MB", "GB", "TB"];
    let v = bytes / 1000;
    let u = 0;
    while (v >= 1000 && u < units.length - 1) {
        v /= 1000;
        u++;
    }
    return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`;
}

export function startOfLocalDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function daysBetweenLocal(from: Date, to: Date): number {
    const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
    const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
    return Math.round((b - a) / 86400000);
}

function validTimeZone(tz?: string): string | undefined {
    if (!tz) return undefined;
    try {
        new Intl.DateTimeFormat(undefined, { timeZone: tz });
        return tz;
    } catch {
        return undefined;
    }
}

function safeFormat(d: Date, options: Intl.DateTimeFormatOptions): string {
    try {
        return new Intl.DateTimeFormat(undefined, options).format(d);
    } catch {
        const { timeZone: _ignored, ...rest } = options;
        return new Intl.DateTimeFormat(undefined, rest).format(d);
    }
}
