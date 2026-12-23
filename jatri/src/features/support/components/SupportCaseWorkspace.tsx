"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, ArrowUpRight, CarFront, CheckCircle2, ClipboardList, Clock3, Inbox, MessageCircle, RefreshCw, Send, ShieldAlert, UserRound } from "lucide-react";
import { actionCopy, actionsFor, caseStatus, filterQueue, ownershipLabel, queueCounts, safetyTopic, type StaffAction, type QueueCase, type QueueFilter, type QueueSort } from "@/lib/supportOpsPolicy";
import { button, secondary, field, type Ticket } from "./support-ui";
import styles from "./SupportOps.module.css";

export type StaffTicket = Ticket & QueueCase & {events: {action:string;at:string;by:string;reason?:string}[];olderEvents:number};
export type RideContext = Record<string,unknown>;
export const stamp=(value?:string)=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(value)):"Not recorded";
export const reference=(id:string)=>"JT-"+id.toUpperCase();
const categoryName=(c:string)=>({ride:"Trip",payment:"Payment / earnings",verification:"Verification",account:"Account",other:"Other"}[c]||c);
const eventName=(action:string)=>({created:"Conversation started",claim:"Claimed request",reply:"Staff replied",escalate:"Escalated to admin",resolve:"Resolved request",release:"Returned to queue",staff_revoked:"Assignment released after staff revocation"}[action]||action.replaceAll("_"," "));
const labelKeys:Record<string,string>={_id:"Ride reference",status:"Trip status",paymentStatus:"Payment status",fare:"Fare",pickupAddress:"Pickup",dropAddress:"Destination",createdAt:"Created",scheduledPickupTime:"Scheduled pickup",acceptedAt:"Accepted",startedAt:"Started",completedAt:"Completed",cancelledAt:"Cancelled"};
const factValue=(k:string,v:unknown)=>k==="fare"&&typeof v==="number"?"₹"+v.toLocaleString("en-IN"):(k.endsWith("At")||k==="scheduledPickupTime")?stamp(typeof v==="string"?v:undefined):typeof v==="string"?v.replaceAll("_"," "):String(v??"Not recorded");
const statusPill=(c:QueueCase)=><span className={styles.pill}>{caseStatus(c.status)}</span>;
const priorityPill=(c:QueueCase)=>safetyTopic(c)?<span className={styles.pill+" "+styles.safety}><ShieldAlert size={13} aria-hidden="true"/> Safety topic</span>:null;

export function QueueOverview({cases,loaded,admin,filter,onFilter}:{cases:QueueCase[];loaded:boolean;admin:boolean;filter:QueueFilter;onFilter:(f:QueueFilter)=>void}) {
  const c=queueCounts(cases);
  const items:{key:QueueFilter;label:string;value:number;hint:string;icon:ReactNode}[]=[
    {key:"open",label:"Unassigned",value:c.open,hint:"Available to claim",icon:<Inbox size={16} aria-hidden="true"/>},
    {key:"mine",label:"Assigned to me",value:c.mine,hint:"Active ownership",icon:<UserRound size={16} aria-hidden="true"/>},
    {key:"escalated",label:"Escalated",value:c.escalated,hint:"Needs admin review",icon:<ArrowUpRight size={16} aria-hidden="true"/>},
    ...(admin?[{key:"resolved" as const,label:"Resolved",value:c.resolved,hint:"Closed in loaded scope",icon:<CheckCircle2 size={16} aria-hidden="true"/>}]:[{key:"all" as const,label:"Visible requests",value:c.visible,hint:"Active queue only",icon:<ClipboardList size={16} aria-hidden="true"/>}]),
  ];
  return <section aria-label="Queue overview"><div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className={styles.heading}>Queue overview</h2><p className={styles.sub}>{admin?"All statuses":"Unassigned and your assigned active requests only"} · {loaded?cases.length:"—"} loaded (latest 100 maximum)</p></div><div className={styles.metricGrid}>{items.map(item=><button type="button" key={item.key} className={styles.metric} aria-pressed={filter===item.key} onClick={()=>onFilter(filter===item.key?"all":item.key)}>
    <span className={styles.metricLabel}>{item.icon}{item.label}</span><strong className={styles.metricValue}>{loaded?item.value:"—"}</strong><small className={styles.metricHint}>{item.hint}</small>
  </button>)}</div>{!admin&&<p className="text-xs text-[var(--text-secondary)]">Resolved cases are intentionally outside your active access scope. Ask an admin for historical oversight.</p>}</section>;
}
export function CaseQueue({cases,loaded,error,busy,admin,filter,onFilter,selected,onSelect,onRefresh}:{cases:QueueCase[];loaded:boolean;error:string;busy:boolean;admin:boolean;filter:QueueFilter;onFilter:(f:QueueFilter)=>void;selected:string|null;onSelect:(c:QueueCase)=>void;onRefresh:()=>void}) {
  const [query,setQuery]=useState(""),[sort,setSort]=useState<QueueSort>("updated"),[category,setCategory]=useState("all"),[side,setSide]=useState("all");
  const visible=filterQueue(cases,filter,query,sort,category,side);
  const reset=()=>{setQuery("");setSort("updated");setCategory("all");setSide("all");onFilter("all");};
  return <section className={styles.pane+" "+(selected?styles.queueWhenDetail:"")} aria-labelledby="ops-queue-title">
    <div className={styles.paneHead}><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="ops-queue-title" className={styles.heading}>Request queue</h2><span className={styles.pill}>{visible.length} of {cases.length}</span></div>
      <div className={styles.filters}><label className="min-w-0"><span className={styles.label}>Search loaded cases</span><input className={field+" text-sm"} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Subject or reference" /></label>
        <label className="min-w-0"><span className={styles.label}>Status / ownership</span><select value={filter} onChange={e=>onFilter(e.target.value as QueueFilter)} className={field+" text-sm"}><option value="all">All visible</option><option value="open">Unassigned</option><option value="mine">Assigned to me</option><option value="escalated">Escalated</option>{admin&&<option value="resolved">Resolved</option>}</select></label>
        <label className="min-w-0"><span className={styles.label}>Order</span><select value={sort} onChange={e=>setSort(e.target.value as QueueSort)} className={field+" text-sm"}><option value="updated">Latest activity</option><option value="oldest">Oldest created</option><option value="safety">Safety topics first</option></select></label>
        <label className="min-w-0"><span className={styles.label}>Category</span><select value={category} onChange={e=>setCategory(e.target.value)} className={field+" text-sm"}><option value="all">All categories</option>{["ride","payment","verification","account","other"].map(c=><option key={c} value={c}>{categoryName(c)}</option>)}</select></label>
        <label className="min-w-0"><span className={styles.label}>Requester</span><select value={side} onChange={e=>setSide(e.target.value)} className={field+" text-sm"}><option value="all">Riders & partners</option><option value="user">Riders</option><option value="vendor">Partners</option></select></label>
      </div>
      {(query||filter!=="all"||sort!=="updated"||category!=="all"||side!=="all")&&<button type="button" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline" onClick={reset}>Clear filters</button>}
    </div>
    {!loaded&&!error?<p className={styles.none} role="status">Loading requests…</p>:!loaded&&error?<div className={styles.none}><AlertCircle className="mx-auto" aria-hidden="true"/><strong>Unable to load requests</strong><p>Retry to load the queue.</p><button className={secondary+" mt-3"} onClick={onRefresh} disabled={busy}>Retry</button></div>:!visible.length?<div className={styles.none}><Inbox className="mx-auto" aria-hidden="true"/><strong>{cases.length?"No matching requests":"No requests in your scope"}</strong><p>{cases.length?"Change the search or filters to see more.":"New requests will appear here when available."}</p>{cases.length>0&&<button className={secondary+" mt-3"} onClick={reset}>Clear filters</button>}</div>:
      <ul className={styles.queueList}>{visible.map(c=><li key={c.id}><button type="button" disabled={busy} aria-current={selected===c.id?"true":undefined} className={styles.queueRow} onClick={()=>onSelect(c)}><div className="flex flex-wrap items-center justify-between gap-2"><span className={styles.pill}>{c.requesterRole==="vendor"?"Partner":"Rider"}</span>{statusPill(c)}</div><strong className={styles.queueSubject+" mt-2"}>{c.subject}</strong><span className={styles.queueMeta}>{categoryName(c.category)} · {ownershipLabel(c)} {c.linkedRide&&<CarFront size={16} aria-label="Linked trip"/>}</span>
        <span className={styles.queueMeta}>{priorityPill(c)}<time dateTime={c.updatedAt}>Updated {stamp(c.updatedAt)}</time></span><span className={styles.queueMeta+" font-mono break-all"}>{reference(c.id)}</span>
      </button></li>)}</ul>}
    <p className={styles.foot}>Filters and counts apply to your loaded queue, not company-wide totals. Safety topic identifies the selected issue, not verified emergency severity.</p>
  </section>;
}
type DetailProps = { selected:QueueCase|null; ticket:StaffTicket|null; ride:RideContext|null; busy:boolean; admin:boolean; loading:boolean; detailError:string; draft:string; onDraft:(text:string)=>void; onReply:()=>void; onBack:()=>void; onClaim:()=>void; onRetry:()=>void; onDecision:(action:"escalate"|"resolve"|"release",reason:string)=>Promise<boolean>; };
export function CaseDetail({selected,ticket,ride,busy,admin,loading,detailError,draft,onDraft,onReply,onBack,onClaim,onRetry,onDecision}:DetailProps) {
  const [tab,setTab]=useState<"chat"|"activity"|"ride">("chat");
  const [decision,setDecision]=useState<"escalate"|"resolve"|"release"|null>(null),[reason,setReason]=useState("");
  const [newMessages,setNewMessages]=useState(0);
  const previousCount=useRef(0);
  const transcript=useRef<HTMLDivElement>(null);
  const detailHeading=useRef<HTMLHeadingElement>(null), reasonRef=useRef<HTMLTextAreaElement>(null);
  const selectedId=selected?.id;
  useEffect(()=>{setTab("chat");setDecision(null);setReason("");previousCount.current=0;setNewMessages(0);if(selectedId)detailHeading.current?.focus({preventScroll:true});},[selectedId]);
  useEffect(()=>{
    if(!ticket||ticket.id!==selectedId)return;
    const count=ticket.messages.length,node=transcript.current;
    if(previousCount.current===0||node&&(node.scrollHeight-node.scrollTop-node.clientHeight<100))node?.scrollTo({top:node.scrollHeight,behavior:"instant"});
    else if(count>previousCount.current){const delta=count-previousCount.current;setNewMessages(n=>n+delta);}
    previousCount.current=count;
  },[ticket,selectedId]);
  useEffect(()=>{if(decision)reasonRef.current?.focus();},[decision]);
  if(!selected)return <section className={styles.pane+" "+styles.detailWhenNone}><div className={styles.none}><MessageCircle className="mx-auto" size={30} aria-hidden="true"/><strong>Select a request</strong><p>Claim an unassigned request or select an accessible conversation. Linked ride information is only displayed after authorized case access.</p></div></section>;
  const item=ticket?.id===selected.id?ticket:selected, actions=actionsFor(item,admin);
  const canRead=!!ticket&&ticket.id===selected.id;
  const confirm=async(e:React.FormEvent)=>{e.preventDefault();if(!decision||reason.trim().length<8)return;if(await onDecision(decision,reason)){setDecision(null);setReason("");}};
  return <section className={styles.pane} aria-labelledby="ops-case-title">
    <div className={styles.paneHead}><button type="button" className={styles.mobileBack} onClick={onBack}><ClipboardList size={16} aria-hidden="true"/> All requests</button>
      <div className={styles.detailTop}><div className="min-w-0"><p className="break-all font-mono text-xs text-[var(--text-secondary)]">{reference(item.id)}</p><h2 ref={detailHeading} tabIndex={-1} id="ops-case-title" className={styles.heading+" mt-1"}>{item.subject}</h2><p className={styles.queueMeta}>{item.requesterRole==="vendor"?"Partner":"Rider"} · {categoryName(item.category)} · {ownershipLabel(item)}</p></div><div className="flex flex-wrap gap-1">{statusPill(item)}{priorityPill(item)}</div></div>
      <p className={styles.queueMeta}><Clock3 size={14} aria-hidden="true"/> Created {stamp(item.createdAt)} · Last updated {stamp(item.updatedAt)}</p>
      {safetyTopic(item)&&<p className={styles.notice}>Safety-related topic. This queue is not emergency dispatch; follow the separate verified safety response process.</p>}
    </div>
    {detailError&&<div className={styles.paneBody}><p className={styles.notice} role="alert">{detailError}</p><button className={secondary} onClick={onRetry} disabled={busy}>Refresh request</button></div>}
    {!canRead?(loading?<p className={styles.none} role="status">Loading authorized conversation…</p>:actions.includes("claim")?<div className={styles.none}><Inbox className="mx-auto" aria-hidden="true"/><strong>Unassigned request</strong><p>Claim this request to start handling its private conversation and, if linked, its authorized ride context.</p><button className={button+" mt-4"} onClick={onClaim} disabled={busy}>Claim and open</button></div>:!detailError?<div className={styles.none}><strong>Conversation unavailable</strong><button className={secondary+" mt-2"} onClick={onRetry} disabled={busy}>Retry</button></div>:null):<>
      <nav className={styles.detailTabs} aria-label="Request detail">{([{key:"chat",label:"Conversation",icon:MessageCircle},{key:"activity",label:"Activity",icon:Clock3},...(item.linkedRide?[{key:"ride",label:"Linked ride",icon:CarFront}]:[])] as const).map(t=><button key={t.key} type="button" className={styles.detailTab} aria-pressed={tab===t.key} onClick={()=>setTab(t.key as typeof tab)}><t.icon size={16} aria-hidden="true"/>{t.label}</button>)}</nav>
      <div className={styles.paneBody}>{tab==="chat"?<>
        <div className={styles.transcript} tabIndex={0} ref={transcript} aria-label="Private conversation">
          <ol className="space-y-4">{ticket!.messages.map((m,i)=><li key={i} className={"flex "+(m.side==="staff"?"justify-end":"justify-start")}><div className={styles.bubble+" "+(m.side==="staff"?styles.bubbleStaff:styles.bubbleRequester)}><div className="mb-1 text-xs font-semibold">{m.side==="staff"?"Jaatri support":"Requester"}</div><p>{m.text}</p><time dateTime={m.at} className="mt-2 block text-[11px]">{stamp(m.at)}</time></div></li>)}</ol>
        </div>
        {newMessages>0&&<button className={secondary+" mt-3"} type="button" onClick={()=>{setNewMessages(0);const node=transcript.current;node?.scrollTo({top:node.scrollHeight,behavior:"instant"});}}>{newMessages} new {newMessages===1?"message":"messages"} · View latest</button>}
        <p className="sr-only" role="status">{newMessages?newMessages+" new messages":""}</p>
        {actions.includes("reply")?<form className={styles.composer} onSubmit={e=>{e.preventDefault();onReply();}}><label className={styles.label} htmlFor="staff-reply">Reply to requester · visible to customer or partner</label><textarea id="staff-reply" className={field+" mt-1"} rows={3} required value={draft} maxLength={2000} onChange={e=>onDraft(e.target.value)} placeholder="Write a helpful, clear reply. Never request passwords or OTPs."/>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[var(--text-secondary)]">{draft.length}/2000 characters</p><button className={button+" gap-2"} disabled={busy||!draft.trim()}><Send size={16} aria-hidden="true"/>{busy?"Working…":"Send reply"}</button></div></form>:<p className={styles.notice}>{item.status==="resolved"?"This conversation is closed. No new replies can be sent.":"Claim this request before replying."}</p>}
      </>:tab==="activity"?<><h3 className={styles.heading}>Internal activity log</h3><p className={styles.sub+" mt-1"}>Reasons recorded here are staff-only and never part of the public conversation.</p>{ticket!.olderEvents>0&&<p className="mt-2 text-xs text-[var(--text-secondary)]">Showing the latest 100 of {ticket!.events.length+ticket!.olderEvents} events.</p>}<ol className={styles.timeline+" mt-4"}>{[...ticket!.events].reverse().map((e,i)=><li key={i}><strong className="text-sm">{eventName(e.action)}</strong><p className="text-[var(--text-secondary)]">{e.by} · <time dateTime={e.at}>{stamp(e.at)}</time></p>{e.reason&&<p className="mt-1 whitespace-pre-wrap break-words">{e.reason}</p>}</li>)}</ol>{!ticket!.events.length&&<p className={styles.sub+" mt-3"}>No historical activity was recorded for this request.</p>}</>:<>
        <h3 className={styles.heading}>Case-linked ride context</h3><p className={styles.sub+" mt-1"}>Access is recorded in the audit log. Only the ride associated with this request and current participant scope is available.</p>{ride?<dl className={styles.gridFacts+" mt-4"}>{Object.entries(ride).map(([k,v])=><div key={k}><dt>{labelKeys[k]||k}</dt><dd>{factValue(k,v)}</dd></div>)}</dl>:<p className={styles.notice}>Ride information is no longer accessible within this case scope. There is no unrestricted ride search here.</p>}
      </>}</div>
      {actions.some(a=>a!=="reply")&&<div className={styles.actionbar}>{actions.includes("claim")?<button className={button} onClick={onClaim} disabled={busy}>Claim request</button>:actions.filter(a=>a!=="reply").map(a=><button key={a} type="button" disabled={busy} className={secondary+" text-sm"} onClick={()=>{setDecision(a as typeof decision);setReason("");}}>{a==="escalate"?"Escalate":a==="resolve"?"Resolve request":"Return to queue"}</button>)}</div>}
      {decision&&<form className={styles.reasonPanel+" space-y-3"} onSubmit={confirm}><h3 className="font-semibold">{actionCopy[decision].title}</h3><p className={styles.sub}>{actionCopy[decision].description}</p><label className="block"><span className={styles.label}>Internal reason (8–240 characters)</span><textarea ref={reasonRef} required minLength={8} maxLength={240} className={field} rows={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain the decision without sensitive personal details."/></label><div className="flex flex-wrap gap-2"><button className={button+" text-sm"} disabled={busy||reason.trim().length<8}>{actionCopy[decision].confirm}</button><button className={secondary+" text-sm"} type="button" disabled={busy} onClick={()=>setDecision(null)}>Cancel</button></div></form>}
    </>}
  </section>;
}
