use std::{env, path::PathBuf, process::Command};

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_swift();
    }
    tauri_build::build()
}

// Compiles the files in swift/ into a static library with the Swift compiler that comes
// with Xcode, so the app needs no Swift bridge crate. Rust calls it through extern "C".
fn build_swift() {
    let sources = [
        "swift/Embedding.swift",
        "swift/Haptics.swift",
        "swift/Model.swift",
        "swift/Trackpad.swift",
    ];
    for source in sources {
        println!("cargo:rerun-if-changed={source}");
    }

    let out = PathBuf::from(env::var("OUT_DIR").unwrap());
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "aarch64" => "arm64",
        other => other,
    }
    .to_string();
    // Embeddings need macOS 14 and the language model macOS 26; before, the library loads and
    // answers nothing.
    let target = format!("{arch}-apple-macosx11.0");

    let status = Command::new("xcrun")
        .args([
            "swiftc",
            "-emit-library",
            "-static",
            "-O",
            "-parse-as-library",
        ])
        .args([
            "-module-name",
            "SkolaNative",
            "-target",
            &target,
        ])
        .args(sources)
        .arg("-o")
        .arg(out.join("libskola_native.a"))
        .status()
        .expect("xcrun swiftc could not run: install Xcode or its command line tools");
    assert!(status.success(), "swiftc failed to compile {sources:?}");

    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-lib=static=skola_native");
    println!("cargo:rustc-link-lib=framework=NaturalLanguage");
    println!("cargo:rustc-link-lib=framework=Foundation");
    println!("cargo:rustc-link-lib=framework=AppKit");
    // Weak, so the app still opens on macOS versions without it.
    println!("cargo:rustc-link-arg=-Wl,-weak_framework,FoundationModels");

    // The Swift runtime is part of macOS; the linker finds its stubs in the SDK and the
    // compatibility shims in the toolchain.
    let sdk = xcrun(&["--sdk", "macosx", "--show-sdk-path"]);
    println!("cargo:rustc-link-search=native={sdk}/usr/lib/swift");
    let swiftc = xcrun(&["--find", "swiftc"]);
    let toolchain = PathBuf::from(swiftc).join("../../lib/swift/macosx");
    println!("cargo:rustc-link-search=native={}", toolchain.display());
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
}

fn xcrun(args: &[&str]) -> String {
    let output = Command::new("xcrun")
        .args(args)
        .output()
        .expect("xcrun could not run");
    String::from_utf8(output.stdout).unwrap().trim().to_string()
}
