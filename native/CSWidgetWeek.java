package com.creatorstudio.v2;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/* The Week widget (Kris, 2026-12-20): ‹ › change the week, tapping a day picks
 * it, and that day's items scroll underneath (CSWidgetWeekService). Each item
 * opens in the app; its box ticks it without opening anything (CSWidgetTap).
 *
 * Draws from snapshot.week, which js/widget.js fills with every day from the
 * Sunday two weeks back to eight weeks ahead:
 *   { from, to, today, days: { "2026-12-20": [ { id, title, at, sub, type,
 *     done, check, link } ] } }        type: film | edit | post | habit | task
 * Days are by date, so after midnight "today" moves on by itself.
 *
 * Which week and day each placed widget shows is kept per widget id. */
public class CSWidgetWeek extends AppWidgetProvider {

    static final String PREV = "cs4.week.PREV";
    static final String NEXT = "cs4.week.NEXT";
    static final String PICK = "cs4.week.PICK";
    static final String HOME = "cs4.week.HOME";
    static final String EXTRA_DATE = "date";

    private static final String TAG = "CSWidgetWeek";
    static final int CREAM = 0xFFEDE5D2, MUTED = 0xFFA9A395, DARK = 0xFF1F1C17, ORANGE = 0xFFFB6900;

    private static final int[] CELLS = { R.id.w_kd0, R.id.w_kd1, R.id.w_kd2, R.id.w_kd3, R.id.w_kd4, R.id.w_kd5, R.id.w_kd6 };
    private static final int[] DOWS = { R.id.w_kdw0, R.id.w_kdw1, R.id.w_kdw2, R.id.w_kdw3, R.id.w_kdw4, R.id.w_kdw5, R.id.w_kdw6 };
    private static final int[] NUMS = { R.id.w_kdn0, R.id.w_kdn1, R.id.w_kdn2, R.id.w_kdn3, R.id.w_kdn4, R.id.w_kdn5, R.id.w_kdn6 };
    private static final int[] DOTS = { R.id.w_kdt0, R.id.w_kdt1, R.id.w_kdt2, R.id.w_kdt3, R.id.w_kdt4, R.id.w_kdt5, R.id.w_kdt6 };
    private static final String[] DOW = { "S", "M", "T", "W", "T", "F", "S" };
    private static final String[] MON = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };
    private static final String[] WEEKDAY = { "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday" };

    static int colorOf(String type) {
        if ("film".equals(type)) return 0xFFFB6900;
        if ("edit".equals(type)) return 0xFF85B7EB;
        if ("post".equals(type)) return 0xFFED93B1;
        if ("habit".equals(type)) return 0xFF5DCAA5;
        return 0xFFB3B3B3;
    }
    static String labelOf(String type) {
        if ("film".equals(type)) return "Film";
        if ("edit".equals(type)) return "Edit";
        if ("post".equals(type)) return "Post";
        if ("habit".equals(type)) return "Habit";
        return "Task";
    }

    // ---------- the provider ----------

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        update(ctx, mgr, ids);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle options) {
        update(ctx, mgr, new int[] { id });
    }

    @Override
    public void onDeleted(Context ctx, int[] ids) {
        for (int id : ids) CSWidgetStore.weekForget(ctx, id);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        String a = intent == null ? null : intent.getAction();
        if (a == null || !(PREV.equals(a) || NEXT.equals(a) || PICK.equals(a) || HOME.equals(a))) return;
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return;
        int off = CSWidgetStore.weekOffset(ctx, id);
        String today = CSWidgetRender.todayIso();
        if (PREV.equals(a) || NEXT.equals(a)) {
            off += PREV.equals(a) ? -1 : 1;
            String start = sundayOf(today, off);
            /* this week lands on today; any other on its Sunday */
            String sel = off == 0 ? today : start;
            CSWidgetStore.weekSave(ctx, id, off, sel);
        } else if (HOME.equals(a)) {
            CSWidgetStore.weekSave(ctx, id, 0, today);
        } else {
            String d = intent.getStringExtra(EXTRA_DATE);
            if (d != null) CSWidgetStore.weekSave(ctx, id, off, d);
        }
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        update(ctx, mgr, new int[] { id });
    }

    // ---------- drawing ----------

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, CSWidgetWeek.class));
        if (ids != null && ids.length > 0) update(c, m, ids);
    }

    static boolean placed(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return false;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, CSWidgetWeek.class));
        return ids != null && ids.length > 0;
    }

    static void update(Context c, AppWidgetManager m, int[] ids) {
        JSONObject snap = CSWidgetStore.snapshot(c);
        JSONObject week = snap == null ? null : snap.optJSONObject("week");
        for (int id : ids) {
            try {
                m.updateAppWidget(id, build(c, id, snap, week));
                m.notifyAppWidgetViewDataChanged(id, R.id.w_klist);
            } catch (Exception e) {
                Log.w(TAG, "Couldn't draw week widget " + id, e);
            }
        }
    }

    private static RemoteViews build(Context c, int id, JSONObject snap, JSONObject week) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.cs_widget_week);
        String today = CSWidgetRender.todayIso();
        int off = CSWidgetStore.weekOffset(c, id);
        String sel = CSWidgetStore.weekSelected(c, id);
        String start = sundayOf(today, off);
        String end = plusDays(start, 6);
        /* a stale pick (from before midnight, or another week) goes back to a day in this one */
        if (sel == null || sel.compareTo(start) < 0 || sel.compareTo(end) > 0) sel = off == 0 ? today : start;

        v.setTextViewText(R.id.w_ktitle, titleFor(off));
        v.setTextViewText(R.id.w_krange, rangeLabel(start, end));
        v.setOnClickPendingIntent(R.id.w_kprev, action(c, id, PREV, null, 1));
        v.setOnClickPendingIntent(R.id.w_knext, action(c, id, NEXT, null, 2));
        v.setOnClickPendingIntent(R.id.w_khead, off == 0 ? CSWidgetRender.link(c, "cs4://go/today") : action(c, id, HOME, null, 3));

        JSONObject days = week == null ? null : week.optJSONObject("days");
        Set<String> flipped = CSWidgetStore.pending(c, "done");
        for (int i = 0; i < 7; i++) {
            String d = plusDays(start, i);
            boolean isSel = d.equals(sel), isToday = d.equals(today);
            v.setInt(CELLS[i], "setBackgroundResource", isSel ? R.drawable.cs_pill_dayon : isToday ? R.drawable.cs_pill_daytoday : R.drawable.cs_pill_day);
            v.setTextViewText(DOWS[i], DOW[i]);
            v.setTextColor(DOWS[i], isSel ? DARK : isToday ? ORANGE : MUTED);
            v.setTextViewText(NUMS[i], String.valueOf(Integer.parseInt(d.substring(8, 10))));
            v.setTextColor(NUMS[i], isSel ? DARK : isToday ? ORANGE : CREAM);
            v.setTextViewText(DOTS[i], dots(days == null ? null : days.optJSONArray(d), isSel, flipped));
            v.setOnClickPendingIntent(CELLS[i], action(c, id, PICK, d, 10 + i));
            v.setContentDescription(CELLS[i], WEEKDAY[i] + " " + MON[Integer.parseInt(d.substring(5, 7)) - 1] + " " + Integer.parseInt(d.substring(8, 10)));
        }

        JSONArray items = days == null ? null : days.optJSONArray(sel);
        int n = items == null ? 0 : items.length();
        int dow = dayOfWeek(sel);
        v.setTextViewText(R.id.w_ksel, WEEKDAY[dow] + ", " + MON[Integer.parseInt(sel.substring(5, 7)) - 1] + " " + Integer.parseInt(sel.substring(8, 10)));
        v.setTextViewText(R.id.w_kcount, n == 0 ? "" : n + (n == 1 ? " item" : " items"));

        boolean covered = week != null && sel.compareTo(week.optString("from", "")) >= 0 && sel.compareTo(week.optString("to", "")) <= 0;
        v.setTextViewText(R.id.w_kempty,
            snap == null ? "Open Creator Studio once to start this widget"
            : week == null ? "Open Creator Studio to load your week"
            : !covered ? "Open Creator Studio to load this week"
            : "Nothing planned. Tap to plan the day.");
        v.setOnClickPendingIntent(R.id.w_kempty, CSWidgetRender.link(c, "cs4://go/today"));

        /* the list: CSWidgetWeekService reads the picked day */
        Intent svc = new Intent(c, CSWidgetWeekService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        svc.putExtra(EXTRA_DATE, sel);
        svc.setData(Uri.parse("cs4://week/" + id + "/" + sel));      // one adapter per widget and day
        v.setRemoteAdapter(R.id.w_klist, svc);
        v.setEmptyView(R.id.w_klist, R.id.w_kempty);
        Intent tpl = new Intent(c, CSWidgetTap.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        v.setPendingIntentTemplate(R.id.w_klist, PendingIntent.getActivity(c, 7000 + id, tpl, flags));
        return v;
    }

    /* up to three dots, one per kind of thing on the day, in the kind's colour */
    private static CharSequence dots(JSONArray items, boolean onOrange, Set<String> flipped) {
        if (items == null || items.length() == 0) return "";
        Set<String> kinds = new LinkedHashSet<>();
        boolean allDone = true;
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o == null) continue;
            kinds.add(o.optString("type", "task"));
            boolean done = o.optBoolean("done", false);
            String key = CSWidgetRender.str(o, "id");
            if (o.optBoolean("check", false) && key != null && flipped.contains(key)) done = !done;
            if (!done) allDone = false;
        }
        SpannableStringBuilder b = new SpannableStringBuilder();
        int k = 0;
        for (String t : kinds) {
            if (k++ == 3) break;
            int s = b.length();
            b.append(allDone ? "○" : "●");
            b.setSpan(new ForegroundColorSpan(onOrange ? DARK : colorOf(t)), s, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return b;
    }

    private static PendingIntent action(Context c, int id, String what, String date, int slot) {
        Intent i = new Intent(c, CSWidgetWeek.class).setAction(what);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        if (date != null) i.putExtra(EXTRA_DATE, date);
        return PendingIntent.getBroadcast(c, id * 100 + slot, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ---------- dates (all "YYYY-MM-DD", local) ----------

    private static Calendar cal(String iso) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(Integer.parseInt(iso.substring(0, 4)), Integer.parseInt(iso.substring(5, 7)) - 1, Integer.parseInt(iso.substring(8, 10)), 12, 0);
        return c;
    }
    private static String fmt(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }
    static String plusDays(String iso, int n) {
        Calendar c = cal(iso);
        c.add(Calendar.DAY_OF_MONTH, n);
        return fmt(c);
    }
    static int dayOfWeek(String iso) {
        return cal(iso).get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY;
    }
    /* the Sunday starting the week `weeks` away from the one holding iso */
    static String sundayOf(String iso, int weeks) {
        return plusDays(iso, -dayOfWeek(iso) + weeks * 7);
    }
    static String titleFor(int off) {
        if (off == 0) return "THIS WEEK";
        if (off == 1) return "NEXT WEEK";
        if (off == -1) return "LAST WEEK";
        return off > 0 ? "IN " + off + " WEEKS" : (-off) + " WEEKS AGO";
    }
    static String rangeLabel(String a, String b) {
        int ma = Integer.parseInt(a.substring(5, 7)) - 1, mb = Integer.parseInt(b.substring(5, 7)) - 1;
        int da = Integer.parseInt(a.substring(8, 10)), db = Integer.parseInt(b.substring(8, 10));
        return MON[ma] + " " + da + " – " + (ma == mb ? "" : MON[mb] + " ") + db;
    }
}
