"use client";
import { Check } from "lucide-react";
import { useApp } from "./ctx";
import { Sheet } from "./ui";

/** Where the data goes, in plain words. */
export function Privacy() {
  const { t } = useApp();
  return (
    <Sheet title={t("privacyTitle")}>
      <ul className="space-y-3">{t("privacyPoints").split("|").map((x) => <li key={x} className="soft flex gap-3 rounded-2xl bg-white p-4"><Check className="mt-0.5 shrink-0 text-got" />{x}</li>)}</ul>
    </Sheet>
  );
}
