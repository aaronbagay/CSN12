package com.alter.csn12

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat

// S0 spike: exact alarm scheduling exposed to the WebView as window.CsnAlarm.
object Alarms {
  const val CHANNEL = "csn12_spike"
  private const val PREFS = "csn12_alarm"

  fun pendingIntent(ctx: Context, title: String): PendingIntent {
    val i = Intent(ctx, AlarmReceiver::class.java).putExtra("title", title)
    return PendingIntent.getBroadcast(ctx, 1, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun canScheduleExact(ctx: Context): Boolean =
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).canScheduleExactAlarms()

  /** Schedules at an absolute time. Returns a status line for the results table. */
  fun scheduleAt(ctx: Context, atMillis: Long, title: String): String {
    if (!canScheduleExact(ctx)) return "SCHEDULE_EXACT_ALARM not granted: use 'Open alarm settings' first"
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pendingIntent(ctx, title))
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putLong("at", atMillis).putString("title", title).apply()
    return "scheduled for ${java.util.Date(atMillis)}"
  }

  /** Called after boot: alarms do not survive a reboot, so re-arm the saved one if it is still ahead. */
  fun rearm(ctx: Context) {
    val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val at = p.getLong("at", 0L)
    if (at > System.currentTimeMillis()) scheduleAt(ctx, at, p.getString("title", "CSN-12 alarm") ?: "CSN-12 alarm")
  }

  fun notify(ctx: Context, title: String) {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.createNotificationChannel(NotificationChannel(CHANNEL, "CSN-12 spike alarms", NotificationManager.IMPORTANCE_HIGH))
    val n = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(title)
      .setContentText("Exact alarm fired at ${java.util.Date()}")
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .build()
    nm.notify(System.currentTimeMillis().toInt(), n)
  }
}

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    Alarms.notify(ctx, intent.getStringExtra("title") ?: "CSN-12 alarm")
  }
}

class BootReceiver : BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) Alarms.rearm(ctx)
  }
}

class AlarmBridge(private val ctx: Context) {
  @JavascriptInterface
  fun canScheduleExact(): Boolean = Alarms.canScheduleExact(ctx)

  @JavascriptInterface
  fun openExactAlarmSettings() {
    val i = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${ctx.packageName}"))
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    ctx.startActivity(i)
  }

  @JavascriptInterface
  fun schedule(seconds: Int, title: String): String =
    Alarms.scheduleAt(ctx, System.currentTimeMillis() + seconds * 1000L, title)
}
