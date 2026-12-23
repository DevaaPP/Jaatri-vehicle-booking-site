"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { ClipboardList, FileCheck2, RefreshCw, LogOut, ArrowUpRight } from "lucide-react";
import { useSupportRefresh } from "./useSupportRefresh";
import { button, secondary, request, RequestError } from "./support-ui";
import { CaseDetail, CaseQueue, QueueOverview, stamp, type StaffTicket, type RideContext } from "./SupportCaseWorkspace";
import { VerificationWorkspace, type Applicant, type VerificationQueue, type ReviewSelection, type StudentDetail } from "./SupportVerificationWorkspace";
import type { QueueCase, QueueFilter } from "@/lib/supportOpsPolicy";
import { validId } from "@/lib/supportPolicy";
import styles from "./SupportOps.module.css";

const base="/api/support/staff";
const emptyVerification:VerificationQueue={vendors:[],students:[],reviews:[]};
type Tab="cases"|"verification";
type Draft = {text:string;requestId:string};
const freshDraft=(text=""):Draft=>({text,requestId:crypto.randomUUID()});

export default function SupportWorkspace({admin}:{admin:boolean}) {
  const [tab,setTab]=useState<Tab>("cases");
  const [cases,setCases]=useState<QueueCase[]>([]),casesRef=useRef<QueueCase[]>([]);
  const [filter,setFilter]=useState<QueueFilter>("all");
  const [selected,setSelected]=useState<QueueCase|null>(null),selectedRef=useRef<QueueCase|null>(null);
  const [ticket,setTicket]=useState<StaffTicket|null>(null),ticketRef=useRef<StaffTicket|null>(null);
  const [ride,setRide]=useState<RideContext|null>(null);
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [casesLoaded,setCasesLoaded]=useState(false),[detailLoading,setDetailLoading]=useState(false);
  const [queue,setQueue]=useState<VerificationQueue>(emptyVerification),[queueLoaded,setQueueLoaded]=useState(false);
  const [applicant,setApplicant]=useState<ReviewSelection|null>(null),[studentDetail,setStudentDetail]=useState<StudentDetail|null>(null);
  const [busy,setBusy]=useState(false),busyRef=useRef(false);
  const [notice,setNotice]=useState(""),[error,setError]=useState(""),[detailError,setDetailError]=useState("");
  const [accessLost,setAccessLost]=useState(false),[checked,setChecked]=useState("");
  const [queueChecked,setQueueChecked]=useState("");
  const selectionCounter=useRef(0);
  const syncCounter=useRef(0);
  const activeTab=useRef<Tab>("cases");
  const commitCases=useCallback((data:QueueCase[])=>{casesRef.current=data;setCases(data);setCasesLoaded(true);setChecked(new Date().toISOString());},[]);
  const commitTicket=(data:StaffTicket|null)=>{ticketRef.current=data;setTicket(data);};
  const choose=(item:QueueCase|null,history=true)=>{
    selectionCounter.current++;syncCounter.current++;selectedRef.current=item;setSelected(item);commitTicket(null);setRide(null);setDetailError("");setDetailLoading(false);
    if(history)window.history.pushState(null,"",item?"/support/dashboard?case="+encodeURIComponent(item.id):"/support/dashboard");
  };
  const clearAccess=useCallback(()=>{
    activeTab.current="cases";selectionCounter.current++;syncCounter.current++;
    selectedRef.current=null;ticketRef.current=null;casesRef.current=[];setSelected(null);setTicket(null);setRide(null);setCases([]);setDrafts({});
    setCasesLoaded(false);setQueue(emptyVerification);setQueueLoaded(false);setApplicant(null);setStudentDetail(null);
    setAccessLost(true);setError("Your staff session ended or access was revoked. Sign in again.");setNotice("");
  },[]);
  const denied=(e:unknown)=>e instanceof RequestError&&[401,403].includes(e.status);
  const run=async(fn:()=>Promise<unknown>)=>{
    if(busyRef.current||accessLost)return false;
    busyRef.current=true;setBusy(true);setError("");setNotice("");
    try{await fn();return true;}
    catch(e){if(denied(e))clearAccess();else setError((e as Error).message||"Unable to complete request.");return false;}
    finally{busyRef.current=false;setBusy(false);}
  };
  const loadCases=async()=>{
    const result=await request(base+"/cases");commitCases(result.cases);
    const current=selectedRef.current;
    if(current){
      const fresh=result.cases.find((c:QueueCase)=>c.id===current.id);
      if(!fresh&&!admin){choose(null,false);setNotice("This request is no longer in your active scope.");}
      else if(fresh&&!admin&&fresh.ownership!=="mine"&&ticketRef.current){commitTicket(null);setRide(null);setDrafts(old=>{const next={...old};delete next[current.id];return next;});selectedRef.current=fresh;setSelected(fresh);setNotice("This request is no longer assigned to you.");}
      else if(fresh){selectedRef.current=fresh;setSelected(fresh);}
    }
    return result.cases as QueueCase[];
  };
  const syncCases=async(signal:AbortSignal)=>{
    const sync=++syncCounter.current;
    const selection=selectionCounter.current;
    try{
      const result=await request(base+"/cases","GET",undefined,signal);
      if(signal.aborted||syncCounter.current!==sync||activeTab.current!=="cases")return;
      commitCases(result.cases);setError("");
      const current=selectedRef.current, previous=ticketRef.current;
      if(!current||selectionCounter.current!==selection)return;
      const fresh=result.cases.find((c:QueueCase)=>c.id===current.id);
      if(!fresh&&!admin){choose(null,false);setNotice("This request is no longer assigned to you.");return;}
      if(fresh&&!admin&&fresh.ownership!=="mine"&&previous){commitTicket(null);setRide(null);setDrafts(old=>{const next={...old};delete next[current.id];return next;});selectedRef.current=fresh;setSelected(fresh);setNotice("This request is no longer assigned to you.");return;}
      if(fresh){selectedRef.current=fresh;setSelected(fresh);}
      if(previous&&fresh&&previous.id===fresh.id&&previous.updatedAt!==fresh.updatedAt){
        const detail=await request(base+"/cases/"+fresh.id+"/conversation","GET",undefined,signal);
        // Refresh conversation and timeline only; never re-read or expand linked
        // ride context on an automatic queue update.
        if(!signal.aborted&&syncCounter.current===sync&&selectionCounter.current===selection)commitTicket(detail.ticket);
      }
    }catch(e){
      if(signal.aborted||syncCounter.current!==sync)return;
      if(denied(e))clearAccess();
      else if(e instanceof RequestError&&e.status===404){choose(null,false);setNotice("This request is no longer assigned to you.");}
      else setError((e as Error).message||"Queue refresh unavailable. Existing details may be stale.");
    }
  };
  const auto=useSupportRefresh({enabled:tab==="cases"&&!busy&&!accessLost,active:!!ticket&&ticket.status!=="resolved",refresh:syncCases});
  const loadDetail=async(item:QueueCase)=>{
    const marker=selectionCounter.current;
    setDetailLoading(true);setDetailError("");
    try{
      const result=await request(base+"/cases/"+item.id);
      if(marker!==selectionCounter.current||selectedRef.current?.id!==item.id)return;
      commitTicket(result.ticket);setRide(result.ride||null);
    }catch(e){
      if(marker!==selectionCounter.current)return;
      commitTicket(null);setRide(null);
      if(denied(e))throw e;
      setDetailError((e as Error).message||"Conversation unavailable.");
    }finally{if(marker===selectionCounter.current)setDetailLoading(false);}
  };
  const openCase=(item:QueueCase)=>{
    if(busyRef.current||accessLost)return;
    choose(item);
    if(admin||item.ownership==="mine")void run(()=>loadDetail(item));
  };
  const updateDraft=(text:string)=>{
    const id=selectedRef.current?.id;if(!id)return;
    setDrafts(old=>({...old,[id]:freshDraft(text)}));
  };
  const caseAction=async(action:string,reason?:string)=>{
    const current=selectedRef.current;
    if(!current)return false;
    const submission=drafts[current.id];
    return run(async()=>{
      syncCounter.current++;
      let result;
      try{
        result=await request(base+"/cases/"+current.id,"PATCH",{
          action,
          ...(action==="reply"&&submission?{text:submission.text,requestId:submission.requestId}:{}),
          ...(reason?{reason,version:ticketRef.current?.updatedAt}:{}),
        });
      }catch(e){
        if(e instanceof RequestError&&e.status===409){
          // Keep unsent reply/decision drafts if a competing operation changed the case.
          await loadCases().catch(()=>{});
          if(selectedRef.current?.id===current.id&&(admin||selectedRef.current.ownership==="mine")){
            const latest=await request(base+"/cases/"+current.id+"/conversation").catch(()=>null);
            if(latest)commitTicket(latest.ticket);
          }
        }
        throw e;
      }
      if(action==="reply")setDrafts(old=>({...old,[current.id]:freshDraft()}));
      if(action==="resolve"&&!admin||action==="release"){choose(null);}
      else if(selectedRef.current?.id===current.id){
        commitTicket(result.ticket);selectedRef.current=result.ticket;setSelected(result.ticket);
        if(action==="claim")await loadDetail(result.ticket);
      }
      // The state change is already committed. A failed refresh is not a
      // failed mutation; tell staff to refresh instead of encouraging retries.
      try{await loadCases();}catch(e){if(denied(e)){clearAccess();return;}setError("Update saved; queue refresh failed. Refresh before acting again.");}
      setNotice(({claim:"Request claimed. You can now reply.",reply:"Reply sent.",resolve:"Request resolved.",escalate:"Request escalated to admin.",release:"Request returned to the queue."} as Record<string,string>)[action]||"Request updated.");
    });
  };
  const refreshCases=()=>{
    auto.resume();
    void run(async()=>{const current=selectedRef.current;await loadCases();if(current&&selectedRef.current?.id===current.id&&(admin||selectedRef.current.ownership==="mine"))await loadDetail(selectedRef.current);});
  };
  const refreshVerification=async()=>{
    const result=await request(base+"/verifications");setQueue(result);setQueueLoaded(true);setQueueChecked(new Date().toISOString());
  };
  const activateTab=(next:Tab,history=true)=>{
    if(busyRef.current||accessLost)return;
    activeTab.current=next;setTab(next);setError("");setNotice("");
    if(next==="verification"){
      choose(null,false);if(history)window.history.pushState(null,"","/support/dashboard?tab=verification");
      void run(refreshVerification);
    }else{
      setApplicant(null);setStudentDetail(null);if(history)window.history.pushState(null,"","/support/dashboard");
      void run(loadCases);
    }
  };
  const selectApplicant=(a:Applicant,kind:"vendor"|"student")=>{
    if(busyRef.current||accessLost)return;
    setStudentDetail(null);setApplicant({id:a._id,kind,version:a.updatedAt,canViewEvidence:a.canViewEvidence});
    if(kind==="student")void run(async()=>{
      const detail=await request(base+"/verifications/"+a._id+"/decision");
      setStudentDetail(detail);setApplicant({id:a._id,kind,version:detail.version,canViewEvidence:a.canViewEvidence});
    });
  };
  const submitReview=(decision:string,reason:string,issuerReference:string,confirmed:boolean)=>{
    if(!applicant)return Promise.resolve(false);
    return run(async()=>{
      const final=decision==="approve"||decision==="reject";
      const result=final?await request(base+"/verifications/"+applicant.id+"/decision","POST",{kind:applicant.kind,decision,reason,version:applicant.version,issuerReference,confirmed}):
        await request(base+"/verifications","POST",{applicant:applicant.id,kind:applicant.kind,recommendation:decision,reason});
      setApplicant(null);setStudentDetail(null);
      try{await refreshVerification();}catch(e){if(denied(e)){clearAccess();return;}setError("Decision recorded; verification queue refresh failed.");}
      setNotice(result.message);
    });
  };
  useEffect(()=>{
    const showFromLocation=async()=>{
      const p=new URLSearchParams(location.search),id=p.get("case");
      if(p.get("tab")==="verification"){activateTab("verification",false);return;}
      activeTab.current="cases";setTab("cases");setApplicant(null);setStudentDetail(null);
      if(validId(id)){
        void run(async()=>{const list=await loadCases();const item=list.find(c=>c.id===id);
          if(!item){choose(null,false);setNotice("That request is not in your visible queue.");return;}
          choose(item,false);if(admin||item.ownership==="mine")await loadDetail(item);
        });
      }else{choose(null,false);void run(loadCases);}
    };
    void showFromLocation();
    const onBack=()=>{void showFromLocation();};
    window.addEventListener("popstate",onBack);
    return()=>{window.removeEventListener("popstate",onBack);selectionCounter.current++;syncCounter.current++;};
    // Initial route/history integration; actions use refs for the current scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  return <main className={styles.workspace}><div className={styles.inner}>
    <header className={styles.top}><div><p className={styles.eyebrow}>Jaatri operations · {admin?"Admin oversight":"Support staff"}</p><h1 className={styles.title}>Support operations</h1><p className={styles.sub}>Triage rider and partner conversations, review case-linked ride context, and make evidence-based verification decisions.</p></div><div className="flex flex-wrap gap-2">{admin&&<Link href="/admin/dashboard" className={secondary+" gap-2 text-sm"}>Admin dashboard <ArrowUpRight size={16} aria-hidden="true"/></Link>}<button type="button" className={secondary+" gap-2 text-sm"} onClick={()=>void signOut({redirectTo:"/"})}><LogOut size={16} aria-hidden="true"/> Sign out</button></div></header>
    <nav className={styles.nav} aria-label="Support workspace">{([{key:"cases",label:"Support requests",icon:ClipboardList},{key:"verification",label:"Verification",icon:FileCheck2}] as const).map(({key,label,icon:Icon})=><button type="button" key={key} className={styles.navButton} aria-pressed={tab===key} disabled={busy||accessLost} onClick={()=>activateTab(key)}><Icon size={18} aria-hidden="true"/>{label}</button>)}</nav>
    {notice&&<p className={styles.notice} role="status">{notice}</p>}
    {error&&<p className={styles.notice} role="alert">{error} {accessLost&&<Link className="underline font-semibold" href="/sign-in?returnTo=%2Fsupport%2Fdashboard">Sign in</Link>}</p>}
    {!accessLost&&(tab==="cases"?<>
      <div className={styles.toolbar}><p className={styles.sub}><strong>{auto.offline?"Offline":auto.paused?"Auto-refresh paused":"Updates while visible"}</strong> · {checked?"Last checked "+stamp(checked):"Not checked yet"}<br/>Chat updates are asynchronous, not an emergency response service.</p><button type="button" className={secondary+" gap-2 text-sm"} disabled={busy} onClick={refreshCases}><RefreshCw size={16} aria-hidden="true"/> Refresh</button></div>
      <QueueOverview cases={cases} loaded={casesLoaded} admin={admin} filter={filter} onFilter={setFilter}/>
      <div className={styles.split+" mt-4"}><CaseQueue cases={cases} loaded={casesLoaded} error={error} busy={busy} admin={admin} filter={filter} onFilter={setFilter} selected={selected?.id??null} onSelect={openCase} onRefresh={refreshCases}/>
        <CaseDetail selected={selected} ticket={ticket} ride={ride} busy={busy} admin={admin} loading={detailLoading} detailError={detailError} draft={selected?drafts[selected.id]?.text??"":""} onDraft={updateDraft} onReply={()=>void caseAction("reply")} onBack={()=>choose(null)} onClaim={()=>void caseAction("claim")} onRetry={()=>{const item=selectedRef.current;if(item)void run(()=>loadDetail(item));}} onDecision={caseAction}/></div>
    </>:<><p className={styles.sub+" mb-3"}>{queueChecked?"Last checked "+stamp(queueChecked):"Not checked yet"} · Verification lists are refreshed on demand.</p><VerificationWorkspace queue={queue} loaded={queueLoaded} busy={busy} error={error} selected={applicant} studentDetail={studentDetail} onSelect={selectApplicant} onBack={()=>{setApplicant(null);setStudentDetail(null);}} onRefresh={()=>void run(refreshVerification)} onSubmit={submitReview} base={base}/></>)}
  </div></main>;
}
