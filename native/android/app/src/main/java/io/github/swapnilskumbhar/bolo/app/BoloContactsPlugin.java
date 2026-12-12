package io.github.swapnilskumbhar.bolo.app;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * One contact, picked by the shopkeeper on Android's own contacts screen. Needs no contacts permission:
 * Android lets Bolo read only the one number that was tapped, never the address book.
 */
@CapacitorPlugin(name = "BoloContacts")
public class BoloContactsPlugin extends Plugin {
    /** pick() -> { name, phone }, or {} if nothing was picked. */
    @PluginMethod
    public void pick(PluginCall call) {
        try {
            startActivityForResult(call, new Intent(Intent.ACTION_PICK).setType(Phone.CONTENT_TYPE), "picked");
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage())); // no contacts app
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null && data.getData() != null) {
            String[] cols = { Phone.DISPLAY_NAME, Phone.NUMBER };
            try (Cursor c = getContext().getContentResolver().query(data.getData(), cols, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    out.put("name", c.getString(0));
                    out.put("phone", c.getString(1));
                }
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
                return;
            }
        }
        call.resolve(out);
    }
}
