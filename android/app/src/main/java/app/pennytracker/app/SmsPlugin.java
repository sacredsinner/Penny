package app.pennytracker.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.Intent;
import android.provider.Settings;
import android.database.Cursor;
import android.net.Uri;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Reads bank / wallet SMS for Penny.
 * - readInboxSms({ limit, offset }): inbox messages, newest first, one page at a time
 *   (offset = how many to skip; limit 0 or missing = everything after offset).
 *   Also returns total, the number of messages in the inbox. Asks for SMS permission first.
 * - "smsReceived" event: new messages while the app is running (see SmsReceiver)
 * - checkSmsPermission(): "granted" | "prompt" | "prompt-with-rationale" | "denied"
 * - openAppSettings(): opens Penny's page in Android Settings (after a permanent denial)
 * Filtering to the user's chosen senders happens in the app before anything is uploaded.
 */
@CapacitorPlugin(
    name = "SmsReader",
    permissions = {
        @Permission(
            strings = { Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS },
            alias = "sms"
        )
    }
)
public class SmsPlugin extends Plugin {
    private static SmsPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    public static SmsPlugin getInstance() {
        return instance;
    }

    @PluginMethod
    public void readInboxSms(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionCallback");
            return;
        }
        readMessages(call);
    }

    /** Current SMS permission state, checked fresh every time (never cached). */
    @PluginMethod
    public void checkSmsPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("sms", getPermissionState("sms").toString());
        call.resolve(ret);
    }

    /** Opens Penny's App info page so the user can turn SMS permission back on. */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        PermissionState state = getPermissionState("sms");
        if (state == PermissionState.GRANTED) {
            readMessages(call);
        } else if (state == PermissionState.DENIED) {
            // "Don't ask again" / denied twice: Android will not show the prompt any more
            call.reject("SMS permission is turned off for Penny.", "PERMISSION_DENIED_PERMANENTLY");
        } else {
            call.reject("Penny needs SMS permission to read your bank and wallet alerts.", "PERMISSION_DENIED");
        }
    }

    private void readMessages(PluginCall call) {
        JSArray messages = new JSArray();
        ContentResolver cr = getContext().getContentResolver();
        Uri uri = Uri.parse("content://sms/inbox");
        // 0 (or no limit) reads the whole inbox
        int requested = call.getInt("limit", 0);
        int limit = requested <= 0 ? Integer.MAX_VALUE : requested;
        int offset = Math.max(0, call.getInt("offset", 0));
        int total = 0;

        // Newest first; the limit is applied while reading, because some phones
        // reject "LIMIT" inside the sort order.
        try (Cursor cursor = cr.query(uri, new String[]{"_id", "address", "body", "date"}, null, null, "date DESC")) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow("_id");
                int addrCol = cursor.getColumnIndexOrThrow("address");
                int bodyCol = cursor.getColumnIndexOrThrow("body");
                int dateCol = cursor.getColumnIndexOrThrow("date");
                total = cursor.getCount();
                int count = 0;
                // Jump to the first message of this page
                boolean hasRow = offset < total && cursor.moveToPosition(offset);
                while (hasRow && count < limit) {
                    JSObject item = new JSObject();
                    item.put("id", cursor.getString(idCol));
                    item.put("sender", cursor.getString(addrCol));
                    item.put("body", cursor.getString(bodyCol));
                    item.put("date", cursor.getLong(dateCol));
                    messages.put(item);
                    count++;
                    hasRow = cursor.moveToNext();
                }
            }
        } catch (SecurityException e) {
            // Permission revoked while the app was open
            call.reject("SMS permission is no longer granted.", "PERMISSION_DENIED");
            return;
        } catch (Exception e) {
            call.reject("Failed to read SMS: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("messages", messages);
        ret.put("total", total);
        call.resolve(ret);
    }

    public void onIncomingSms(String sender, String body, long timestamp) {
        JSObject data = new JSObject();
        data.put("sender", sender);
        data.put("body", body);
        data.put("date", timestamp);
        notifyListeners("smsReceived", data);
    }
}
