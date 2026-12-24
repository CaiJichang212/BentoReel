import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

async function isExecutableFile(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function findPlaywrightChromium(cacheDir: string): Promise<string | null> {
  try {
    const entries = await fs.readdir(cacheDir, { withFileTypes: true });
    const sorted = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .reverse();

    for (const dirName of sorted) {
      if (
        !dirName.startsWith("chromium") &&
        !dirName.startsWith("chrome")
      ) {
        continue;
      }
      const base = path.join(cacheDir, dirName);
      const candidates = [
        path.join(
          base,
          "chrome-mac-arm64",
          "Google Chrome for Testing.app",
          "Contents",
          "MacOS",
          "Google Chrome for Testing",
        ),
        path.join(
          base,
          "chrome-mac",
          "Chromium.app",
          "Contents",
          "MacOS",
          "Chromium",
        ),
        path.join(
          base,
          "chrome-headless-shell-mac-arm64",
          "chrome-headless-shell",
        ),
        path.join(base, "chrome-mac-arm64", "chrome-headless-shell"),
        path.join(base, "chrome-linux", "chrome"),
        path.join(base, "chrome-linux64", "chrome"),
      ];
      for (const candidate of candidates) {
        if (await isExecutableFile(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // ignore missing cache dir
  }
  return null;
}

async function findRemotionBrowser(): Promise<string | null> {
  const candidates = [
    path.join(process.cwd(), "node_modules", ".remotion"),
    path.join(os.homedir(), ".remotion"),
  ];
  for (const root of candidates) {
    try {
      const entries = await fs.readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const sub = path.join(root, entry.name);
        const subFiles = [
          path.join(sub, "chrome-headless-shell"),
          path.join(sub, "chrome-headless-shell-mac-arm64", "chrome-headless-shell"),
          path.join(sub, "chrome"),
        ];
        for (const f of subFiles) {
          if (await isExecutableFile(f)) {
            return f;
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Resolves an offline-available Chromium/Chrome executable path without triggering
 * network downloads during headless render or DOM inspection.
 */
export async function resolveBrowserExecutable(): Promise<string | null> {
  const envPath = process.env.BENTOREEL_BROWSER_EXECUTABLE?.trim();
  if (envPath && (await isExecutableFile(envPath))) {
    return envPath;
  }

  const remotionBin = await findRemotionBrowser();
  if (remotionBin) return remotionBin;

  const macPlaywrightCache = path.join(
    os.homedir(),
    "Library",
    "Caches",
    "ms-playwright",
  );
  const pwMac = await findPlaywrightChromium(macPlaywrightCache);
  if (pwMac) return pwMac;

  const linuxPlaywrightCache = path.join(
    os.homedir(),
    ".cache",
    "ms-playwright",
  );
  const pwLinux = await findPlaywrightChromium(linuxPlaywrightCache);
  if (pwLinux) return pwLinux;

  const systemCandidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  for (const candidate of systemCandidates) {
    if (await isExecutableFile(candidate)) {
      return candidate;
    }
  }

  return null;
}
