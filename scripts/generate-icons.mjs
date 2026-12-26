import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
const svg = await readFile("apps/web/public/icon.svg", "utf8");
const browser = await chromium.launch();
for (const size of [192, 512]) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<style>body{margin:0}svg{width:100vw;height:100vh}</style>${svg}`,
  );
  await page.screenshot({ path: `apps/web/public/icon-${size}.png` });
  await page.close();
}
await browser.close();
