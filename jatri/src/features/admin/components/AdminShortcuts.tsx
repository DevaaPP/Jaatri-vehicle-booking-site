import Link from "next/link";
import { ArrowUpRight, ClipboardList, GraduationCap, IndianRupee, ShieldAlert, TicketPercent, Wallet, type LucideIcon } from "lucide-react";
import styles from "./admin-ui.module.css";

export const adminTools = [
  { key: "support", title: "Support operations", description: "Review requests and verification recommendations.", icon: ClipboardList },
  { key: "staff", title: "Support staff", description: "Grant or revoke separate support access.", icon: ShieldAlert },
  { key: "pricing", title: "Fare rules", description: "Update vehicle tariffs, tax and distance limits.", icon: IndianRupee },
  { key: "coupons", title: "Coupons", description: "Draft and publish first-ride offers for new riders.", icon: TicketPercent },
  { key: "students", title: "Student reviews", description: "Review enrollment evidence and decide applications.", icon: GraduationCap },
  { key: "safety", title: "Safety incidents", description: "Triage reports without clearing an active alert.", icon: ShieldAlert },
  { key: "withdrawals", title: "Withdrawals", description: "Review withdrawal status and exceptions.", icon: Wallet },
  { key: "activity", title: "Audit log", description: "See who changed what, when and why.", icon: ClipboardList },
] as const satisfies readonly { key: string; title: string; description: string; icon: LucideIcon }[];

type ToolKey = typeof adminTools[number]["key"];

export function AdminToolLinks({ tools }: { tools: readonly ToolKey[] }) {
  return <ul className={styles.directoryLinks}>
    {tools.map((id) => {
      const item = adminTools.find(({ key }) => key === id)!;
      const { title, description, icon: Icon } = item;
      return <li key={id}>
        <Link className={styles.directoryLink} href={`/admin/${id}`}>
          <Icon size={18} aria-hidden="true" />
          <span><strong>{title}</strong><small>{description}</small></span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </li>;
    })}
  </ul>;
}
