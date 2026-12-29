package io.github.santoshphuyala.nepalifontconverter;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.content.Context;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class SaveAsPluginTest {
    private Context context() {
        return InstrumentationRegistry.getInstrumentation().getTargetContext();
    }

    private static void write(File file, String value) throws Exception {
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(value.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String read(File file) throws Exception {
        try (FileInputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[1024];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private Uri uriFor(Context context, File file) {
        return FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", file);
    }

    @Test
    public void copiesConvertedBytesToDocumentProvider() throws Exception {
        Context context = context();
        File dir = new File(context.getCacheDir(), "save-as-test-" + System.nanoTime());
        assertTrue(dir.mkdirs());
        File source = new File(dir, "source.tmp");
        File destination = new File(dir, "destination.txt");
        write(source, "converted");
        write(destination, "old");

        SaveAsPlugin.copyToDestination(context.getContentResolver(), context.getCacheDir(),
            uriFor(context, destination), source);

        assertEquals("converted", read(destination));
    }

    @Test
    public void sourceFailureDoesNotTruncateExistingDestination() throws Exception {
        Context context = context();
        File dir = new File(context.getCacheDir(), "save-as-test-" + System.nanoTime());
        assertTrue(dir.mkdirs());
        File destination = new File(dir, "destination.txt");
        File unreadableSource = new File(dir, "source-is-a-directory");
        write(destination, "original");
        assertTrue(unreadableSource.mkdirs());

        try {
            SaveAsPlugin.copyToDestination(context.getContentResolver(), context.getCacheDir(),
                uriFor(context, destination), unreadableSource);
            fail("A directory must not be copied as a source file");
        } catch (Exception expected) {
            /* The destination must still contain the original bytes. */
        }

        assertEquals("original", read(destination));
    }
}
