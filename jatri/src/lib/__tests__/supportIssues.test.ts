import { describe,expect,it } from "vitest";
import { getSupportIssue,supportIssuesFor } from "@/lib/supportIssues";
describe("contextual support issues",()=>{
  it("separates rider fare and vendor earnings, with common nonemergency safety",()=>{
    expect(getSupportIssue("trip_fare","user",true)?.category).toBe("payment");
    expect(getSupportIssue("trip_fare","vendor",true)).toBeUndefined();
    expect(getSupportIssue("trip_driver_earnings","vendor",true)?.category).toBe("payment");
    expect(getSupportIssue("trip_driver_earnings","user",true)).toBeUndefined();
    expect(getSupportIssue("trip_safety","vendor",true)?.guidance).toContain("112");
  });
  it("does not offer trip issues without a selected ride",()=>{
    expect(getSupportIssue("trip_fare","user",false)).toBeUndefined();
    expect(getSupportIssue("general_account","user",false)).toBeDefined();
    expect(supportIssuesFor("vendor",false).every(i=>!i.ride)).toBe(true);
  });
});
