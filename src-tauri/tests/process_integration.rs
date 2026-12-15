use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tempfile::TempDir;
use u3ds_gui_manager_lib::instances::{
    clone_instance, create_instance, delete_instance, ensure_instance_files, rename_instance,
};
use u3ds_gui_manager_lib::models::{AppSettings, HostingMode, ServerStatus};
use u3ds_gui_manager_lib::process_manager::{ProcessManager, RuntimeEvent};

#[tokio::test]
async fn end_to_end_mock_u3ds_lifecycle_and_server_code_extraction() {
    let temp = TempDir::new().expect("create temp dir");
    let root = temp.path();
    let instance = "TestServer";

    create_instance(root, instance).expect("create instance");

    let mock_script = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join("mock-u3ds")
        .join("mock_u3ds.mjs");
    assert!(
        mock_script.exists(),
        "mock_u3ds.mjs missing at {}",
        mock_script.display()
    );

    let events: Arc<Mutex<Vec<RuntimeEvent>>> = Arc::new(Mutex::new(Vec::new()));
    let events_clone = Arc::clone(&events);
    let sink = Arc::new(move |ev: RuntimeEvent| {
        events_clone.lock().unwrap().push(ev);
    });

    let pm = ProcessManager::new(sink);

    let mut modes = HashMap::new();
    modes.insert(instance.to_string(), HostingMode::LanServer);

    let settings = AppSettings {
        u3ds_root: root.to_string_lossy().to_string(),
        steamcmd_path: None,
        mock_mode: true,
        mock_script_path: Some(mock_script.to_string_lossy().to_string()),
        instance_modes: modes,
    };

    pm.start_server(&settings, instance)
        .await
        .expect("start mock server");

    // Wait up to 5 seconds for server to emit Server Code, transition to Online, and connect 2 mock players
    let mut online_and_coded = false;
    for _ in 0..50 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        let snap = pm.runtime_snapshot();
        let players = pm.get_players(instance);
        if let Some((status, code, _)) = snap.get(instance) {
            if *status == ServerStatus::Online
                && code.as_deref() == Some("90184726193847561")
                && players.len() == 2
            {
                online_and_coded = true;
                break;
            }
        }
    }
    assert!(
        online_and_coded,
        "Server did not reach Online state with Server Code 90184726193847561 and 2 connected players"
    );

    // Send stdin commands (chat, spawner, teleport, kick) and check echoed output + roster update
    pm.send_command(instance, "say Hello U3DS")
        .expect("send say");
    pm.send_command(instance, "save").expect("send save");
    pm.send_command(instance, "give 76561198011223344/363/1")
        .expect("send give");
    pm.send_command(instance, "vehicle 76561198011223344/33")
        .expect("send vehicle");
    pm.send_command(instance, "experience 76561198011223344/1000")
        .expect("send experience");
    pm.send_command(instance, "teleport 76561198011223344/Seattle")
        .expect("send teleport");
    pm.send_command(instance, "kick 76561198055667788 Testing")
        .expect("send kick");
    pm.send_command(instance, "test_error")
        .expect("send test_error");

    let mut saw_say = false;
    let mut saw_save = false;
    let mut saw_give = false;
    let mut saw_stderr = false;
    let mut kicked_removed = false;
    for _ in 0..30 {
        tokio::time::sleep(Duration::from_millis(50)).await;
        let logs = pm.get_logs(instance);
        let players = pm.get_players(instance);
        saw_say = logs
            .iter()
            .any(|l| l.text.contains("[Chat] [Server]: Hello U3DS"));
        saw_save = logs
            .iter()
            .any(|l| l.text.contains("[U3DS] Saved server state."));
        saw_give = logs
            .iter()
            .any(|l| l.text.contains("[Cheats] Give executed: 76561198011223344/363/1"));
        saw_stderr = logs
            .iter()
            .any(|l| l.stream == "stderr" && l.text.contains("Simulated stderr diagnostic"));
        kicked_removed = players.len() == 1 && players[0].steam_id == "76561198011223344";
        if saw_say && saw_save && saw_give && saw_stderr && kicked_removed {
            break;
        }
    }
    assert!(saw_say, "Expected echoed say response in stdout logs");
    assert!(saw_save, "Expected echoed save response in stdout logs");
    assert!(saw_give, "Expected echoed give response in stdout logs");
    assert!(saw_stderr, "Expected stderr line to be captured");
    assert!(kicked_removed, "Expected kicked player to be removed from live roster");

    // Graceful stop via stdin `shutdown`
    pm.stop_server(instance).await.expect("stop server");

    let snap_after = pm.runtime_snapshot();
    let (final_status, final_code, _) = snap_after.get(instance).expect("instance entry");
    assert_eq!(*final_status, ServerStatus::Offline);
    assert_eq!(*final_code, None);

    let logs = pm.get_logs(instance);
    assert!(
        logs.iter()
            .any(|l| l.text.contains("Server shutdown complete.")),
        "Expected clean shutdown log output"
    );
}

#[test]
fn instance_crud_operations_work_cleanly() {
    let temp = TempDir::new().expect("temp dir");
    let root = temp.path();

    create_instance(root, "Alpha").expect("create Alpha");
    ensure_instance_files(root, "Alpha").expect("ensure Alpha files");
    assert!(root.join("Servers/Alpha/Server/Commands.dat").is_file());
    assert!(root.join("Servers/Alpha/Config.txt").is_file());
    assert!(root.join("Servers/Alpha/WorkshopDownloadConfig.json").is_file());

    clone_instance(root, "Alpha", "Beta").expect("clone Alpha to Beta");
    assert!(root.join("Servers/Beta/Server/Commands.dat").is_file());

    rename_instance(root, "Beta", "Gamma").expect("rename Beta to Gamma");
    assert!(!root.join("Servers/Beta").exists());
    assert!(root.join("Servers/Gamma/Server/Commands.dat").is_file());

    delete_instance(root, "Gamma").expect("delete Gamma");
    assert!(!root.join("Servers/Gamma").exists());
}
