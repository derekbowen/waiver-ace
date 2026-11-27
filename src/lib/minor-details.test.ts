import { describe, expect, it } from "vitest";
import { emptyMinor, serializeMinors, validateMinorDetails } from "./minor-details";

describe("family signing names", () => {
  it("requires separate first and last names for every added child", () => {
    expect(validateMinorDetails(emptyMinor())).not.toBeNull();
    expect(validateMinorDetails({ firstName: "Emma", lastName: "", age: "8" })).not.toBeNull();
    expect(validateMinorDetails({ firstName: "", lastName: "Miller", age: "8" })).not.toBeNull();
    expect(validateMinorDetails({ firstName: "Emma", lastName: "Miller", age: "8" })).toBeNull();
  });
  it("preserves multiple children together in the existing signature format", () => {
    expect(serializeMinors([
      { firstName: " Emma ", lastName: " Miller ", age: "8" },
      { firstName: "Liam", lastName: "García López", age: "5" },
    ])).toEqual([
      { name: "Emma Miller", first_name: "Emma", last_name: "Miller", age: "8" },
      { name: "Liam García López", first_name: "Liam", last_name: "García López", age: "5" },
    ]);
  });
  it("retains the under-18 age rule and permits optional ages", () => {
    const child = { firstName: "Emma", lastName: "Miller", age: "" };
    for (const age of ["", "0", "17"]) expect(validateMinorDetails({ ...child, age })).toBeNull();
    for (const age of ["18", "-1", "1.5"]) expect(validateMinorDetails({ ...child, age })).not.toBeNull();
  });
});