import { afterAll,beforeAll,describe,it,expect,vi } from "vitest";
import mongoose from "mongoose";
import User from "@/models/user.model";
import Vehicle from "@/models/vehicle.model";
import VehicleDocument from "@/models/vehicleDocument.model";
import PartnerBank from "@/models/partnerBank.model";
import AuditLog from "@/models/auditLog.model";
import Evidence from "@/models/studentPrivateEvidence.model";
import Claim from "@/models/studentIdentityClaim.model";
import VendorEvidence from "@/models/vendorVerificationEvidence.model";
import connectDb from "@/lib/db";
import {POST as upload} from "@/app/api/user/student-evidence/route";
import {POST as submit} from "@/app/api/user/verify-student/route";
import {GET as viewEvidence} from "@/app/api/support/staff/verifications/[id]/evidence/route";
import {POST as decide} from "@/app/api/support/staff/verifications/[id]/decision/route";
import {GET as queue} from "@/app/api/support/staff/verifications/route";
const uri=process.env.SUPPORT_FIXTURE_MONGO;
if(uri&&!/^mongodb:\/\/127\.0\.0\.1:\d+\/support_fixture(?:\?replicaSet=(?:supportfixture|jafare))?$/.test(uri)) throw new Error("Local disposable support fixture required");
const {auth}=vi.hoisted(()=>({auth:vi.fn()}));
vi.mock("@/auth",()=>({auth}));
const req=(body:object={})=>new Request("http://localhost/api/support",{method:"POST",body:JSON.stringify(body)});
const ctx=(id:string)=>({params:Promise.resolve({id})});
const asUser=(id:string,role="user")=>auth.mockResolvedValue({user:{id,role}});
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Vs0AAAAASUVORK5CYII=","base64");
const fileReq=(bytes=image,mime="image/png")=>{const f=new FormData();f.append("evidence",new Blob([Uint8Array.from(bytes)],{type:mime}),"fixture.png");return new Request("http://localhost/api/user/student-evidence",{method:"POST",body:f});};
let reviewer:string,otherReviewer:string,student:string,otherStudent:string,vendor:string,evidenceId:string,version:string;
const validReason="Independently checked current enrollment";
const currentVersion=async(id:string)=>(await User.findById(id))!.updatedAt.toISOString();
const studentDecision=(id:string,version:string,extras:object={})=>decide(req({kind:"student",decision:"approve",version,reason: validReason,confirmed:true,issuerReference:"FIXTURE-REGISTRAR-123",...extras}),ctx(id));
describe.skipIf(!uri)("evidence-bound support verification decisions",()=>{
  beforeAll(async()=>{
    vi.stubEnv("MONGODB_URI",uri!);
    expect(await connectDb()).toBeTruthy();
    await Promise.all([User.init(),Evidence.init(),Claim.init(),AuditLog.init(),Vehicle.init(),VehicleDocument.init(),PartnerBank.init(),VendorEvidence.init()]);
    const make=async(role:string,name:string)=>String((await User.create({name,email:name+"@example.invalid",role,isEmailVerified:true}))._id);
    reviewer=await make("support","verification-reviewer");otherReviewer=await make("support","verification-reviewer2");
    student=await make("user","verification-student");otherStudent=await make("user","verification-stranger");vendor=await make("vendor","verification-vendor");
  },30000);
  afterAll(async()=>{await mongoose.disconnect();vi.unstubAllEnvs();});
  it("validates upload types, binds evidence to one applicant, hides private evidence from list",async()=>{
    asUser(student);
    expect((await upload(fileReq(Buffer.from("wrong"),"image/png"))).status).toBe(400);
    const saved=await upload(fileReq());expect(saved.status).toBe(201);const uploaded=await saved.json();expect(Object.keys(uploaded)).toEqual(["evidenceId"]);evidenceId=uploaded.evidenceId;
    asUser(otherStudent);
    const form={method:"student_id",institutionName:"Fixture University",studentName:"Fixture Student",studentIdNumber:"TEST123",evidenceId};
    expect((await submit(req(form) as any)).status).toBe(400);
    asUser(student);
    expect((await submit(req(form) as any)).status).toBe(200);
    version=await currentVersion(student);
    asUser(reviewer,"support");
    const list=await (await queue()).json();const row=list.students.find((s:any)=>s._id===student);
    expect(row.canViewEvidence).toBe(true);expect(row.studentVerification).not.toHaveProperty("privateEvidenceId");expect(row.studentVerification).not.toHaveProperty("studentIdNumber");
  });
  it("requires same reviewer to view exact private evidence and independently confirm issuer",async()=>{
    asUser(student);
    expect((await viewEvidence(req(),ctx(student))).status).toBe(403);
    asUser(reviewer,"support");
    expect((await studentDecision(student,version)).status).toBe(409);
    const imageResponse=await viewEvidence(req(),ctx(student));expect(imageResponse.status).toBe(200);
    expect(imageResponse.headers.get("cache-control")).toBe("private, no-store");expect(Buffer.from(await imageResponse.arrayBuffer())).toEqual(image);
    asUser(otherReviewer,"support");
    expect((await studentDecision(student,version)).status).toBe(409);
    asUser(reviewer,"support");expect((await studentDecision(student,version,{issuerReference:"",confirmed:false})).status).toBe(400);
    expect((await studentDecision(student,version)).status).toBe(200);
    const updated=await User.findById(student);expect(updated?.isStudent).toBe(true);expect(updated?.studentVerification?.status).toBe("verified");
    expect((updated!.studentVerification!.expiresAt!.getTime()-updated!.studentVerification!.verifiedAt!.getTime())/86400000).toBe(365);
    const audit=await AuditLog.findOne({targetId:student,action:"SUPPORT_APPROVE_STUDENT"});expect(audit?.metadata?.evidenceId).toBe(evidenceId);
    expect((await studentDecision(student,version)).status).toBe(409);
  });
  it("rejects legacy public URLs and incomplete institutional OTP; allows audited final rejection",async()=>{
    await User.updateOne({_id:otherStudent},{$set:{"studentVerification.status":"pending","studentVerification.verificationMethod":"student_id","studentVerification.documentUrl":"https://example.invalid/raw-kyc","studentVerification.institutionName":"Fixture University","studentVerification.studentIdNumber":"OTHER","studentVerification.studentName":"Fixture Other","studentVerification.submittedAt":new Date()}});
    asUser(reviewer,"support");expect((await viewEvidence(req(),ctx(otherStudent))).status).toBe(409);
    expect((await studentDecision(otherStudent,await currentVersion(otherStudent))).status).toBe(409);
    await User.updateOne({_id:otherStudent},{$set:{"studentVerification.verificationMethod":"institutional_email"}});
    expect((await studentDecision(otherStudent,await currentVersion(otherStudent))).status).toBe(409);
    const reject=await studentDecision(otherStudent,await currentVersion(otherStudent),{decision:"reject",reason:"Institutional enrollment not confirmed"});
    expect(reject.status).toBe(200);expect((await User.findById(otherStudent))?.studentVerification?.status).toBe("rejected");
  });
  it("denies vendor approval without an independent per-record provider attestation, approves only the matching vehicle with proof",async()=>{
    const future=new Date(Date.now()+365*86400000);
    await User.updateOne({_id:vendor},{$set:{vendorStatus:"pending",videoKycStatus:"approved"}});
    const target=await Vehicle.create({owner:vendor,type:"car",number:"AS01ZZ1234",vehicleModel:"Fixture",status:"pending",isActive:true});
    const rejected=await Vehicle.create({owner:vendor,type:"car",number:"AS01ZZ1235",vehicleModel:"Fixture",status:"rejected",isActive:false});
    const docs=await VehicleDocument.create({owner:vendor,rcNumber:"AS01ZZ1234",insuranceType:"commercial",policeVerificationStatus:"verified",
      licenseStatus:"verified",rcStatus:"verified",insuranceStatus:"verified",pucStatus:"verified",fitnessStatus:"verified",permitStatus:"verified",
      licenseExpiry:future,rcExpiry:future,insuranceExpiry:future,pucExpiry:future,fitnessExpiry:future,permitExpiry:future});
    await PartnerBank.create({owner:vendor,accountHolderName:"Fixture",accountNumber:"00000000",ifsc:"TEST0000001",status:"verified"});
    asUser(reviewer,"support");
    const vendorDecision=async()=>decide(req({kind:"vendor",decision:"approve",reason:"Independent provider verified",version:await currentVersion(vendor)}),ctx(vendor));
    const blocked=await vendorDecision();expect(blocked.status).toBe(409);expect((await blocked.json()).error).toContain("Independent");
    await VendorEvidence.create({applicant:vendor,vehicle:target._id,source:"government_registry",receipt:"FIXTURE-PROVIDER",documentVersion:docs.updatedAt,
      vehicleVersion:target.updatedAt,verifiedAt:new Date(),validUntil:future,status:"verified",checks:["identity","drivingLicence","face","background","address","rc","insurance","puc","fitness","permit","vehicleInspection"]});
    expect((await vendorDecision()).status).toBe(200);
    expect((await User.findById(vendor))?.vendorStatus).toBe("approved");
    expect((await Vehicle.findById(target._id))?.status).toBe("approved");
    expect((await Vehicle.findById(rejected._id))?.status).toBe("rejected");expect((await Vehicle.findById(rejected._id))?.isActive).toBe(false);
  });
});
