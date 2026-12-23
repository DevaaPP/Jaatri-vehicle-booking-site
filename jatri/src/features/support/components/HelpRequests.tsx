"use client";
import { useEffect, useState, type FormEvent } from "react";
import { button, secondary, field, panel, request, RequestError, Transcript, type CaseSummary, type Ticket } from "./support-ui";
import Link from "next/link";
export default function HelpRequests({ bookingId }: { bookingId: string }) {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded,setLoaded]=useState(false), [failed,setFailed]=useState(false);
  const [category, setCategory] = useState(bookingId ? "ride" : "other"), [subject, setSubject] = useState(""), [message, setMessage] = useState(""), [reply, setReply] = useState("");
  const base = "/api/support/cases";
  const refresh = async () => {setCases((await request(base)).cases);setLoaded(true);};
  const select = async (id: string) => {setTicket(null);setTicket((await request(base + "/" + id)).ticket);};
  const run = async (fn: () => Promise<void>) => { setBusy(true); setNotice(""); setFailed(false); try { await fn(); } catch(e) { setFailed(true);setNotice((e as Error).message);if(e instanceof RequestError && [401,403].includes(e.status)){setTicket(null);setCases([]);setLoaded(false);setReply("");} } finally { setBusy(false); } };
  useEffect(() => { void run(refresh); }, []);
  const create = (e: FormEvent) => { e.preventDefault(); void run(async () => { const data = await request(base, "POST", { category, subject, text: message, ...(bookingId ? { bookingId } : {}) }); setSubject(""); setMessage(""); await refresh(); await select(data.ticket.id); setNotice("Request received. Check here for a reply."); }); };
  return <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
    <header><Link className={secondary} href="/">Jaatri</Link><h1 className="mt-4 text-3xl font-bold">Help & support</h1><p>Ask about a ride, payment, account or verification. Do not share passwords, OTPs or bank details. For an immediate emergency, use the ride safety tools or call 112.</p></header>
    <p role="status" aria-live="polite">{notice}</p>
    <form className={panel + " space-y-4"} onSubmit={create}><h2 className="text-xl font-semibold">New request</h2>{bookingId && <p>This request is linked to your selected ride.</p>}<label className="block">Category<select className={field} value={category} onChange={e=>setCategory(e.target.value)}>{["ride","payment","verification","account","other"].map(c=><option key={c}>{c}</option>)}</select></label><label className="block">Subject<input className={field} maxLength={120} required value={subject} onChange={e=>setSubject(e.target.value)} /></label><label className="block">What happened?<textarea className={field} rows={3} maxLength={2000} required value={message} onChange={e=>setMessage(e.target.value)} /></label><button disabled={busy} className={button}>{busy ? "Please wait…" : "Submit request"}</button></form>
    <section className="space-y-3"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold">My requests</h2><button disabled={busy} className={secondary} onClick={()=>void run(async()=>{await refresh(); if(ticket) await select(ticket.id);})}>Refresh</button></div>{cases.map(c=><button key={c.id} className={panel+" block w-full min-h-11 text-left"} onClick={()=>void run(()=>select(c.id))}><strong>{c.subject}</strong><p>{c.status.replaceAll("_"," ")}</p></button>)}{!loaded&&!failed&&<p>Loading requests…</p>}{loaded&&!cases.length&&!failed&&<p>No requests yet.</p>}</section>
    {ticket && <section className="space-y-3"><h2 className="text-xl font-semibold">{ticket.subject}</h2><Transcript ticket={ticket} />{ticket.status !== "resolved" && <form className="space-y-3" onSubmit={e=>{e.preventDefault(); void run(async()=>{setTicket((await request(base+"/"+ticket.id,"POST",{text:reply})).ticket);setReply("");await refresh();});}}><label className="block">Your reply<textarea value={reply} maxLength={2000} required className={field} onChange={e=>setReply(e.target.value)} /></label><button disabled={busy} className={button}>Send reply</button></form>}</section>}
  </main>;
}
