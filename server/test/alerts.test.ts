import assert from "node:assert/strict";
import { test } from "node:test";

import { alert, ALERT_EMAILS_PER_HOUR, setAlertSender } from "../src/alerts.ts";

test("alert emails are capped for each kind of alert, while every alert is logged", (context) => {
  context.mock.timers.enable({ apis: ["Date"] });
  const log = context.mock.method(console, "warn", () => {});
  const sent: string[] = [];
  setAlertSender(async (subject, text) => {
    sent.push(`${subject}\n${text}`);
  });
  context.after(() => setAlertSender(null));

  for (let count = 0; count < 50; count += 1) alert("login-address.limited", { count });
  assert.equal(sent.length, ALERT_EMAILS_PER_HOUR);
  assert.match(sent.at(-1) ?? "", /only be in the server's log/);
  assert.equal(log.mock.callCount(), 50);

  // A flood of one kind does not hide another.
  alert("two_factor.disabled", {});
  assert.match(sent.at(-1) ?? "", /two_factor\.disabled/);

  context.mock.timers.tick(60 * 60 * 1000);
  alert("login-address.limited", {});
  assert.equal(sent.length, ALERT_EMAILS_PER_HOUR + 2);
});
