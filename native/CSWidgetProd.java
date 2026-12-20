package com.creatorstudio.v2;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.Log;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/* The three production widgets (Kris, 2026-12-20), drawn as one picture each,
 * sized to the widget — a widget has no view that draws bars on a timeline:
 *   CSWidgetGantt   every video's shoot / edit / post days over two weeks, a today line
 *   CSWidgetStages  how many videos are at Plan, Shoot, Edit, Post
 *   CSWidgetDue     what's due next by post day, with a countdown
 * From snapshot.production (js/widget.js, from js/schedule.js):
 *   { from, to, today, n, stages:{plan,shoot,edit,post},
 *     videos:[{ title, days:{ "YYYY-MM-DD": "film"|"edit"|"post" }, stage, link }], more,
 *     due:[{ title, inDays, sub, link }] }
 * A tap opens the Production screen. */
public abstract class CSWidgetProd extends AppWidgetProvider {

    static final int GANTT = 0, STAGES = 1, DUE = 2;
    private static final String TAG = "CSWidgetProd";
    private static final Class<?>[] PROVIDERS = { CSWidgetGantt.class, CSWidgetStages.class, CSWidgetDue.class };
    static final String[] NAMES = { "gantt", "stages", "due" };

    private static final int CREAM = 0xFFEDE5D2, MUTED = 0xFFA9A395, ORANGE = 0xFFFB6900, CELL = 0xFF2A2620, RED = 0xFFE24B4A;
    private static final String[] MON = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };

    abstract int kind();

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        update(c, m, ids, kind());
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) {
        update(c, m, new int[] { id }, kind());
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        for (int k = 0; k < PROVIDERS.length; k++) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, PROVIDERS[k]));
            if (ids != null && ids.length > 0) update(c, m, ids, k);
        }
    }

    static void placed(Context c, JSONArray out) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        for (int k = 0; k < PROVIDERS.length; k++) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, PROVIDERS[k]));
            if (ids != null && ids.length > 0) out.put(NAMES[k]);
        }
    }

    static void update(Context c, AppWidgetManager m, int[] ids, int kind) {
        JSONObject snap = CSWidgetStore.snapshot(c);
        JSONObject p = snap == null ? null : snap.optJSONObject("production");
        float dens = c.getResources().getDisplayMetrics().density;
        for (int id : ids) {
            try {
                Bundle o = m.getAppWidgetOptions(id);
                int wdp = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                int hdp = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
                if (wdp < 100) wdp = kind == STAGES ? 160 : 300;
                if (hdp < 80) hdp = kind == GANTT ? 190 : 160;
                /* keep the picture under ~1.2 M pixels — a widget's pictures share a memory limit */
                float d = dens;
                while (wdp * d * hdp * d > 1_200_000f && d > 1f) d -= 0.25f;
                Bitmap bmp = Bitmap.createBitmap(Math.max(1, (int) (wdp * d)), Math.max(1, (int) (hdp * d)), Bitmap.Config.ARGB_8888);
                Canvas cv = new Canvas(bmp);
                String said;
                if (kind == GANTT) said = gantt(cv, d, p, snap != null);
                else if (kind == STAGES) said = stages(cv, d, p, snap != null);
                else said = due(cv, d, p, snap != null);
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.cs_widget_prod);
                v.setImageViewBitmap(R.id.w_pimg, bmp);
                v.setContentDescription(R.id.w_pimg, said);
                v.setOnClickPendingIntent(R.id.w_proot, CSWidgetRender.link(c, "cs4://go/production"));
                m.updateAppWidget(id, v);
            } catch (Exception e) {
                Log.w(TAG, "Couldn't draw production widget " + id, e);
            }
        }
    }

    // ---------- drawing helpers ----------

    private static TextPaint text(float d, float sp, int color, boolean bold) {
        TextPaint t = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        t.setColor(color);
        t.setTextSize(sp * d);
        t.setTypeface(bold ? Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) : Typeface.SANS_SERIF);
        return t;
    }
    private static Paint fill(int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(color);
        return p;
    }
    private static String fit(String s, TextPaint t, float w) {
        return TextUtils.ellipsize(s == null ? "" : s, t, Math.max(0, w), TextUtils.TruncateAt.END).toString();
    }
    static int colorOf(String type) {
        if ("film".equals(type)) return 0xFFFB6900;
        if ("edit".equals(type)) return 0xFF85B7EB;
        if ("post".equals(type)) return 0xFFED93B1;
        return 0xFFB3B3B3;
    }
    private static String label(String iso) {
        return MON[Integer.parseInt(iso.substring(5, 7)) - 1] + " " + Integer.parseInt(iso.substring(8, 10));
    }
    /* the header: a kicker on the left, a note on the right; returns its height */
    private static float header(Canvas cv, float d, String k, String note) {
        float pad = 14 * d;
        TextPaint kp = text(d, 12, ORANGE, true);
        kp.setLetterSpacing(0.08f);
        cv.drawText(k, pad, pad + 12 * d, kp);
        if (note != null) {
            TextPaint np = text(d, 11, MUTED, false);
            cv.drawText(note, cv.getWidth() - pad - np.measureText(note), pad + 12 * d, np);
        }
        return pad + 22 * d;
    }
    private static String empty(Canvas cv, float d, float y, String s) {
        TextPaint t = text(d, 13, MUTED, false);
        float pad = 14 * d, w = cv.getWidth() - 2 * pad;
        android.text.StaticLayout l = android.text.StaticLayout.Builder.obtain(s, 0, s.length(), t, (int) w).build();
        cv.save();
        cv.translate(pad, y + 6 * d);
        l.draw(cv);
        cv.restore();
        return s;
    }

    // ---------- the timeline ----------

    static String gantt(Canvas cv, float d, JSONObject p, boolean hasSnap) {
        String from = p == null ? null : p.optString("from", null);
        String to = p == null ? null : p.optString("to", null);
        float top = header(cv, d, "PRODUCTION", from != null && to != null ? label(from) + " – " + label(to) : null);
        if (p == null) return empty(cv, d, top, hasSnap ? "Open Creator Studio to load your production timeline" : "Open Creator Studio once to start this widget");
        JSONArray vids = p.optJSONArray("videos");
        if (vids == null || vids.length() == 0) return empty(cv, d, top, "Nothing scheduled these two weeks. Give a video shoot, edit and post days in its Schedule.");
        String today = CSWidgetRender.todayIso();
        int n = p.optInt("n", 14);
        float pad = 14 * d, W = cv.getWidth(), H = cv.getHeight();
        float labelW = Math.min(W * 0.3f, 100 * d);
        float x0 = pad + labelW, gap = 2 * d;
        float cellW = (W - pad - x0 - gap * (n - 1)) / n;
        /* day letters */
        TextPaint dp = text(d, 9.5f, MUTED, false), dpt = text(d, 9.5f, ORANGE, true);
        int todayCol = -1;
        for (int i = 0; i < n; i++) {
            String iso = CSWidgetWeek.plusDays(from, i);
            if (iso.equals(today)) todayCol = i;
            String s = "SMTWTFS".substring(CSWidgetWeek.dayOfWeek(iso), CSWidgetWeek.dayOfWeek(iso) + 1);
            TextPaint t = iso.equals(today) ? dpt : dp;
            cv.drawText(s, x0 + i * (cellW + gap) + (cellW - t.measureText(s)) / 2, top + 9 * d, t);
        }
        float y = top + 16 * d, rowH = 21 * d, barH = 12 * d, legendH = 20 * d;
        int fitRows = (int) Math.max(1, (H - y - legendH - 6 * d) / rowH);
        int more = p.optInt("more", 0);
        int show = Math.min(vids.length(), fitRows);
        if (show < vids.length()) { more += vids.length() - show; if (show > 1 && more > 0) { show--; more++; } }
        TextPaint lp = text(d, 12, CREAM, false);
        Paint cell = fill(CELL);
        float r = 3 * d;
        for (int k = 0; k < show; k++) {
            JSONObject v = vids.optJSONObject(k);
            if (v == null) continue;
            float cy = y + k * rowH;
            cv.drawText(fit(v.optString("title", "Video"), lp, labelW - 6 * d), pad, cy + barH - 2 * d, lp);
            JSONObject days = v.optJSONObject("days");
            for (int i = 0; i < n; i++) {
                String iso = CSWidgetWeek.plusDays(from, i);
                String ty = days == null ? null : days.optString(iso, null);
                float cx = x0 + i * (cellW + gap);
                cv.drawRoundRect(new RectF(cx, cy, cx + cellW, cy + barH), r, r, ty == null ? cell : fill(colorOf(ty)));
            }
        }
        if (more > 0) {
            TextPaint mp = text(d, 11, MUTED, false);
            cv.drawText("+" + more + " more", pad, y + show * rowH + 10 * d, mp);
        }
        /* today */
        if (todayCol >= 0) {
            Paint tl = fill(CREAM);
            float cx = x0 + todayCol * (cellW + gap) + cellW / 2;
            cv.drawRect(cx - 0.75f * d, y - 3 * d, cx + 0.75f * d, y + show * rowH - rowH + barH + 3 * d, tl);
        }
        /* legend */
        float ly = H - 12 * d, lx = pad;
        TextPaint gp = text(d, 11, MUTED, false);
        for (String[] e : new String[][] { { "film", "Shoot" }, { "edit", "Edit" }, { "post", "Post" } }) {
            cv.drawRoundRect(new RectF(lx, ly - 8 * d, lx + 8 * d, ly), 2 * d, 2 * d, fill(colorOf(e[0])));
            cv.drawText(e[1], lx + 12 * d, ly, gp);
            lx += 12 * d + gp.measureText(e[1]) + 14 * d;
        }
        return "Production timeline, " + vids.length() + " videos";
    }

    // ---------- the stage board ----------

    static String stages(Canvas cv, float d, JSONObject p, boolean hasSnap) {
        float top = header(cv, d, "PIPELINE", null);
        if (p == null) return empty(cv, d, top, hasSnap ? "Open Creator Studio to load your pipeline" : "Open Creator Studio once to start this widget");
        JSONObject s = p.optJSONObject("stages");
        String[][] rows = { { "plan", "Plan" }, { "shoot", "Shoot" }, { "edit", "Edit" }, { "post", "Post" } };
        int[] colors = { 0xFFB3B3B3, 0xFFFB6900, 0xFF85B7EB, 0xFFED93B1 };
        int max = 1, total = 0;
        for (String[] r : rows) { int v = s == null ? 0 : s.optInt(r[0], 0); max = Math.max(max, v); total += v; }
        float pad = 14 * d, W = cv.getWidth(), H = cv.getHeight();
        float rowH = Math.min(34 * d, (H - top - 8 * d) / 4);
        TextPaint lp = text(d, 12.5f, CREAM, false);
        Paint track = fill(CELL);
        StringBuilder said = new StringBuilder("Pipeline:");
        for (int i = 0; i < 4; i++) {
            int v = s == null ? 0 : s.optInt(rows[i][0], 0);
            float y = top + i * rowH;
            cv.drawText(rows[i][1], pad, y + 12 * d, lp);
            TextPaint np = text(d, 14, colors[i], true);
            String ns = String.valueOf(v);
            cv.drawText(ns, W - pad - np.measureText(ns), y + 13 * d, np);
            float by = y + 18 * d, bw = W - 2 * pad;
            cv.drawRoundRect(new RectF(pad, by, pad + bw, by + 5 * d), 2.5f * d, 2.5f * d, track);
            if (v > 0) cv.drawRoundRect(new RectF(pad, by, pad + Math.max(5 * d, bw * v / max), by + 5 * d), 2.5f * d, 2.5f * d, fill(colors[i]));
            said.append(' ').append(rows[i][1]).append(' ').append(v).append(',');
        }
        if (total == 0) {
            TextPaint t = text(d, 11, MUTED, false);
            cv.drawText(fit("Nothing scheduled yet", t, W - 2 * pad), pad, H - 8 * d, t);
        }
        return said.toString();
    }

    // ---------- deadlines ----------

    static String due(Canvas cv, float d, JSONObject p, boolean hasSnap) {
        float top = header(cv, d, "DUE NEXT", null);
        if (p == null) return empty(cv, d, top, hasSnap ? "Open Creator Studio to load your deadlines" : "Open Creator Studio once to start this widget");
        JSONArray a = p.optJSONArray("due");
        if (a == null || a.length() == 0) return empty(cv, d, top, "No post days coming up. Give a video a post day in its Schedule.");
        float pad = 14 * d, W = cv.getWidth(), H = cv.getHeight();
        float rowH = 36 * d;
        int show = (int) Math.max(1, Math.min(a.length(), (H - top) / rowH));
        TextPaint tp = text(d, 13, CREAM, true), sp = text(d, 11, MUTED, false);
        for (int i = 0; i < show; i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            int n = o.optInt("inDays", 0);
            String cnt = n <= 0 ? "Today" : n + "d";
            TextPaint cp = text(d, 13, n <= 2 ? RED : n <= 5 ? ORANGE : MUTED, true);
            float cw = cp.measureText(cnt), y = top + i * rowH;
            cv.drawText(cnt, W - pad - cw, y + 13 * d, cp);
            cv.drawText(fit(o.optString("title", "Video"), tp, W - 2 * pad - cw - 8 * d), pad, y + 13 * d, tp);
            cv.drawText(fit(o.optString("sub", ""), sp, W - 2 * pad), pad, y + 27 * d, sp);
        }
        JSONObject first = a.optJSONObject(0);
        return "Due next: " + (first == null ? "" : first.optString("title", ""));
    }
}
