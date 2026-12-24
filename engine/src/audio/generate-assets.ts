import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SfxKind } from "../schema/index.js";
import {
  synthesizeAmbientBgmWavBytes,
  synthesizeSfxWavBytes,
} from "./synth.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const assetsRoot = resolve(__dirname, "../../assets");

const sfxKinds: SfxKind[] = ["whoosh", "tactile", "glass", "chapter"];

export function generateBundledAudioAssets(targetRoot: string = assetsRoot): {
  sfxPaths: string[];
  bgmPath: string;
} {
  const sfxDir = resolve(targetRoot, "sfx");
  const bgmDir = resolve(targetRoot, "bgm");
  mkdirSync(sfxDir, { recursive: true });
  mkdirSync(bgmDir, { recursive: true });

  const sfxPaths: string[] = [];
  for (const kind of sfxKinds) {
    const outPath = resolve(sfxDir, `${kind}.wav`);
    writeFileSync(outPath, synthesizeSfxWavBytes(kind));
    sfxPaths.push(outPath);
  }

  const bgmPath = resolve(bgmDir, "editorial-ambient.wav");
  writeFileSync(bgmPath, synthesizeAmbientBgmWavBytes());

  return { sfxPaths, bgmPath };
}

function checkDirectRun(metaUrl: string): boolean {
  if (typeof process === "undefined" || !process.argv[1]) return false;
  const modulePath = fileURLToPath(metaUrl);
  if (resolve(process.argv[1]) === resolve(modulePath)) return true;
  try {
    return realpathSync(process.argv[1]) === realpathSync(modulePath);
  } catch {
    return false;
  }
}

const isDirectRun = checkDirectRun(import.meta.url);

if (isDirectRun) {
  const result = generateBundledAudioAssets();
  console.log("Generated bundled audio assets:", result);
}
