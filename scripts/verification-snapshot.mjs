import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const excludedDirectories = new Set([
  ".git",
  ".claude",
  ".agents",
  ".codex",
  ".augment",
  ".github",
  ".next",
  ".expo",
  ".worktrees",
  ".temp",
  ".playwright-mcp",
  "node_modules",
  "docs",
  "coverage",
  "test-results",
  "playwright-report",
]);
// Root agent checkpoints do not change the application being verified.
const excludedFiles = new Set([
  "context-recovery.md",
  "TASK_TRACKER.md",
  "dogfood-report.json",
]);

function sourceFiles(projectRoot) {
  return [
    ...new Set(
      execFileSync(
        "git",
        ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
        { cwd: projectRoot, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
      )
        .split("\0")
        .filter(Boolean),
    ),
  ]
    .filter((name) => {
      const parts = name.split("/");
      if (isAbsolute(name) || parts.includes(".."))
        throw new Error("Unsafe runtime source path");
      return (
        !parts.some(
          (part) => part.startsWith(".env") || excludedDirectories.has(part),
        ) &&
        !excludedFiles.has(name) &&
        lstatSync(join(projectRoot, name), { throwIfNoEntry: false }) !== undefined
      );
    })
    .sort();
}

function sourceState(projectRoot, destination) {
  const hash = createHash("sha256");
  for (const name of sourceFiles(projectRoot)) {
    const path = join(projectRoot, name);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Runtime source must be a regular project file: ${name}`);
    }
    const canonical = realpathSync(path);
    const within = relative(realpathSync(projectRoot), canonical);
    if (
      within === ".." ||
      within.startsWith(`..${sep}`)
    ) {
      throw new Error(`Runtime source must be a regular project file: ${name}`);
    }
    const content = readFileSync(path);
    hash.update(JSON.stringify([name, stat.mode & 0o777, content.length]));
    hash.update(content);
    if (destination) {
      const target = join(destination, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, { flag: "wx", mode: stat.mode & 0o777 });
      chmodSync(target, stat.mode & 0o777);
    }
  }
  return hash.digest("hex");
}

export function runtimeSourceDigest(projectRoot) {
  return sourceState(resolve(projectRoot));
}

function copyDependencies(dependencyRoot, destination) {
  const canonicalRoot = realpathSync(dependencyRoot);
  if (!lstatSync(canonicalRoot).isDirectory())
    throw new Error("Dependency root must be a directory");

  function copy(source, target) {
    const stat = lstatSync(source);
    if (stat.isSymbolicLink()) {
      let resolved;
      try {
        resolved = realpathSync(source);
      } catch {
        throw new Error("Dependency link must resolve within its dependency tree");
      }
      const within = relative(canonicalRoot, resolved);
      if (isAbsolute(within) || within === ".." || within.startsWith(`..${sep}`))
        throw new Error("Dependency link must resolve within its dependency tree");
      symlinkSync(relative(dirname(target), join(destination, within)), target);
    } else if (stat.isDirectory()) {
      mkdirSync(target, { recursive: true });
      for (const name of readdirSync(source))
        copy(join(source, name), join(target, name));
      chmodSync(target, stat.mode & 0o777);
    } else if (stat.isFile()) {
      copyFileSync(source, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
      chmodSync(target, stat.mode & 0o777);
    } else {
      throw new Error("Dependency entry must be a file, directory, or internal link");
    }
  }

  copy(canonicalRoot, destination);
}

// Next forcibly reloads dotenv while serving. Keep its entire working directory
// independent of the developer checkout, including files created after startup.
export function createRuntimeSnapshot({ projectRoot }) {
  projectRoot = resolve(projectRoot);
  const snapshotRoot = mkdtempSync(
    join(tmpdir(), "fynvita-verification-source-"),
  );
  try {
    const digest = sourceState(projectRoot, snapshotRoot);
    if (sourceState(projectRoot) !== digest)
      throw new Error("Source changed while creating runtime snapshot");
    for (const directory of ["node_modules", "mobile-app/node_modules"]) {
      const dependencyRoot = join(projectRoot, directory);
      if (!lstatSync(dependencyRoot, { throwIfNoEntry: false })) continue;
      const target = join(snapshotRoot, directory);
      mkdirSync(dirname(target), { recursive: true });
      copyDependencies(dependencyRoot, target);
    }
    if (sourceState(projectRoot) !== digest)
      throw new Error("Source changed while creating runtime snapshot");
    return {
      root: snapshotRoot,
      digest,
      assertCurrent() {
        if (sourceState(projectRoot) !== digest) {
          throw new Error(
            "Source changed since runtime startup; restart verification runtime before collecting evidence",
          );
        }
      },
      dispose() {
        rmSync(snapshotRoot, { recursive: true, force: true });
      },
    };
  } catch (error) {
    rmSync(snapshotRoot, { recursive: true, force: true });
    throw error;
  }
}
