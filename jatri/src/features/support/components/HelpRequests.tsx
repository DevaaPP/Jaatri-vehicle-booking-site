"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "@/context/LanguageContext";
import { CircleHelp, ClipboardList, Clock3, MessageCircle, Plus, RefreshCw, Send, ShieldCheck, CarFront, Wallet, UserRound, FileCheck, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { button, secondary, field, request, RequestError, type CaseSummary, type Ticket } from "./support-ui";
import { supportStatus } from "@/lib/supportRefreshPolicy";
import { supportIssuesFor, getSupportIssue } from "@/lib/supportIssues";
import { existingConnectedSocket } from "@/lib/socket";
import { useSupportRefresh } from "./useSupportRefresh";

const base = "/api/support/cases";
const icons = { ride: CarFront, payment: Wallet, verification: FileCheck, account: UserRound, other: MoreHorizontal };
const date = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const reference = (id: string) => "JT-" + id.toUpperCase();
const newId = () => crypto.randomUUID();
type Mode = "inbox" | "compose" | "thread";
type Filter = "all" | "open" | "resolved";
type Ride = {id:string;status:string;createdAt:string;scheduledPickupTime?:string;pickupAddress?:string;dropAddress?:string;fare?:number};
type Draft = { text: string; requestId: string };

export default function HelpRequests({ bookingId, invalidRide, partner, initialTicket, initialCompose, initialIssue }: { bookingId: string; invalidRide?: boolean; partner: boolean; initialTicket?: string; initialCompose?: boolean; initialIssue?: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(initialTicket ? "thread" : bookingId || invalidRide || initialCompose ? "compose" : "inbox");
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [selected, setSelected] = useState(initialTicket ?? "");
  const [filter, setFilter] = useState<Filter>("all");
  const [issueKey, setIssueKey] = useState(initialIssue??"");
  const [rides,setRides]=useState<Ride[]>([]),[rideCursor,setRideCursor]=useState<string|null>(null),[rideLoading,setRideLoading]=useState(true),[rideError,setRideError]=useState("");
  const [issueStep,setIssueStep]=useState<"choices"|"guidance">(initialIssue?"guidance":"choices");
  const [message, setMessage] = useState("");
  const [linkedRide, setLinkedRide] = useState(bookingId);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accessLost, setAccessLost] = useState(false);
  const [lastChecked, setLastChecked] = useState("");
  const [newMessages, setNewMessages] = useState(0);
  const selectedRef = useRef(selected);
  const ticketRef = useRef<Ticket | null>(null);
  const sequence = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
    const threadRef = useRef<HTMLDivElement>(null);
  const createId = useRef<string | null>(null);
  const rideLoadController=useRef<AbortController|null>(null);
  const previousMessageCount = useRef(0);

  const updateTicket = (next: Ticket | null) => { ticketRef.current = next; setTicket(next); };
  const role=partner?"vendor":"user";
  const issue=getSupportIssue(issueKey,role,!!linkedRide);
  const options=supportIssuesFor(role,!!linkedRide);
  const existingIssue=linkedRide&&issueKey?cases.find(c=>c.linkedRideId===linkedRide&&c.issueKey===issueKey&&c.status!=="resolved"):undefined;
  const choose = (id: string) => { selectedRef.current = id; setSelected(id); updateTicket(null); setNewMessages(0); previousMessageCount.current = 0; };
  const route = (next: Mode, id = "", push = true, ride = "") => {
    setMode(next);
    if (next === "thread") choose(id); else choose("");
    if (push) {
      const params = new URLSearchParams();
      if (next === "thread" && id) params.set("ticketId", id);
      if (next === "compose" && ride) params.set("bookingId", ride);
      if (next === "compose" && !ride) params.set("new", "1");
      window.history.pushState(null, "", "/help/requests" + (params.size ? "?" + params : ""));
    }
  };

  const loseAccess = useCallback(() => {
    ticketRef.current = null; selectedRef.current = ""; setTicket(null); setCases([]); setSelected(""); setDrafts({});
    setLoaded(false); setAccessLost(true); setError("Your session has ended or support access changed. Sign in again.");
  }, []);
  const sync = useCallback(async (signal?: AbortSignal, force = false) => {
    if (signal?.aborted) return;
    const id = selectedRef.current;
    const run = ++sequence.current;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const cancel = () => controller.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const params = new URLSearchParams();
    if (id) params.set("ticket", id);
    if (!force && ticketRef.current?.id === id) params.set("version", ticketRef.current.updatedAt);
    try {
      const data = await request(base + (params.size ? "?" + params : ""), "GET", undefined, controller.signal);
      if (controller.signal.aborted || sequence.current !== run || selectedRef.current !== id) return;
      setCases(data.cases); setLoaded(true); setLastChecked(new Date().toISOString()); setError("");
      if (id && !data.selectedUnchanged) {
        if (!data.selected) { updateTicket(null); setError("This conversation is no longer available."); setMode("inbox"); selectedRef.current=""; setSelected(""); return; }
        const old = ticketRef.current;
        if (old && old.id === data.selected.id && data.selected.messages.length > old.messages.length) {
          const delta = data.selected.messages.slice(old.messages.length).filter((m: {side: string}) => m.side === "staff").length;
          if (delta) setNewMessages(n => n + delta);
        }
        updateTicket(data.selected);
      }
    } catch(e) {
      if (controller.signal.aborted || sequence.current !== run) return;
      if (e instanceof RequestError && [401, 403].includes(e.status)) loseAccess();
      else setError((e as Error).message || "Could not refresh. Your draft has been kept.");
    } finally {
      signal?.removeEventListener("abort", cancel);
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [loseAccess]);
  const auto = useSupportRefresh({ enabled: !busy && !accessLost && mode !== "compose", active: mode === "thread" && ticket?.status !== "resolved", refresh: sync });
  const loadRides=useCallback(async(cursor?:string)=>{
    rideLoadController.current?.abort();const controller=new AbortController();rideLoadController.current=controller;
    setRideLoading(true);setRideError("");
    try {const data=await request("/api/support/rides"+(cursor?"?cursor="+encodeURIComponent(cursor):""),"GET",undefined,controller.signal);
      if(controller.signal.aborted)return;setRides(old=>cursor?[...old,...data.rides.filter((r:Ride)=>!old.some(o=>o.id===r.id))]:data.rides);setRideCursor(data.nextCursor);
    }catch(e){if(!controller.signal.aborted){setRideError((e as Error).message);if(e instanceof RequestError&&[401,403].includes(e.status))loseAccess();}}
    finally{if(!controller.signal.aborted)setRideLoading(false);}
  },[loseAccess]);
  useEffect(()=>{void loadRides();return()=>rideLoadController.current?.abort();},[loadRides]);
  useEffect(() => {
    void sync(undefined, true);
    const pop = () => {
      const p = new URLSearchParams(window.location.search);
      const id = p.get("ticketId") || "";
      if (id) { route("thread", id, false); void sync(undefined,true); }
      else if (p.has("bookingId") || p.has("new")) {const ride=p.get("bookingId")||"";setLinkedRide(ride);setIssueKey(p.get("issue")||"");setIssueStep(p.has("issue")?"guidance":"choices");route("compose", "", false); }
      else { route("inbox", "", false); void sync(); }
    };
    window.addEventListener("popstate", pop);
    return () => { window.removeEventListener("popstate", pop); sequence.current++; inFlight.current?.abort(); };
  }, [sync]);
  useEffect(() => {
    const socket = existingConnectedSocket();
    if (!socket) return;
    const changed = () => auto.hint();
    socket.on("support-requests-updated", changed);
    socket.on("connect", changed);
    return () => { socket.off("support-requests-updated", changed); socket.off("connect", changed); };
  }, [auto.hint]);
  useEffect(() => {
    if (mode === "thread" && ticket && previousMessageCount.current === 0) {
      previousMessageCount.current = ticket.messages.length;
      threadRef.current?.scrollTo({top:threadRef.current.scrollHeight,behavior:"instant"});
    }
  }, [mode, ticket]);

  const openTicket = (id: string) => { setNotice(""); setError(""); route("thread", id); void sync(undefined, true); requestAnimationFrame(() => headingRef.current?.focus()); };
  const showCompose = (ride = "") => { setNotice("");setError("");setLinkedRide(ride);setIssueKey("");setIssueStep("choices");setMessage("");createId.current=null;route("compose","",true,ride);requestAnimationFrame(()=>headingRef.current?.focus());};
  const selectIssue=(key:string)=>{createId.current=null;setIssueKey(key);setIssueStep("guidance");const p=new URLSearchParams(linkedRide?{bookingId:linkedRide,issue:key}:{new:"1",issue:key});window.history.pushState(null,"","/help/requests?"+p.toString());requestAnimationFrame(()=>headingRef.current?.focus());};
  const backToIssues=()=>{setIssueKey("");setIssueStep("choices");createId.current=null;route("compose","",true,linkedRide);};

  const create = async (e: FormEvent) => {
    e.preventDefault(); if (busy || accessLost || !issue) return;
    if(existingIssue){openTicket(existingIssue.id);return;}
    setBusy(true); inFlight.current?.abort(); setError(""); setNotice("");
    createId.current ??= newId();
    try {
      const data = await request(base,"POST",{issueKey:issue.key,text:message,requestId:createId.current,...(linkedRide?{bookingId:linkedRide}:{})});
      if(data.existingConversation && message.trim())setDrafts(old=>({...old,[data.ticket.id]:{text:message,requestId:newId()}}));
      createId.current = null; setMessage(""); setLinkedRide(""); setIssueKey("");setIssueStep("choices");
      route("thread", data.ticket.id);
      setCases(old => [data.ticket, ...old.filter(c => c.id !== data.ticket.id)]);
      setNotice(data.existingConversation?"Opened your existing conversation. If you added details, they are kept in the reply draft.":"Conversation started. Support can reply here.");
      await sync(undefined,true);
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch(e) { if(e instanceof RequestError && [401,403].includes(e.status)) loseAccess(); else setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const draft = drafts[selected]?.text || "";
  const reply = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !ticket || !draft.trim() || ticket.status === "resolved") return;
    const id = ticket.id, currentDraft = drafts[id];
    setBusy(true); inFlight.current?.abort(); setError(""); setNotice("");
    try {
      const data = await request(base+"/"+id,"POST",{text:currentDraft.text,requestId:currentDraft.requestId});
      setDrafts(old => ({...old,[id]:{text:"",requestId:newId()}}));
      if (selectedRef.current===id) updateTicket(data.ticket);
      setNotice(t("helpCentre.sent", "Message sent."));
      await sync();
      threadRef.current?.scrollTo({top:threadRef.current.scrollHeight,behavior:"instant"});
    } catch(e) { if(e instanceof RequestError && [401,403].includes(e.status)) loseAccess(); else {setError((e as Error).message); if(e instanceof RequestError && e.status===409) await sync(undefined,true);} }
    finally { setBusy(false); }
  };
  const changeDraft = (text:string) => setDrafts(old=>({...old,[selected]:{text,requestId:newId()}}));
  const filtered = cases.filter(c => filter === "all" || (filter === "open" ? c.status !== "resolved" : c.status === "resolved"));
  const openCount = cases.filter(c=>c.status!=="resolved").length;
  const status = ticket && supportStatus(ticket.status);
  const refresh = () => { if(mode==="compose") void sync(undefined,true); else auto.resume(); };
  const visibleInbox = mode === "inbox";
  const mainPanel = "rounded-xl bg-[var(--surface-raised)] border border-[var(--border-default)]";

  return <main className="mx-auto w-full max-w-6xl px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-10 text-[var(--text-primary)] sm:px-7 sm:py-9">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-xl"><Link href={partner?"/partners/dashboard":"/"} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-[var(--accent-mint)] text-[var(--midnight)]"><CircleHelp size={18} aria-hidden="true"/></span> Jaatri {partner?t("driverHome.forDrivers", "for drivers"):""}</Link>
        <p className="mt-4 text-sm font-semibold text-[var(--text-secondary)]">{partner?t("helpCentre.partner", "Partner help centre"):t("helpCentre.rider", "Rider help centre")}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{t("helpCentre.heading", "How can we help?")}</h1><p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{t("helpCentre.description", "Choose a recent trip or another help topic. If you still need help, chat with support. Your conversations are private to you and authorized support staff.")}</p></div>
      <div className="grid w-full grid-cols-1 gap-3 min-[360px]:w-auto min-[360px]:grid-cols-[auto_auto]"><Link className={secondary+" text-sm"} href="/faq">{t("helpCentre.questions", "Common questions")}</Link>{mode!=="compose"&&<button className={button+" gap-2 text-sm"} onClick={()=>showCompose()} disabled={busy||accessLost}><Plus size={18} aria-hidden="true"/> {t("helpCentre.otherHelp", "Other help")}</button>}</div>
    </header>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-t border-b border-[var(--border-default)] py-2 text-sm">
      <div className="flex items-center gap-2 text-[var(--text-secondary)]"><ShieldCheck size={17} aria-hidden="true"/> {t("helpCentre.immediate", "For immediate danger, use ride safety tools or")} <a href="tel:112" className="font-semibold underline">{t("helpCentre.call112", "call 112")}</a>.</div>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-[var(--text-secondary)]">{auto.offline?t("helpCentre.offline", "Offline"):auto.paused?t("helpCentre.paused", "Auto-refresh paused"):lastChecked?"Updated "+date(lastChecked):t("helpCentre.updates", "Updates while visible")}</span><button className={secondary+" gap-1.5 text-xs"} disabled={busy||accessLost} onClick={refresh}><RefreshCw size={15} aria-hidden="true"/> {t("helpCentre.refresh", "Refresh")}</button></div>
    </div>
    <p role="status" className="mb-2 text-sm font-semibold">{notice}</p>
    {error&&<div role="alert" className="mb-4 rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3 text-sm">{error} {accessLost&&<Link href="/sign-in?returnTo=%2Fhelp%2Frequests" className="font-semibold underline">{t("accountHub.signIn", "Sign in")}</Link>}</div>}
    {!accessLost&&mode==="inbox"&&<section className="mb-6" aria-labelledby="recent-trip-help"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3"><div><h2 id="recent-trip-help" className="text-xl font-semibold">{partner?t("helpCentre.recentJob", "Help with a recent job"):t("helpCentre.recentRide", "Help with a recent ride")}</h2><p className="text-sm text-[var(--text-secondary)]">{t("helpCentre.chooseTrip", "Choose the trip that you need help with.")}</p></div><Link href={partner?"/partner/bookings":"/bookings"} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline">{t("helpCentre.allTrips", "All trips")}</Link></div>
      {rideLoading&&!rides.length?<p className="p-3 text-sm">{t("helpCentre.loadingTrips", "Loading your recent trips…")}</p>:rideError?<p className="p-3 text-sm" role="alert">{rideError} <button className={secondary} onClick={()=>void loadRides()}>{t("accountHub.retry", "Retry")}</button></p>:!rides.length?<p className="p-3 text-sm text-[var(--text-secondary)]">{t("helpCentre.noTrips", "No recent trips. Choose Other help for account or app questions.")}</p>:<div className="divide-y divide-[var(--border-default)]">{rides.map(r=><button key={r.id} onClick={()=>showCompose(r.id)} className="flex min-h-20 w-full items-center gap-3 py-3 text-left hover:bg-[var(--surface-subtle)]"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--surface-subtle)]"><CarFront size={22} aria-hidden="true"/></span><span className="min-w-0 flex-1"><strong className="block break-words text-sm">{r.dropAddress||t("helpCentre.trip", "Trip")}</strong><span className="block break-words text-xs text-[var(--text-secondary)]">{r.pickupAddress||t("helpCentre.pickup", "Pickup")} · {date(r.scheduledPickupTime||r.createdAt)}</span><span className="block text-xs text-[var(--text-secondary)]">{r.status.replaceAll("_"," ")}</span></span><span className="shrink-0 text-sm font-semibold">{typeof r.fare==="number"?"₹"+r.fare.toLocaleString("en-IN"):""} ›</span></button>)}</div>}
      {rideCursor&&<button className={secondary+" mt-2"} disabled={rideLoading} onClick={()=>void loadRides(rideCursor)}>{rideLoading?t("helpCentre.loading", "Loading…"):t("helpCentre.moreTrips", "More trips")}</button>}
    </section>}
    {!accessLost&&<div className="grid gap-4 md:grid-cols-[minmax(240px,0.85fr)_minmax(0,1.4fr)]">
      <aside className={mainPanel+" "+(visibleInbox?"block":"hidden md:block")} aria-labelledby="conversation-list-heading">
        <div className="p-4"><div className="flex items-center justify-between"><h2 id="conversation-list-heading" className="text-xl font-semibold">{t("helpCentre.conversations", "Your conversations")}</h2><span className="text-sm font-semibold text-[var(--text-secondary)]">{openCount} open</span></div>
          <div className="mt-3 flex gap-1 rounded-lg bg-[var(--surface-subtle)] p-1" aria-label={t("helpCentre.filter", "Filter conversations")}>{(["all","open","resolved"] as const).map(f=><button key={f} aria-pressed={filter===f} className={"min-h-11 flex-1 rounded-md px-2 text-xs font-semibold "+(filter===f?"bg-[var(--surface-raised)] text-[var(--text-primary)] shadow-sm":"text-[var(--text-secondary)]")} onClick={()=>setFilter(f)}>{f==="all"?t("helpCentre.all", "All"):f==="open"?t("helpCentre.open", "Open"):t("helpCentre.resolved", "Resolved")}</button>)}</div>
        </div>
        {!loaded&&!error?<p className="p-4 text-sm" role="status">{t("helpCentre.loadingConversations", "Loading your conversations…")}</p>:loaded&&!filtered.length?<div className="p-6 text-center"><ClipboardList className="mx-auto mb-3 text-[var(--text-secondary)]" size={28} aria-hidden="true"/><p className="font-semibold">{filter==="all"?t("helpCentre.noConversations", "No conversations yet"):"No "+filter+" conversations"}</p><p className="mt-1 text-sm text-[var(--text-secondary)]">{t("helpCentre.needHelp", "Need help? Choose a trip or topic to chat with support.")}</p>{mode==="inbox"&&<button className={button+" mt-4"} onClick={()=>showCompose()}>{t("helpCentre.otherHelp", "Other help")}</button>}</div>:<ul className="divide-y divide-[var(--border-default)]">{filtered.map(c=><li key={c.id}><button type="button" disabled={busy} className={"block min-h-20 w-full px-4 py-3 text-left hover:bg-[var(--surface-subtle)] "+(selected===c.id?"bg-[var(--surface-subtle)]":"")} aria-current={selected===c.id?"true":undefined} onClick={()=>openTicket(c.id)}><div className="flex items-start justify-between gap-2"><strong className="break-words text-sm">{c.subject}</strong>{c.linkedRide&&<CarFront size={17} aria-label={t("helpCentre.linkedTrip", "Linked trip")} className="shrink-0"/>}</div><p className="mt-1 text-xs font-semibold text-[var(--text-secondary)]">{supportStatus(c.status).label}</p><p className="text-xs text-[var(--text-secondary)]"><time dateTime={c.updatedAt}>{date(c.updatedAt)}</time></p></button></li>)}</ul>}{cases.length===100&&<p className="p-4 text-xs text-[var(--text-secondary)]">Showing the 100 most recently updated conversations.</p>}
      </aside>
      <section className={mainPanel+" "+(visibleInbox?"hidden md:block":"block")} aria-label={t("helpCentre.details", "Help details")}>
        {mode==="inbox"?<div className="grid min-h-80 place-items-center p-8 text-center"><div><MessageCircle size={38} className="mx-auto mb-4 text-[var(--text-secondary)]" aria-hidden="true"/><h2 className="text-xl font-semibold">{t("helpCentre.selectConversation", "Choose a conversation to continue")}</h2><p className="mt-2 text-sm text-[var(--text-secondary)]">{t("helpCentre.selectDetail", "Select a conversation or choose a trip to get help.")}</p></div></div>:<>
          <div className="border-b border-[var(--border-default)] p-4 sm:p-5"><button type="button" className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold md:hidden" onClick={()=>{route("inbox");void sync();}}><ClipboardList size={16} aria-hidden="true"/> {t("helpCentre.conversations", "Your conversations")}</button>
          <h2 ref={headingRef} tabIndex={-1} className="break-words text-xl font-semibold outline-none">{mode==="compose"?(issueStep==="guidance"&&issue?issue.title:t("helpCentre.chooseHow", "Choose how we can help")):ticket?.subject||t("helpCentre.loadingConversation", "Loading conversation…")}</h2>
          {ticket&&mode==="thread"&&<><div className="mt-1 flex flex-wrap items-center gap-2"><p className="break-all font-mono text-xs text-[var(--text-secondary)]">{reference(ticket.id)}</p><button type="button" className="min-h-11 px-2 text-xs font-semibold underline" onClick={()=>{if(!navigator.clipboard){setNotice(t("helpCentre.selectReference", "Select the reference to copy it."));return;}void navigator.clipboard.writeText(reference(ticket.id)).then(()=>setNotice(t("helpCentre.copied", "Conversation reference copied.")),()=>setNotice(t("helpCentre.selectReference", "Select the reference to copy it.")));}}>{t("helpCentre.copyReference", "Copy reference")}</button></div><p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold"><Clock3 size={17} aria-hidden="true"/>{status?.label}{ticket.linkedRide&&<span className="text-xs text-[var(--text-secondary)]">· Linked trip</span>}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{status?.description}</p></>}</div>
          {mode==="compose"?<form onSubmit={create} className="space-y-5 p-4 sm:p-5">
            {invalidRide&&<p className="text-sm">{t("helpCentre.invalidTrip", "That trip is unavailable. Choose another trip or general help.")}</p>}
            {linkedRide?<div className="flex items-start gap-3 rounded-lg bg-[var(--surface-subtle)] p-3"><CarFront size={21} aria-hidden="true" className="shrink-0"/><div className="min-w-0"><p className="text-sm font-semibold">{rides.find(r=>r.id===linkedRide)?.dropAddress||t("helpCentre.selectedTrip", "Selected trip")}</p><p className="text-xs text-[var(--text-secondary)]">{t("helpCentre.context", "Support will receive the linked trip context.")}</p></div></div>:<p className="text-sm text-[var(--text-secondary)]">For a trip-related issue, choose a trip from Help or <Link href={partner?"/partner/bookings":"/bookings"} className="font-semibold underline">your history</Link>.</p>}
            {issueStep==="choices"||!issue?<div><h3 className="mb-2 text-sm font-semibold">{linkedRide?t("helpCentre.tripIssue", "What happened on this trip?"):t("helpCentre.generalIssue", "What can we help you with?")}</h3><ul className="divide-y divide-[var(--border-default)]">{options.map(option=>{const Icon=icons[option.category];return <li key={option.key}><button type="button" onClick={()=>selectIssue(option.key)} className="flex min-h-16 w-full items-center gap-3 py-3 text-left hover:bg-[var(--surface-subtle)]"><Icon size={22} aria-hidden="true" className="shrink-0"/><span className="min-w-0 flex-1"><strong className="block text-sm">{option.title}</strong><span className="block text-xs text-[var(--text-secondary)]">{option.description}</span></span><span aria-hidden="true">›</span></button></li>;})}</ul><button className={secondary+" mt-3"} type="button" onClick={()=>{route("inbox");void sync();}}>{t("helpCentre.return", "Return to Help")}</button></div>:<div className="space-y-4"><button type="button" onClick={backToIssues} className="inline-flex min-h-11 items-center font-semibold text-sm underline">{t("helpCentre.differentIssue", "Choose a different issue")}</button><div><h3 className="text-xl font-semibold">{issue.title}</h3><p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{issue.guidance}</p>{issue.link&&<Link href={issue.link.href} className="mt-2 inline-flex min-h-11 items-center font-semibold text-sm underline">{issue.link.label} ↗</Link>}</div><div className="border-t border-[var(--border-default)] pt-4"><h4 className="font-semibold">{t("helpCentre.stillNeed", "Still need help?")}</h4>{existingIssue?<p className="mt-1 text-sm text-[var(--text-secondary)]">{t("helpCentre.existing", "You already have an open conversation about this trip issue. Continue it instead of opening another.")}</p>:<label className="mt-3 block text-sm font-semibold">{t("helpCentre.tellMore", "Tell us more (optional)")}<textarea className={field+" mt-1"} rows={3} maxLength={2000} value={message} onChange={e=>{setMessage(e.target.value);createId.current=null;}} placeholder={t("helpCentre.detailsPlaceholder", "Share any helpful details.")}/></label>}<p className="mt-2 text-xs text-[var(--text-secondary)]">{t("helpCentre.noSensitive", "Do not include OTPs, passwords, bank details or identity scans.")}</p><button className={button+" mt-3 w-full gap-2 sm:w-auto"} disabled={busy}>{busy?t("helpCentre.opening", "Opening…"):existingIssue?t("helpCentre.continue", "Continue conversation"):t("helpCentre.chat", "Chat with support")}<MessageCircle size={18} aria-hidden="true"/></button></div></div>}
          </form>:ticket?<div className="p-4 sm:p-5"><div ref={threadRef} className="max-h-[56vh] overflow-y-auto overscroll-contain pr-1" tabIndex={0} aria-label={t("helpCentre.private", "Private conversation")}><ol className="space-y-4">{ticket.messages.map((m,i)=><li key={i} className={"flex "+(m.side==="requester"?"justify-end":"justify-start")}><div className={"max-w-[90%] rounded-2xl px-4 py-3 sm:max-w-[82%] "+(m.side==="requester"?"bg-[var(--action-bg)] text-[var(--action-fg)] rounded-br-sm":"bg-[var(--surface-subtle)] text-[var(--text-primary)] rounded-bl-sm")}><p className="text-xs font-semibold">{m.side==="requester"?t("helpCentre.you", "You"):t("helpCentre.staff", "Jaatri support")}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{m.text}</p><time dateTime={m.at} className="mt-2 block text-[11px]">{date(m.at)}</time></div></li>)}</ol></div>
            {newMessages>0&&<button className={secondary+" mt-3 text-sm"} onClick={()=>{setNewMessages(0);threadRef.current?.scrollTo({top:threadRef.current.scrollHeight,behavior:"instant"});}}>{newMessages} new {newMessages===1?"reply":"replies"} · View latest</button>}
            <p className="sr-only" role="status">{newMessages?newMessages+" new support replies":""}</p>
            {ticket.status==="resolved"?<div className="mt-4 rounded-lg bg-[var(--surface-subtle)] p-3 text-sm"><p className="font-semibold">{t("helpCentre.closed", "Conversation closed")}</p><p className="mt-1 text-[var(--text-secondary)]">{t("helpCentre.closedDetail", "If you still need help, select the relevant trip and issue.")}</p><button className={secondary+" mt-2"} onClick={()=>showCompose(ticket.linkedRideId??"")}>{t("driverHome.getHelp", "Get help")}</button></div>:<form onSubmit={reply} className="mt-4 border-t border-[var(--border-default)] pt-4"><label htmlFor="support-reply" className="text-sm font-semibold">{t("helpCentre.message", "Your message")}</label><textarea id="support-reply" className={field+" mt-1"} required rows={3} value={draft} onChange={e=>changeDraft(e.target.value)} maxLength={2000} placeholder={t("helpCentre.replyPlaceholder", "Type your reply")}/><div className="mt-2 flex items-center justify-between gap-2"><p className="text-xs text-[var(--text-secondary)]">{draft.length}/2000 · Never share an OTP</p><button className={button+" shrink-0 gap-2"} disabled={busy||!draft.trim()}>{busy?t("authFlow.sending", "Sending…"):t("helpCentre.send", "Send")}<Send size={16} aria-hidden="true"/></button></div></form>}</div>:<p className="p-5 text-sm">{t("helpCentre.loadPrivate", "Loading the private conversation…")}</p>}
        </>}
      </section>
    </div>}
  </main>;
}
