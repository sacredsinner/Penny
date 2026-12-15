package app.pennytracker.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Passes new SMS to Penny while the app is running.
 * A long SMS arrives as several parts; they are joined into one message per sender.
 */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;

        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null || parts.length == 0) return;

        Map<String, StringBuilder> bodies = new LinkedHashMap<>();
        Map<String, Long> times = new LinkedHashMap<>();
        for (SmsMessage part : parts) {
            if (part == null) continue;
            String sender = part.getDisplayOriginatingAddress();
            if (sender == null) sender = "";
            StringBuilder sb = bodies.get(sender);
            if (sb == null) {
                sb = new StringBuilder();
                bodies.put(sender, sb);
                times.put(sender, part.getTimestampMillis());
            }
            String text = part.getMessageBody();
            if (text != null) sb.append(text);
        }

        SmsPlugin plugin = SmsPlugin.getInstance();
        if (plugin == null) return;
        for (Map.Entry<String, StringBuilder> entry : bodies.entrySet()) {
            plugin.onIncomingSms(entry.getKey(), entry.getValue().toString(), times.get(entry.getKey()));
        }
    }
}
