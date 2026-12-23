import { afterAll,beforeAll,describe,it,expect,vi } from "vitest";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { rateLimiter } from "@/lib/rateLimit";
import User from "@/models/user.model";
import Booking from "@/models/booking.model";
import SupportCase from "@/models/supportCase.model";
import AuditLog from "@/models/auditLog.model";
import SupportVerification from "@/models/supportVerification.model";
import connectDb from "@/lib/db";
import {GET as syncCases,POST as create} from "@/app/api/support/cases/route";
import {GET as ownView,POST as ownReply} from "@/app/api/support/cases/[id]/route";
import {GET as staffView,PATCH as staffAction} from "@/app/api/support/staff/cases/[id]/route";
import {GET as recentRides} from "@/app/api/support/rides/route";
import {GET as staffConversation} from "@/app/api/support/staff/cases/[id]/conversation/route";
import {GET as staffList} from "@/app/api/support/staff/cases/route";
import {POST as changeRole} from "@/app/api/admin/support-staff/route";
import {POST as review,GET as verificationQueue} from "@/app/api/support/staff/verifications/route";
const uri=process.env.SUPPORT_FIXTURE_MONGO;
if(uri&&!/^mongodb:\/\/127\.0\.0\.1:\d+\/support_fixture(?:\?replicaSet=(?:supportfixture|jafare))?$/.test(uri)) throw new Error("Local disposable support fixture required");
const {auth}=vi.hoisted(()=>({auth:vi.fn()}));
vi.mock("@/auth",()=>({auth}));
vi.mock("@/lib/supportHint",()=>({notifySupportChanged:vi.fn().mockResolvedValue(undefined)}));
const req=(body:object={})=>new Request("http://localhost/api/support",{method:"POST",body:JSON.stringify(body)});
const ctx=(id:string)=>({params:Promise.resolve({id})});
let rider:string,driver:string,stranger:string,staff:string,otherStaff:string,admin:string,ride:string,caseId:string;
const asUser=(id:string,role="user")=>auth.mockResolvedValue({user:{id,role}});
describe.skipIf(!uri)("support endpoints on synthetic MongoDB replica",()=>{
  beforeAll(async()=>{
    vi.stubEnv("MONGODB_URI",uri!);
    expect(await connectDb()).toBeTruthy();
    await Promise.all([User.init(),Booking.init(),SupportCase.init(),AuditLog.init(),SupportVerification.init()]);
    const mk=async(role:string,name:string)=>String((await User.create({name,email:name+"@example.invalid",role,isEmailVerified:true}))._id);
    rider=await mk("user","rider");driver=await mk("vendor","driver");stranger=await mk("user","stranger");staff=await mk("support","staff");otherStaff=await mk("support","otherstaff");admin=await mk("admin","admin");
    ride=String((await Booking.create({user:rider,driver,pickupAddress:"Fixture pickup",dropAddress:"Fixture drop",pickupLocation:{coordinates:[0,0]},dropLocation:{coordinates:[0,0]},userMobileNumber:"0000000000",fare:100,status:"completed",pickupOtp:"1234"}))._id);
  },30000);
  afterAll(async()=>{await mongoose.disconnect();vi.unstubAllEnvs();});
  it("allows only participants to link a ride, and keeps each side's ticket private",async()=>{
    const body={bookingId:ride,category:"ride",subject:"Ride query",text:"Question"};
    asUser(stranger); expect((await create(req(body))).status).toBe(404);
    asUser(rider);const result=await create(req(body));expect(result.status).toBe(201);caseId=(await result.json()).ticket.id;
    asUser(driver,"vendor");expect((await ownView(req(),ctx(caseId))).status).toBe(404);expect((await create(req(body))).status).toBe(201);
    asUser(staff);expect((await create(req(body))).status).toBe(403);
  });
  it("requires claim, rejects another support worker, excludes private fields and audits reads",async()=>{
    asUser(staff,"user");expect((await staffView(req(),ctx(caseId))).status).toBe(404);
    expect((await staffAction(req({action:"claim"}),ctx(caseId))).status).toBe(200);
    asUser(otherStaff,"support");expect((await staffAction(req({action:"claim"}),ctx(caseId))).status).toBe(409);
    expect((await staffView(req(),ctx(caseId))).status).toBe(404);
    asUser(staff);const view=await staffView(req(),ctx(caseId));expect(view.status).toBe(200);
    const {ride:summary}=await view.json();expect(summary.pickupAddress).toBe("Fixture pickup");expect(summary).not.toHaveProperty("pickupOtp");expect(summary).not.toHaveProperty("userMobileNumber");expect(summary).not.toHaveProperty("pickupLocation");
    expect(await AuditLog.exists({action:"SUPPORT_RIDE_VIEW",targetId:ride})).toBeTruthy();
    expect((await staffAction(req({action:"reply",text:"Investigating"}),ctx(caseId))).status).toBe(200);
    asUser(rider);expect((await (await ownView(req(),ctx(caseId))).json()).ticket.messages).toHaveLength(2);
  });
  it("syncs only the requester-owned ticket and never serializes transcript or linked IDs in the list",async()=>{
    const url=(id:string,version?:string)=>new Request("http://localhost/api/support/cases?ticket="+id+(version?"&version="+encodeURIComponent(version):""));
    asUser(rider);const first=await (await syncCases(url(caseId))).json();
    expect(first.selected.id).toBe(caseId);expect(first.cases[0]).not.toHaveProperty("messages");expect(first.cases[0]).not.toHaveProperty("booking");expect(first.cases[0].linkedRide).toBe(true);
    const same=await (await syncCases(url(caseId,first.selected.updatedAt))).json();expect(same.selectedUnchanged).toBe(true);
    asUser(driver,"vendor");expect((await (await syncCases(url(caseId))).json()).selected).toBeNull();
    asUser(staff,"support");const scoped=await (await staffConversation(req(),ctx(caseId))).json();expect(scoped.ticket.id).toBe(caseId);expect(scoped).not.toHaveProperty("ride");
    asUser(otherStaff,"support");expect((await staffConversation(req(),ctx(caseId))).status).toBe(404);
  });
  it("retries the same requester ticket and message idempotently, preserves participant privacy",async()=>{
    asUser(rider);
    const body={category:"account",subject:"Retry fixture",text:"Initial request",requestId:"b10fbe00-0000-4000-8000-000000000001"};
    const [a,b]=await Promise.all([create(req(body)),create(req(body))]);
    expect([a.status,b.status].sort()).toEqual([200,201]);
    const first=await a.json();const second=await b.json();expect(first.ticket.id).toBe(second.ticket.id);
    expect((await create(req({...body,text:"other text"}))).status).toBe(409);
    const id=first.ticket.id;const reply={text:"Follow-up",requestId:"b10fbe00-0000-4000-8000-000000000002"};
    const result=await Promise.all([ownReply(req(reply),ctx(id)),ownReply(req(reply),ctx(id))]);
    expect(result.map(r=>r.status)).toEqual([200,200]);
    const ticket=(await (await ownView(req(),ctx(id))).json()).ticket;
    expect(ticket.messages).toHaveLength(2);expect(ticket.messages[1]).not.toHaveProperty("clientRequestId");
    expect((await ownReply(req({...reply,text:"different"}),ctx(id))).status).toBe(409);
    asUser(driver,"vendor");expect((await ownReply(req(reply),ctx(id))).status).toBe(409);
  });
  it("shows only role-owned recent trips without participants, OTP or GPS",async()=>{
    asUser(rider);const one=await (await recentRides(new Request("http://localhost/api/support/rides"))).json();
    expect(one.rides.map((r:any)=>r.id)).toContain(ride);expect(one.rides[0]).not.toHaveProperty("pickupOtp");expect(one.rides[0]).not.toHaveProperty("user");expect(one.rides[0]).not.toHaveProperty("pickupLocation");
    asUser(driver,"vendor");const driverTrips=await (await recentRides(new Request("http://localhost/api/support/rides"))).json();expect(driverTrips.rides.map((r:any)=>r.id)).toContain(ride);
    asUser(stranger);expect((await (await recentRides(new Request("http://localhost/api/support/rides"))).json()).rides).toHaveLength(0);
  });
  it("atomically resumes one active conversation per requester, trip and issue",async()=>{
    asUser(rider);rateLimiter.reset("support:create:"+rider);
    const body={bookingId:ride,issueKey:"trip_lost_item",text:"Synthetic lost item",requestId:"b10fbe00-0000-4000-8000-000000000011"};
    const [first,second]=await Promise.all([create(req(body)),create(req({...body,requestId:"b10fbe00-0000-4000-8000-000000000012"}))]);
    expect([first.status,second.status].sort()).toEqual([200,201]);
    const a=await first.json(),b=await second.json();expect(a.ticket.id).toBe(b.ticket.id);expect(a.ticket.subject).toBe("I left something behind");
    const different=await create(req({...body,issueKey:"trip_fare",requestId:"b10fbe00-0000-4000-8000-000000000013"}));expect(different.status).toBe(201);
    asUser(driver,"vendor");expect((await create(req({...body,requestId:"b10fbe00-0000-4000-8000-000000000014"}))).status).toBe(400);
    asUser(stranger);expect((await create(req({...body,requestId:"b10fbe00-0000-4000-8000-000000000015"}))).status).toBe(404);
    asUser(rider);await SupportCase.updateOne({_id:a.ticket.id},{$set:{status:"resolved"}});
    expect((await create(req({...body,requestId:"b10fbe00-0000-4000-8000-000000000016"}))).status).toBe(201);
  });
  it("does not trust an admin claim in the session when persisted role is support",async()=>{
    asUser(staff,"admin");expect((await changeRole(req({action:"grant",email:"stranger@example.invalid",reason:"fixture"}))).status).toBe(403);
    await User.updateOne({_id:stranger},{$set:{"studentVerification.status":"pending","studentVerification.documentUrl":"secret"}});
    const queue=await (await verificationQueue()).json();expect(queue.students[0].studentVerification).not.toHaveProperty("documentUrl");
    expect((await review(req({applicant:stranger,kind:"student",recommendation:"needs_more_information",reason:"Fixture"}))).status).toBe(201);
    expect((await User.findById(stranger))!.studentVerification!.status).toBe("pending");
  });
  it("denies protected rider, vendor and admin APIs even with stale ordinary/admin JWT role",async()=>{
    asUser(staff,"user");
    for (const path of ["/api/wallet","/api/partner/documents","/api/partner/bank","/api/partner/video-kyc","/api/auth/phone/link","/api/booking/create","/api/socket/token"]) {
      expect((await proxy(new NextRequest("http://localhost"+path))).status).toBe(403);
    }
    asUser(staff,"admin");
    expect((await proxy(new NextRequest("http://localhost/api/admin/support-staff"))).status).toBe(403);
    asUser(staff,"user");
    expect((await proxy(new NextRequest("http://localhost/api/support/staff/cases"))).status).toBe(200);
  });
  it("grants/revokes a verified user atomically with audit, and revocation releases active cases",async()=>{
    asUser(admin,"admin");
    const linked = await User.create({ name: "Fixture linked", email: "linked@example.invalid", role: "user", isEmailVerified: true, isMobileVerified: true, mobileNumber: "9999900001" });
    expect((await changeRole(req({action:"grant",email:"linked@example.invalid",reason:"Fixture grant"}))).status).toBe(409);
    expect((await User.findById(linked._id))!.role).toBe("user");
    expect((await changeRole(req({action:"grant",email:"stranger@example.invalid",reason:"Fixture grant"}))).status).toBe(200);
    expect((await User.findById(stranger))!.role).toBe("support");
    expect(await AuditLog.exists({targetId:stranger,action:"SUPPORT_ROLE_GRANTED"})).toBeTruthy();
    expect((await changeRole(req({action:"revoke",email:"staff@example.invalid",reason:"Fixture revoke"}))).status).toBe(200);
    expect((await SupportCase.findById(caseId))!.status).toBe("open");
    asUser(staff,"support");expect((await staffList()).status).toBe(403);
  });
});
