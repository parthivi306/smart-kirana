"use client";
import { useEffect, useRef } from "react";
import { Volume2 } from "lucide-react";
import { useApp } from "./ctx";
import { Chip } from "./ui";
import { SalesChart, TopItems } from "./Extra";
export function Ask() {
  const { t, answers, handleText, say, online, owner } = useApp(), end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [answers.length]);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <p className="soft rounded-2xl bg-white p-4 text-xl font-semibold">{t("askHello")}</p>
      <div className="flex flex-wrap gap-2">{(["q1", "q2", "q3", "q4", "q5", "q6", "q7"] as const).map((q) => <Chip key={q} disabled={!online} onClick={() => void handleText(t(q))}>{t(q)}</Chip>)}</div>
      <div className="space-y-3" aria-live="polite">{answers.map((x, i) => <div key={i} className="space-y-2">
        <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-4 py-2 text-white">{x.q}</p>
        <div className="ledger max-w-[95%] rounded-2xl rounded-bl-sm py-3 pr-3"><p className="text-xl font-semibold leading-snug">{x.a}</p><div className="mt-1 flex items-center justify-between"><button type="button" onClick={() => say(x.a, true)} className="flex min-h-14 items-center gap-2 font-bold text-ink"><Volume2 />{t("listen")}</button></div></div>
      </div>)}</div>
      <div ref={end} />
      {owner && !answers.length && <><SalesChart /><TopItems /></>}
    </div>
  );
}
