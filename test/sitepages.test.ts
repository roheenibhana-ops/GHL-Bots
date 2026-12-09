import { describe, expect, it } from "vitest";
import { pickPages, readPage } from "../src/sitepages";

describe("the website reader", () => {
  it("reads the title, description and main text, without menus or scripts", () => {
    const html = `<html><head><title>Permanent Lighting on a Craftsman</title><meta name="description" content="How a permanent system is wired."></head><body><nav>Home About</nav><main><h1>The install</h1><p>Hidden control box &amp; T connectors.</p><script>x()</script></main><footer>Call us</footer></body></html>`;
    const p = readPage(html);
    expect(p.t).toBe("Permanent Lighting on a Craftsman");
    expect(p.d).toBe("How a permanent system is wired.");
    expect(p.x).toContain("Hidden control box & T connectors");
    expect(p.x).not.toMatch(/Home About|Call us|x\(\)/);
  });
  it("picks the pages that match what the customer is talking about", () => {
    const pages = {
      "https://s.com/blog/minleon-vs-others": { t: "Minleon versus other permanent lights", d: "Comparing permanent lighting systems", x: "Minleon controllers and pixels", at: 0 },
      "https://s.com/gallery": { t: "Gallery", d: "Real jobs", x: "photos", at: 0 },
    };
    const top = pickPages(pages, "I want to look into the Minleon lights a bit more, there are different permanent lighting systems");
    expect(top[0].url).toBe("https://s.com/blog/minleon-vs-others");
    expect(top.some((t) => t.url.endsWith("/gallery"))).toBe(false);
    expect(pickPages(pages, "ok thanks")).toEqual([]);
  });
});
