import fs from "fs";
import path from "path";
import { isChromelessRoute } from "../AppShell";

const APP_DIR = path.join(process.cwd(), "src/app");

/** Error boundary that replaces the root layout, so the shell is not there. */
const OUTSIDE_SHELL = ["global-error.tsx"];

function screenFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : screenFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

function routeOf(file: string): string {
  const dir = path.dirname(path.relative(APP_DIR, file));
  return dir === "." ? "/" : `/${dir}`;
}

const inShell = screenFiles(APP_DIR)
  .filter((file) => !OUTSIDE_SHELL.includes(path.relative(APP_DIR, file)))
  .filter((file) => !isChromelessRoute(routeOf(file)))
  .map((file) => ({ name: path.relative(APP_DIR, file), source: fs.readFileSync(file, "utf8") }));

describe("pages inside the app shell", () => {
  it("finds the pages it is meant to check", () => {
    expect(inShell.length).toBeGreaterThan(100);
  });

  it("leave the <main> landmark to the shell", () => {
    expect(inShell.filter((page) => /<main[\s>]/.test(page.source)).map((page) => page.name)).toEqual([]);
  });

  it("do not pin a header over the shell's mobile menu bar", () => {
    expect(
      inShell
        .filter((page) => /<header[^>]*className="[^"]*\bsticky\b/.test(page.source))
        .map((page) => page.name),
    ).toEqual([]);
  });

  it("do not repeat the account menu's sign-out button", () => {
    expect(inShell.filter((page) => />\s*Sign out\s*</i.test(page.source)).map((page) => page.name)).toEqual([]);
  });
});
