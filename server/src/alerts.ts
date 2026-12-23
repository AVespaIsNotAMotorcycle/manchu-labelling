/**
 * Raises a security alert. It is always logged as one JSON line, so a log watcher can pick it up, and
 * it is emailed to ALERT_EMAIL when email is set up.
 *
 * Only a few emails go out an hour for each kind of alert, so that an attacker cannot use up the mail
 * provider's quota and stop confirmation and reset emails. Each kind has its own allowance, so that
 * flooding one cannot hide another.
 */

type AlertSender = (subject: string, text: string) => Promise<void>;

export const ALERT_EMAILS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

let sender: AlertSender | null = null;
const windows = new Map<string, { startedAt: number; sent: number }>();

/** Called once email is configured, so that alerts are also sent by email. */
export function setAlertSender(send: AlertSender | null): void {
  sender = send;
  windows.clear();
}

export function alert(event: string, details: Record<string, unknown>): void {
  console.warn(JSON.stringify({ level: "alert", event, at: new Date().toISOString(), ...details }));
  if (!sender) return;

  const now = Date.now();
  let window = windows.get(event);
  if (!window || now - window.startedAt >= HOUR_MS) {
    window = { startedAt: now, sent: 0 };
    windows.set(event, window);
  }
  if (window.sent >= ALERT_EMAILS_PER_HOUR) return;
  window.sent += 1;
  const last = window.sent === ALERT_EMAILS_PER_HOUR;
  const text =
    JSON.stringify(details, null, 2) +
    (last ? "\n\nMore alerts of this kind in the next hour will only be in the server's log." : "");
  sender(`Security alert: ${event}`, text).catch((error: unknown) => {
    console.error("Could not send an alert email", error);
  });
}
