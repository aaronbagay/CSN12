// S0 spike harness (docs/IMPLEMENTATION_PLAN.md, S0). Throwaway: delete after M0.
// Each check records pass, fail, workaround or info. Results persist in localStorage per device.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./spike.css";
import {
  alarm,
  checkAutostart,
  checkNotification,
  checkRecurrence,
  checkSql,
  isAndroid,
  type CheckResult,
  type EnvInfo,
  type Status,
} from "./checks";
import { WeekGrid, type ScrollStats } from "./WeekGrid";

const STORE = "s0-results";

const MANUAL: { id: string; label: string; android?: boolean; desktop?: boolean }[] = [
  { id: "tray", label: "Tray icon is visible", desktop: true },
  { id: "hide-on-close", label: "Closing the window hides it and the tray keeps running", desktop: true },
  { id: "tray-quit", label: "Tray > Quit exits the app", desktop: true },
  { id: "notification", label: "Notification was shown" },
  { id: "autostart", label: "App starts after logging out and in", desktop: true },
  { id: "grid-drag", label: "Dragging an event moves it and snaps to 15 minutes", desktop: true },
  { id: "grid-scroll", label: "Week grid scrolls smoothly" },
  { id: "alarm-screen-off", label: "Exact alarm fired with the screen off", android: true },
  { id: "alarm-reboot", label: "Exact alarm fired after a reboot", android: true },
];

export default function SpikeApp() {
  const [results, setResults] = useState<Record<string, CheckResult>>(() =>
    JSON.parse(localStorage.getItem(STORE) ?? "{}"),
  );
  const [env, setEnv] = useState<EnvInfo | null>(null);
  const [log, setLog] = useState("");
  const [stats, setStats] = useState<ScrollStats | null>(null);

  const record = (id: string, r: CheckResult) =>
    setResults((prev) => {
      const next = { ...prev, [id]: r };
      localStorage.setItem(STORE, JSON.stringify(next));
      return next;
    });

  const run = async (id: string, fn: () => CheckResult | Promise<CheckResult>) => {
    try {
      record(id, await fn());
    } catch (e) {
      record(id, { status: "fail", note: String(e) });
    }
  };

  useEffect(() => {
    invoke<EnvInfo>("env_info").then(setEnv).catch((e) => setLog(String(e)));
  }, []);

  const onStats = (s: ScrollStats) => {
    setStats(s);
    record("grid-scroll-auto", {
      status: s.slowPct < 10 ? "pass" : "fail",
      note: `${s.frames} frames, avg ${s.avgMs.toFixed(1)} ms, worst ${s.worstMs.toFixed(0)} ms, ${s.slowPct.toFixed(0)}% over 20 ms`,
    });
  };

  const mark = (id: string, status: Status) =>
    record(id, { status, note: results[id]?.note ?? "" });

  const a = alarm();
  const exportJson = JSON.stringify({ env, userAgent: navigator.userAgent, results }, null, 2);

  return (
    <div className="s0">
      <h1>CSN-12 S0 spike</h1>
      <pre>
        {env
          ? `${env.os}/${env.arch}  session: ${env.session ?? "n/a"}  webview: ${env.webview ?? "unknown"}`
          : "reading environment..."}
        {"\n"}
        {navigator.userAgent}
        {log && `\n${log}`}
      </pre>

      <h2>Automatic checks</h2>
      <button onClick={() => run("rrule-temporal", checkRecurrence)}>rrule-temporal</button>
      <button onClick={() => run("sql", checkSql)}>SQLite read/write</button>
      <button onClick={() => run("notification-sent", checkNotification)}>Send notification</button>
      {!isAndroid && <button onClick={() => run("autostart-enabled", checkAutostart)}>Enable autostart</button>}

      {isAndroid && (
        <>
          <h2>Android exact alarm</h2>
          {!a && <pre>CsnAlarm bridge not found: the Kotlin side is not wired in this build.</pre>}
          {a && (
            <>
              <button onClick={() => record("alarm-permission", { status: "info", note: `canScheduleExactAlarms = ${a.canScheduleExact()}` })}>
                Check permission
              </button>
              <button onClick={() => a.openExactAlarmSettings()}>Open alarm settings</button>
              <button onClick={() => record("alarm-scheduled", { status: "info", note: a.schedule(60, "CSN-12 alarm in 60 s") })}>
                Alarm in 60 s
              </button>
              <button onClick={() => record("alarm-scheduled", { status: "info", note: a.schedule(300, "CSN-12 alarm in 5 min") })}>
                Alarm in 5 min (reboot test)
              </button>
              <p>
                Screen-off test: schedule 60 s, lock the phone. Reboot test: schedule 5 min, reboot at once, wait.
              </p>
            </>
          )}
        </>
      )}

      <h2>Week grid (200 events)</h2>
      <p>
        {isAndroid ? "Flick-scroll the grid." : "Scroll the grid and drag an event."}{" "}
        {stats && `Last scroll: avg ${stats.avgMs.toFixed(1)} ms, worst ${stats.worstMs.toFixed(0)} ms.`}
      </p>
      <WeekGrid onStats={onStats} />

      <h2>Results</h2>
      <table>
        <tbody>
          {Object.entries(results).map(([id, r]) => (
            <tr key={id}>
              <td>{id}</td>
              <td className={r.status}>{r.status}</td>
              <td>{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Manual checks</h2>
      <table>
        <tbody>
          {MANUAL.filter((m) => (isAndroid ? !m.desktop : !m.android)).map((m) => (
            <tr key={m.id}>
              <td>{m.label}</td>
              <td className={results[m.id]?.status}>{results[m.id]?.status ?? ""}</td>
              <td>
                <button onClick={() => mark(m.id, "pass")}>pass</button>
                <button onClick={() => mark(m.id, "fail")}>fail</button>
                <button onClick={() => mark(m.id, "workaround")}>workaround</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Export</h2>
      <button onClick={() => navigator.clipboard.writeText(exportJson)}>Copy results JSON</button>
      <button
        onClick={() => {
          localStorage.removeItem(STORE);
          setResults({});
        }}
      >
        Clear results
      </button>
    </div>
  );
}
