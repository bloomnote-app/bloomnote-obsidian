# Bloomnote Blocks

Render Markdown notes exported from [Bloomnote](https://bloomnote.app) inside Obsidian's **Reading View** and **Live Preview**, reusing Bloomnote's HTML export styling for light and dark themes.

Source mode stays completely untouched, and moving the cursor into any rendered block in Live Preview reveals the raw Markdown for editing.

## Supported Blocks

### Fenced `bn:<tag>` Cards (27 Tags)

| Block | Rendering |
|---|---|
| `bn:cover` | Header banner with overlay title (white/black), blurred background preview, or hidden mode |
| `bn:mood` | Valence classification, emotion labels, factor associations, timezone-aware timestamp, and notes |
| `bn:divider` | `regular`, `dash`, `thin`, `thick`, and repeating single-line `emoji` dividers |
| `bn:countdown` | SVG progress ring, due date, days remaining/elapsed, 23 Bloomnote color presets, and optional background image |
| `bn:weather` | All 4 styles (`current`, `day`, `forecast` with 7-anchor temperature gradient bars, and `hour`), plus legacy WeatherKit `statics` JSON |
| `bn:health` | Workouts with tiled GPS route maps (`gps-*.json`), sleep stage bars, 70×70 activity rings, and partial activity cards |
| `bn:music` | Manual, Apple Music flat catalog, and full `song` JSON formats with artwork palette colors and platform badges |
| `bn:media` / `bn:podcast` | 65×65 cover art cards with category/source badges, track/episode counts, and external links |
| `bn:voice` | 30-bar edge-faded SVG waveform play button, HTML5 audio playback, metadata, and collapsible transcripts with seekable cues |
| `bn:image` | `small`/`medium`/`large` width scaling, quadrant collages (1–13+ items), slide carousels, video/Live Photo badges, and lightbox viewer |
| `bn:link` | `large`/`auto` 16:9 hero preview cards and `small` compact cards |
| `bn:file` / `bn:pdf` | 30×45 thumbnail file cards that open sidecar attachments directly in Obsidian |
| `bn:location` | Web Mercator tiled map preview card (with offline grid fallback), frosted caption bar, and Apple Maps link |
| `bn:altitude` | All 5 styles (including Sunrise/Sunset rows), supporting `m`/`ft`, DMS/decimal GPS, and `kPa`/`mBar`/`atm`/`mmHg` |
| `bn:route` | Web Mercator tiled map preview with aligned polyline and numbered stop pins (plus offline grid fallback), transport badge, collapsible stops, checklists, segment distances, and total distance |
| `bn:logger` | Icon circle, vertical dot-rail time ranges with adaptive duration, CapIt stickers/stamps, and all 10 custom field types |
| `bn:capit` | Sized sticker/stamp frame with rich Markdown caption |
| `bn:sketch` | Exported PNG preview (with optional dark-mode ink inversion) or drawing placeholder |
| `bn:latex` | Rendered via Obsidian's built-in MathJax |
| `bn:nestedpage` | Nested note card that links to matching vault notes by `pageId` frontmatter or title |
| `bn:task` | Multi-line timed tasks with due date, overdue state, reminder time, and priority badge |
| Metadata tags | `bn:page-info`, `bn:template-info`, `bn:pagetemplate`, and `bn:loggertemplate` are cleanly hidden |

### Portable Markdown Syntax (Reading View & Live Preview)

In addition to `bn:` code fences, Bloomnote's portable HTML-comment annotations are rendered automatically:

- `<!-- bn:collage [size="..."] -->` / `<!-- bn:slide [size="..."] -->` image groups
- `![](img)` + `<!-- bn:image size="small|medium" -->`
- `![](sketch.png)` + `<!-- bn:sketch drawing="./..." -->`
- `![alt](capit.png)` + `<!-- bn:capit {...} -->`
- `[title](url)` + `<!-- bn:link displayMode="..." icon="..." image="..." -->`
- `[title](./voice.m4a)` + `<!-- bn:voice ... -->`
- `- [ ] Task` + `<!-- bn:task dueAt="..." remindAt="..." priority="..." isDue="true" -->`
- `[Title](bloomnote://page/<id>)` nested page links and standalone relative sidecar file/PDF links
- All 29 `[bn:<kind>-placeholder]` template placeholders and headerless GFM tables

## Installation

### From Obsidian Community Plugins

1. Open **Settings → Community plugins** in Obsidian and disable Restricted Mode.
2. Click **Browse**, search for **Bloomnote Blocks**, then install and enable it.

### Via BRAT (Beta / Pre-approval)

1. Install the **BRAT** plugin from Community Plugins.
2. Open BRAT settings → **Add Beta plugin** and enter `bloomnote-app/bloomnote-obsidian`.

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/bloomnote-app/bloomnote-obsidian/releases).
2. Place them in `<YourVault>/.obsidian/plugins/bloomnote-blocks/`.
3. Reload Obsidian and enable **Bloomnote Blocks** in **Settings → Community plugins**.

## Usage

Export notes from Bloomnote via **Export → Markdown** and copy the exported `.md` file together with its sibling sidecar assets (`./photo.jpg`, `./voice.m4a`, etc.) into the same folder in your Obsidian vault.

You can customize the theme palette (16 Bloomnote themes or Obsidian's accent color), card surface, temperature unit, map tile style (OpenStreetMap standard, soft, OpenTopoMap terrain, or off), portable block rendering, and dark-mode sketch inversion in the plugin settings.

## Network & Privacy

- **Zero telemetry or tracking**: This plugin collects no user data and makes no analytics or background API requests.
- **Map background tiles (optional)**: To show real map backgrounds behind `bn:route`, `bn:location`, `bn:health` workout routes, and `bn:logger` location fields, the plugin loads standard raster map tiles from OpenStreetMap (`tile.openstreetmap.org` / `tile.openstreetmap.fr`) or OpenTopoMap (`tile.opentopomap.org`), with automatic dark-mode styling. You can switch **Map tiles** to **Off (offline grid)** in plugin settings at any time to disable tile requests completely; offline or failed tiles automatically fall back to a clean vector grid.
- **Local-first vault assets**: All sidecar images, audio, routes, and weather snapshots are read directly from local vault files.
- **External media URLs**: When a `bn:music`, `bn:media`, `bn:podcast`, or `bn:link` block lacks a local sidecar artwork/icon file and contains an explicit `https://` artwork URL in the Markdown note, the image element may load that URL. Clicking external links or "Open in Maps" opens the URL in your browser.

## Development

```sh
npm install
npm run build        # Typecheck + production bundle -> main.js
python3 scripts/make_fixtures.py
npm test             # Run automated DOM & parser tests against main.js
sh scripts/install.sh /path/to/your-vault
```

---

## 中文说明

让 [Bloomnote](https://bloomnote.app) 导出的 Markdown 在 Obsidian 的**阅读视图**与**实时预览**中还原渲染，样式直接复用 Bloomnote 自身的 HTML 导出设计体系，支持浅色/深色主题自动切换及全部 16 套 Bloomnote 主题色。

- **使用方式**：从 Bloomnote 选择「导出 → Markdown」，将导出的 `.md` 文件及同目录附件放入 Obsidian 库中即可自动渲染。
- **编辑体验**：源码模式保持原始 Markdown；实时预览（Live Preview）中将光标移入块范围会自动展开源码供编辑，移出后恢复卡片视图。
- **插件设置**：支持切换 Bloomnote 16 套配色或跟随 Obsidian 强调色、卡片表面风格、温度单位（自动 / °C / °F）、地图瓦片源（OpenStreetMap 标准/柔和、OpenTopoMap 地形或关闭纯离线网格）、便携注释块开关及深色模式手绘反色。
