"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { useTranslation } from "@/context/LanguageContext";
import { parseRiderRatingSummary, type RiderRatingSummary } from "@/lib/riderRating";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; rating: RiderRatingSummary };

export default function RiderRatingCard({ accountId }: { accountId: string }) {
  const { t, language } = useTranslation();
  const [result, setResult] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 6000);
    void fetch("/api/account/rating", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Unable to retrieve rating");
        const data = await response.json();
        const rating = data.success === true ? parseRiderRatingSummary(data.rating) : null;
        if (!rating) throw new Error("Invalid rating");
        if (active) setResult({ status: "ready", rating });
      })
      .catch(() => { if (active) setResult({ status: "error" }); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [accountId, attempt]);

  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const countFormat = new Intl.NumberFormat(language);
  const title = t("accountHub.rating", "Your rider rating");
  return (
    <section aria-label={title} className="mt-4 flex items-start gap-3 rounded-xl bg-[var(--surface)] px-4 py-3">
      <Star size={25} strokeWidth={1.9} aria-hidden="true" className="mt-1 shrink-0 text-[var(--accent-ink)]" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div role="status" aria-live="polite" className="mt-1">
          {result.status === "loading" ? <p className="text-sm text-[var(--text-secondary)]">{t("accountHub.ratingLoading", "Loading rating…")}</p>
            : result.status === "error" ? <p className="text-sm text-[var(--text-secondary)]">{t("accountHub.ratingUnavailable", "Rating unavailable")}</p>
              : result.rating.average === null ? <>
                <p className="text-sm font-medium">{t("accountHub.ratingUnrated", "Not rated yet")}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{t("accountHub.ratingUnratedDetail", "Your rating will appear after a driver rates a completed ride.")}</p>
              </> : <>
                <p className="text-lg font-bold tabular-nums">{number.format(result.rating.average)} / 5</p>
                <p className="text-sm text-[var(--text-secondary)]">{result.rating.count === 1
                  ? t("accountHub.ratingCountOne", "Based on 1 rated ride")
                  : t("accountHub.ratingCount", "Based on {count} rated rides").replace("{count}", countFormat.format(result.rating.count))}</p>
              </>}
        </div>
        {result.status === "error" && <button type="button" className="min-h-11 text-sm font-semibold underline underline-offset-4"
          onClick={() => { setResult({ status: "loading" }); setAttempt(value => value + 1); }}>{t("accountHub.retry", "Retry")}</button>}
      </div>
    </section>
  );
}
