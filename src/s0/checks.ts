// S0 spike checks. Throwaway code: it answers stack questions, it is not product code.
import { RRuleTemporal } from "rrule-temporal";
import Database from "@tauri-apps/plugin-sql";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

export type Status = "pass" | "fail" | "workaround" | "info";
export interface CheckResult {
  status: Status;
  note: string;
}

export const isAndroid = /Android/i.test(navigator.userAgent);

/** rrule-temporal in this WebView: native Temporal or polyfill, floating times, speed. */
export function checkRecurrence(): CheckResult {
  const nativeTemporal = typeof (globalThis as { Temporal?: unknown }).Temporal !== "undefined";
  const t0 = performance.now();
  // Floating-time carrier: every time is wall-clock, carried as UTC.
  const weekly = new RRuleTemporal({
    rruleString: "DTSTART;TZID=UTC:20270104T090000\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=200",
  });
  const all = weekly.all();
  // A 09:00 rule must stay 09:00 across the March DST change, wherever the device zone is.
  const across = new RRuleTemporal({
    rruleString: "DTSTART;TZID=UTC:20270301T090000\nRRULE:FREQ=DAILY;COUNT=30",
  }).all();
  const ms = performance.now() - t0;
  const stable = across.every((z) => z.hour === 9 && z.minute === 0);
  const ok = all.length === 200 && stable;
  const first = all[0]?.toString().slice(0, 16);
  return {
    status: ok ? "pass" : "fail",
    note:
      `${nativeTemporal ? "native Temporal" : "polyfill (no native Temporal)"}; ` +
      `${all.length} occurrences, first ${first}, 09:00 stable across DST: ${stable}; ${ms.toFixed(1)} ms`,
  };
}

/** tauri-plugin-sql: create, write, read back, and count rows left by earlier runs. */
export async function checkSql(): Promise<CheckResult> {
  const db = await Database.load("sqlite:s0_spike.db");
  await db.execute(
    "CREATE TABLE IF NOT EXISTS spike (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT NOT NULL, at TEXT NOT NULL)",
  );
  const note = `row ${Math.random().toString(36).slice(2, 8)}`;
  await db.execute("INSERT INTO spike (note, at) VALUES ($1, $2)", [note, new Date().toISOString()]);
  const rows = await db.select<{ note: string }[]>("SELECT note FROM spike ORDER BY id DESC LIMIT 1");
  const count = await db.select<{ n: number }[]>("SELECT COUNT(*) AS n FROM spike");
  const ok = rows[0]?.note === note;
  return {
    status: ok ? "pass" : "fail",
    note: `wrote and read back "${note}"; ${count[0]?.n} rows total. Restart the app and run again: the total should keep growing.`,
  };
}

export async function checkNotification(): Promise<CheckResult> {
  let granted = await isPermissionGranted();
  if (!granted) granted = (await requestPermission()) === "granted";
  if (!granted) return { status: "fail", note: "permission not granted" };
  sendNotification({ title: "CSN-12 spike", body: "If you can see this, notifications work." });
  return { status: "info", note: "sent; confirm you saw it, then mark pass or fail" };
}

export async function checkAutostart(): Promise<CheckResult> {
  if (isAndroid) return { status: "info", note: "not applicable on Android" };
  const { enable, isEnabled } = await import("@tauri-apps/plugin-autostart");
  await enable();
  const on = await isEnabled();
  return {
    status: on ? "info" : "fail",
    note: on ? "enabled; log out and back in, then mark pass or fail" : "enable() did not stick",
  };
}

// ---- Android exact alarm bridge (Kotlin side: MainActivity.kt, AlarmBridge.kt) ----
interface AlarmBridge {
  canScheduleExact(): boolean;
  openExactAlarmSettings(): void;
  schedule(seconds: number, title: string): string;
}
export const alarm = (): AlarmBridge | undefined =>
  (window as unknown as { CsnAlarm?: AlarmBridge }).CsnAlarm;

export interface EnvInfo {
  os: string;
  arch: string;
  session: string | null;
  webview: string | null;
}
