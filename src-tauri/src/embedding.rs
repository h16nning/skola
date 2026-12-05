// Text embeddings from macOS (swift/Embedding.swift). The answer is JSON text, one vector or
// null per input, passed through to the page as it is.

#[cfg(target_os = "macos")]
mod native {
    use std::ffi::{CStr, CString, c_char};

    unsafe extern "C" {
        fn skola_embed(input: *const c_char) -> *mut c_char;
        fn skola_free(pointer: *mut c_char);
    }

    pub fn embed(texts: &[String]) -> Option<String> {
        let input = CString::new(serde_json::to_string(texts).ok()?).ok()?;
        // SAFETY: skola_embed reads a NUL-terminated string and returns one it allocated
        // with strdup, or null; skola_free releases it.
        unsafe {
            let output = skola_embed(input.as_ptr());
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
    pub fn embed(_texts: &[String]) -> Option<String> {
        None
    }
}

// Runs off the main thread: the first call loads the model, which takes a moment.
#[tauri::command]
pub async fn embed(texts: Vec<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        native::embed(&texts)
            .unwrap_or_else(|| serde_json::to_string(&vec![(); texts.len()]).unwrap())
    })
    .await
    .map_err(|e| e.to_string())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    #[test]
    fn embeds_each_text_or_answers_null() {
        let texts = vec!["Therapie der NMSOD".to_string(), String::new()];
        let json = super::native::embed(&texts).expect("an answer");
        let vectors: Vec<Option<Vec<f32>>> = serde_json::from_str(&json).unwrap();
        assert_eq!(vectors.len(), 2);
        assert!(vectors[1].is_none());
        // Null while the model's assets are still missing; a 512-wide vector once they are.
        if let Some(vector) = &vectors[0] {
            assert_eq!(vector.len(), 512);
        }
    }
}
