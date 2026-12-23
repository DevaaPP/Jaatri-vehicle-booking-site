import { describe,it,expect } from "vitest";
import { caseScope,caseListScope,conversation,rideSummary,ownBooking,validId } from "../supportPolicy";
describe("support permissions",()=>{
  it("scopes support to assigned active cases, not arbitrary rides",()=>{
    expect(caseScope("case","support","agent")).toEqual({_id:"case",assignedTo:"agent",status:{$in:["in_progress","escalated"]}});
    expect(caseScope("case","admin","admin")).toEqual({_id:"case"});
    expect(caseListScope("support","agent")).toEqual({$or:[{status:"open",assignedTo:null},{assignedTo:"agent",status:{$in:["in_progress","escalated"]}}]});
    expect(ownBooking("ride","owner")).toEqual({_id:"ride",$or:[{user:"owner"},{driver:"owner"}]});
  });
  it("excludes all secret and unrelated ride fields",()=>{
    const ride={_id:"ride",fare:12,status:"completed",paymentStatus:"success",pickupAddress:"pickup",dropAddress:"drop",pickupOtp:"secret",userMobileNumber:"secret",pickupLocation:{coordinates:[0,0]},driver:"id",shareToken:"secret",settlementStatus:"success"};
    expect(rideSummary(ride,"payment")).toEqual({_id:"ride",fare:12,status:"completed",paymentStatus:"success"});
    expect(rideSummary(ride,"ride")).toEqual({_id:"ride",fare:12,status:"completed",paymentStatus:"success",pickupAddress:"pickup",dropAddress:"drop"});
  });
  it("strips staff and customer identity from transcript",()=>{
    expect(conversation({_id:"ticket",requester:"requester",assignedTo:"agent",messages:[{side:"staff",text:"hi",author:"secret",at:"today"}]}).messages).toEqual([{side:"staff",text:"hi",at:"today"}]);
    expect(validId("abc")).toBe(false);
  });
});
