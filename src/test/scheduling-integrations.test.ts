import { describe, expect, it } from "vitest";
import { bookingStatus, DEFAULT_RULE } from "../lib/scheduling-integrations";

describe("scheduling rules", () => {
  it("new booking types are off and use an individual waiver with a 24-hour reminder", () => {
    expect(DEFAULT_RULE).toEqual({enabled:false,template_id:null,mode:"individual",remind_hours:24});
  });
  it("group signing reports actual signature count rather than claiming all attendees signed", () => {
    expect(bookingStatus({waiver_status:"sent",mode:"group",signed_count:3})).toEqual({label:"3 signed",done:true});
    expect(bookingStatus({waiver_status:"sent",mode:"group",signed_count:0}).done).toBe(false);
  });
});
