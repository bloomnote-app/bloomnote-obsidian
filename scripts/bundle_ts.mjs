#!/usr/bin/env node
/**
 * Pure-JS TypeScript CommonJS bundler fallback using `node_modules/typescript`.
 * Produces a single self-contained `main.js` compatible with Obsidian's plugin loader
 * when the native `esbuild` binary is unavailable.
 */

import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ENTRY = path.join(ROOT, "src", "main.ts");
const OUTFILE = path.join(ROOT, "main.js");

const EXTERNALS = new Set([
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
]);

function resolveLocal(fromFile, spec) {
    if (!spec.startsWith(".")) return null;
    const base = path.resolve(path.dirname(fromFile), spec);
    const candidates = [
        base + ".ts",
        base + ".js",
        path.join(base, "index.ts"),
        path.join(base, "index.js"),
        base,
    ];
    for (const c of candidates) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    throw new Error(`Cannot resolve '${spec}' from '${fromFile}'`);
}

function moduleId(absPath) {
    return "./" + path.relative(ROOT, absPath).split(path.sep).join("/");
}

export function bundleWithTypeScript(entry = ENTRY, outfile = OUTFILE) {
    const visited = new Map();

    function visit(absFile) {
        const id = moduleId(absFile);
        if (visited.has(id)) return;
        visited.set(id, null);

        const sourceText = fs.readFileSync(absFile, "utf8");
        const transpiled = ts.transpileModule(sourceText, {
            fileName: absFile,
            compilerOptions: {
                target: ts.ScriptTarget.ES2021,
                module: ts.ModuleKind.CommonJS,
                esModuleInterop: true,
                importHelpers: false,
                sourceMap: false,
            },
        });

        // Rewrite relative `require("...")` calls to canonical module IDs and recurse
        const depMap = new Map();
        const code = transpiled.outputText.replace(
            /\brequire\((["'])([^"']+)\1\)/g,
            (full, quote, spec) => {
                if (EXTERNALS.has(spec)) return full;
                if (!spec.startsWith(".")) return full;
                const resolved = resolveLocal(absFile, spec);
                const depId = moduleId(resolved);
                depMap.set(spec, resolved);
                return `__bn_require(${JSON.stringify(depId)})`;
            }
        );

        for (const depFile of depMap.values()) {
            visit(depFile);
        }
        visited.set(id, code);
    }

    visit(entry);

    const entryId = moduleId(entry);
    const parts = [
        "/* Bloomnote Blocks — bundled CommonJS build for Obsidian */",
        "'use strict';",
        "var __bn_modules = {",
    ];

    for (const [id, code] of visited.entries()) {
        parts.push(`  ${JSON.stringify(id)}: function(require, module, exports, __bn_require) {`);
        parts.push(code);
        parts.push("  },");
    }

    parts.push("};");
    parts.push("var __bn_cache = {};");
    parts.push("function __bn_require(id) {");
    parts.push("  if (__bn_cache[id]) return __bn_cache[id].exports;");
    parts.push("  var factory = __bn_modules[id];");
    parts.push("  if (!factory) return require(id);");
    parts.push("  var mod = { exports: {} };");
    parts.push("  __bn_cache[id] = mod;");
    parts.push("  factory(require, mod, mod.exports, __bn_require);");
    parts.push("  return mod.exports;");
    parts.push("}");
    parts.push(`module.exports = __bn_require(${JSON.stringify(entryId)});`);

    const output = parts.join("\n") + "\n";
    fs.writeFileSync(outfile, output, "utf8");
    console.log(`Bundled ${outfile} via TypeScript fallback (${visited.size} modules, ${output.length} bytes)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
    bundleWithTypeScript();
}
