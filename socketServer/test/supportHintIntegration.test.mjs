import assert from "node:assert/strict";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { io } from "socket.io-client";
import User from "../models/user.models.js";

// This test deliberately requires an explicit disposable loopback fixture.
// Run with a locally started main gateway; never use a hosted endpoint.
const port = Number(process.env.SUPPORT_HINT_TEST_PORT);
const mongo = process.env.SUPPORT_HINT_TEST_MONGO;
const secret = process.env.SOCKET_INTERNAL_SECRET;
if (!Number.isInteger(port) || port<1024 || port>65535 || !/^mongodb:\/\/127\.0\.0\.1:\d+\/support_hint_fixture(?:\?replicaSet=jafare)?$/.test(mongo||"") || !secret?.startsWith("synthetic-")) {
  throw new Error("Synthetic loopback support-hint fixture required");
}
const base = "http://127.0.0.1:"+port;
const clients=[];
const token = id => {const payload=Buffer.from(JSON.stringify({userId:id,role:"user",exp:Date.now()+60000})).toString("base64url");return payload+"."+crypto.createHmac("sha256",secret).update(payload).digest("base64url");};
const connect = async auth => {
  const client=io(base,{auth,transports:["websocket"],reconnection:false,timeout:3000});clients.push(client);
  await new Promise((resolve,reject)=>{client.once("connect",resolve);client.once("connect_error",reject);});
  return client;
};
const emit=async(body,auth=secret)=>fetch(base+"/emit",{method:"POST",headers:{"Content-Type":"application/json","x-socket-secret":auth},body:JSON.stringify(body)});
try {
  await mongoose.connect(mongo);
  const [owner,other]=await User.create([{name:"Hint fixture owner",email:"hintowner@example.invalid",role:"user"},{name:"Hint fixture other",email:"hintother@example.invalid",role:"user"}]);
  const target=await connect({token:token(String(owner._id))});
  const unrelated=await connect({token:token(String(other._id))});
  const guest=await connect({});
  const targeted=[];const others=[];const guests=[];
  target.on("support-requests-updated",data=>targeted.push(data));
  unrelated.on("support-requests-updated",data=>others.push(data));
  guest.on("support-requests-updated",data=>guests.push(data));
  const envelope={userId:String(owner._id),event:"support-requests-updated",data:{changed:true,ticketId:"must-not-leak",message:"must-not-leak"}};
  // Client-originated packets cannot use the authenticated internal publisher.
  unrelated.emit("support-requests-updated",envelope);
  guest.emit("support-requests-updated",envelope);
  await new Promise(resolve=>setTimeout(resolve,150));
  assert.deepEqual(targeted,[]);
  assert.equal((await emit(envelope,"incorrect")).status,403);
  assert.equal((await emit({...envelope,room:"booking-aaaaaaaaaaaaaaaaaaaaaaaa"})).status,400);
  assert.equal((await emit({...envelope,data:{changed:true,bookingId:"aaaaaaaaaaaaaaaaaaaaaaaa"}})).status,400);
  assert.equal((await emit(envelope)).status,200);
  await new Promise(resolve=>setTimeout(resolve,250));
  assert.deepEqual(targeted,[{changed:true}]);
  assert.deepEqual(others,[]);assert.deepEqual(guests,[]);
  console.log("PASS: actual gateway authenticated recipient, constant payload, no guest/unrelated/booking fan-out");
} finally {
  clients.forEach(c=>c.disconnect());await mongoose.disconnect();
}
