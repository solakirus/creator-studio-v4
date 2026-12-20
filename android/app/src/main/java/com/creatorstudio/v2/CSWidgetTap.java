package com.creatorstudio.v2;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/* Taps inside a widget's scrolling list. A list has one tap template, so both
 * kinds of tap come here, told apart by their link:
 *   cs4://tick/<id>   the box: ticks it (or takes the tick back) without
 *                     opening the app — it waits in CSWidgetStore like any
 *                     widget tick, and the app saves it the normal way
 *   cs4://go/...      the row: opens that screen in the app
 * It has no window of its own and finishes at once. A tap on a widget may
 * always start an activity; a broadcast receiver on newer Android may not,
 * which is why this is an activity. */
public class CSWidgetTap extends Activity {

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri u = getIntent() == null ? null : getIntent().getData();
        try {
            if (u != null && "tick".equals(u.getHost())) {
                String id = u.getLastPathSegment();
                if (id != null) {
                    CSWidgetStore.tap(this, "done", id, true);
                    CSWidgetRender.updateAll(this);
                    CSWidgetPlugin.queueChanged();
                }
            } else if (u != null) {
                Intent open = new Intent(Intent.ACTION_VIEW, u);
                open.setClassName(getPackageName(), MainActivity.class.getName());
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(open);
            }
        } finally {
            finish();
            overridePendingTransition(0, 0);
        }
    }
}
