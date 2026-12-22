import { expect, type Page } from "@playwright/test";

/** Wait until the main content area has rendered (lazy routes included). */
export async function waitForMain(page: Page): Promise<void> {
  await page.locator("main").waitFor({ state: "visible", timeout: 20_000 });
}

/** Assert there is no document-level horizontal overflow (mobile/tablet quality gate). */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const offenders: Array<{ tag: string; cls: string; right: number; text: string }> = [];
    const vw = window.innerWidth;
    if (doc.scrollWidth > vw + 1) {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (rect.width <= 0 || rect.height <= 0 || style.display === "none" || style.visibility === "hidden") {
          continue;
        }
        if (rect.right > vw + 1) {
          // Ignore elements clipped by an ancestor with overflow hidden/auto/scroll on the x axis.
          let clipped = false;
          let parent = el.parentElement;
          while (parent && parent !== document.body) {
            const ps = getComputedStyle(parent);
            if (/(auto|scroll|hidden|clip)/.test(ps.overflowX)) {
              clipped = true;
              break;
            }
            parent = parent.parentElement;
          }
          if (!clipped) {
            offenders.push({
              tag: el.tagName,
              cls: String(el.className).slice(0, 80),
              right: Math.round(rect.right),
              text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 50),
            });
          }
        }
        if (offenders.length >= 4) break;
      }
    }
    return { scrollWidth: doc.scrollWidth, innerWidth: vw, offenders };
  });
  expect(
    result.scrollWidth,
    `${label} overflows horizontally: scrollWidth=${result.scrollWidth}, innerWidth=${result.innerWidth}; offenders=${JSON.stringify(result.offenders)}`,
  ).toBeLessThanOrEqual(result.innerWidth + 1);
}

/** Set an input[type=range] value and fire React-compatible input/change events. */
export async function setRangeValue(page: Page, label: RegExp, value: number | string): Promise<void> {
  const range = page.getByLabel(label).first();
  await range.evaluate((el, next) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, String(next));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}
