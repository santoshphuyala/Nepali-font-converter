package io.github.santoshphuyala.nepalifontconverter;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * "Save as" through Android's own file picker, so converted files can go to Downloads,
 * Drive and so on without any storage permission.
 */
@CapacitorPlugin(name = "SaveAs")
public class SaveAsPlugin extends Plugin {

    private static final String STATE_FILE = "saveAsTemporaryFile";

    /* Capacitor has one activity-result callback slot. Serialize requests instead of allowing
       two pickers to overwrite one another's temporary file or resolve the wrong call. */
    private final Object saveLock = new Object();
    private PluginCall pendingCall;
    private String pendingCallId;
    private File pendingFile;
    private boolean restored;

    @Override
    protected Bundle saveInstanceState() {
        synchronized (saveLock) {
            if (pendingFile == null) return null;
            Bundle state = new Bundle();
            state.putString(STATE_FILE, pendingFile.getAbsolutePath());
            return state;
        }
    }

    @Override
    protected void restoreState(Bundle state) {
        if (state == null) return;
        String path = state.getString(STATE_FILE);
        if (path == null) return;
        synchronized (saveLock) {
            pendingFile = new File(path);
            pendingCall = null;
            pendingCallId = null;
            restored = true;
        }
    }

    private boolean matches(PluginCall call) {
        if (call == pendingCall) return true;
        String id = call == null ? null : call.getCallbackId();
        return id != null && id.equals(pendingCallId);
    }

    private static void delete(File file) {
        if (file != null && file.exists() && !file.delete()) file.deleteOnExit();
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[32 * 1024];
        int count;
        while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
        out.flush();
    }

    private void clearPending(File file, PluginCall call) {
        synchronized (saveLock) {
            if (pendingFile == file && (call == null || matches(call))) {
                pendingCall = null;
                pendingCallId = null;
                pendingFile = null;
                restored = false;
            }
        }
        delete(file);
    }

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (name == null || name.trim().isEmpty() || data == null) {
            call.reject("name and data are required");
            return;
        }

        final File temporary;
        synchronized (saveLock) {
            if (pendingCall != null || pendingCallId != null || pendingFile != null) {
                call.reject("A save is already in progress. Finish it before starting another.");
                return;
            }
            try {
                temporary = File.createTempFile("save-as-", ".tmp", getContext().getCacheDir());
            } catch (IOException e) {
                call.reject("Could not prepare the file: " + e.getMessage());
                return;
            }
            pendingCall = call;
            pendingCallId = call.getCallbackId();
            pendingFile = temporary;
        }

        try {
            /* Decode directly to the unique file; do not keep a second, large byte array in memory. */
            ByteArrayInputStream encoded = new ByteArrayInputStream(data.getBytes(StandardCharsets.US_ASCII));
            try (InputStream in = new Base64.InputStream(encoded, Base64.DEFAULT);
                 OutputStream out = new FileOutputStream(temporary)) {
                copy(in, out);
            }
        } catch (Exception e) {
            clearPending(temporary, call);
            call.reject("Could not prepare the file: " + e.getMessage());
            return;
        }

        // Android keeps the call in the saved activity state while the picker is open.
        // Large data there crashes the app, so only the small fields stay on the call.
        if (call.getData() != null) call.getData().remove("data");

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(call, intent, "saved");
            /* If no activity callback is registered Capacitor rejects the call and returns without
               launching anything. In that case there will be no result callback to clean up. */
            String id = call.getCallbackId();
            if (id != null && getBridge() != null && getBridge().getSavedCall(id) == null) {
                clearPending(temporary, call);
            }
        } catch (Exception e) {
            clearPending(temporary, call);
            if (getBridge() != null) getBridge().releaseCall(call);
            call.reject("Could not open the save dialog: " + e.getMessage());
        }
    }

    /**
     * Copy through a backup so a source/read/write failure does not leave an existing destination
     * truncated. SAF does not offer a generic atomic rename, so restoration is best effort and any
     * restoration failure is attached to the original error.
     */
    private void copyToDestination(Uri uri, File source) throws Exception {
        copyToDestination(getContext().getContentResolver(), getContext().getCacheDir(), uri, source);
    }

    private static InputStream openOriginal(ContentResolver resolver, Uri uri) throws IOException {
        try {
            return resolver.openInputStream(uri);
        } catch (FileNotFoundException e) {
            /* A newly created document may not have readable contents yet. */
            return null;
        }
    }

    static void copyToDestination(ContentResolver resolver, File cacheDir, Uri uri, File source) throws Exception {
        File backup = File.createTempFile("save-as-backup-", ".tmp", cacheDir);
        boolean hadOriginal = false;
        boolean destinationTouched = false;
        try {
            /* Only failure to open a new document is optional. A failure while copying its backup
               must be reported, never mistaken for permission to overwrite without a rollback. */
            try (InputStream original = openOriginal(resolver, uri)) {
                if (original != null) {
                    hadOriginal = true;
                    try (OutputStream out = new FileOutputStream(backup)) {
                        copy(original, out);
                    }
                }
            }

            try (InputStream in = new FileInputStream(source)) {
                destinationTouched = true; /* openOutputStream(..., "wt") may truncate immediately */
                OutputStream opened = resolver.openOutputStream(uri, "wt");
                if (opened == null) throw new IOException("The document provider returned no output stream");
                try (OutputStream out = opened) {
                    copy(in, out);
                }
            }
        } catch (Exception e) {
            if (hadOriginal && destinationTouched) {
                try (InputStream in = new FileInputStream(backup)) {
                    OutputStream opened = resolver.openOutputStream(uri, "wt");
                    if (opened == null) throw new IOException("Could not restore the original document");
                    try (OutputStream out = opened) {
                        copy(in, out);
                    }
                } catch (Exception restoreError) {
                    e.addSuppressed(restoreError);
                }
            }
            throw e;
        } finally {
            delete(backup);
        }
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        final File temporary;
        if (call == null) {
            synchronized (saveLock) {
                temporary = pendingFile;
                pendingCall = null;
                pendingCallId = null;
                pendingFile = null;
                restored = false;
            }
            delete(temporary);
            return;
        }
        synchronized (saveLock) {
            /* A recreated activity supplies a dangling call rather than the original callback id. */
            if (restored && pendingCall == null) {
                pendingCall = call;
                pendingCallId = call.getCallbackId();
                restored = false;
            }
            if (!matches(call)) {
                call.reject("This save request is no longer active.");
                return;
            }
            temporary = pendingFile;
        }

        try {
            Intent picked = result.getResultCode() == Activity.RESULT_OK ? result.getData() : null;
            Uri uri = picked == null ? null : picked.getData();
            if (uri == null) {
                call.resolve(new JSObject().put("saved", false));
                return;
            }
            copyToDestination(uri, temporary);
            call.resolve(new JSObject().put("saved", true));
        } catch (Exception e) {
            call.reject("Could not save the file: " + e.getMessage());
        } finally {
            delete(temporary);
            synchronized (saveLock) {
                if (pendingFile == temporary && matches(call)) {
                    pendingCall = null;
                    pendingCallId = null;
                    pendingFile = null;
                    restored = false;
                }
            }
        }
    }
}
