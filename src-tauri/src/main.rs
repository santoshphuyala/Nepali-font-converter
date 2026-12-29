// Windows app shell: the web page does all the work; this only adds a "Save as" dialog.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

/// Asks where to save, then writes the file. Returns false if the user cancels.
/// The request body is the file content; the suggested name is in the `file-name` header.
/* Raw requests are borrowed from the IPC message. Tauri's async wrapper owns that message while
   extracting them; the async attribute keeps the blocking dialog off the main thread. */
#[tauri::command(async)]
fn save_file(window: tauri::WebviewWindow, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(contents) = request.body() else {
        return Err("expected the file content as bytes".into());
    };
    let header = request.headers().get("file-name").and_then(|v| v.to_str().ok());
    let name = percent_decode_str(header.ok_or("missing file name")?)
        .decode_utf8()
        .map_err(|e| e.to_string())?;

    let mut dialog = window.dialog().file().set_parent(&window).set_file_name(name.as_ref());
    if let Some((_, ext)) = name.rsplit_once('.') {
        dialog = dialog.add_filter(format!("{} file", ext.to_uppercase()), &[ext]);
    }
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    std::fs::write(path, contents).map_err(|e| e.to_string())?;
    Ok(true)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_file])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
