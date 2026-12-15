import esbuild from "esbuild";
import process from "process";
import { bundleWithTypeScript } from "./scripts/bundle_ts.mjs";

const prod = process.argv[2] === "production";

async function runEsbuild() {
    const context = await esbuild.context({
        entryPoints: ["src/main.ts"],
        bundle: true,
        external: [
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
        ],
        format: "cjs",
        target: "es2021",
        logLevel: "info",
        sourcemap: prod ? false : "inline",
        treeShaking: true,
        outfile: "main.js",
    });

    if (prod) {
        await context.rebuild();
        await context.dispose();
        process.exit(0);
    } else {
        await context.watch();
    }
}

try {
    await runEsbuild();
} catch (err) {
    if (prod) {
        console.warn("esbuild unavailable, falling back to pure-TypeScript CJS bundler:", err?.message ?? err);
        bundleWithTypeScript();
        process.exit(0);
    }
    throw err;
}
