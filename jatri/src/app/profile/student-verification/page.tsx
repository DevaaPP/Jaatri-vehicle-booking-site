import type { Metadata } from "next";
import StudentVerificationScreen from "@/features/rider/components/StudentVerificationScreen";
export const metadata: Metadata = { title: "Student verification | Jaatri", robots: { index: false, follow: false } };
export default function StudentVerificationPage() { return <StudentVerificationScreen />; }
