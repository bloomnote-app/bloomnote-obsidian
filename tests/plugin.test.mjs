import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MAIN_JS = path.join(ROOT, "main.js");
const VAULT = path.join(ROOT, "test-vault");

// ---------------------------------------------------------------------------
// Minimal DOM & Obsidian test harness so we execute the REAL bundled `main.js`
// ---------------------------------------------------------------------------

class MockElement {
    constructor(tagName) {
        this.tagName = tagName.toUpperCase();
        this.children = [];
        this.attributes = new Map();
        this.classes = new Set();
        this.listeners = new Map();
        this.textContent = "";
        this.style = {
            _props: new Map(),
            setProperty(k, v) {
                this._props.set(k, String(v));
                this[k] = String(v);
            },
            getPropertyValue(k) {
                return this._props.get(k) ?? "";
            },
        };
        this.classList = {
            add: (...names) => names.forEach((n) => n && this.classes.add(n)),
            remove: (...names) => names.forEach((n) => this.classes.delete(n)),
            contains: (n) => this.classes.has(n),
            toggle: (n, force) => {
                const on = force === undefined ? !this.classes.has(n) : Boolean(force);
                if (on) this.classes.add(n);
                else this.classes.delete(n);
            },
        };
        this.paused = true;
        this.ended = false;
        this.currentTime = 0;
        this.duration = 2.0;
        this.checked = false;
    }

    get className() {
        return Array.from(this.classes).join(" ");
    }
    set className(v) {
        this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
    }

    get firstElementChild() {
        return this.children[0] ?? null;
    }

    setAttribute(k, v) {
        if (k === "class") this.className = v;
        else this.attributes.set(k, String(v));
    }
    getAttribute(k) {
        if (k === "class") return this.className;
        return this.attributes.get(k) ?? null;
    }
    setAttr(k, v) {
        this.setAttribute(k, v);
    }
    setCssProps(props) {
        for (const [k, v] of Object.entries(props)) {
            this.style.setProperty(k, v);
        }
    }

    addClass(...cls) {
        for (const c of cls) {
            for (const part of String(c).split(/\s+/)) {
                if (part) this.classes.add(part);
            }
        }
    }
    removeClass(...cls) {
        for (const c of cls) this.classes.delete(c);
    }
    hasClass(c) {
        return this.classes.has(c);
    }
    toggleClass(c, force) {
        this.classList.toggle(c, force);
    }

    setText(t) {
        this.children = [];
        this.textContent = String(t);
    }
    appendText(t) {
        this.textContent += String(t);
    }
    empty() {
        this.children = [];
        this.textContent = "";
    }
    appendChild(child) {
        this.children.push(child);
        return child;
    }
    prepend(child) {
        this.children.unshift(child);
        return child;
    }
    insertBefore(child, ref) {
        const idx = this.children.indexOf(ref);
        if (idx >= 0) this.children.splice(idx, 0, child);
        else this.children.push(child);
        return child;
    }
    remove() {}
    play() {
        this.paused = false;
        return Promise.resolve();
    }
    pause() {
        this.paused = true;
    }
    focus() {}
    scrollTo() {}

    addEventListener(ev, fn) {
        if (!this.listeners.has(ev)) this.listeners.set(ev, []);
        this.listeners.get(ev).push(fn);
    }
    dispatchEvent(ev) {
        for (const fn of this.listeners.get(ev) ?? []) fn({ preventDefault() {}, stopPropagation() {} });
    }

    createEl(tag, opts = {}) {
        const el = new MockElement(tag);
        if (opts.cls) {
            if (Array.isArray(opts.cls)) el.addClass(...opts.cls);
            else el.addClass(opts.cls);
        }
        if (opts.text !== undefined) el.textContent = String(opts.text);
        if (opts.attr) {
            for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
        }
        this.appendChild(el);
        return el;
    }
    createDiv(opts) {
        return this.createEl("div", opts);
    }
    createSpan(opts) {
        return this.createEl("span", opts);
    }

    querySelector(sel) {
        return this.querySelectorAll(sel)[0] ?? null;
    }
    querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(",").map((s) => s.trim());
        const matchesSimple = (node, expr) => {
            const clean = expr.replace(/^:scope\s*>\s*/, "");
            const tokens = clean.split(/\s+/);
            const target = tokens[tokens.length - 1];
            const classMatches = [...target.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => m[1]);
            const tagMatch = /^[a-zA-Z0-9]+/.exec(target)?.[0];
            if (tagMatch && node.tagName !== tagMatch.toUpperCase()) return false;
            return classMatches.every((c) => node.classes.has(c));
        };
        const walk = (node) => {
            for (const child of node.children) {
                if (parts.some((p) => matchesSimple(child, p))) out.push(child);
                walk(child);
            }
        };
        walk(this);
        return out;
    }

    allText() {
        return [this.textContent, ...this.children.map((c) => c.allText())].filter(Boolean).join(" ");
    }
}

class MockTFile {
    constructor(vaultPath, absPath) {
        this.path = vaultPath;
        this.name = path.basename(vaultPath);
        this.stat = { size: fs.statSync(absPath).size };
        this._abs = absPath;
    }
}

class MockTFolder {
    constructor(vaultPath, absPath) {
        this.path = vaultPath;
        this.name = path.basename(vaultPath);
        this._abs = absPath;
    }
    get children() {
        return fs.readdirSync(this._abs).map((name) => {
            const full = path.join(this._abs, name);
            const rel = this.path ? `${this.path}/${name}` : name;
            return fs.statSync(full).isDirectory() ? new MockTFolder(rel, full) : new MockTFile(rel, full);
        });
    }
}

function setupEnvironment() {
    globalThis.document = {
        body: new MockElement("body"),
        createElement: (tag) => new MockElement(tag),
        createElementNS: (_ns, tag) => new MockElement(tag),
        querySelector: () => null,
        addEventListener: () => {},
        removeEventListener: () => {},
    };
    const makeDetached = (tag, opts = {}) => {
        const el = new MockElement(tag);
        if (opts && typeof opts === "object") {
            if (opts.cls) {
                if (Array.isArray(opts.cls)) el.addClass(...opts.cls);
                else el.addClass(opts.cls);
            }
            if (opts.text !== undefined) el.textContent = String(opts.text);
            if (opts.attr) {
                for (const [k, v] of Object.entries(opts.attr)) el.setAttribute(k, v);
            }
        }
        return el;
    };
    globalThis.createEl = makeDetached;
    globalThis.createDiv = (opts) => makeDetached("div", opts);
    globalThis.createSpan = (opts) => makeDetached("span", opts);
    globalThis.window = {
        requestAnimationFrame: (cb) => {
            cb();
            return 1;
        },
    };

    const processors = new Map();
    const postProcessors = [];
    const editorExtensions = [];
    const openedLinks = [];

    const mockObsidian = {
        Plugin: class {
            constructor(app) {
                this.app = app;
            }
            async loadData() {
                return {};
            }
            async saveData() {}
            addSettingTab() {}
            registerMarkdownCodeBlockProcessor(lang, fn) {
                processors.set(lang, fn);
            }
            registerMarkdownPostProcessor(fn) {
                postProcessors.push(fn);
                return fn;
            }
            registerEditorExtension(ext) {
                editorExtensions.push(ext);
            }
        },
        PluginSettingTab: class {
            constructor(app, plugin) {
                this.app = app;
                this.plugin = plugin;
            }
        },
        Setting: class {
            setName() { return this; }
            setDesc() { return this; }
            addDropdown() { return this; }
            addToggle() { return this; }
        },
        Component: class {
            load() {}
            unload() {}
        },
        MarkdownRenderChild: class {
            constructor(el) {
                this.containerEl = el;
            }
            onunload() {}
        },
        MarkdownView: class {},
        MarkdownRenderer: {
            async render(_app, md, el) {
                el.setText(md);
            },
        },
        TFile: MockTFile,
        TFolder: MockTFolder,
        normalizePath: (p) => p.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, ""),
        setIcon: (el, name) => {
            const svg = new MockElement("svg");
            svg.setAttribute("data-lucide", name);
            el.appendChild(svg);
        },
        loadMathJax: async () => {},
        renderMath: (tex) => {
            const el = new MockElement("mjx-container");
            el.setText(tex);
            return el;
        },
        finishRenderMath: async () => {},
        editorLivePreviewField: { id: "livePreview" },
        editorInfoField: { id: "editorInfo" },
    };

    const mockCmState = {
        StateField: {
            define: (spec) => ({ spec }),
        },
    };
    const mockCmView = {
        Decoration: {
            none: [],
            replace: (spec) => ({ range: (from, to) => ({ from, to, spec }) }),
            set: (items) => items,
        },
        EditorView: {
            decorations: { from: (f) => f },
        },
        WidgetType: class {},
    };

    const origLoad = Module._load;
    Module._load = function (request, parent, isMain) {
        if (request === "obsidian") return mockObsidian;
        if (request === "@codemirror/state") return mockCmState;
        if (request === "@codemirror/view") return mockCmView;
        return origLoad.apply(this, arguments);
    };

    const app = {
        vault: {
            getRoot: () => new MockTFolder("", VAULT),
            getAbstractFileByPath: (rel) => {
                const abs = path.join(VAULT, rel);
                if (!fs.existsSync(abs)) return null;
                return fs.statSync(abs).isDirectory() ? new MockTFolder(rel, abs) : new MockTFile(rel, abs);
            },
            getResourcePath: (file) => `app://local/${file.path}`,
            cachedRead: async (file) => fs.readFileSync(file._abs, "utf8"),
            getMarkdownFiles: () =>
                fs
                    .readdirSync(VAULT)
                    .filter((f) => f.endsWith(".md"))
                    .map((f) => new MockTFile(f, path.join(VAULT, f))),
        },
        metadataCache: {
            getFirstLinkpathDest: (name) => {
                const candidates = [name, `${name}.md`];
                for (const c of candidates) {
                    const abs = path.join(VAULT, c);
                    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return new MockTFile(c, abs);
                }
                return null;
            },
            getFileCache: () => null,
        },
        workspace: {
            openLinkText: (p) => openedLinks.push(p),
            iterateAllLeaves: () => {},
        },
    };

    const cjsRequire = Module.createRequire(import.meta.url);
    delete cjsRequire.cache[MAIN_JS];
    const mod = cjsRequire(MAIN_JS);
    const PluginClass = mod.default ?? mod;
    const plugin = new PluginClass(app);

    return { plugin, app, processors, postProcessors, editorExtensions, openedLinks };
}

test("bundled main.js loads and registers all 27 bn: block processors, post-processor, and Live Preview extension", async () => {
    assert.ok(fs.existsSync(MAIN_JS), "main.js must exist");
    const { plugin, processors, postProcessors, editorExtensions } = setupEnvironment();
    await plugin.onload();

    const expectedTags = [
        "cover", "mood", "divider", "countdown", "altitude", "latex", "link", "pdf", "voice",
        "weather", "sketch", "health", "music", "media", "podcast", "image", "file", "capit",
        "location", "route", "logger", "nestedpage", "task",
        "loggertemplate", "pagetemplate", "template-info", "page-info",
    ];
    for (const tag of expectedTags) {
        assert.ok(processors.has(`bn:${tag}`), `missing processor bn:${tag}`);
    }
    assert.equal(processors.size, expectedTags.length);
    assert.equal(postProcessors.length, 1);
    assert.equal(editorExtensions.length, 1);
});

test("all bn: fenced blocks in test-vault/All Blocks.md render cleanly without fallback errors", async () => {
    const { plugin, processors } = setupEnvironment();
    await plugin.onload();

    const md = fs.readFileSync(path.join(VAULT, "All Blocks.md"), "utf8");
    const fenceRe = /^```bn:([a-z-]+)\n([\s\S]*?)^```/gm;
    let match;
    let count = 0;

    while ((match = fenceRe.exec(md)) !== null) {
        const [, tag, body] = match;
        const proc = processors.get(`bn:${tag}`);
        if (!proc) continue; // bn:unknowntag intentionally unregistered
        count++;
        const el = new MockElement("div");
        const children = [];
        await proc(body, el, {
            sourcePath: "All Blocks.md",
            addChild: (c) => children.push(c),
        });
        assert.ok(el.hasClass("bn-container"), `bn:${tag} should add .bn-container`);
        assert.equal(el.querySelector("pre"), null, `bn:${tag} unexpectedly fell back to raw <pre>`);
    }
    assert.ok(count >= 25, `expected >= 25 rendered fenced blocks, got ${count}`);
});

test("weather renders all 4 styles (current, day, forecast with range-bar, hour) plus legacy statics", async () => {
    const { plugin, processors } = setupEnvironment();
    await plugin.onload();
    const run = async (body) => {
        const el = new MockElement("div");
        await processors.get("bn:weather")(body, el, { sourcePath: "All Blocks.md", addChild() {} });
        return el;
    };

    const forecastEl = await run(
        [
            "placeName: Tokyo",
            "style: forecast",
            "date: 2026-12-15T08:00:00.000Z",
            "temperatureC: 19",
            "condition: Clear",
            "symbolName: sun.max.fill",
            "day.1: 2026-12-15T00:00:00.000Z | 12..21 | Clear | sun.max.fill",
            "day.2: 2026-12-16T00:00:00.000Z | 10..18 | Rain | cloud.rain.fill",
            "source: user",
        ].join("\n")
    );
    assert.ok(forecastEl.querySelector(".weather-forecast"), "forecast card class");
    assert.equal(forecastEl.querySelectorAll(".forecast-day").length, 2);
    assert.equal(forecastEl.querySelectorAll(".range-bar").length, 2);
    assert.ok(forecastEl.querySelector(".weather-origin"), "user supplied badge");

    const hourEl = await run(
        [
            "style: hour",
            "hour.1: 2026-12-15T09:00:00.000Z | 18 | Clear | sun.max.fill",
            "hour.2: 2026-12-15T10:00:00.000Z | 20 | Clear | sun.max.fill",
        ].join("\n")
    );
    assert.ok(hourEl.querySelector(".weather-hourly"));
    assert.equal(hourEl.querySelectorAll(".weather-hour").length, 2);

    plugin.settings.temperatureUnit = "celsius";
    const legacyEl = await run('place: {"title":"Shanghai"}\nstatics: ./weather-statics.json');
    assert.ok(legacyEl.querySelector(".weather-current"));
    assert.match(legacyEl.allText(), /Shanghai/);
    assert.match(legacyEl.allText(), /27°/);

    plugin.settings.temperatureUnit = "fahrenheit";
    const legacyF = await run('place: {"title":"Shanghai"}\nstatics: ./weather-statics.json');
    assert.match(legacyF.allText(), /81°/);
});

test("health renders flat workout + SVG GPS route, sleep stages, complete rings, and partial activity", async () => {
    const { plugin, processors } = setupEnvironment();
    await plugin.onload();
    const run = async (body) => {
        const el = new MockElement("div");
        await processors.get("bn:health")(body, el, { sourcePath: "All Blocks.md", addChild() {} });
        return el;
    };

    const workoutEl = await run(
        [
            "workoutType: Outdoor Run",
            "workoutIcon: figure.run",
            "workoutDuration: 42",
            "workoutDistance: 7.45",
            "workoutCalories: 468",
            "workoutAverageHeartRate: 152",
            "workoutRoute: ./gps-run.json",
        ].join("\n")
    );
    assert.ok(workoutEl.querySelector(".workout-card"));
    assert.ok(workoutEl.querySelector(".workout-line svg path"), "should render SVG GPS route path");

    const sleepEl = await run("sleepTotalDuration: 27000\nsleepStageMinutes: awake=10, rem=90, core=250, deep=100");
    assert.ok(sleepEl.querySelector(".health.sleep"));
    assert.equal(sleepEl.querySelectorAll(".sleep-stage").length, 4);

    const ringsEl = await run(
        "date: 2026-12-15T00:00:00.000Z\nmoveCurrent: 520\nmoveGoal: 500\nexerciseCurrent: 35\nexerciseGoal: 30\nstandCurrent: 12\nstandGoal: 12\nstepCounting: 9000\ndistance: 6.5"
    );
    assert.ok(ringsEl.querySelector("svg.rings"), "should render 70x70 activity rings SVG");

    const partialEl = await run("date: 2026-12-15T00:00:00.000Z\nmoveCurrent: 200\nmoveGoal: 500");
    assert.ok(partialEl.querySelector(".health-partial"), "partial activity should use .health-partial");
});

test("podcast, music (3 formats), mood (flat), route (stop.N + polyline), and logger (field.N) render accurately", async () => {
    const { plugin, processors } = setupEnvironment();
    await plugin.onload();
    const run = async (tag, body) => {
        const el = new MockElement("div");
        await processors.get(`bn:${tag}`)(body, el, { sourcePath: "All Blocks.md", addChild() {} });
        return el;
    };

    const pod = await run(
        "podcast",
        "mediaType: podcast\nmediaId: ep1\ntitle: Indie Dev\nartist: Host\nviewURL: https://www.xiaoyuzhoufm.com/episode/1\nartwork: ./podcast-artwork.png"
    );
    assert.ok(pod.querySelector(".media-card"));
    assert.match(pod.allText(), /Podcast · 小宇宙/);

    const mus = await run(
        "music",
        "title: Nocturne\nartist: Chopin\nurl: https://music.163.com/song?id=1\nduration: 226\nartwork: ./music-artwork.png"
    );
    assert.match(mus.allText(), /Music · 网易云音乐/);
    assert.match(mus.allText(), /03:46/);

    const mdCard = await run(
        "mood",
        "emotion: face10\nvalence: 0.9\nlabels: Joyful, Grateful\nassociations: Travel, Work\ntext: `%Line 1\\nLine 2\ndate: 2026-12-15T08:00:00.000Z"
    );
    assert.ok(mdCard.querySelector(".block.mood"));
    assert.match(mdCard.allText(), /Very Pleasant/);
    assert.match(mdCard.allText(), /Joyful · Grateful/);
    assert.match(mdCard.allText(), /Line 1\nLine 2/);

    const rt = await run(
        "route",
        [
            "title: Tokyo Walk",
            "transport: walking",
            "distances: [1500]",
            "polyline: ./route-polyline.json",
            'stop.1: {"name":"Start","coordinate":{"latitude":35.6762,"longitude":139.6503}}',
            'stop.2: {"name":"End","coordinate":{"latitude":35.6640,"longitude":139.6982}}',
        ].join("\n")
    );
    assert.ok(rt.querySelector(".route-svg-map svg path"), "route polyline SVG");
    assert.equal(rt.querySelectorAll(".route-stop").length, 2);
    assert.match(rt.allText(), /Total Distance/);
    assert.match(rt.allText(), /1\.50 km/);

    const lg = await run(
        "logger",
        [
            "templateName: Coffee",
            "startDate: 2026-12-15T08:00:00.000Z",
            "endDate: 2026-12-15T08:45:00.000Z",
            "isAddTimeRange: true",
            'field.1: {"id":"dose","name":"Dose","type":"numerical","value":15}',
            'field.2: {"id":"iced","name":"Iced","type":"switch","value":true}',
        ].join("\n")
    );
    assert.ok(lg.querySelector(".logger-range-times"));
    assert.equal(lg.querySelectorAll(".lf-row").length, 2);
    assert.match(lg.allText(), /45m/);
});

test("placeholder-only fences render Bloomnote placeholder cards", async () => {
    const { plugin, processors } = setupEnvironment();
    await plugin.onload();

    for (const tag of ["mood", "weather", "health", "voice", "podcast", "route", "logger", "countdown"]) {
        const el = new MockElement("div");
        await processors.get(`bn:${tag}`)("placeholder: true\r\n", el, { sourcePath: "All Blocks.md", addChild() {} });
        assert.ok(el.querySelector(".placeholder-card"), `bn:${tag} placeholder: true should render .placeholder-card`);
    }
});

test("Reading View post-processor handles portable collage, link, voice, sketch, capit, nestedpage, placeholder, task, and headerless table", async () => {
    const { plugin, postProcessors } = setupEnvironment();
    await plugin.onload();
    const pp = postProcessors[0];

    const md = fs.readFileSync(path.join(VAULT, "All Blocks.md"), "utf8");
    const lines = md.split("\n");

    const findLine = (needle) => lines.findIndex((l) => l.includes(needle));

    // 1. Portable collage (`<!-- bn:collage size="medium" -->` anchored on first image line)
    const collageFirstImg = findLine("<!-- bn:collage size=\"medium\" -->") + 1;
    const collageEl = new MockElement("div");
    collageEl.createEl("p");
    await pp(collageEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: collageFirstImg, lineEnd: collageFirstImg + 5 }),
    });
    assert.ok(collageEl.querySelector(".collage"), "portable collage should render .collage");
    assert.equal(collageEl.querySelectorAll(".collage img").length, 6);

    // 2. Portable link (`[Bloomnote 官网](https://bloomnote.app)\n<!-- bn:link ... -->`)
    const linkLine = findLine("[Bloomnote 官网](https://bloomnote.app)");
    const linkEl = new MockElement("div");
    await pp(linkEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: linkLine, lineEnd: linkLine }),
    });
    assert.ok(linkEl.querySelector(".block.link.large"), "portable link should render large link card");

    // 3. Portable voice (`[产品评审语音记录](./voice-sample.wav)\n<!-- bn:voice ... -->`)
    const voiceLine = findLine("[产品评审语音记录](./voice-sample.wav)");
    const voiceEl = new MockElement("div");
    await pp(voiceEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: voiceLine, lineEnd: voiceLine }),
    });
    assert.ok(voiceEl.querySelector(".block.voice"), "portable voice should render .block.voice");
    assert.ok(voiceEl.querySelector(".voice-wave svg"), "portable voice should render SVG waveform");
    assert.equal(voiceEl.querySelectorAll(".voice-cue").length, 2, "portable voice should render 2 transcript cues");

    // 4. Portable sketch (`![](./sketch-preview.png)\n<!-- bn:sketch ... -->`)
    const sketchLine = findLine("![](./sketch-preview.png)");
    const sketchEl = new MockElement("div");
    await pp(sketchEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: sketchLine, lineEnd: sketchLine }),
    });
    assert.ok(sketchEl.querySelector(".block.sketch img.sketch-img"), "portable sketch should render preview PNG");

    // 5. Portable CapIt (`![CapIt 贴纸](./capit-sticker.png)\n<!-- bn:capit ... -->`)
    const capitLine = findLine("![CapIt 贴纸](./capit-sticker.png)");
    const capitEl = new MockElement("div");
    await pp(capitEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: capitLine, lineEnd: capitLine }),
    });
    assert.ok(capitEl.querySelector(".capit .capit-frame img"), "portable capit should render sticker");
    assert.ok(capitEl.querySelector(".capit .capit-note"), "portable capit should render note");

    // 6. Portable nestedpage (`[子页面标题](bloomnote://page/page-001)`)
    const nestedLine = findLine("[子页面标题](bloomnote://page/page-001)");
    const nestedEl = new MockElement("div");
    await pp(nestedEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: nestedLine, lineEnd: nestedLine }),
    });
    assert.ok(nestedEl.querySelector(".block.nested.bn-clickable"), "portable nestedpage should link to 子页面标题.md");

    // 7. Portable placeholder (`[bn:voice-placeholder]`)
    const phLine = findLine("[bn:voice-placeholder]");
    const phEl = new MockElement("div");
    await pp(phEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: phLine, lineEnd: phLine }),
    });
    assert.ok(phEl.querySelector(".placeholder-card.placeholder-voice"), "portable placeholder should render voice card");

    // 8. Portable timed task comment (`<!-- bn:task ... -->`)
    const taskStart = findLine("- [ ] 整理旅行照片并导出 PDF");
    const taskEnd = findLine("- [x] 已完成任务") + 1;
    const listEl = new MockElement("div");
    const ul = listEl.createEl("ul");
    for (let i = 0; i < 3; i++) {
        const li = ul.createEl("li", { cls: "task-list-item" });
        const cb = li.createEl("input", { attr: { type: "checkbox" } });
        cb.checked = i === 2;
    }
    await pp(listEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: taskStart, lineEnd: taskEnd }),
    });
    assert.equal(listEl.querySelectorAll(".bn-task-meta").length, 3);
    assert.ok(listEl.querySelector(".bn-task-chip.overdue"), "overdue task should have .overdue chip");
    assert.ok(listEl.querySelector(".bn-task-priority.priority-urgent"), "priority badge should render");

    // 9. Headerless GFM table
    const tblStart = findLine("| | |");
    const tblEl = new MockElement("div");
    const table = tblEl.createEl("table");
    const thead = table.createEl("thead");
    const tr = thead.createEl("tr");
    tr.createEl("th", { text: "" });
    tr.createEl("th", { text: "  " });
    await pp(tblEl, {
        sourcePath: "All Blocks.md",
        addChild() {},
        getSectionInfo: () => ({ text: md, lineStart: tblStart, lineEnd: tblStart + 3 }),
    });
    assert.ok(table.hasClass("bn-headerless-table"), "all-empty header without explicit comment should hide thead");
});

test("countdown singular/plural, altitude 5 styles, and Live Preview CM6 extension cursor/mode behavior", async () => {
    const { plugin, processors, editorExtensions } = setupEnvironment();
    await plugin.onload();

    const run = async (tag, body) => {
        const el = new MockElement("div");
        await processors.get(`bn:${tag}`)(body, el, { sourcePath: "All Blocks.md", addChild() {} });
        return el;
    };

    // Countdown: 1 day past -> "Already 1 day" (singular, not "days")
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const cdPast = await run(
        "countdown",
        `text: Launch\ndueDate: ${yesterday.toISOString()}\nringColor: tint5\nbackgroundImage: ./countdown-bg.png`
    );
    assert.ok(cdPast.querySelector(".countdown.has-background"));
    assert.match(cdPast.allText(), /Already 1 day\b/);

    // Altitude: style 3 with feet + mBar + decimal GPS
    const altEl = await run(
        "altitude",
        "style: 3\naltitude: 1000\npressure: 101.325\nspeed: 2.5\nlatitude: 35.6812\nlongitude: 139.7671\ngeocodeLocation: Tokyo\naltitudeUnit: feet\ngpsDisplayType: decimal\npressureUnit: mBar"
    );
    assert.ok(altEl.querySelector(".altitude.detailed"));
    assert.match(altEl.allText(), /3281 ft/);
    assert.match(altEl.allText(), /1013\.25 mBar/);
    assert.match(altEl.allText(), /35\.681200, 139\.767100/);

    // Live Preview CM6 extension: replaces portable blocks in Live Preview when cursor outside, skips when cursor inside or Source Mode
    const ext = editorExtensions[0];
    const sampleDoc = [
        "# Title",
        "[Bloomnote](https://bloomnote.app)",
        '<!-- bn:link displayMode="large" icon="./link-icon.png" -->',
        "[bn:image-placeholder]",
    ].join("\n");
    const makeFakeState = (livePreview, cursorPos) => {
        const docLines = sampleDoc.split("\n");
        const offsets = [];
        let acc = 0;
        for (const l of docLines) {
            offsets.push({ from: acc, to: acc + l.length, text: l });
            acc += l.length + 1;
        }
        return {
            doc: {
                lines: docLines.length,
                toString: () => sampleDoc,
                line: (n) => offsets[n - 1],
                sliceString: (a, b) => sampleDoc.slice(a, b),
            },
            selection: { ranges: [{ from: cursorPos, to: cursorPos }] },
            field: (f) => {
                if (f.id === "livePreview") return livePreview;
                if (f.id === "editorInfo") return { file: { path: "All Blocks.md" } };
                return null;
            },
        };
    };

    const sourceModeDecos = ext.spec.create(makeFakeState(false, 0));
    assert.equal(sourceModeDecos.length, 0, "Source Mode must produce zero decorations");

    const lpOutside = ext.spec.create(makeFakeState(true, 0));
    assert.equal(lpOutside.length, 2, "Live Preview with cursor on line 1 should decorate link + placeholder");

    const lpInsideLink = ext.spec.create(makeFakeState(true, 10));
    assert.equal(lpInsideLink.length, 1, "Live Preview with cursor inside link block must reveal raw markdown for that block");
});

test("route, location, and workout maps render OSM/HOT/OpenTopoMap Web Mercator tiles and respect offline mode", async () => {
    const { plugin, processors } = setupEnvironment();
    await plugin.onload();

    const run = async (tag, body) => {
        const el = new MockElement("div");
        await processors.get(`bn:${tag}`)(body, el, { sourcePath: "All Blocks.md", addChild() {} });
        return el;
    };

    const routeBody = [
        "title: Sai Kung Hike",
        "transport: walking",
        'stop.1: {"name":"Sai Wan","coordinate":{"latitude":22.3719,"longitude":114.3731}}',
        'stop.2: {"name":"Ham Tin","coordinate":{"latitude":22.4112,"longitude":114.3765}}',
    ].join("\n");

    // 1. Default OpenStreetMap standard tiles
    plugin.settings.mapTiles = "osm";
    const routeOsm = await run("route", routeBody);
    const osmTiles = routeOsm.querySelectorAll("img.bn-map-tile");
    assert.ok(osmTiles.length >= 2, "OSM route should render Web Mercator map tiles");
    assert.match(osmTiles[0].getAttribute("src") ?? "", /^https:\/\/tile\.openstreetmap\.org\//);
    assert.ok(routeOsm.querySelector("svg.bn-map-overlay"), "route should render aligned SVG overlay");
    assert.ok(routeOsm.querySelector(".bn-map-attribution"), "route should show map attribution");

    // 2. OpenStreetMap soft/humanitarian tiles for location
    plugin.settings.mapTiles = "hot";
    const locHot = await run("location", "title: Victoria Harbour\nsubtitle: Hong Kong\nlatitude: 22.2931\nlongitude: 114.1738");
    const hotTiles = locHot.querySelectorAll("img.bn-map-tile");
    assert.ok(hotTiles.length >= 2, "HOT location should render map tiles");
    assert.match(hotTiles[0].getAttribute("src") ?? "", /^https:\/\/[abc]\.tile\.openstreetmap\.fr\/hot\//);

    // 3. OpenTopoMap terrain tiles for workout GPS route
    plugin.settings.mapTiles = "topo";
    const workoutTopo = await run("health", "workoutType: Run\nworkoutDuration: 30\nworkoutRoute: ./gps-run.json");
    const topoTiles = workoutTopo.querySelectorAll("img.bn-map-tile");
    assert.ok(topoTiles.length >= 2, "OpenTopoMap workout route should render tiles");
    assert.match(topoTiles[0].getAttribute("src") ?? "", /^https:\/\/[abc]\.tile\.opentopomap\.org\//);

    // 4. Offline mode ("off"): zero tile images, pure SVG fallback
    plugin.settings.mapTiles = "off";
    const routeOff = await run("route", routeBody);
    assert.equal(routeOff.querySelectorAll("img.bn-map-tile").length, 0, "offline mode must not create tile images");
    assert.ok(routeOff.querySelector(".bn-map-stage.is-offline"), "offline route should mark stage as offline");
    assert.ok(routeOff.querySelector("svg.bn-map-overlay"), "offline route should still render SVG polyline & pins");

    const locOff = await run("location", "title: Victoria Harbour\nlatitude: 22.2931\nlongitude: 114.1738");
    assert.equal(locOff.querySelectorAll("img.bn-map-tile").length, 0, "offline location must not create tile images");
    assert.ok(locOff.querySelector(".map-strip"), "offline location should use grid strip fallback");
});
