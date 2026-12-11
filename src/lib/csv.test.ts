import { describe, expect, it } from "vitest";
import { csvCell, csvRow } from "./csv";

describe("spreadsheet export cells", () => {
  it("shows a guest-typed formula as text instead of running it", () => {
    expect(csvCell('=HYPERLINK("https://evil.example","Click")')).toBe(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
    for (const start of ["+", "-", "@", "\t", "\r"]) expect(csvCell(`${start}cmd`)).toBe(`"'${start}cmd"`);
  });
  it("leaves ordinary names, emails and empty values unchanged", () => {
    expect(csvRow(["Ann O'Neil", "ann@example.com", null, 'Say "hi"'])).toBe(`"Ann O'Neil","ann@example.com","","Say ""hi"""`);
  });
});
