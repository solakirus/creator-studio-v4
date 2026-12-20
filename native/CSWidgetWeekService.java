package com.creatorstudio.v2;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/* The scrolling list under the Week widget's days: the picked day's items.
 * A row opens the item in the app; its box ticks it (both through CSWidgetTap,
 * the list's one tap template, told apart by the link they carry). */
public class CSWidgetWeekService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext(), intent);
    }

    static final class Row {
        String id, title, sub, link, type;
        boolean done, check;
    }

    static final class Factory implements RemoteViewsFactory {
        private final Context c;
        private final int widgetId;
        private final List<Row> rows = new ArrayList<>();

        Factory(Context c, Intent intent) {
            this.c = c;
            this.widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }

        @Override public void onCreate() {}
        @Override public void onDestroy() { rows.clear(); }

        @Override
        public void onDataSetChanged() {
            rows.clear();
            String today = CSWidgetRender.todayIso();
            int off = CSWidgetStore.weekOffset(c, widgetId);
            String sel = CSWidgetStore.weekSelected(c, widgetId);
            String start = CSWidgetWeek.sundayOf(today, off), end = CSWidgetWeek.plusDays(start, 6);
            if (sel == null || sel.compareTo(start) < 0 || sel.compareTo(end) > 0) sel = off == 0 ? today : start;
            JSONObject snap = CSWidgetStore.snapshot(c);
            JSONObject week = snap == null ? null : snap.optJSONObject("week");
            JSONObject days = week == null ? null : week.optJSONObject("days");
            JSONArray a = days == null ? null : days.optJSONArray(sel);
            if (a == null) return;
            Set<String> flipped = CSWidgetStore.pending(c, "done");
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o == null) continue;
                Row r = new Row();
                r.id = CSWidgetRender.str(o, "id");
                r.title = CSWidgetRender.str(o, "title") == null ? "Untitled" : CSWidgetRender.str(o, "title");
                r.type = o.optString("type", "task");
                r.check = o.optBoolean("check", false) && r.id != null;
                r.done = o.optBoolean("done", false);
                if (r.check && flipped.contains(r.id)) r.done = !r.done;
                r.link = CSWidgetRender.str(o, "link");
                StringBuilder sub = new StringBuilder(CSWidgetWeek.labelOf(r.type));
                String at = clock(CSWidgetRender.str(o, "at"));
                if (at != null) sub.append(" · ").append(at);
                String s = CSWidgetRender.str(o, "sub");
                if (s != null) sub.append(" · ").append(s);
                r.sub = sub.toString();
                rows.add(r);
            }
        }

        @Override public int getCount() { return rows.size(); }

        @Override
        public RemoteViews getViewAt(int pos) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.cs_widget_week_row);
            if (pos < 0 || pos >= rows.size()) return v;
            Row r = rows.get(pos);
            v.setInt(R.id.w_rbar, "setBackgroundColor", CSWidgetWeek.colorOf(r.type));
            if (r.done) {
                SpannableString t = new SpannableString(r.title);
                t.setSpan(new StrikethroughSpan(), 0, t.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                v.setTextViewText(R.id.w_rtitle, t);
                v.setTextColor(R.id.w_rtitle, 0xFF77736A);
            } else {
                v.setTextViewText(R.id.w_rtitle, r.title);
                v.setTextColor(R.id.w_rtitle, CSWidgetWeek.CREAM);
            }
            v.setTextViewText(R.id.w_rsub, r.sub);
            Intent open = new Intent();
            open.setData(Uri.parse(r.link != null ? r.link : "cs4://go/today"));
            v.setOnClickFillInIntent(R.id.w_rrow, open);
            if (r.check) {
                v.setViewVisibility(R.id.w_rchk, View.VISIBLE);
                v.setImageViewResource(R.id.w_rchk, r.done ? R.drawable.cs_check_on : R.drawable.cs_check_off);
                v.setContentDescription(R.id.w_rchk, (r.done ? "Mark not done: " : "Mark done: ") + r.title);
                Intent tick = new Intent();
                tick.setData(Uri.parse("cs4://tick/" + Uri.encode(r.id)));
                v.setOnClickFillInIntent(R.id.w_rchk, tick);
            } else {
                v.setViewVisibility(R.id.w_rchk, View.INVISIBLE);
            }
            return v;
        }

        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public long getItemId(int pos) { return pos; }
        @Override public boolean hasStableIds() { return false; }

        /* "14:30" -> "2:30P", the way the app labels hours */
        private static String clock(String at) {
            if (at == null || at.length() < 4) return null;
            try {
                String[] p = at.split(":");
                int h = Integer.parseInt(p[0]), m = p.length > 1 ? Integer.parseInt(p[1]) : 0;
                int hr = h % 12 == 0 ? 12 : h % 12;
                return (m == 0 ? String.valueOf(hr) : hr + ":" + String.format(Locale.US, "%02d", m)) + (h >= 12 ? "P" : "A");
            } catch (NumberFormatException e) {
                return null;
            }
        }
    }
}
