import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { idempotentId, readFields, readRecipients } from "./api-rules.ts";
import { planFields } from "./autofill.ts";

const PAGE = [{ width: 612, height: 792, rotation: 0 }];
const people = [{ id: "a", name: "Ann", email: "ann@example.com" }, { id: "b", name: "Bo", email: "bo@example.com" }];

Deno.test("the same idempotency key always names the same request, per account", async () => {
  const one = await idempotentId("org-1", "order-77");
  assertEquals(one, await idempotentId("org-1", "order-77"));
  assertEquals(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.test(one), true);
  assertEquals(one === await idempotentId("org-2", "order-77"), false);
});

Deno.test("recipients need a name, a valid and unique email, and at most three people", () => {
  assertEquals(readRecipients([{ name: "Ann", email: " ANN@Example.com " }], [], () => "new").recipients, [{ id: "new", name: "Ann", email: "ann@example.com" }]);
  assertEquals(readRecipients([{ name: "", email: "x" }], []).problems.length, 2);
  assertEquals(readRecipients([{ name: "A", email: "a@b.co" }, { name: "B", email: "a@b.co" }], []).problems, ["each recipient needs a different email address"]);
  assertEquals(readRecipients([1, 2, 3, 4].map((n) => ({ name: "N", email: `n${n}@b.co` })), []).problems, ["a request can have at most 3 recipients"]);
});

Deno.test("fields use page numbers and top-left fractions; every recipient needs a signature", () => {
  const ok = readFields([
    { recipient: 1, page: 1, type: "signature", x: 0.1, y: 0.8, width: 0.3, height: 0.05 },
    { recipient: "bo@example.com", page: 1, type: "signature", x: 0.6, y: 0.8 },
    { recipient: 1, page: 1, type: "date", x: 0.1, y: 0.9 },
    { recipient: 2, page: 1, type: "checkbox", x: 0.5, y: 0.5 },
  ], people, PAGE, () => "f");
  assertEquals(ok.problems, []);
  assertEquals(ok.fields.map((f) => [f.recipient_id, f.type, f.required]), [["a", "signature", true], ["b", "signature", true], ["a", "date_signed", true], ["b", "checkbox", false]]);
  assertEquals(Math.round(ok.fields[1].w * 612), 180);   // default size when only a position is given
  assertEquals(readFields([{ recipient: 1, page: 2, type: "signature", x: 0, y: 0 }], people, PAGE).problems[0].includes("page"), true);
  assertEquals(readFields([{ recipient: 1, page: 1, type: "signature", x: 0.9, y: 0.5, width: 0.3, height: 0.1 }], people, PAGE).problems[0].includes("fit on the page"), true);
  assertEquals(readFields([{ recipient: 1, page: 1, type: "signature", x: 0.1, y: 0.1 }], people, PAGE).problems, ["bo@example.com needs at least one required signature field"]);
});

Deno.test("automatic placement covers blanks, fills the space after labels and stays on the page", () => {
  const pages = [{ page: 1, segments: [
    { id: 1, kind: "text" as const, text: "Signature:", x: 0.1, y: 0.80, w: 0.1, h: 0.015 },
    { id: 2, kind: "blank" as const, text: "", x: 0.21, y: 0.80, w: 0.3, h: 0.015 },
    { id: 3, kind: "text" as const, text: "Date:", x: 0.6, y: 0.80, w: 0.05, h: 0.015 },
    { id: 4, kind: "box" as const, text: "", x: 0.1, y: 0.5, w: 0.015, h: 0.015 },
  ] }];
  const out = planFields(pages, PAGE, [
    { segment_id: 2, placement: "on", type: "signature", signer: 1, label: "Renter signature" },
    { segment_id: 3, placement: "right_of", type: "date_signed", signer: 9, label: "Date" },
    { segment_id: 4, placement: "on", type: "checkbox", signer: 1, label: "Agree" },
    { segment_id: 2, placement: "on", type: "text", signer: 1, label: "duplicate" },
    { segment_id: 99, placement: "on", type: "text", signer: 1, label: "missing" },
  ], ["a", "b"], () => "id");
  assertEquals(out.length, 3);
  assertEquals([out[0].x, out[0].w, out[0].recipient_id], [0.21, 0.3, "a"]);
  assertEquals(Math.abs(out[0].y + out[0].h - 0.815) < 1e-4, true);             // sits on the line
  assertEquals(out[1].recipient_id, "b");                                       // signer number clamped to the last signer
  assertEquals(out.every((f) => f.x >= 0 && f.y >= 0 && f.x + f.w <= 1 && f.y + f.h <= 1), true);
});
