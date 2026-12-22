package io.github.santoshphuyala.nepalifontconverter;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.file.Files;

/**
 * "Save as" through Android's own file picker, so converted files can go to Downloads,
 * Drive and so on without any storage permission.
 */
@CapacitorPlugin(name = "SaveAs")
public class SaveAsPlugin extends Plugin {

    private File pending() {
        return new File(getContext().getCacheDir(), "save-as.tmp");
    }

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (name == null || data == null) {
            call.reject("name and data are required");
            return;
        }
        try (OutputStream out = new FileOutputStream(pending())) {
            out.write(Base64.decode(data, Base64.DEFAULT));
        } catch (Exception e) {
            call.reject("Could not prepare the file: " + e.getMessage());
            return;
        }
        // Android keeps the call in the saved activity state while the picker is open.
        // Large data there crashes the app, so only the small fields stay on the call.
        call.getData().remove("data");

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "saved");
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent picked = result.getResultCode() == Activity.RESULT_OK ? result.getData() : null;
        Uri uri = picked == null ? null : picked.getData();
        if (uri == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            Files.copy(pending().toPath(), out);
            call.resolve(new JSObject().put("saved", true));
        } catch (Exception e) {
            call.reject("Could not save the file: " + e.getMessage());
        } finally {
            pending().delete();
        }
    }
}
