import { describe, expect, it } from "vitest";
import { emailText, parseIssue, parsePicks, renderIssue, sendDay, skipWeek, weekOf } from "../src/newsletter";
import { SITE_LINKS } from "../src/knowledge";

const RAW = JSON.stringify({ subject: "Your gutters have opinions — loud ones", preview: "Step outside and listen", signoff: "The Dunzo Gutters team", sections: [
  { heading: "The rain test", paragraphs: ["Grab a coffee. A two-story home is no harder."], bullets: ["A gurgle means a clog"], photo: 1, button: { label: "Get a quote", url: SITE_LINKS[0] } },
  { heading: "A made up link", paragraphs: ["Second section."], photo: 9, button: { label: "Click", url: "https://example.com/offer" } }] });

describe("the weekly newsletter", () => {
  it("reads the writer's answer, in house style, and only keeps approved links and real photos", () => {
    const i = parseIssue("Here you go:\n" + RAW, 2)!;
    expect(i.subject).toBe("Your gutters have opinions, loud ones");
    expect(i.sections[0].paragraphs[0]).toContain("two story home");
    expect(i.sections[0].photo).toBe(1);
    expect(i.sections[0].button?.url).toBe(SITE_LINKS[0]);
    expect(i.sections[1].photo).toBeNull();
    expect(i.sections[1].button).toBeNull();
    expect(parseIssue("nothing useful", 0)).toBeNull();
    expect(parseIssue(JSON.stringify({ subject: "One section only", sections: [{ heading: "a", paragraphs: ["b"] }] }), 0)).toBeNull();
  });
  it("builds an email with the unsubscribe link, the photo and nothing unescaped", () => {
    const i = parseIssue(RAW, 2)!;
    const html = renderIssue("dunzo", { ...i, sections: [{ ...i.sections[0], heading: "Rain <test>" }, i.sections[1]] }, [{ url: "https://img.example/p.jpg", caption: "Clean gutters" }]);
    expect(html).toContain("{{email.unsubscribe_link}}");
    expect(html).toContain("https://img.example/p.jpg");
    expect(html).toContain("Rain &lt;test&gt;");
    expect(html).not.toContain("example.com/offer");
  });
  it("picks only photos that exist, three at most", () => {
    expect(parsePicks('[{"photo":2,"caption":"Clean gutters"},{"photo":7,"caption":"x"},{"photo":1,"caption":"a"},{"photo":3,"caption":"b"},{"photo":4,"caption":"c"}]', 4).map((p) => p.photo)).toEqual([2, 1, 3]);
    expect(parsePicks("none of them", 4)).toEqual([]);
  });
  it("turns an email into plain words, and finds the Monday of the week in Sacramento", () => {
    expect(emailText("<style>p{}</style><p>Hello&nbsp;<b>there</b></p>")).toBe("Hello there");
    expect(weekOf(new Date("2026-12-03T05:00:00Z"))).toBe("2026-11-30");
    expect(weekOf(new Date("2026-12-07T17:00:00Z"))).toBe("2026-12-07");
  });
  it("knows the send day for each company and which weeks to skip", () => {
    expect(sendDay("dunzo", "2026-12-14")).toBe("Wed, Dec 16");
    expect(sendDay("lights", "2026-12-14")).toBe("Fri, Dec 18");
    expect(skipWeek("2026-12-21, 2026-12-28", "2026-12-28")).toBe(true);
    expect(skipWeek("2026-12-21,2026-12-28", "2027-01-04")).toBe(false);
    expect(skipWeek(undefined, "2026-12-14")).toBe(false);
  });
});
