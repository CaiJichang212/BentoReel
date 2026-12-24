import fs from "node:fs/promises";
import path from "node:path";
import type { Storyboard, TimelineData } from "@bentoreel/engine";
import ts from "typescript";
import type { AstViolation } from "./types.js";

const CSS_ANIMATION_PROPS = new Set([
  "transition",
  "transitionProperty",
  "transitionDuration",
  "transitionDelay",
  "transitionTimingFunction",
  "animation",
  "animationName",
  "animationDuration",
  "animationDelay",
  "animationTimingFunction",
  "animationIterationCount",
]);

const FORBIDDEN_TIMER_CALLS = new Set([
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
]);

const TAILWIND_IN_CLASSNAME_RE =
  /\b(?:animate-[A-Za-z0-9_[\]./-]+|transition(?:-[A-Za-z0-9_[\]./-]+)?)\b/g;
const TAILWIND_GENERAL_RE = /\b(?:animate|transition)-[A-Za-z0-9_-]+\b/g;
const KEYFRAMES_RE = /@keyframes\b/i;

function toPascalCase(id: string): string {
  return id
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function normalizeName(s: string): string {
  return s.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function collectTsFiles(dir: string): Promise<string[]> {
  if (!(await pathExists(dir))) {
    return [];
  }
  const results: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectTsFiles(full)));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) &&
      !entry.name.endsWith(".d.ts")
    ) {
      results.push(full);
    }
  }
  return results.sort();
}

function getPropertyChain(expr: ts.Expression): string[] | null {
  if (ts.isIdentifier(expr)) {
    return [expr.text];
  }
  if (ts.isPropertyAccessExpression(expr)) {
    const left = getPropertyChain(expr.expression);
    if (!left) return null;
    return [...left, expr.name.text];
  }
  return null;
}

function stripGlobalPrefix(chain: string[]): string[] {
  if (
    chain.length > 1 &&
    (chain[0] === "window" || chain[0] === "globalThis" || chain[0] === "self")
  ) {
    return chain.slice(1);
  }
  return chain;
}

function isInsideClassNameAttr(node: ts.Node): boolean {
  let curr: ts.Node | undefined = node.parent;
  while (curr) {
    if (ts.isJsxAttribute(curr)) {
      const attrName = curr.name.getText();
      return attrName === "className" || attrName === "class";
    }
    if (ts.isSourceFile(curr) || ts.isFunctionLike(curr)) {
      return false;
    }
    curr = curr.parent;
  }
  return false;
}

function getEnclosingComponentName(node: ts.Node): string | undefined {
  let curr: ts.Node | undefined = node.parent;
  while (curr) {
    if (ts.isFunctionDeclaration(curr) && curr.name) {
      return curr.name.text;
    }
    if (
      (ts.isArrowFunction(curr) || ts.isFunctionExpression(curr)) &&
      curr.parent &&
      ts.isVariableDeclaration(curr.parent) &&
      ts.isIdentifier(curr.parent.name)
    ) {
      return curr.parent.name.text;
    }
    curr = curr.parent;
  }
  return undefined;
}

/**
 * Parses `scenes/index.ts` (or `index.tsx`) to map imported scene files / component names
 * back to `chapterId`s (e.g. `export const scenes = { "ch01-intro": Ch01Intro }`).
 */
async function buildSceneIndexChapterMap(
  scenesDir: string,
): Promise<{
  byFilePath: Map<string, string[]>;
  bySymbolName: Map<string, string[]>;
}> {
  const byFilePath = new Map<string, string[]>();
  const bySymbolName = new Map<string, string[]>();

  const candidates = [
    path.join(scenesDir, "index.ts"),
    path.join(scenesDir, "index.tsx"),
  ];
  let indexPath: string | null = null;
  for (const c of candidates) {
    if (await pathExists(c)) {
      indexPath = c;
      break;
    }
  }
  if (!indexPath) {
    return { byFilePath, bySymbolName };
  }

  const content = await fs.readFile(indexPath, "utf-8");
  const sf = ts.createSourceFile(
    indexPath,
    content,
    ts.ScriptTarget.Latest,
    true,
    indexPath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const importByIdent = new Map<string, string>();

  const resolveImport = (spec: string): string | null => {
    if (!spec.startsWith(".")) return null;
    const base = path.resolve(path.dirname(indexPath!), spec);
    const stripped = base.replace(/\.(js|jsx|ts|tsx)$/, "");
    return stripped;
  };

  for (const stmt of sf.statements) {
    if (
      ts.isImportDeclaration(stmt) &&
      ts.isStringLiteral(stmt.moduleSpecifier) &&
      stmt.importClause
    ) {
      const targetBase = resolveImport(stmt.moduleSpecifier.text);
      if (!targetBase) continue;

      if (stmt.importClause.name) {
        importByIdent.set(stmt.importClause.name.text, targetBase);
      }
      const bindings = stmt.importClause.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) {
          importByIdent.set(el.name.text, targetBase);
        }
      }
    }
  }

  const recordMapping = (chapterId: string, componentIdent: string) => {
    const existingBySym = bySymbolName.get(componentIdent) ?? [];
    if (!existingBySym.includes(chapterId)) {
      existingBySym.push(chapterId);
      bySymbolName.set(componentIdent, existingBySym);
    }
    const targetBase = importByIdent.get(componentIdent);
    if (targetBase) {
      const existingByFile = byFilePath.get(targetBase) ?? [];
      if (!existingByFile.includes(chapterId)) {
        existingByFile.push(chapterId);
        byFilePath.set(targetBase, existingByFile);
      }
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (ts.isPropertyAssignment(prop)) {
          let keyName: string | undefined;
          if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) {
            keyName = prop.name.text;
          }
          if (keyName && ts.isIdentifier(prop.initializer)) {
            recordMapping(keyName, prop.initializer.text);
          }
        } else if (ts.isShorthandPropertyAssignment(prop)) {
          recordMapping(prop.name.text, prop.name.text);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return { byFilePath, bySymbolName };
}

function inferChapterCandidates(
  filePath: string,
  componentName: string | undefined,
  storyboard: Storyboard | undefined,
  sceneIndexMap: {
    byFilePath: Map<string, string[]>;
    bySymbolName: Map<string, string[]>;
  },
): string[] {
  const candidates = new Set<string>();
  const noExt = filePath.replace(/\.(ts|tsx|js|jsx)$/, "");
  const fileBase = path.basename(noExt);

  for (const id of sceneIndexMap.byFilePath.get(noExt) ?? []) {
    candidates.add(id);
  }
  if (componentName) {
    for (const id of sceneIndexMap.bySymbolName.get(componentName) ?? []) {
      candidates.add(id);
    }
  }

  if (storyboard) {
    for (const ch of storyboard.chapters) {
      const chNorm = normalizeName(ch.id);
      const compNorm = ch.sceneComponent
        ? normalizeName(ch.sceneComponent)
        : normalizeName(toPascalCase(ch.id));

      if (
        fileBase === ch.id ||
        normalizeName(fileBase) === chNorm ||
        normalizeName(fileBase) === compNorm
      ) {
        candidates.add(ch.id);
      }

      if (componentName) {
        const fnNorm = normalizeName(componentName);
        if (
          componentName === ch.sceneComponent ||
          fnNorm === chNorm ||
          fnNorm === compNorm
        ) {
          candidates.add(ch.id);
        }
      }
    }
  }

  return Array.from(candidates);
}

function hasAnchorInTimeline(
  timeline: TimelineData,
  key: string,
  chapterCandidates: string[],
): boolean {
  const anchors = timeline.anchors ?? {};
  if (Object.prototype.hasOwnProperty.call(anchors, key)) {
    return true;
  }

  for (const chapterId of chapterCandidates) {
    const scopedKey = `${chapterId}:${key}`;
    if (Object.prototype.hasOwnProperty.call(anchors, scopedKey)) {
      return true;
    }
  }

  const allAnchors = Object.values(anchors);
  if (chapterCandidates.length > 0) {
    for (const a of allAnchors) {
      if (
        chapterCandidates.includes(a.chapterId) &&
        (a.word === key || a.key === key || a.key === `${a.chapterId}:${key}`)
      ) {
        return true;
      }
    }
    return false;
  }

  // Fallback when file/component cannot be tied to a single chapter
  return allAnchors.some(
    (a) => a.key === key || a.key.endsWith(`:${key}`) || a.word === key,
  );
}

export async function scanEpisodeAst(options: {
  episodeDir: string;
  storyboard?: Storyboard;
  timeline?: TimelineData;
  hasTimelineFile: boolean;
}): Promise<{ violations: AstViolation[]; scannedFiles: string[] }> {
  const resolvedDir = path.resolve(options.episodeDir);
  const scenesDir = path.join(resolvedDir, "scenes");
  const coversDir = path.join(resolvedDir, "covers");

  const sceneFiles = await collectTsFiles(scenesDir);
  const coverFiles = await collectTsFiles(coversDir);
  const files = [...sceneFiles, ...coverFiles];
  const sceneIndexMap = await buildSceneIndexChapterMap(scenesDir);

  const violations: AstViolation[] = [];

  for (const absFile of files) {
    const relFile = path.relative(resolvedDir, absFile);
    const content = await fs.readFile(absFile, "utf-8");
    const sf = ts.createSourceFile(
      absFile,
      content,
      ts.ScriptTarget.Latest,
      true,
      absFile.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    const pushViolation = (
      node: ts.Node,
      rule: AstViolation["rule"],
      symbol: string,
      message: string,
    ) => {
      const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      violations.push({
        file: relFile,
        line: pos.line + 1,
        column: pos.character + 1,
        rule,
        symbol,
        message,
      });
    };

    const checkTextForAnimations = (
      node: ts.Node,
      text: string,
      inClassAttr: boolean,
    ) => {
      if (KEYFRAMES_RE.test(text)) {
        pushViolation(
          node,
          "css-animation",
          "@keyframes",
          "CSS @keyframes is forbidden in Remotion scenes/covers; drive all motion via useCurrentFrame().",
        );
      }
      if (inClassAttr) {
        const matches = text.match(TAILWIND_IN_CLASSNAME_RE);
        if (matches) {
          for (const token of new Set(matches)) {
            pushViolation(
              node,
              "tailwind-animation",
              token,
              `Tailwind animation/transition class "${token}" is forbidden in Remotion scenes/covers.`,
            );
          }
        }
      } else {
        const matches = text.match(TAILWIND_GENERAL_RE);
        if (matches) {
          for (const token of new Set(matches)) {
            pushViolation(
              node,
              "tailwind-animation",
              token,
              `Tailwind animation/transition class "${token}" is forbidden in Remotion scenes/covers.`,
            );
          }
        }
      }
    };

    const visit = (node: ts.Node) => {
      // 1. Call expressions: non-deterministic APIs, unguarded network, useAnchorFrame
      if (ts.isCallExpression(node)) {
        const rawChain = getPropertyChain(node.expression);
        if (rawChain) {
          const chain = stripGlobalPrefix(rawChain);
          const joined = chain.join(".");

          if (
            joined === "Math.random" ||
            joined === "Date.now" ||
            joined === "performance.now" ||
            joined === "crypto.randomUUID" ||
            (chain.length === 1 && FORBIDDEN_TIMER_CALLS.has(chain[0]))
          ) {
            pushViolation(
              node,
              "non-deterministic-api",
              `${joined}()`,
              `Non-deterministic or timer API "${joined}()" is forbidden in Remotion render trees; use useCurrentFrame() / random(seed).`,
            );
          } else if (joined === "fetch") {
            pushViolation(
              node,
              "unguarded-network",
              "fetch()",
              'Unguarded network call "fetch()" is forbidden inside Remotion scenes/covers; use local assets via useAssetUrl().',
            );
          } else if (
            joined === "useAnchorFrame" ||
            joined === "useAnchorFrameGlobal" ||
            (chain.length === 2 &&
              (chain[1] === "useAnchorFrame" ||
                chain[1] === "useAnchorFrameGlobal"))
          ) {
            if (options.hasTimelineFile && options.timeline) {
              const firstArg = node.arguments[0];
              if (
                firstArg &&
                (ts.isStringLiteral(firstArg) ||
                  ts.isNoSubstitutionTemplateLiteral(firstArg))
              ) {
                const anchorKey = firstArg.text;
                const enclosingName = getEnclosingComponentName(node);
                const chapterCandidates = inferChapterCandidates(
                  absFile,
                  enclosingName,
                  options.storyboard,
                  sceneIndexMap,
                );
                if (
                  !hasAnchorInTimeline(
                    options.timeline,
                    anchorKey,
                    chapterCandidates,
                  )
                ) {
                  const scopeInfo =
                    chapterCandidates.length > 0
                      ? ` (checked bare "${anchorKey}" and ${chapterCandidates
                          .map((c) => `"${c}:${anchorKey}"`)
                          .join(", ")})`
                      : ` (checked bare "${anchorKey}")`;
                  pushViolation(
                    firstArg,
                    "missing-anchor",
                    anchorKey,
                    `${joined}("${anchorKey}") references an anchor missing from audio/timeline.json${scopeInfo}.`,
                  );
                }
              }
            }
          }
        }
      }

      // 2. New expressions: zero-arg new Date(), new XMLHttpRequest(), new WebSocket()
      if (ts.isNewExpression(node)) {
        const rawChain = getPropertyChain(node.expression);
        if (rawChain) {
          const chain = stripGlobalPrefix(rawChain);
          const joined = chain.join(".");
          if (
            joined === "Date" &&
            (!node.arguments || node.arguments.length === 0)
          ) {
            pushViolation(
              node,
              "non-deterministic-api",
              "new Date()",
              "Zero-argument new Date() is non-deterministic in Remotion; pass an explicit timestamp or avoid Date().",
            );
          } else if (joined === "XMLHttpRequest" || joined === "WebSocket") {
            pushViolation(
              node,
              "unguarded-network",
              `new ${joined}()`,
              `Unguarded network API "new ${joined}()" is forbidden inside Remotion scenes/covers.`,
            );
          }
        }
      }

      // 3. CSS animation/transition style properties in object literals
      if (ts.isPropertyAssignment(node)) {
        let propName: string | undefined;
        if (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) {
          propName = node.name.text;
        }
        if (propName) {
          if (CSS_ANIMATION_PROPS.has(propName)) {
            pushViolation(
              node,
              "css-animation",
              propName,
              `CSS transition/animation property "${propName}" is forbidden in Remotion; animate with interpolate() / spring().`,
            );
          } else if (KEYFRAMES_RE.test(propName)) {
            pushViolation(
              node,
              "css-animation",
              propName,
              `CSS "@keyframes" rule "${propName}" is forbidden in Remotion.`,
            );
          }
        }
      } else if (ts.isShorthandPropertyAssignment(node)) {
        const propName = node.name.text;
        if (CSS_ANIMATION_PROPS.has(propName)) {
          pushViolation(
            node,
            "css-animation",
            propName,
            `CSS transition/animation property "${propName}" is forbidden in Remotion.`,
          );
        }
      }

      // 4. String & template literals for Tailwind animate-*/transition-* and @keyframes
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node)
      ) {
        checkTextForAnimations(node, node.text, isInsideClassNameAttr(node));
      } else if (ts.isTemplateExpression(node)) {
        const inClass = isInsideClassNameAttr(node);
        checkTextForAnimations(node.head, node.head.text, inClass);
        for (const span of node.templateSpans) {
          checkTextForAnimations(span.literal, span.literal.text, inClass);
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sf);
  }

  return {
    violations,
    scannedFiles: files.map((f) => path.relative(resolvedDir, f)),
  };
}
