import type { Ctx } from "./ctx";
/**
 * Message router. One entry point; channels are swapped here.
 *  wa / sms : open the phone's own app, the owner presses send.
 *  Outbox   : simulated messages, written by runDueJobs() in lib/ledger.ts.
 *  Later    : a paid WhatsApp Business channel would be one more case.
 * In the sample shop every message goes to the owner's demo number, never to a made-up one.
 */
export function openMessage(app: Pick<Ctx, "settings" | "toast" | "open" | "t">, channel: "wa" | "sms", phone: string | undefined, text: string): boolean {
  const to = app.settings.demo ? app.settings.demoPhone : phone;
  if (!to && app.settings.demo) { app.toast(app.t("setDemoPhone")); app.open({ k: "more" }); return false; }
  const body = encodeURIComponent(text);
  // Without a number WhatsApp asks him to choose the chat.
  window.open(channel === "wa" ? `https://wa.me/${to ? "91" + to : ""}?text=${body}` : `sms:${to ? "+91" + to : ""}?body=${body}`, "_blank", "noopener");
  return true;
}
