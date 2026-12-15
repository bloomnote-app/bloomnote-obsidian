/**
 * Exact TypeScript port of `MediaType` and `CatalogSource` from
 * `Bloomnote/View/PodCast/MediaType.swift`.
 */

export type MediaTypeRaw =
    | ""
    | "software"
    | "ebook"
    | "musicTrack"
    | "album"
    | "movie"
    | "podcast"
    | "tvSeason"
    | "tvEpisode"
    | "series"
    | "variety"
    | "video"
    | "other";

const DISPLAY_NAMES: Record<string, string> = {
    "": "All",
    software: "App",
    ebook: "Book",
    musicTrack: "Song",
    album: "Album",
    movie: "Movie",
    podcast: "Podcast",
    tvSeason: "TV Season",
    tvEpisode: "TV Episode",
    series: "TV Show",
    variety: "Variety Show",
    video: "Video",
    other: "Other",
};

const NAMES_BY_DOMAIN: Record<string, string> = {
    "tv.apple.com": "Apple TV",
    "music.apple.com": "Apple Music",
    "podcasts.apple.com": "Apple Podcasts",
    "books.apple.com": "Apple Books",
    "apps.apple.com": "App Store",
    "appstore.com": "App Store",
    "music.163.com": "网易云音乐",
    "music.126.net": "网易云音乐",
    "163cn.tv": "网易云音乐",
    "163cn.link": "网易云音乐",
    "y.qq.com": "QQ 音乐",
    "music.qq.com": "QQ 音乐",
    "v.qq.com": "腾讯视频",
    "qishui.douyin.com": "汽水音乐",
    "music.douyin.com": "汽水音乐",
    "kugou.com": "酷狗音乐",
    "kuwo.cn": "酷我音乐",
    "soundcloud.com": "SoundCloud",
    "spotify.com": "Spotify",
    "spotify.link": "Spotify",
    "spotify.app.link": "Spotify",
    "spotify-alternate.app.link": "Spotify",
    "link.tospotify.com": "Spotify",
    "music.youtube.com": "YouTube Music",
    "xiaoyuzhoufm.com": "小宇宙",
    "xyzfm.link": "小宇宙",
    "ximalaya.com": "喜马拉雅",
    "xima.tv": "喜马拉雅",
    "lizhi.fm": "荔枝",
    "bilibili.com": "哔哩哔哩",
    "b23.tv": "哔哩哔哩",
    "bili2233.cn": "哔哩哔哩",
    "xiaohongshu.com": "小红书",
    "rednote.com": "小红书",
    "xhslink.com": "小红书",
    "xhslink.cn": "小红书",
    "douyin.com": "抖音",
    "iesdouyin.com": "抖音",
    "kuaishou.com": "快手",
    "gifshow.com": "快手",
    "chenzhongtech.com": "快手",
    "youku.com": "优酷",
    "iqiyi.com": "爱奇艺",
    "iqiyi.cn": "爱奇艺",
    "iq.com": "爱奇艺",
    "mgtv.com": "芒果 TV",
    "youtube.com": "YouTube",
    "youtu.be": "YouTube",
    "vimeo.com": "Vimeo",
    "tiktok.com": "TikTok",
    "instagram.com": "Instagram",
    "instagr.am": "Instagram",
    "facebook.com": "Facebook",
    "fb.com": "Facebook",
    "fb.watch": "Facebook",
    "twitch.tv": "Twitch",
    "netflix.com": "Netflix",
    "disneyplus.com": "Disney+",
    "primevideo.com": "Prime Video",
    "watch.amazon.com": "Prime Video",
    "weread.qq.com": "微信读书",
    "book.douban.com": "豆瓣读书",
    "movie.douban.com": "豆瓣电影",
    "music.douban.com": "豆瓣音乐",
    "fanqienovel.com": "番茄小说",
    "changdunovel.com": "番茄小说",
    "qidian.com": "起点中文网",
    "jjwxc.net": "晋江文学城",
    "goodreads.com": "Goodreads",
    "webnovel.com": "Webnovel",
    "kobo.com": "Kobo",
};

const AMAZON_STORES = new Set([
    "amazon.com", "amazon.co.uk", "amazon.de", "amazon.fr", "amazon.es", "amazon.it", "amazon.nl",
    "amazon.ca", "amazon.com.au", "amazon.co.jp", "amazon.in", "amazon.com.mx", "amazon.com.br",
    "amazon.sg", "amazon.se", "amazon.pl", "amazon.com.tr", "amazon.ae", "amazon.sa",
    "amazon.com.be", "amazon.eg", "amazon.cn",
]);

const GOOGLE_BOOK_HOSTS = new Set([
    "books.google.com", "books.google.co.uk", "books.google.ca", "books.google.com.au", "books.google.co.in",
    "books.google.co.jp", "books.google.com.hk", "books.google.com.tw", "books.google.com.sg",
    "books.google.de", "books.google.fr", "books.google.it", "books.google.es", "books.google.nl",
    "books.google.com.br", "books.google.com.mx", "books.google.co.kr", "books.google.ch",
    "books.google.at", "books.google.be", "books.google.co.nz", "books.google.se",
    "books.google.pl", "books.google.com.tr", "books.google.co.th", "books.google.com.vn",
]);

export function normalizeMediaType(raw: string | null | undefined, fallback: MediaTypeRaw = ""): MediaTypeRaw {
    if (!raw) return fallback;
    const cleaned = raw.trim().replace(/^"|"$/g, "");
    if (cleaned in DISPLAY_NAMES) return cleaned as MediaTypeRaw;
    return fallback;
}

export function mediaCategoryName(type: MediaTypeRaw): string | null {
    if (type === "") return null;
    if (type === "musicTrack" || type === "album") return "Music";
    return DISPLAY_NAMES[type] ?? null;
}

export function mediaFallbackSymbol(type: MediaTypeRaw): { symbol: string; emoji: string } {
    switch (type) {
        case "podcast":
            return { symbol: "antenna.radiowaves.left.and.right", emoji: "🎙" };
        case "musicTrack":
        case "album":
            return { symbol: "music.note", emoji: "🎵" };
        case "ebook":
            return { symbol: "book", emoji: "📚" };
        case "software":
            return { symbol: "cube.fill", emoji: "📦" };
        case "movie":
        case "video":
            return { symbol: "film", emoji: "🎬" };
        case "tvSeason":
        case "tvEpisode":
        case "series":
        case "variety":
            return { symbol: "tv", emoji: "📺" };
        default:
            return { symbol: "cube.fill", emoji: "🎬" };
    }
}

export function catalogSourceName(urlRaw: string | null | undefined, category?: MediaTypeRaw): string | null {
    if (!urlRaw) return null;
    let url: URL;
    try {
        url = new URL(urlRaw);
    } catch {
        return null;
    }
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) {
        return null;
    }
    const host = url.hostname.toLowerCase().replace(/^\.+|\.+$/g, "");
    if (!host) return null;
    const path = url.pathname.toLowerCase().split("/").filter(Boolean);

    if (host === "itunes.apple.com" || host === "geo.itunes.apple.com") {
        const section = path[0]?.length === 2 ? path[1] : path[0];
        if (section && ["song", "album", "artist", "music-video", "playlist"].includes(section)) return "Apple Music";
        if (section && ["movie", "tv-show", "tv-season", "tv-episode"].includes(section)) return "Apple TV";
        if (section === "podcast") return "Apple Podcasts";
        if (section === "book" || section === "audiobook") return "Apple Books";
        if (section === "app") return "App Store";
        return "iTunes Store";
    }
    if (host === "douban.com" || host === "www.douban.com" || host === "m.douban.com") {
        if (category === "ebook" || path[0] === "book" || startsWith(path, ["doubanapp", "dispatch", "book"])) return "豆瓣读书";
        if (path[0] === "movie" || startsWith(path, ["doubanapp", "dispatch", "movie"])) return "豆瓣电影";
        if (path[0] === "music" || startsWith(path, ["doubanapp", "dispatch", "music"])) return "豆瓣音乐";
        return "豆瓣";
    }
    if (host === "play.google.com") {
        return startsWith(path, ["store", "books"]) || startsWith(path, ["store", "audiobooks"])
            ? "Google Play Books"
            : "Google Play";
    }
    if ((host === "www.google.com" || host === "google.com") && startsWith(path, ["books", "edition"])) {
        return "Google Books";
    }
    if (["a.co", "amzn.asia", "amzn.eu", "amzn.to", "amzn.in"].includes(host)) {
        return category === "ebook" ? "Kindle" : "Amazon";
    }
    if (GOOGLE_BOOK_HOSTS.has(host)) return "Google Books";
    const store = host.startsWith("www.") ? host.slice(4) : host;
    if (store.startsWith("read.") && AMAZON_STORES.has(store.slice(5))) return "Kindle";
    if (AMAZON_STORES.has(store)) {
        const gpIdx = path.indexOf("gp");
        if (gpIdx >= 0 && startsWith(path.slice(gpIdx), ["gp", "video", "detail"])) return "Prime Video";
        return category === "ebook" ? "Kindle" : "Amazon";
    }

    let domain = host;
    while (domain) {
        if (NAMES_BY_DOMAIN[domain]) return NAMES_BY_DOMAIN[domain];
        const dot = domain.indexOf(".");
        if (dot < 0) break;
        domain = domain.slice(dot + 1);
    }
    return host;
}

export function catalogDisplayName(
    stored: string | null,
    url: string | null | undefined,
    category?: MediaTypeRaw
): string | null {
    if (stored === null) return catalogSourceName(url, category);
    const trimmed = stored.trim();
    if (!trimmed) return null;
    return trimmed.split(/\r?\n/).filter(Boolean).join(" ");
}

export function catalogMediaLine(
    category: MediaTypeRaw,
    stored: string | null,
    url: string | null | undefined
): string | null {
    const parts = [mediaCategoryName(category), catalogDisplayName(stored, url, category)].filter(
        (p): p is string => Boolean(p && p.length > 0)
    );
    return parts.length > 0 ? parts.join(" · ") : null;
}

export function catalogMusicLine(
    stored: string | null,
    url: string | null | undefined,
    isManual: boolean
): string | null {
    const source = !isManual && stored === null
        ? catalogSourceName(url, "musicTrack") ?? "Apple Music"
        : catalogDisplayName(stored, url, "musicTrack");
    const parts = ["Music", source].filter((p): p is string => Boolean(p && p.length > 0));
    return parts.length > 0 ? parts.join(" · ") : null;
}

function startsWith(arr: string[], prefix: string[]): boolean {
    if (arr.length < prefix.length) return false;
    return prefix.every((v, i) => arr[i] === v);
}
