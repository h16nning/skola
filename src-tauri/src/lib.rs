mod embedding;

use tauri::menu::{AboutMetadata, Menu, MenuItem, MenuItemBuilder, SubmenuBuilder};
use tauri::{
    AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent, Wry, webview::PageLoadEvent,
};

// The Card menu's items, which the page enables while a card is open.
struct CardMenu {
    extend: MenuItem<Wry>,
    split: MenuItem<Wry>,
    skip: MenuItem<Wry>,
    retire: MenuItem<Wry>,
    info: MenuItem<Wry>,
    // Enabled by the cards view while a card or a selection is there to tag.
    tag: MenuItem<Wry>,
    untag: MenuItem<Wry>,
}

// Item ids are what the page receives in its "menu" event.
fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, label: &str, shortcut: &str| {
        MenuItemBuilder::with_id(id, label)
            .accelerator(shortcut)
            .build(app)
    };

    let skola = SubmenuBuilder::new(app, "Skola")
        .about(Some(AboutMetadata::default()))
        .separator()
        .item(&MenuItemBuilder::with_id("update", "Check for Updates…").build(app)?)
        .separator()
        .item(&item("/settings", "Settings…", "CmdOrCtrl+,")?)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    let file = SubmenuBuilder::new(app, "File")
        .item(&item("new", "New Card", "CmdOrCtrl+N")?)
        .item(&item("submit", "Done", "CmdOrCtrl+Enter")?)
        .item(&item("sync", "Sync Now", "Alt+CmdOrCtrl+S")?)
        .separator()
        .close_window()
        .build()?;

    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .separator()
        .item(&item("find", "Find", "CmdOrCtrl+F")?)
        .build()?;

    let view = SubmenuBuilder::new(app, "View")
        .item(&item("/", "Review", "CmdOrCtrl+1")?)
        .item(&item("/capture", "Capture", "CmdOrCtrl+2")?)
        .item(&item("/cards", "Cards", "CmdOrCtrl+3")?)
        .separator()
        .item(&item("/stats", "Statistics", "Shift+CmdOrCtrl+A")?)
        .separator()
        .item(&item("sidebar", "Toggle Sidebar", "Ctrl+CmdOrCtrl+S")?)
        .separator()
        .item(&item("zoom:reset", "Actual Size", "CmdOrCtrl+0")?)
        .item(&item("zoom:in", "Zoom In", "CmdOrCtrl++")?)
        .item(&item("zoom:out", "Zoom Out", "CmdOrCtrl+-")?)
        .separator()
        .fullscreen()
        .build()?;

    // Disabled until a card is open.
    let card_item = |id: &str, label: &str, shortcut: &str| {
        MenuItemBuilder::with_id(id, label)
            .accelerator(shortcut)
            .enabled(false)
            .build(app)
    };
    let extend = card_item("card:extend", "Extend…", "CmdOrCtrl+E")?;
    let split = card_item("card:split", "Split…", "Shift+CmdOrCtrl+S")?;
    // No shortcut: review takes a bare minus, which a menu accelerator would steal from typing.
    let skip = MenuItemBuilder::with_id("card:skip", "Skip Today")
        .enabled(false)
        .build(app)?;
    let retire = card_item("card:retire", "Retire", "CmdOrCtrl+Backspace")?;
    let info = card_item("card:info", "Get Info", "CmdOrCtrl+I")?;
    let tag = card_item("card:tag", "Add Tags…", "Shift+CmdOrCtrl+T")?;
    let untag = card_item("card:untag", "Remove Tags…", "Alt+Shift+CmdOrCtrl+T")?;
    let card = SubmenuBuilder::new(app, "Card")
        .item(&extend)
        .item(&split)
        .item(&skip)
        .separator()
        .item(&tag)
        .item(&untag)
        .separator()
        .item(&retire)
        .separator()
        .item(&info)
        .build()?;
    app.manage(CardMenu {
        extend,
        split,
        skip,
        retire,
        info,
        tag,
        untag,
    });

    let window = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize()
        .build()?;

    Menu::with_items(app, &[&skola, &file, &edit, &view, &card, &window])
}

// The page zoom, shared by every window and kept between launches.
struct Zoom(std::sync::Mutex<f64>);

// The steps Safari takes.
const ZOOM_STEPS: [f64; 11] = [0.5, 0.75, 0.85, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

fn zoom_file<R: Runtime>(app: &AppHandle<R>) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join("zoom"))
}

fn load_zoom<R: Runtime>(app: &AppHandle<R>) -> f64 {
    zoom_file(app)
        .and_then(|file| std::fs::read_to_string(file).ok())
        .and_then(|text| text.trim().parse().ok())
        .filter(|zoom| ZOOM_STEPS.contains(zoom))
        .unwrap_or(1.0)
}

fn change_zoom<R: Runtime>(app: &AppHandle<R>, action: &str) {
    let zoom = {
        let state = app.state::<Zoom>();
        let mut zoom = state.0.lock().unwrap();
        let current = *zoom;
        *zoom = match action {
            "zoom:in" => ZOOM_STEPS
                .iter()
                .copied()
                .find(|step| *step > current + 1e-9),
            "zoom:out" => ZOOM_STEPS
                .iter()
                .rev()
                .copied()
                .find(|step| *step < current - 1e-9),
            _ => Some(1.0),
        }
        .unwrap_or(current);
        *zoom
    };
    for webview in app.webview_windows().values() {
        apply_zoom(webview, zoom);
    }
    if let Some(file) = zoom_file(app) {
        let _ = file.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(file, zoom.to_string());
    }
}

// The page hears the zoom too: its title bar keeps the system's size, as Safari's toolbar
// does, so it stays lined up with the window buttons, which don't scale.
fn apply_zoom<R: Runtime>(webview: &WebviewWindow<R>, zoom: f64) {
    let _ = webview.set_zoom(zoom);
    let _ = webview.eval(format!(
        "document.documentElement.style.setProperty('--window-zoom', '{zoom}');\
         document.documentElement.style.setProperty('--window-unzoom', '{}');",
        1.0 / zoom
    ));
}

// For ⌘= and the like, which the menu's ⌘+ doesn't catch on every keyboard.
#[tauri::command]
fn zoom(app: AppHandle, action: String) {
    change_zoom(&app, &action);
}

// The window is transparent behind the page, and only the cards' sidebar lets the material
// show through. On macOS 27 and newer that is the glass AppKit draws for a real sidebar;
// on 26, Liquid Glass; before it, the system's sidebar material.
#[cfg(target_os = "macos")]
fn apply_sidebar_material<R: Runtime>(window: &WebviewWindow<R>) {
    use objc2_foundation::{NSOperatingSystemVersion, NSProcessInfo};
    use window_vibrancy::{
        LiquidGlassOptions, NSGlassEffectViewStyle, NSVisualEffectMaterial, NSVisualEffectState,
        apply_liquid_glass, apply_vibrancy,
    };
    let at_least = |major| {
        NSProcessInfo::processInfo().isOperatingSystemAtLeastVersion(NSOperatingSystemVersion {
            majorVersion: major,
            minorVersion: 0,
            patchVersion: 0,
        })
    };
    if at_least(27) && apply_sidebar_glass(window) {
        return;
    }
    let glass = LiquidGlassOptions::new(NSGlassEffectViewStyle::Regular);
    if apply_liquid_glass(window, glass).is_err() {
        let _ = apply_vibrancy(
            window,
            NSVisualEffectMaterial::Sidebar,
            Some(NSVisualEffectState::FollowsWindowActiveState),
            None,
        );
    }
}

// AppKit gives its sidebar glass only to a split view's sidebar item, so an empty one fills
// the window behind the webview. The page paints over all of it but the sidebar.
#[cfg(target_os = "macos")]
fn apply_sidebar_glass<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{
        NSAutoresizingMaskOptions, NSSplitViewController, NSSplitViewItem, NSView,
        NSViewController, NSWindowOrderingMode,
    };
    let (Some(mtm), Ok(view)) = (MainThreadMarker::new(), window.ns_view()) else {
        return false;
    };
    let view: &NSView = unsafe { &*view.cast() };

    let sidebar = NSViewController::new(mtm);
    sidebar.setView(&NSView::new(mtm));
    let item = NSSplitViewItem::sidebarWithViewController(&sidebar);
    item.setCanCollapse(false);
    item.setMinimumThickness(0.0);
    let split = NSSplitViewController::new(mtm);
    split.addSplitViewItem(&item);

    let glass = split.view();
    glass.setFrame(view.bounds());
    glass.setAutoresizingMask(
        NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable,
    );
    view.addSubview_positioned_relativeTo(&glass, NSWindowOrderingMode::Below, None);
    // The controller keeps the item alive, and nothing else holds it: it lives as long as
    // the main window, which is as long as the app.
    std::mem::forget(split);
    true
}

// The settings window is built hidden at launch and only hidden when closed, so opening
// it shows a page that is already loaded instead of starting a new webview each time.
fn build_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<WebviewWindow<R>> {
    let builder = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings".into()))
        .title("Settings")
        .inner_size(560.0, 600.0)
        .min_inner_size(440.0, 360.0)
        .minimizable(false)
        .maximizable(false)
        .visible(false);
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    let window = builder.build()?;
    let hide = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = hide.hide();
        }
    });
    Ok(window)
}

fn show_settings<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let window = match app.get_webview_window("settings") {
        Some(window) => window,
        None => build_settings(app)?,
    };
    window.show()?;
    window.set_focus()
}

// A tap on the trackpad, for a swipe that passes the point of no return.
#[tauri::command]
fn haptic_tap() {
    #[cfg(target_os = "macos")]
    {
        unsafe extern "C" {
            fn skola_haptic_tap();
        }
        unsafe { skola_haptic_tap() }
    }
}

// While a row is swiped on the trackpad, the page hears the moment the fingers lift.
#[cfg(target_os = "macos")]
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn skola_trackpad_watch(lifted: extern "C" fn());
    fn skola_trackpad_swiping(on: bool);
}

#[cfg(target_os = "macos")]
extern "C" fn trackpad_lifted() {
    if let Some(app) = APP.get() {
        let _ = app.emit_to("main", "trackpad-lifted", ());
    }
}

#[tauri::command]
fn trackpad_swiping(on: bool) {
    #[cfg(target_os = "macos")]
    unsafe {
        skola_trackpad_swiping(on)
    }
    #[cfg(not(target_os = "macos"))]
    let _ = on;
}

#[tauri::command]
fn open_settings(app: AppHandle) -> Result<(), String> {
    show_settings(&app).map_err(|error| error.to_string())
}

// A card's Get Info window: one per card, brought to the front if it is already open.
// The page sets its title to the card's prompt.
fn show_card_info<R: Runtime>(app: &AppHandle<R>, id: &str) -> tauri::Result<()> {
    // Window labels take only letters, digits and - / : _.
    let id: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
        .collect();
    let label = format!("info-{id}");
    if let Some(window) = app.get_webview_window(&label) {
        window.show()?;
        return window.set_focus();
    }
    WebviewWindowBuilder::new(app, label, WebviewUrl::App(format!("info/{id}").into()))
        .title("Card Info")
        .inner_size(320.0, 260.0)
        .resizable(false)
        .maximizable(false)
        .visible(false)
        .build()?
        .set_focus()
}

#[tauri::command]
fn open_card_info(app: AppHandle, id: String) -> Result<(), String> {
    show_card_info(&app, &id).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_card_menu(
    menu: tauri::State<CardMenu>,
    extend: bool,
    split: bool,
    skip: bool,
    retire: bool,
    unretire: bool,
    info: bool,
) -> Result<(), String> {
    let set = |item: &MenuItem<Wry>, on: bool| item.set_enabled(on).map_err(|e| e.to_string());
    set(&menu.extend, extend)?;
    set(&menu.split, split)?;
    set(&menu.skip, skip)?;
    set(&menu.info, info)?;
    // A retired card's Retire item brings it back instead.
    menu.retire
        .set_text(if unretire { "Unretire" } else { "Retire" })
        .map_err(|e| e.to_string())?;
    set(&menu.retire, retire || unretire)
}

#[tauri::command]
fn set_tag_menu(menu: tauri::State<CardMenu>, add: bool, remove: bool) -> Result<(), String> {
    menu.tag.set_enabled(add).map_err(|e| e.to_string())?;
    menu.untag.set_enabled(remove).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .menu(menu)
        .invoke_handler(tauri::generate_handler![
            open_settings,
            open_card_info,
            set_card_menu,
            set_tag_menu,
            haptic_tap,
            trackpad_swiping,
            zoom,
            embedding::embed
        ])
        // Windows start hidden and appear once their page has loaded: a webview paints white
        // until then, which flashes in dark mode. Settings stays hidden until it is opened.
        .on_page_load(|webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            if let (Some(zoom), Some(window)) = (
                webview.try_state::<Zoom>(),
                webview.get_webview_window(webview.label()),
            ) {
                apply_zoom(&window, *zoom.0.lock().unwrap());
            }
            if webview.label() != "settings" {
                let _ = webview.window().show();
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "/settings" => {
                let _ = show_settings(app);
            }
            id @ ("zoom:in" | "zoom:out" | "zoom:reset") => change_zoom(app, id),
            id => {
                let _ = app.emit_to("main", "menu", id);
            }
        })
        .setup(|app| {
            app.manage(Zoom(std::sync::Mutex::new(load_zoom(app.handle()))));
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            #[cfg(target_os = "macos")]
            {
                let _ = APP.set(app.handle().clone());
                unsafe { skola_trackpad_watch(trackpad_lifted) };
            }
            #[cfg(target_os = "macos")]
            if let Some(window) = app.get_webview_window("main") {
                apply_sidebar_material(&window);
            }
            build_settings(app.handle())?;
            Ok(())
        })
        // The hidden settings window would otherwise keep the app running after the main
        // window is closed.
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
