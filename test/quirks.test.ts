import { describe, expect, it } from "vitest";
import { parseQuirks, quirkNote, NOTE_HEAD } from "../src/quirks";

describe("quirks", () => {
  it("reads the model's JSON and drops anything unknown", () => {
    const q = parseQuirks('```json\n{"quirks":[{"kind":"hoa","text":"HOA wants lights down by Jan 10","by":"2027-01-10"},{"kind":"bogus","text":"x"},{"kind":"days","text":"Home on weekends only","days":["Sat","Sun","Funday"]}]}\n```');
    expect(q).toHaveLength(2);
    expect(q[0].by).toBe("2027-01-10");
    expect(q[1].days).toEqual(["Sat", "Sun"]);
  });
  it("gives nothing for no JSON", () => expect(parseQuirks("nothing here")).toEqual([]));
  it("writes one note with a line per quirk", () => {
    expect(quirkNote([{ kind: "pets", text: "Dog in the side yard" }])).toBe(NOTE_HEAD + "\n- Dog in the side yard");
  });
});
