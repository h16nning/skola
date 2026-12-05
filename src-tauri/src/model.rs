// Judgements from Apple's on-device language model (swift/Model.swift). The request and the
// answer are JSON text, passed through as they are; the answer is "null" without the model.

#[cfg(target_os = "macos")]
mod native {
    use std::ffi::{CStr, CString, c_char};

    unsafe extern "C" {
        fn skola_model(input: *const c_char) -> *mut c_char;
        fn skola_free(pointer: *mut c_char);
    }

    pub fn ask(request: &str) -> Option<String> {
        let input = CString::new(request).ok()?;
        // SAFETY: skola_model reads a NUL-terminated string and returns one it allocated
        // with strdup, or null; skola_free releases it.
        unsafe {
            let output = skola_model(input.as_ptr());
            if output.is_null() {
                return None;
            }
            let json = CStr::from_ptr(output).to_string_lossy().into_owned();
            skola_free(output);
            Some(json)
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod native {
    pub fn ask(_request: &str) -> Option<String> {
        None
    }
}

// Runs off the main thread: an answer takes about a second.
#[tauri::command]
pub async fn ask_model(request: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        native::ask(&request).unwrap_or_else(|| "null".to_string())
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    #[test]
    fn answers_json_or_nothing() {
        let available = super::native::ask(r#"{"task":"available"}"#);
        // Null before macOS 26; true or false after.
        if available.as_deref() != Some("true") {
            return;
        }
        let json = super::native::ask(
            r#"{"task":"check","prompt":"Capital of France?","answer":"Paris","typed":"paris"}"#,
        )
        .expect("an answer");
        let check: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(check["verdict"], "same");
        assert!(check["missing"].as_array().is_some());
        assert!(super::native::ask(r#"{"task":"nonsense"}"#).is_none());
    }
}
