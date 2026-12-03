import { expect, it } from "vitest";
import { dashContactIds } from "../src/chaser";

it("reads the people with a quote first, however long the promo list is", () => {
  const promos = Array.from({ length: 200 }, (_, i) => ({ contact_id: "p" + i }));
  const convs = [{ contact_id: "quoted", facts: { quoteId: "q1" } }, { contact_id: "chatting", facts: {} }];
  expect(dashContactIds(convs, promos, false)).toEqual(["quoted"]);
  const on = dashContactIds(convs, promos, true);
  expect(on[0]).toBe("quoted");
  expect(on.length).toBe(150);
});
