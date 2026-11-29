#!/usr/bin/env bun
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const assets = new URL("../../../.github/assets/", import.meta.url);
const source = new URL("banner.html", assets);
const renders = [
  { name: "banner-dark", height: 512, scale: 2, theme: "dark" },
  { name: "banner-light", height: 512, scale: 2, theme: "light" },
  { name: "social-preview", height: 640, scale: 1, theme: "dark" },
] as const;

const browser = await chromium.launch();
try {
  for (const { name, height, scale, theme } of renders) {
    const page = await browser.newPage({
      colorScheme: theme,
      deviceScaleFactor: scale,
      viewport: { height, width: 1280 },
    });
    await page.goto(source.href);
    const failedFont = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].find((font) => font.status === "error")
        ?.family;
    });
    if (failedFont) {
      throw new Error(
        `Could not load ${failedFont}. Run bun install before rendering.`
      );
    }
    await page.screenshot({
      path: fileURLToPath(new URL(`${name}.png`, assets)),
    });
    await page.close();
  }
} finally {
  await browser.close();
}
