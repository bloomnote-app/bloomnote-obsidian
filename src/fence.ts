/**
 * Parses Bloomnote's `bn:<tag>` code fence body (`key: value` lines).
 * Matches `Bloomnote/MarkDownParser/BlockMarkdownCodec.swift` (`SchemaBody` & `SchemaEscaping`).
 */

const SENTINEL = "`%";

export function decodeValue(raw: string): string {
    if (!raw.startsWith(SENTINEL)) return raw;
    let out = "";
    let i = SENTINEL.length;
    while (i < raw.length) {
        const ch = raw[i];
        if (ch === "\\" && i + 1 < raw.length) {
            const next = raw[i + 1];
            if (next === "n") {
                out += "\n";
                i += 2;
            } else if (next === "r") {
                out += "\r";
                i += 2;
            } else if (next === "t") {
                out += "\t";
                i += 2;
            } else if (next === "\\") {
                out += "\\";
                i += 2;
            } else if (next === "u" && i + 5 < raw.length) {
                const hex = raw.slice(i + 2, i + 6);
                if (/^[0-9A-Fa-f]{4}$/.test(hex)) {
                    out += String.fromCharCode(parseInt(hex, 16));
                    i += 6;
                } else {
                    out += "u";
                    i += 2;
                }
            } else {
                out += next;
                i += 2;
            }
        } else {
            out += ch;
            i += 1;
        }
    }
    return out;
}

export function encodeValue(value: string): string {
    const needsEscaping =
        value.startsWith(SENTINEL) ||
        value !== value.trim() ||
        /[\n\r\t\u2028\u2029\u0085]/.test(value);
    if (!needsEscaping) return value;
    return (
        SENTINEL +
        value
            .replace(/\\/g, "\\\\")
            .replace(/\n/g, "\\n")
            .replace(/\r/g, "\\r")
            .replace(/\t/g, "\\t")
            .replace(/\u2028/g, "\\u2028")
            .replace(/\u2029/g, "\\u2029")
            .replace(/\u0085/g, "\\u0085")
    );
}

export class SchemaBody {
    private readonly fields = new Map<string, string>();
    readonly raw: string;

    constructor(source: string) {
        this.raw = source;
        const normalized = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
        for (const line of normalized.split("\n")) {
            const sep = line.indexOf(": ");
            if (sep <= 0) continue;
            const key = line.slice(0, sep);
            const value = line.slice(sep + 2);
            this.fields.set(key, decodeValue(value));
        }
    }

    static fromEntries(entries: Record<string, string | null | undefined>): SchemaBody {
        const lines: string[] = [];
        for (const [k, v] of Object.entries(entries)) {
            if (v !== null && v !== undefined) {
                lines.push(`${k}: ${encodeValue(v)}`);
            }
        }
        return new SchemaBody(lines.join("\n"));
    }

    get isEmpty(): boolean {
        return this.fields.size === 0;
    }

    get size(): number {
        return this.fields.size;
    }

    get isPlaceholderOnly(): boolean {
        return this.fields.size === 1 && this.bool("placeholder") === true;
    }

    has(key: string): boolean {
        return this.fields.has(key);
    }

    keys(): string[] {
        return Array.from(this.fields.keys());
    }

    str(key: string): string | null {
        const v = this.fields.get(key);
        return v === undefined ? null : v;
    }

    nonEmptyStr(key: string): string | null {
        const v = this.fields.get(key);
        if (v === undefined) return null;
        return v.trim().length > 0 ? v : null;
    }

    /**
     * Decodes a string field that may be plain unquoted or legacy JSON-quoted
     * (used by `mediaType` and `sourceName` in `MediaBlockCodecs.swift`).
     * Preserves explicit empty string `""` as `""` (distinct from absent `null`).
     */
    plainOrQuotedStr(key: string): string | null {
        const v = this.fields.get(key);
        if (v === undefined) return null;
        if (v.startsWith('"')) {
            try {
                const parsed: unknown = JSON.parse(v);
                if (typeof parsed === "string") return parsed;
            } catch {
                // fall through to raw string
            }
        }
        return v;
    }

    num(key: string): number | null {
        const v = this.fields.get(key);
        if (v === undefined) return null;
        const trimmed = v.trim();
        if (trimmed === "") return null;
        const n = Number(trimmed);
        return Number.isFinite(n) ? n : null;
    }

    int(key: string): number | null {
        const n = this.num(key);
        return n === null ? null : Math.trunc(n);
    }

    bool(key: string): boolean | null {
        const v = this.fields.get(key);
        if (v === undefined) return null;
        const trimmed = v.trim();
        if (trimmed === "true") return true;
        if (trimmed === "false") return false;
        return null;
    }

    date(key: string): Date | null {
        const v = this.fields.get(key);
        if (!v) return null;
        const d = parseIsoDate(v);
        return d;
    }

    json<T>(key: string): T | null {
        const v = this.fields.get(key);
        if (!v) return null;
        try {
            return JSON.parse(v) as T;
        } catch {
            return null;
        }
    }

    /**
     * Collects indexed keys `<prefix><n>` (`n >= 1`, canonical decimal) in ascending order.
     * Matches Swift `SchemaBody.indexedStrings(prefix:)`.
     */
    indexedStrings(prefix: string): string[] {
        const pairs: Array<[number, string]> = [];
        for (const [key, value] of this.fields.entries()) {
            if (!key.startsWith(prefix)) continue;
            const suffix = key.slice(prefix.length);
            if (!/^[1-9][0-9]*$/.test(suffix)) continue;
            const index = Number(suffix);
            if (!Number.isSafeInteger(index) || `${prefix}${index}` !== key) continue;
            pairs.push([index, value]);
        }
        pairs.sort((a, b) => a[0] - b[0]);
        return pairs.map(([, v]) => v);
    }
}

/**
 * Parses ISO 8601 timestamps emitted by Swift `SchemaDate` (0-9 fractional digits, Z or offset).
 */
export function parseIsoDate(raw: string): Date | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    // Normalize >3 fractional digits (micro/nanoseconds) to milliseconds for JS Date consistency
    const normalized = trimmed.replace(/(\.\d{3})\d+(?=[Zz+-])/, "$1");
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
}
