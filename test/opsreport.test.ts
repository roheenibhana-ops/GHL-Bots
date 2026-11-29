import { expect, it } from "vitest";
import { nextStep } from "../src/opsreport";
import { cleanCard } from "../src/reportcard";

const card = cleanCard({ grades: { gutters: "A" }, recommendations: [{ area: "Gutters", actions: ["Clean"] }] });
const base = { id: "x", project_id: "p", project_name: "Job", address: null, front: null, back: null, card, flags: [], created_at: "", updated_at: "" };

it("says what each card is waiting on, in order", () => {
  expect(nextStep({ ...base, status: "draft" } as never).step).toBe("Checked");
  expect(nextStep({ ...base, status: "checked" } as never).step).toBe("Photos");
  const photos = [{ id: "1", chosen: true }];
  expect(nextStep({ ...base, status: "checked", job_photos: photos } as never).step).toBe("Priced");
  const facts = { stories: 1, homeSqft: 2000 };
  expect(nextStep({ ...base, status: "checked", job_photos: photos, quote_facts: facts } as never).step).toBe("Link approved");
  expect(nextStep({ ...base, status: "checked", job_photos: photos, quote_facts: facts, shared: true } as never).step).toBe("Draft quote");
  expect(nextStep({ ...base, status: "checked", job_photos: photos, quote_facts: facts, shared: true, quote: { id: "q", quoteNumber: "1" } } as never).step).toBe(null);
});
