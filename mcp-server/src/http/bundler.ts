import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import * as esbuild from "esbuild";

export const SHARED_DEP_SPECIFIERS = [
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom",
  "react-dom/client",
  "remotion",
  "@remotion/media",
  "@remotion/transitions",
  "@remotion/transitions/fade",
  "@remotion/transitions/slide",
  "@remotion/transitions/wipe",
  "@remotion/paths",
  "@remotion/shapes",
  "@remotion/fonts",
  "@remotion/motion-blur",
  "@bentoreel/engine",
] as const;

export type SharedDepSpecifier = (typeof SHARED_DEP_SPECIFIERS)[number];

const SHARED_DEP_SET = new Set<string>(SHARED_DEP_SPECIFIERS);
const VALID_IDENT_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const exportKeysCache = new Map<string, string[]>();

async function getNamedExportKeys(specifier: string): Promise<string[]> {
  const cached = exportKeysCache.get(specifier);
  if (cached) return cached;

  const mod = (await import(specifier)) as Record<string, unknown>;
  const keys = Object.keys(mod).filter(
    (k) =>
      k !== "default" &&
      k !== "__esModule" &&
      VALID_IDENT_RE.test(k),
  );

  // Ensure react/jsx-runtime and react/jsx-dev-runtime always expose standard JSX factories
  if (specifier === "react/jsx-runtime") {
    for (const k of ["jsx", "jsxs", "Fragment"]) {
      if (!keys.includes(k)) keys.push(k);
    }
  } else if (specifier === "react/jsx-dev-runtime") {
    for (const k of ["jsxDEV", "Fragment"]) {
      if (!keys.includes(k)) keys.push(k);
    }
  }

  exportKeysCache.set(specifier, keys);
  return keys;
}

export function createSharedDepsPlugin(): esbuild.Plugin {
  return {
    name: "bentoreel-shared-deps",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (SHARED_DEP_SET.has(args.path)) {
          return {
            path: args.path,
            namespace: "bentoreel-shared-dep",
          };
        }
        return undefined;
      });

      build.onLoad(
        { filter: /.*/, namespace: "bentoreel-shared-dep" },
        async (args) => {
          const specifier = args.path;
          const keys = await getNamedExportKeys(specifier);
          const lines: string[] = [
            `const _dep = globalThis.__BENTOREEL_DEPS__?.[${JSON.stringify(specifier)}];`,
            `if (!_dep) { throw new Error("Missing globalThis.__BENTOREEL_DEPS__[" + ${JSON.stringify(specifier)} + "]"); }`,
            `const _default = _dep.default ?? _dep;`,
            `export default _default;`,
          ];
          for (const key of keys) {
            lines.push(
              `export const ${key} = _dep[${JSON.stringify(key)}] ?? _default?.[${JSON.stringify(key)}];`,
            );
          }
          return {
            contents: lines.join("\n"),
            loader: "js",
          };
        },
      );
    },
  };
}

export interface CompiledEpisodeBundle {
  code: string;
  revision: string;
  warnings: string[];
  hasScenes: boolean;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function resolveScenesEntryPath(episodeDir: string): Promise<string | null> {
  const candidates = [
    path.join(episodeDir, "scenes", "index.ts"),
    path.join(episodeDir, "scenes", "index.tsx"),
    path.join(episodeDir, "scenes", "index.js"),
  ];
  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Compiles `<episodeDir>/scenes/index.ts` into a self-contained ESM bundle using `esbuild`
 * with the `bentoreel-shared-deps` plugin rewriting React/Remotion/@bentoreel/engine imports
 * to `globalThis.__BENTOREEL_DEPS__[...]`. Shared by both the loopback Player server and Playwright Inspector.
 */
export async function buildEpisodeEsmBundle(
  episodeDir: string,
): Promise<CompiledEpisodeBundle> {
  const resolvedEpisodeDir = path.resolve(episodeDir);
  const scenesEntry = await resolveScenesEntryPath(resolvedEpisodeDir);

  if (!scenesEntry) {
    const emptyCode = `export const scenes = {};\nexport default scenes;\n`;
    const revision = crypto
      .createHash("sha1")
      .update(emptyCode)
      .digest("hex")
      .slice(0, 12);
    return {
      code: emptyCode,
      revision,
      warnings: [`No scenes/index.ts found in ${resolvedEpisodeDir}; using fallback scenes.`],
      hasScenes: false,
    };
  }

  const virtualEntry = [
    `import * as _scenesNs from ${JSON.stringify(scenesEntry)};`,
    `const _rawDefault = _scenesNs.default;`,
    `export const scenes =`,
    `  _scenesNs.scenes && typeof _scenesNs.scenes === "object"`,
    `    ? _scenesNs.scenes`,
    `    : _rawDefault && typeof _rawDefault === "object"`,
    `      ? _rawDefault`,
    `      : Object.fromEntries(Object.entries(_scenesNs).filter(([, v]) => typeof v === "function"));`,
    `export default scenes;`,
  ].join("\n");

  const result = await esbuild.build({
    stdin: {
      contents: virtualEntry,
      resolveDir: path.dirname(scenesEntry),
      sourcefile: "bentoreel-episode-entry.ts",
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    jsxImportSource: "react",
    sourcemap: "inline",
    plugins: [createSharedDepsPlugin()],
    logLevel: "silent",
  });

  const output = result.outputFiles?.[0];
  if (!output) {
    throw new Error(`esbuild produced no output for ${scenesEntry}`);
  }

  const code = output.text;
  const revision = crypto
    .createHash("sha1")
    .update(code)
    .digest("hex")
    .slice(0, 12);

  return {
    code,
    revision,
    warnings: result.warnings.map((w) => w.text),
    hasScenes: true,
  };
}
