import { expect, it } from "vitest";
import { deadlineFor, lastDeadline, promoDeadline, withDeadline } from "../src/deadline";
import { withPromoNote } from "../src/batch";

const steps = "2026-12-13:2026-12-31,2027-01-05:2027-01-31";
const body = "Hi Pat, it's Clark from Dunzo Gutters. We're running a gutter cleaning Winter Ready special through Dec 15.\n1 story: $219\nReply STOP to opt out.";

it("gives later sends a later deadline", () => {
  expect(promoDeadline("2026-12-15", steps, "2026-12-12")).toBe("2026-12-15");
  expect(promoDeadline("2026-12-15", steps, "2026-12-13")).toBe("2026-12-31");
  expect(promoDeadline("2026-12-15", steps, "2027-01-05")).toBe("2027-01-31");
  expect(promoDeadline("2026-12-15", "", "2027-01-05")).toBe("2026-12-15");
  expect(lastDeadline("2026-12-15", steps)).toBe("2027-01-31");
});

it("rewrites the date in the text and adds nothing else", () => {
  const t = withDeadline(body, "2027-01-31");
  expect(t).toContain("special through Jan 31.");
  expect(t).not.toContain("Dec 15");
  expect(withPromoNote(t, "Price good through January 31.")).toBe(t);
  expect(withDeadline(body, "2026-12-15")).toBe(body);
});

it("reads the right year from the text the customer got", () => {
  expect(deadlineFor("special through Jan 31.", null, new Date("2026-12-20T12:00:00Z"))).toBe("2027-01-31");
  expect(deadlineFor("special through Dec 31.", null, new Date("2027-01-06T12:00:00Z"))).toBe("2026-12-31");
  expect(deadlineFor("special through Dec 15.", null, new Date("2026-12-01T12:00:00Z"))).toBe("2026-12-15");
});
