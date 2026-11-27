export type MinorDetails = { firstName: string; lastName: string; age: string };

export const emptyMinor = (): MinorDetails => ({ firstName: "", lastName: "", age: "" });

export function minorFullName(minor: MinorDetails): string {
  return [minor.firstName.trim(), minor.lastName.trim()].filter(Boolean).join(" ");
}

export function validateMinorDetails(minor: MinorDetails): string | null {
  if (!minor.firstName.trim() || !minor.lastName.trim()) {
    return "Enter each child's first and last name, or remove the row.";
  }
  if (minorFullName(minor).length > 100) return "Name must be 100 characters or less.";
  const age = minor.age.trim();
  if (age && (!/^\d{1,2}$/.test(age) || Number(age) > 17)) {
    return "Each minor's age must be a number from 0 to 17.";
  }
  return null;
}

// Keep the existing name/age shape for PDFs, emails and older signed records.
export function serializeMinors(minors: MinorDetails[]) {
  return minors.map((minor) => ({
    name: minorFullName(minor),
    first_name: minor.firstName.trim(),
    last_name: minor.lastName.trim(),
    age: minor.age.trim(),
  }));
}