import { describe,expect,it } from "vitest";
import { actionsFor, filterQueue, ownershipLabel, queueCounts, safetyTopic, type QueueCase } from "@/lib/supportOpsPolicy";
import { conversation,staffConversation,staffCaseSummary } from "@/lib/supportPolicy";
const sample=(input:Partial<QueueCase>):QueueCase=>({id:"a",subject:"Trip issue",category:"ride",status:"open",requesterRole:"user",assigned:false,ownership:"unassigned",createdAt:"2026-01-01T00:00:00Z",updatedAt:"2026-01-01T00:00:00Z",...input});
describe("support operations workspace policy",()=>{
 it("counts only loaded scoped cases and distinguishes actual ownership",()=>{
   const cases=[sample({id:"a"}),sample({id:"b",status:"in_progress",assigned:true,ownership:"mine"}),sample({id:"c",status:"escalated",assigned:true,ownership:"other",issueKey:"trip_safety"}),sample({id:"d",status:"resolved",assigned:true,ownership:"mine"})];
   expect(queueCounts(cases)).toEqual({visible:4,open:1,mine:1,escalated:1,resolved:1,safety:1});
   expect(ownershipLabel(cases[2])).toBe("Another staff member");
   expect(filterQueue(cases,"mine","","updated").map(c=>c.id)).toEqual(["b"]);
   expect(filterQueue(cases,"resolved","","updated").map(c=>c.id)).toEqual(["d"]);
 });
 it("searches only supplied cases and orders safety topics without invented severity",()=>{
   const cases=[sample({id:"b",subject:"Refund",category:"payment",requesterRole:"vendor",createdAt:"2026-01-02T00:00:00Z",updatedAt:"2026-01-03T00:00:00Z"}),sample({id:"a",issueKey:"general_safety"})];
   expect(filterQueue(cases,"all","","safety").map(c=>c.id)).toEqual(["a","b"]);
   expect(filterQueue(cases,"all","jt-b","oldest","payment","vendor").map(c=>c.id)).toEqual(["b"]);
   expect(filterQueue(cases,"all","missing","updated")).toEqual([]);
   expect(safetyTopic(cases[0])).toBe(false);
 });
 it("matches the existing support state machine without giving support admin controls",()=>{
   expect(actionsFor(sample({}),false)).toEqual(["claim"]);
   expect(actionsFor(sample({status:"in_progress",assigned:true,ownership:"other"}),false)).toEqual([]);
   expect(actionsFor(sample({status:"in_progress",assigned:true,ownership:"mine"}),false)).toEqual(["reply","escalate","resolve"]);
   expect(actionsFor(sample({status:"escalated",assigned:true,ownership:"mine"}),false)).toEqual(["reply"]);
   expect(actionsFor(sample({status:"escalated",assigned:true,ownership:"other"}),true)).toEqual(["reply","resolve","release"]);
   expect(actionsFor(sample({status:"resolved",assigned:true,ownership:"mine"}),true)).toEqual([]);
 });
 it("never exposes internal staff notes in requester DTO, bounds timeline, and redacts staff identity",()=>{
   const source={_id:"case",requester:"rider",assignedTo:"staff",subject:"Fixture",messages:[{side:"requester",text:"hello",at:"now"}],
     events:Array.from({length:105},(_,i)=>({actor:i%2?"staff":"other",action:"resolve",at:"now",reason:"internal note "+i}))};
   expect(conversation(source)).not.toHaveProperty("events");expect(conversation(source)).not.toHaveProperty("reason");
   const staff=staffConversation(source,"staff");
   expect(staff.events).toHaveLength(100);expect(staff.olderEvents).toBe(5);expect(staff.ownership).toBe("mine");
   expect(staff.events[0]).toEqual({action:"resolve",at:"now",by:"You",reason:"internal note 5"});
   expect(staff.events[0]).not.toHaveProperty("actor");expect(staffCaseSummary(source,"another").ownership).toBe("other");
 });
});
