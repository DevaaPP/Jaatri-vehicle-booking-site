export type CaseOwnership = "unassigned" | "mine" | "other";
export type QueueCase = { id:string; subject:string; category:string; status:string; requesterRole:string; assigned:boolean; ownership?:CaseOwnership; linkedRide?:boolean; issueKey?:string; updatedAt:string; createdAt:string };
export type QueueFilter = "all"|"open"|"mine"|"escalated"|"resolved";
export type QueueSort = "updated"|"oldest"|"safety";
export type StaffAction = "claim"|"reply"|"escalate"|"resolve"|"release";
export const safetyTopic = (c:QueueCase) => c.issueKey==="trip_safety" || c.issueKey==="general_safety";
export const caseStatus = (status:string) => ({open:"Unassigned",in_progress:"In progress",escalated:"Escalated",resolved:"Resolved"}[status] || "Unknown");
export const ownershipLabel = (c:QueueCase) => c.ownership==="mine"?"Assigned to me":c.ownership==="other"?"Another staff member":"Unassigned";
export const queueCounts = (cases:QueueCase[]) => ({
  visible:cases.length,open:cases.filter(c=>c.status==="open"&&!c.assigned).length,
  mine:cases.filter(c=>c.ownership==="mine"&&c.status!=="resolved").length,
  escalated:cases.filter(c=>c.status==="escalated").length,
  resolved:cases.filter(c=>c.status==="resolved").length,
  safety:cases.filter(safetyTopic).length,
});
export function filterQueue(cases:QueueCase[],filter:QueueFilter,query:string,sort:QueueSort,category:string="all",side:string="all") {
  const q=query.trim().toLowerCase();
  return cases.filter(c=>{
    if(filter==="open"&&(c.status!=="open"||c.assigned))return false;
    if(filter==="mine"&&(c.ownership!=="mine"||c.status==="resolved"))return false;
    if(filter==="escalated"&&c.status!=="escalated")return false;
    if(filter==="resolved"&&c.status!=="resolved")return false;
    if(category!=="all"&&c.category!==category)return false;
    if(side!=="all"&&c.requesterRole!==side)return false;
    return !q||[c.subject,c.category,c.id,"jt-"+c.id,c.issueKey??"",c.requesterRole,caseStatus(c.status)].some(v=>v.toLowerCase().includes(q));
  }).sort((a,b)=>{
    if(sort==="safety"){const p=Number(safetyTopic(b))-Number(safetyTopic(a));if(p)return p;}
    if(sort==="oldest")return Date.parse(a.createdAt)-Date.parse(b.createdAt)||a.id.localeCompare(b.id);
    return Date.parse(b.updatedAt)-Date.parse(a.updatedAt)||a.id.localeCompare(b.id);
  });
}
export function actionsFor(c:QueueCase,admin:boolean):StaffAction[] {
  if(c.status==="open"&&!c.assigned)return ["claim"];
  if(c.status!=="in_progress"&&c.status!=="escalated")return [];
  if(!admin&&c.ownership!=="mine")return [];
  const result:StaffAction[]=["reply"];
  if(c.status==="in_progress")result.push("escalate","resolve");
  else if(admin)result.push("resolve");
  if(admin)result.push("release");
  return result;
}
export const actionCopy: Record<"escalate"|"resolve"|"release",{title:string;description:string;confirm:string}> = {
  escalate:{title:"Escalate for admin review",description:"The request remains in progress with an escalated status. Record why further review is needed.",confirm:"Escalate request"},
  resolve:{title:"Resolve this request",description:"Closing the request prevents new replies. Send the requester a public explanation first if needed; the internal reason below is not shared.",confirm:"Resolve request"},
  release:{title:"Return to the queue",description:"Remove the current assignment and make this request claimable again. The conversation is preserved.",confirm:"Return to queue"},
};
