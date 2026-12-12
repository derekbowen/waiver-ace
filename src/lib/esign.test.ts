import { describe, expect, it } from "vitest";
import {
  ESIGN_COST, ESIGN_MAX_RECIPIENTS, canAffordEsign, clampBox, createField, displaySize, fieldProblems, moveBox, pruneFields,
  recipientProblems, resizeBox, type EsignField, type EsignRecipient,
} from "./esign";

const letter = { width: 612, height: 792, rotation: 0 };
const ann: EsignRecipient = { id: "a", name: "Ann Lee", email: "ann@example.com" };
const bob: EsignRecipient = { id: "b", name: "Bob Ray", email: "bob@example.com" };
const sig = (recipient_id: string, over: Partial<EsignField> = {}): EsignField =>
  ({ ...createField("signature", recipient_id, 1, letter, { x: 0.5, y: 0.5 }, `f-${recipient_id}`), ...over });

describe("e-signature pricing", () => {
  it("costs 5 credits per request with up to 3 recipients", () => {
    expect(ESIGN_COST).toBe(5);
    expect(ESIGN_MAX_RECIPIENTS).toBe(3);
  });
  it("needs the full 5 credits available to send", () => {
    expect(canAffordEsign({ credits: 5, cost: ESIGN_COST })).toBe(true);
    expect(canAffordEsign({ credits: 4, cost: ESIGN_COST })).toBe(false);
    expect(canAffordEsign({ credits: 0, cost: ESIGN_COST, unlimited: true })).toBe(true);
  });
});

describe("field positions are independent of screen size", () => {
  it("stores a new field as fractions of the page, centred where it was dropped", () => {
    const f = createField("signature", "a", 1, letter, { x: 0.5, y: 0.5 });
    expect(f.w).toBeCloseTo(180 / 612, 4);
    expect(f.h).toBeCloseTo(44 / 792, 4);
    expect(f.x + f.w / 2).toBeCloseTo(0.5, 4);
    expect(f.y + f.h / 2).toBeCloseTo(0.5, 4);
  });
  it("gives the same physical size on a landscape or rotated page", () => {
    expect(displaySize({ width: 612, height: 792, rotation: 90 })).toEqual({ width: 792, height: 612 });
    expect(displaySize({ width: 612, height: 792, rotation: 180 })).toEqual({ width: 612, height: 792 });
    const rotated = createField("signature", "a", 1, { width: 612, height: 792, rotation: 270 }, { x: 0.5, y: 0.5 });
    expect(rotated.w * 792).toBeCloseTo(180, 2);
    expect(rotated.h * 612).toBeCloseTo(44, 2);
  });
  it("keeps a field dropped at the corner fully on the page", () => {
    const f = createField("signature", "a", 1, letter, { x: 1, y: 1 });
    expect(f.x + f.w).toBeLessThanOrEqual(1);
    expect(f.y + f.h).toBeLessThanOrEqual(1);
    expect(createField("text", "a", 1, letter, { x: 0, y: 0 })).toMatchObject({ x: 0, y: 0 });
  });
  it("cannot be moved or stretched off the page", () => {
    const box = { x: 0.8, y: 0.8, w: 0.1, h: 0.1 };
    expect(moveBox(box, 0.5, 0.5)).toMatchObject({ x: 0.9, y: 0.9 });
    expect(moveBox(box, -2, -2)).toMatchObject({ x: 0, y: 0 });
    expect(resizeBox(box, 0.5, 0.5)).toEqual({ x: 0.8, y: 0.8, w: 0.2, h: 0.2 });
  });
  it("cannot be shrunk to nothing", () => {
    const tiny = resizeBox({ x: 0.1, y: 0.1, w: 0.1, h: 0.1 }, -1, -1);
    expect(tiny.w).toBeGreaterThan(0.01);
    expect(tiny.h).toBeGreaterThan(0.01);
    expect(clampBox({ x: 0.5, y: 0.5, w: 0, h: 0 }).w).toBeGreaterThan(0);
  });
});

describe("recipients", () => {
  it("accepts one to three named recipients with different emails", () => {
    expect(recipientProblems([ann, bob])).toEqual([]);
  });
  it("requires at least one and at most three", () => {
    expect(recipientProblems([])).toContain("Add at least one recipient.");
    expect(recipientProblems([ann, bob, { ...ann, id: "c", email: "c@example.com" }, { ...ann, id: "d", email: "d@example.com" }]))
      .toContain("A request can have up to 3 recipients.");
  });
  it("requires a name and a valid email for each", () => {
    expect(recipientProblems([{ id: "x", name: " ", email: "nope" }])).toEqual(["Recipient 1 needs a full name.", "Recipient 1 needs a valid email address."]);
  });
  it("treats the same email in different capitals as a duplicate", () => {
    expect(recipientProblems([ann, { ...bob, email: " ANN@Example.com" }])).toContain("Each recipient needs a different email address.");
  });
});

describe("ready to send", () => {
  it("needs a required signature field for every recipient", () => {
    expect(fieldProblems([ann, bob], [sig("a")])).toEqual(["Bob Ray needs a required signature field."]);
    expect(fieldProblems([ann, bob], [sig("a"), sig("b")])).toEqual([]);
  });
  it("does not count an optional signature or another kind of field", () => {
    expect(fieldProblems([ann], [sig("a", { required: false })])).toHaveLength(1);
    expect(fieldProblems([ann], [sig("a", { type: "initials" })])).toHaveLength(1);
  });
  it("drops fields of a removed recipient or a page the new document lacks", () => {
    expect(pruneFields([sig("a"), sig("b"), sig("a", { id: "p3", page: 3 })], [ann], 2).map((f) => f.id)).toEqual(["f-a"]);
  });
});

describe("starting from a saved template", () => {
  it("gives each signer position a blank recipient and hands them the template's fields", async () => {
    const { seedFromTemplate } = await import("./esign");
    let n = 0;
    const seeded = seedFromTemplate({
      id: "t", name: "Kayak agreement", signers: 2, signing_order: "parallel", message: null, expires_in_days: 14,
      fields: [
        { signer: 1, page: 1, type: "signature", x: 0.1, y: 0.8, w: 0.3, h: 0.05, required: true, label: null },
        { signer: 2, page: 2, type: "date_signed", x: 0.6, y: 0.8, w: 0.2, h: 0.03, required: true, label: "Date" },
        { signer: 3, page: 1, type: "text", x: 0, y: 0, w: 0.1, h: 0.1, required: false, label: null },   // no such signer: dropped
      ],
    }, () => `id-${++n}`);
    expect(seeded.recipients).toEqual([{ id: "id-1", name: "", email: "" }, { id: "id-2", name: "", email: "" }]);
    expect(seeded.fields.map((f) => [f.recipient_id, f.type, f.page, f.label])).toEqual([["id-1", "signature", 1, ""], ["id-2", "date_signed", 2, "Date"]]);
  });
  it("automatic field placement costs 10 credits", async () => {
    const { ESIGN_AUTOFILL_COST } = await import("./esign");
    expect(ESIGN_AUTOFILL_COST).toBe(10);
  });
});
