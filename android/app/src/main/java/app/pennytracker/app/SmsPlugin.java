package app.pennytracker.app;

import android.Manifest;
import android.content.ContentResolver;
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
 * - readInboxSms({ limit }): latest messages from the inbox (asks for SMS permission first)
 * - "smsReceived" event: new messages while the app is running (see SmsReceiver)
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

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            readMessages(call);
        } else {
            call.reject("Permission to read SMS was denied. Allow SMS for Penny in Android Settings > Apps > Penny > Permissions.");
        }
    }

    private void readMessages(PluginCall call) {
        JSArray messages = new JSArray();
        ContentResolver cr = getContext().getContentResolver();
        Uri uri = Uri.parse("content://sms/inbox");
        int limit = Math.max(1, Math.min(call.getInt("limit", 300), 2000));

        // Newest first; the limit is applied while reading, because some phones
        // reject "LIMIT" inside the sort order.
        try (Cursor cursor = cr.query(uri, new String[]{"_id", "address", "body", "date"}, null, null, "date DESC")) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow("_id");
                int addrCol = cursor.getColumnIndexOrThrow("address");
                int bodyCol = cursor.getColumnIndexOrThrow("body");
                int dateCol = cursor.getColumnIndexOrThrow("date");
                int count = 0;
                while (cursor.moveToNext() && count < limit) {
                    JSObject item = new JSObject();
                    item.put("id", cursor.getString(idCol));
                    item.put("sender", cursor.getString(addrCol));
                    item.put("body", cursor.getString(bodyCol));
                    item.put("date", cursor.getLong(dateCol));
                    messages.put(item);
                    count++;
                }
            }
        } catch (Exception e) {
            call.reject("Failed to read SMS: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("messages", messages);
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
