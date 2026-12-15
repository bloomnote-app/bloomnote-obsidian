import { App, normalizePath, TAbstractFile, TFile, TFolder } from "obsidian";

/**
 * Resolves Bloomnote relative sidecar paths (e.g. `./photo.jpg`, `./weather.json`)
 * against the current note's vault directory, with percent-decoding, case-insensitive
 * matching, `../` normalization, and vault linkpath fallback.
 */
export class AssetResolver {
    private readonly dir: string;

    constructor(private readonly app: App, private readonly sourcePath: string) {
        const slash = sourcePath.lastIndexOf("/");
        this.dir = slash >= 0 ? sourcePath.slice(0, slash) : "";
    }

    file(ref: string | null | undefined): TFile | null {
        if (!ref) return null;
        const trimmed = ref.trim();
        if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;

        const clean = stripAngleBrackets(trimmed).replace(/^\.\//, "");
        if (!clean) return null;

        const candidates = [clean];
        try {
            const decoded = decodeURIComponent(clean);
            if (decoded !== clean) candidates.push(decoded);
        } catch {
            // malformed percent sequence — stick with raw name
        }

        // 1. Exact relative lookup (with `..` segment collapsing)
        for (const name of candidates) {
            const full = joinVaultPath(this.dir, name);
            if (full) {
                const hit = this.app.vault.getAbstractFileByPath(full);
                if (hit instanceof TFile) return hit;
            }
        }

        // 2. Case-insensitive walk from the note's directory
        for (const name of candidates) {
            const full = joinVaultPath(this.dir, name);
            if (!full) continue;
            const hit = this.findCaseInsensitive(full);
            if (hit) return hit;
        }

        // 3. Vault-wide Obsidian linkpath fallback (handles relocated attachments)
        for (const name of candidates) {
            const dest = this.app.metadataCache.getFirstLinkpathDest(name, this.sourcePath);
            if (dest instanceof TFile) return dest;
        }
        return null;
    }

    url(ref: string | null | undefined): string | null {
        const f = this.file(ref);
        return f ? this.app.vault.getResourcePath(f) : null;
    }

    byteCount(ref: string | null | undefined): number | null {
        const f = this.file(ref);
        return f ? f.stat.size : null;
    }

    async readJson<T>(ref: string | null | undefined): Promise<T | null> {
        const f = this.file(ref);
        if (!f) return null;
        try {
            const raw = await this.app.vault.cachedRead(f);
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    open(ref: string | null | undefined): void {
        const f = this.file(ref);
        if (f) void this.app.workspace.openLinkText(f.path, this.sourcePath, false);
    }

    private findCaseInsensitive(targetPath: string): TFile | null {
        const segments = targetPath.split("/").filter(Boolean);
        if (segments.length === 0) return null;
        let current: TFolder | null = this.app.vault.getRoot();
        for (let i = 0; i < segments.length; i++) {
            if (!current) return null;
            const needle = segments[i].toLowerCase();
            const match: TAbstractFile | undefined = current.children.find(
                (c) => c.name.toLowerCase() === needle
            );
            if (!match) return null;
            if (i === segments.length - 1) {
                return match instanceof TFile ? match : null;
            }
            if (!(match instanceof TFolder)) return null;
            current = match;
        }
        return null;
    }
}

export function stripAngleBrackets(ref: string): string {
    const t = ref.trim();
    if (t.startsWith("<") && t.endsWith(">") && t.length > 2) {
        return t.slice(1, -1).trim();
    }
    return t;
}

export function joinVaultPath(baseDir: string, relative: string): string | null {
    const rawParts = (baseDir ? `${baseDir}/${relative}` : relative).split("/");
    const resolved: string[] = [];
    for (const part of rawParts) {
        if (!part || part === ".") continue;
        if (part === "..") {
            if (resolved.length === 0) return null;
            resolved.pop();
        } else {
            resolved.push(part);
        }
    }
    return resolved.length > 0 ? normalizePath(resolved.join("/")) : null;
}

export function safeHttpUrl(raw: string | null | undefined, requireExplicitScheme = true): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const candidate = !requireExplicitScheme && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)
        ? `https://${trimmed}`
        : trimmed;
    try {
        const u = new URL(candidate);
        if (u.protocol !== "http:" && u.protocol !== "https:") return null;
        return u.href;
    } catch {
        return null;
    }
}

export function isSafeCssColor(raw: string | null | undefined): boolean {
    if (!raw) return false;
    const trimmed = raw.trim();
    return /^(#[0-9A-Fa-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)|[a-zA-Z]{3,24})$/.test(trimmed);
}

export function mapsUrl(lat: number, lon: number, label?: string | null): string {
    const q = label ? `&q=${encodeURIComponent(label)}` : "";
    return `https://maps.apple.com/?ll=${lat},${lon}${q}`;
}
