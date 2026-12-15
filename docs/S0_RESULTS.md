# S0 spike results

Recorded 2026-12-15 from the spike harness (`src/s0/`, branch `spike/s0`, merged in PR #2).
"Pass" on the manual rows is the tester's own judgement. Automatic rows come from the harness.

## Summary

| Platform | Environment | Result |
|---|---|---|
| Android | Razr+ (arm64), sideloaded debug apk, WebView 159 | All checks pass |
| Android | Emulator (x86_64), WebView 145 | Partial; superseded by the device run |
| Fedora (KDE Plasma) | Wayland session, WebKitGTK 2.54.3 | All checks pass |
| Windows 11 | WebView2 158, installed build (earlier `pnpm tauri dev` run: notification failed) | All checks pass |
| Kali Linux | | Removed from S0 for now (hardware unavailable); revisit later |

## Results by check

| Check | Android (Razr+) | Fedora (Wayland) | Windows |
|---|---|---|---|
| `rrule-temporal` runs, 09:00 stays 09:00 across DST | pass, native Temporal, 4.2 ms | pass, native Temporal, 3.0 ms | pass, native Temporal, 1.7 ms (dev), 6.1 ms (installed) |
| `tauri-plugin-sql` read/write, data persists | pass | pass | pass |
| Week grid, 200 events, scroll | pass (avg 10.5 ms/frame, 0% over 20 ms) | pass by measurement (avg 15.5 ms, 0% over 20 ms) | pass (avg 16.9 ms, worst 33 ms, 4% over 20 ms) |
| Grid drag-to-move (mouse) | n/a | pass | pass |
| Notification | pass | pass | pass from the installed build (failed under `pnpm tauri dev`) |
| Tray, hide-on-close, tray Quit | n/a | pass | pass |
| Autostart | n/a | pass | pass |
| Exact alarm with screen off | pass | n/a | n/a |
| Exact alarm after reboot | pass | n/a | n/a |

Notes:
- The manual "grid scroll: fail" marks on Fedora and the emulator were not backed by the measurement. The grid scrolls vertically only, by design.
- On Android the first permission check read `canScheduleExactAlarms = false`. After granting the permission, scheduling succeeded.
- The "Android 10" in the Android user agent is frozen by WebView and says nothing about the real OS version.
- WebView versions: WebView2 158, WebKitGTK 2.54.3, Android WebView 159. All three expose native Temporal, so the `rrule-temporal` polyfill is not needed on these.

## Still open before M0

1. Fedora X11 check. Fedora's KDE no longer offers an X11 session by default, so the plan is to run the app with `GDK_BACKEND=x11 pnpm tauri dev` (WebKitGTK through XWayland) and record the result as a workaround-level check, not a full X11 session test.

Removed from S0: Kali Linux (no hardware for now). Windows notification and scroll measurement are closed above.

## Decisions affected

None so far. `rrule-temporal` stays, with no polyfill on the tested WebViews. Open item 7 (Tauri mobile maturity) is closed for the Razr+: SQL, exact alarms, recurrence and scrolling all work.
