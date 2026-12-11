import { describe, it, expect } from "vitest";
import { parseFound, quoBlocks, byCustomer, TROUBLE, type Finding } from "../src/complaints";
import type { QuoMessage } from "../src/quo";

const msg = (conv: string, dir: "incoming" | "outgoing", text: string, at = "2025-12-01T10:00:00Z"): QuoMessage =>
  ({ id: conv + text, from: dir === "incoming" ? "+19165550001" : "+19165559999", to: [dir === "incoming" ? "+19165559999" : "+19165550001"], text, conversationId: conv, direction: dir, phoneNumberId: "PN1", userId: dir === "outgoing" ? "U1" : null, createdAt: at });

describe("unhappy customers", () => {
  it("only reads conversations where the customer sounds unhappy", () => {
    const b = quoBlocks([msg("a", "incoming", "Half the lights went out and nobody called back"), msg("a", "outgoing", "So sorry, we will come out tomorrow"), msg("b", "incoming", "Thanks, see you Tuesday")], { PN1: "lights" }, { U1: "Clark" });
    expect(b.read).toBe(1);
    expect(b.refs.C1).toEqual({ phone: "+19165550001", company: "lights" });
    expect(b.text).toContain("SANTA'S LIGHTS");
    expect(TROUBLE.test("They broke my palm tree")).toBe(true);
  });
  it("keeps only well formed findings", () => {
    const f = parseFound('ok {"found":[{"ref":"C1","name":"Jo","company":"lights","grade":"f","what":"Crew snapped a palm frond","how":"No reply yet","open":true,"when":"2025-12-02","quote":"you broke it","fix":["Clark calls today","Plant a new palm"]},{"ref":"C2","grade":"Z","what":"x"}]}');
    expect(f.length).toBe(1);
    expect(f[0].grade).toBe("F");
    expect(f[0].fix).toEqual(["Clark calls today", "Plant a new palm"]);
    expect(parseFound("not json")).toEqual([]);
  });
  it("lists each customer once, worst grade first", () => {
    const base: Finding = { key: "k", company: "lights", grade: "B", what: "x", how: "y", open: false, fix: [], source: "texts", at: "" };
    const list = byCustomer([
      { ...base, phone: "+1 (916) 555-0001", grade: "B", when: "2025-01-01" },
      { ...base, phone: "+19165550001", grade: "D", open: true, when: "2025-02-01", name: "Jo" },
      { ...base, phone: "+19165550002", grade: "A" },
    ]);
    expect(list.length).toBe(2);
    expect(list[0].grade).toBe("D");
    expect(list[0].name).toBe("Jo");
    expect(list[0].issues.length).toBe(2);
  });
});
