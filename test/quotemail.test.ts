import { expect, it } from "vitest";
import { quoteMailHtml } from "../src/quotemail";

it("writes the quote email in house style and keeps the link whole", () => {
  const html = quoteMailHtml("lights", "Dana Marie", "https://clienthub.getjobber.com/client_hubs/abc/quotes/1");
  expect(html).toContain("Hi Dana,");
  expect(html).toContain('href="https://clienthub.getjobber.com/client_hubs/abc/quotes/1"');
  expect(html).toContain("The Santa's Lights team");
  expect(html.replace(/<[^>]+>/g, " ")).not.toMatch(/[‒-―]|\w-\w/);
  expect(quoteMailHtml("lights", null, "https://x.example/q")).toContain("Hi, your quote");
});
