pub mod assets;
pub mod instances;
pub mod models;
pub mod parsers;
pub mod plugins;
pub mod process_manager;
pub mod steamcmd;
#[cfg(windows)]
pub(crate) mod win_conpty;

use crate::models::{
    AppSettings, AssetCatalogIndex, AuxDatFiles, CommandsDocument, CommandsForm, ConfigAuditReport,
    ConfigDocument, ConfigFieldUpdate, ConnectedPlayer, ConsoleLineEvent, HostingMode,
    PluginFrameworkStatus, PluginWorkspaceSnapshot, RocketPermissionGroup,
    RocketPermissionsDocument, ServerInstanceInfo, SteamCmdEvent, SteamCmdStatus,
    WorkshopDocument,
};
use crate::parsers::{
    commands_dat::{apply_commands_form, default_commands_dat, parse_commands_dat},
    config_auditor,
    config_txt::{
        apply_config_updates, default_config_txt, migrate_legacy_json_to_config_txt,
        parse_config_txt, parse_legacy_config_json, populate_missing_keys,
    },
    workshop_json::{
        default_workshop_json, extract_workshop_ids, parse_workshop_json,
        update_workshop_file_ids,
    },
};
use crate::process_manager::{ProcessManager, RuntimeEvent};
use crate::steamcmd::{SteamCmdManager, SteamCmdSink};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

pub struct AppState {
    pub settings: Mutex<AppSettings>,
    pub process_manager: ProcessManager,
    pub steamcmd_manager: SteamCmdManager,
    pub asset_cache: Mutex<HashMap<(String, String), AssetCatalogIndex>>,
}

fn current_settings(state: &State<'_, AppState>) -> AppSettings {
    state.settings.lock().expect("settings mutex poisoned").clone()
}

fn read_or_create_commands(root: &Path, name: &str) -> Result<String, String> {
    instances::ensure_instance_files(root, name)?;
    let path = instances::commands_dat_path(root, name);
    fs::read_to_string(&path).map_err(|e| format!("Failed reading Commands.dat: {e}"))
}

fn read_or_create_config(root: &Path, name: &str) -> Result<String, String> {
    instances::ensure_instance_files(root, name)?;
    let path = instances::config_txt_path_for_read(root, name);
    if path.exists() {
        return fs::read_to_string(&path).map_err(|e| format!("Failed reading Config.txt: {e}"));
    }
    let legacy = instances::legacy_config_json_path(root, name);
    if legacy.exists() {
        return fs::read_to_string(&legacy)
            .map_err(|e| format!("Failed reading legacy Config.json: {e}"));
    }
    Ok(default_config_txt())
}

fn read_or_create_workshop(root: &Path, name: &str) -> Result<String, String> {
    instances::ensure_instance_files(root, name)?;
    let path = instances::workshop_json_path(root, name);
    fs::read_to_string(&path).map_err(|e| format!("Failed reading WorkshopDownloadConfig.json: {e}"))
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> AppSettings {
    current_settings(&state)
}

#[tauri::command]
fn update_settings(
    state: State<'_, AppState>,
    mut new_settings: AppSettings,
) -> Result<AppSettings, String> {
    new_settings.u3ds_root = crate::steamcmd::normalize_u3ds_root(&new_settings.u3ds_root);
    if new_settings.u3ds_root.is_empty() {
        return Err("U3DS root directory cannot be empty.".to_string());
    }
    if new_settings.mock_script_path.is_none() {
        new_settings.mock_script_path = instances::detect_default_mock_script();
    }
    instances::save_settings(&new_settings)?;
    *state.settings.lock().expect("settings mutex poisoned") = new_settings.clone();
    state.asset_cache.lock().expect("asset cache mutex poisoned").clear();
    Ok(new_settings)
}

#[tauri::command]
fn auto_detect_u3ds_cmd(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let detected = crate::steamcmd::detect_steam_u3ds_dir().ok_or_else(|| {
        "Could not find Unturned Dedicated Server (AppID 1110390) in any Steam library. Browse to the U3DS folder manually or install via SteamCMD."
            .to_string()
    })?;

    let mut updated = current_settings(&state);
    updated.u3ds_root = detected.to_string_lossy().to_string();
    instances::save_settings(&updated)?;
    *state.settings.lock().expect("settings mutex poisoned") = updated.clone();
    state.asset_cache.lock().expect("asset cache mutex poisoned").clear();
    Ok(updated)
}

#[tauri::command]
fn detect_steamcmd_cmd(state: State<'_, AppState>) -> SteamCmdStatus {
    let settings = current_settings(&state);
    state
        .steamcmd_manager
        .detect(&settings.u3ds_root, settings.steamcmd_path.as_deref())
}

#[tauri::command]
async fn download_steamcmd_cmd(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let settings = current_settings(&state);
    let mgr = state.steamcmd_manager.clone();
    let app_handle = app.clone();
    let sink: SteamCmdSink = Arc::new(move |ev: SteamCmdEvent| {
        let _ = app_handle.emit("u3ds://steamcmd-progress", ev);
    });
    let downloaded_path = mgr.download_steamcmd(&settings.u3ds_root, sink).await?;

    let mut updated = current_settings(&state);
    updated.steamcmd_path = Some(downloaded_path.clone());
    let _ = instances::save_settings(&updated);
    *state.settings.lock().expect("settings mutex poisoned") = updated;

    Ok(downloaded_path)
}

#[tauri::command]
async fn run_steamcmd_update_cmd(
    app: AppHandle,
    state: State<'_, AppState>,
    validate: bool,
) -> Result<(), String> {
    let settings = current_settings(&state);
    let status = state
        .steamcmd_manager
        .detect(&settings.u3ds_root, settings.steamcmd_path.as_deref());
    let steamcmd_path = status.path.ok_or_else(|| {
        "SteamCMD was not found. Click 'Auto-Download SteamCMD' or configure its path first."
            .to_string()
    })?;

    let mgr = state.steamcmd_manager.clone();
    let app_handle = app.clone();
    let sink: SteamCmdSink = Arc::new(move |ev: SteamCmdEvent| {
        let _ = app_handle.emit("u3ds://steamcmd-progress", ev);
    });
    mgr.run_app_update(&steamcmd_path, &settings.u3ds_root, validate, sink)
        .await
}

#[tauri::command]
fn cancel_steamcmd_cmd(state: State<'_, AppState>) -> Result<(), String> {
    state.steamcmd_manager.cancel()
}

#[tauri::command]
fn list_instances(state: State<'_, AppState>) -> Result<Vec<ServerInstanceInfo>, String> {
    let settings = current_settings(&state);
    let runtime = state.process_manager.runtime_snapshot();
    instances::list_instances_from_disk(&settings, &runtime)
}

#[tauri::command]
fn create_instance(
    state: State<'_, AppState>,
    name: String,
) -> Result<Vec<ServerInstanceInfo>, String> {
    let settings = current_settings(&state);
    let root = Path::new(&settings.u3ds_root);
    instances::create_instance(root, &name)?;
    let runtime = state.process_manager.runtime_snapshot();
    instances::list_instances_from_disk(&settings, &runtime)
}

#[tauri::command]
fn clone_instance(
    state: State<'_, AppState>,
    source_name: String,
    target_name: String,
    include_world: Option<bool>,
) -> Result<Vec<ServerInstanceInfo>, String> {
    let mut settings = current_settings(&state);
    let root = Path::new(&settings.u3ds_root);
    instances::clone_instance(
        root,
        &source_name,
        &target_name,
        include_world.unwrap_or(false),
    )?;
    if let Some(mode) = settings.instance_modes.get(&source_name).copied() {
        settings.instance_modes.insert(target_name, mode);
        let _ = instances::save_settings(&settings);
        *state.settings.lock().expect("settings mutex poisoned") = settings.clone();
    }
    let runtime = state.process_manager.runtime_snapshot();
    instances::list_instances_from_disk(&settings, &runtime)
}

#[tauri::command]
fn rename_instance(
    state: State<'_, AppState>,
    old_name: String,
    new_name: String,
) -> Result<Vec<ServerInstanceInfo>, String> {
    if state.process_manager.is_running(&old_name) {
        return Err("Stop the server before renaming its profile.".to_string());
    }
    let mut settings = current_settings(&state);
    let root = Path::new(&settings.u3ds_root);
    instances::rename_instance(root, &old_name, &new_name)?;
    state
        .process_manager
        .rename_runtime_key(&old_name, &new_name);
    if let Some(mode) = settings.instance_modes.remove(&old_name) {
        settings.instance_modes.insert(new_name, mode);
        let _ = instances::save_settings(&settings);
        *state.settings.lock().expect("settings mutex poisoned") = settings.clone();
    }
    let runtime = state.process_manager.runtime_snapshot();
    instances::list_instances_from_disk(&settings, &runtime)
}

#[tauri::command]
fn delete_instance(
    state: State<'_, AppState>,
    name: String,
) -> Result<Vec<ServerInstanceInfo>, String> {
    if state.process_manager.is_running(&name) {
        return Err("Stop the server before deleting its profile.".to_string());
    }
    let mut settings = current_settings(&state);
    let root = Path::new(&settings.u3ds_root);
    instances::delete_instance(root, &name)?;
    if settings.instance_modes.remove(&name).is_some() {
        let _ = instances::save_settings(&settings);
        *state.settings.lock().expect("settings mutex poisoned") = settings.clone();
    }
    let runtime = state.process_manager.runtime_snapshot();
    instances::list_instances_from_disk(&settings, &runtime)
}

#[tauri::command]
fn set_instance_hosting_mode(
    state: State<'_, AppState>,
    instance: String,
    mode: HostingMode,
) -> Result<AppSettings, String> {
    let valid = instances::validate_instance_name(&instance)?;
    let mut settings = current_settings(&state);
    settings.instance_modes.insert(valid, mode);
    instances::save_settings(&settings)?;
    *state.settings.lock().expect("settings mutex poisoned") = settings.clone();
    Ok(settings)
}

#[tauri::command]
async fn start_server(state: State<'_, AppState>, instance: String) -> Result<(), String> {
    let settings = current_settings(&state);
    let pm = state.process_manager.clone();
    pm.start_server(&settings, &instance).await
}

#[tauri::command]
async fn stop_server(state: State<'_, AppState>, instance: String) -> Result<(), String> {
    let pm = state.process_manager.clone();
    pm.stop_server(&instance).await
}

#[tauri::command]
async fn restart_server(state: State<'_, AppState>, instance: String) -> Result<(), String> {
    let settings = current_settings(&state);
    let pm = state.process_manager.clone();
    pm.restart_server(&settings, &instance).await
}

#[tauri::command]
fn save_server(state: State<'_, AppState>, instance: String) -> Result<(), String> {
    state.process_manager.send_command(&instance, "save")
}

#[tauri::command]
fn send_server_command(
    state: State<'_, AppState>,
    instance: String,
    command: String,
) -> Result<(), String> {
    state.process_manager.send_command(&instance, &command)
}

#[tauri::command]
fn get_console_logs(state: State<'_, AppState>, instance: String) -> Vec<ConsoleLineEvent> {
    state.process_manager.get_logs(&instance)
}

#[tauri::command]
fn clear_console_logs(state: State<'_, AppState>, instance: String) {
    state.process_manager.clear_logs(&instance);
}

#[tauri::command]
fn get_connected_players(state: State<'_, AppState>, instance: String) -> Vec<ConnectedPlayer> {
    state.process_manager.get_players(&instance)
}

#[tauri::command]
fn read_commands_dat(
    state: State<'_, AppState>,
    instance: String,
) -> Result<CommandsDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let raw = read_or_create_commands(Path::new(&settings.u3ds_root), &valid)?;
    Ok(parse_commands_dat(&raw))
}

#[tauri::command]
fn preview_commands_raw(
    existing_raw: String,
    form: CommandsForm,
) -> CommandsDocument {
    let updated = apply_commands_form(&existing_raw, &form);
    parse_commands_dat(&updated)
}

#[tauri::command]
fn save_commands_form(
    state: State<'_, AppState>,
    instance: String,
    form: CommandsForm,
    existing_raw: Option<String>,
) -> Result<CommandsDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    let current = match existing_raw {
        Some(r) => r,
        None => read_or_create_commands(root, &valid)
            .unwrap_or_else(|_| default_commands_dat(&valid)),
    };
    let updated = apply_commands_form(&current, &form);
    let path = instances::commands_dat_path(root, &valid);
    instances::atomic_write_with_backup(&path, &updated)?;
    Ok(parse_commands_dat(&updated))
}

#[tauri::command]
fn save_commands_raw(
    state: State<'_, AppState>,
    instance: String,
    raw: String,
) -> Result<CommandsDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    instances::ensure_instance_files(root, &valid)?;
    let path = instances::commands_dat_path(root, &valid);
    instances::atomic_write_with_backup(&path, &raw)?;
    Ok(parse_commands_dat(&raw))
}

#[tauri::command]
fn read_config_txt(
    state: State<'_, AppState>,
    instance: String,
) -> Result<ConfigDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    instances::ensure_instance_files(root, &valid)?;
    let path = instances::config_txt_path_for_read(root, &valid);
    if path.exists() {
        let raw = fs::read_to_string(&path).map_err(|e| format!("Failed reading Config.txt: {e}"))?;
        return Ok(parse_config_txt(&raw));
    }
    let legacy = instances::legacy_config_json_path(root, &valid);
    if legacy.exists() {
        let raw = fs::read_to_string(&legacy)
            .map_err(|e| format!("Failed reading legacy Config.json: {e}"))?;
        return parse_legacy_config_json(&raw);
    }
    Ok(parse_config_txt(&default_config_txt()))
}

#[tauri::command]
fn audit_server_config(
    state: State<'_, AppState>,
    instance: String,
) -> Result<ConfigAuditReport, String> {
    let settings = current_settings(&state);
    config_auditor::audit_profile(Path::new(&settings.u3ds_root), &instance)
}

#[tauri::command]
fn populate_missing_config_keys(
    state: State<'_, AppState>,
    instance: String,
) -> Result<ConfigDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    instances::ensure_instance_files(root, &valid)?;

    let read_path = instances::config_txt_path_for_read(root, &valid);
    let current = if read_path.exists() {
        fs::read_to_string(&read_path).map_err(|e| format!("Failed reading Config.txt: {e}"))?
    } else {
        let legacy = instances::legacy_config_json_path(root, &valid);
        if legacy.exists() {
            let legacy_raw = fs::read_to_string(&legacy)
                .map_err(|e| format!("Failed reading legacy Config.json: {e}"))?;
            migrate_legacy_json_to_config_txt(&legacy_raw)?
        } else {
            String::new()
        }
    };

    let populated = populate_missing_keys(&current);
    let write_path = instances::config_txt_path_for_write(root, &valid);
    instances::atomic_write_with_backup(&write_path, &populated)?;
    Ok(parse_config_txt(&populated))
}

#[tauri::command]
fn migrate_legacy_config_json(
    state: State<'_, AppState>,
    instance: String,
) -> Result<ConfigDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    let legacy = instances::legacy_config_json_path(root, &valid);
    if !legacy.exists() {
        return Err("Legacy Config.json was not found for this server profile.".to_string());
    }
    let legacy_raw = fs::read_to_string(&legacy)
        .map_err(|e| format!("Failed reading legacy Config.json: {e}"))?;
    let converted = migrate_legacy_json_to_config_txt(&legacy_raw)?;
    let write_path = instances::config_txt_path_for_write(root, &valid);
    instances::atomic_write_with_backup(&write_path, &converted)?;
    Ok(parse_config_txt(&converted))
}

#[tauri::command]
fn read_aux_dat_files(
    state: State<'_, AppState>,
    instance: String,
) -> Result<AuxDatFiles, String> {
    let settings = current_settings(&state);
    config_auditor::read_aux_dat_files(Path::new(&settings.u3ds_root), &instance)
}

#[tauri::command]
fn save_aux_dat_file(
    state: State<'_, AppState>,
    instance: String,
    kind: String,
    entries: Vec<String>,
) -> Result<AuxDatFiles, String> {
    let settings = current_settings(&state);
    config_auditor::save_aux_dat_file(Path::new(&settings.u3ds_root), &instance, &kind, &entries)
}

#[tauri::command]
fn save_config_updates(
    state: State<'_, AppState>,
    instance: String,
    updates: Vec<ConfigFieldUpdate>,
    existing_raw: Option<String>,
) -> Result<ConfigDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    let current = match existing_raw {
        Some(r) => r,
        None => read_or_create_config(root, &valid).unwrap_or_else(|_| default_config_txt()),
    };
    let updated = apply_config_updates(&current, &updates);
    let path = instances::config_txt_path_for_write(root, &valid);
    instances::atomic_write_with_backup(&path, &updated)?;
    Ok(parse_config_txt(&updated))
}

#[tauri::command]
fn save_config_raw(
    state: State<'_, AppState>,
    instance: String,
    raw: String,
) -> Result<ConfigDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    instances::ensure_instance_files(root, &valid)?;
    let path = instances::config_txt_path_for_write(root, &valid);
    instances::atomic_write_with_backup(&path, &raw)?;
    Ok(parse_config_txt(&raw))
}

#[tauri::command]
fn read_workshop_config(
    state: State<'_, AppState>,
    instance: String,
) -> Result<WorkshopDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let raw = read_or_create_workshop(Path::new(&settings.u3ds_root), &valid)?;
    parse_workshop_json(&raw)
}

#[tauri::command]
fn add_workshop_items(
    state: State<'_, AppState>,
    instance: String,
    input: String,
) -> Result<WorkshopDocument, String> {
    let new_ids = extract_workshop_ids(&input)?;
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    let current_raw = read_or_create_workshop(root, &valid)
        .unwrap_or_else(|_| default_workshop_json());
    let mut doc = parse_workshop_json(&current_raw)?;
    for id in new_ids {
        if !doc.file_ids.contains(&id) {
            doc.file_ids.push(id);
        }
    }
    let updated_raw = update_workshop_file_ids(&current_raw, &doc.file_ids)?;
    let path = instances::workshop_json_path(root, &valid);
    instances::atomic_write_with_backup(&path, &updated_raw)?;
    state.asset_cache.lock().expect("asset cache mutex poisoned").clear();
    parse_workshop_json(&updated_raw)
}

#[tauri::command]
fn remove_workshop_item(
    state: State<'_, AppState>,
    instance: String,
    id: u64,
) -> Result<WorkshopDocument, String> {
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    let current_raw = read_or_create_workshop(root, &valid)?;
    let mut doc = parse_workshop_json(&current_raw)?;
    doc.file_ids.retain(|&existing| existing != id);
    let updated_raw = update_workshop_file_ids(&current_raw, &doc.file_ids)?;
    let path = instances::workshop_json_path(root, &valid);
    instances::atomic_write_with_backup(&path, &updated_raw)?;
    state.asset_cache.lock().expect("asset cache mutex poisoned").clear();
    parse_workshop_json(&updated_raw)
}

#[tauri::command]
fn save_workshop_raw(
    state: State<'_, AppState>,
    instance: String,
    raw: String,
) -> Result<WorkshopDocument, String> {
    let parsed = parse_workshop_json(&raw)?;
    let settings = current_settings(&state);
    let valid = instances::validate_instance_name(&instance)?;
    let root = Path::new(&settings.u3ds_root);
    instances::ensure_instance_files(root, &valid)?;
    let path = instances::workshop_json_path(root, &valid);
    instances::atomic_write_with_backup(&path, &raw)?;
    state.asset_cache.lock().expect("asset cache mutex poisoned").clear();
    Ok(parsed)
}

#[tauri::command]
async fn index_server_assets(
    state: State<'_, AppState>,
    instance: String,
    force_refresh: Option<bool>,
) -> Result<AssetCatalogIndex, String> {
    let valid = instances::validate_instance_name(&instance)?;
    let settings = current_settings(&state);
    let cache_key = (settings.u3ds_root.clone(), valid.clone());
    if !force_refresh.unwrap_or(false) {
        if let Some(cached) = state
            .asset_cache
            .lock()
            .expect("asset cache mutex poisoned")
            .get(&cache_key)
            .cloned()
        {
            return Ok(cached);
        }
    }

    let root_path = PathBuf::from(&settings.u3ds_root);
    let valid_clone = valid.clone();
    let catalog = tokio::task::spawn_blocking(move || {
        crate::assets::index_server_assets(&root_path, &valid_clone)
    })
    .await
    .map_err(|e| format!("Asset indexing task failed: {e}"))?;

    state
        .asset_cache
        .lock()
        .expect("asset cache mutex poisoned")
        .insert(cache_key, catalog.clone());
    Ok(catalog)
}

#[tauri::command]
fn scan_plugin_workspace_cmd(
    state: State<'_, AppState>,
    instance: String,
) -> Result<PluginWorkspaceSnapshot, String> {
    let settings = current_settings(&state);
    plugins::scan_plugin_workspace(Path::new(&settings.u3ds_root), &instance)
}

#[tauri::command]
fn install_rocket_cmd(state: State<'_, AppState>) -> Result<PluginFrameworkStatus, String> {
    let settings = current_settings(&state);
    plugins::install_rocket_from_extras(Path::new(&settings.u3ds_root))
}

#[tauri::command]
fn uninstall_rocket_cmd(state: State<'_, AppState>) -> Result<PluginFrameworkStatus, String> {
    let settings = current_settings(&state);
    plugins::uninstall_rocket(Path::new(&settings.u3ds_root))
}

#[tauri::command]
async fn install_openmod_cmd(
    state: State<'_, AppState>,
) -> Result<PluginFrameworkStatus, String> {
    let settings = current_settings(&state);
    plugins::install_openmod_latest(Path::new(&settings.u3ds_root)).await
}

#[tauri::command]
fn uninstall_openmod_cmd(state: State<'_, AppState>) -> Result<PluginFrameworkStatus, String> {
    let settings = current_settings(&state);
    plugins::uninstall_openmod(Path::new(&settings.u3ds_root))
}

#[tauri::command]
fn import_plugin_files_cmd(
    state: State<'_, AppState>,
    instance: String,
    framework: String,
    file_paths: Vec<String>,
) -> Result<PluginWorkspaceSnapshot, String> {
    let settings = current_settings(&state);
    plugins::import_plugin_files(
        Path::new(&settings.u3ds_root),
        &instance,
        &framework,
        &file_paths,
    )
}

#[tauri::command]
fn import_library_files_cmd(
    state: State<'_, AppState>,
    instance: String,
    file_paths: Vec<String>,
) -> Result<PluginWorkspaceSnapshot, String> {
    let settings = current_settings(&state);
    plugins::import_library_files(Path::new(&settings.u3ds_root), &instance, &file_paths)
}

#[tauri::command]
fn toggle_plugin_cmd(
    state: State<'_, AppState>,
    instance: String,
    framework: String,
    file_name: String,
    enable: bool,
) -> Result<PluginWorkspaceSnapshot, String> {
    let settings = current_settings(&state);
    plugins::toggle_plugin(
        Path::new(&settings.u3ds_root),
        &instance,
        &framework,
        &file_name,
        enable,
    )
}

#[tauri::command]
fn delete_plugin_cmd(
    state: State<'_, AppState>,
    instance: String,
    framework: String,
    file_name: String,
) -> Result<PluginWorkspaceSnapshot, String> {
    let settings = current_settings(&state);
    plugins::delete_plugin(
        Path::new(&settings.u3ds_root),
        &instance,
        &framework,
        &file_name,
    )
}

#[tauri::command]
fn delete_library_cmd(
    state: State<'_, AppState>,
    instance: String,
    file_name: String,
) -> Result<PluginWorkspaceSnapshot, String> {
    let settings = current_settings(&state);
    plugins::delete_library(Path::new(&settings.u3ds_root), &instance, &file_name)
}

#[tauri::command]
fn read_plugin_config_file_cmd(
    state: State<'_, AppState>,
    instance: String,
    rel_path: String,
) -> Result<String, String> {
    let settings = current_settings(&state);
    plugins::read_plugin_config_file(Path::new(&settings.u3ds_root), &instance, &rel_path)
}

#[tauri::command]
fn save_plugin_config_file_cmd(
    state: State<'_, AppState>,
    instance: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    let settings = current_settings(&state);
    plugins::save_plugin_config_file(
        Path::new(&settings.u3ds_root),
        &instance,
        &rel_path,
        &content,
    )
}

#[tauri::command]
fn read_rocket_permissions_cmd(
    state: State<'_, AppState>,
    instance: String,
) -> Result<RocketPermissionsDocument, String> {
    let settings = current_settings(&state);
    plugins::read_rocket_permissions(Path::new(&settings.u3ds_root), &instance)
}

#[tauri::command]
fn save_rocket_permissions_cmd(
    state: State<'_, AppState>,
    instance: String,
    default_group: String,
    groups: Vec<RocketPermissionGroup>,
) -> Result<RocketPermissionsDocument, String> {
    let settings = current_settings(&state);
    plugins::save_rocket_permissions(
        Path::new(&settings.u3ds_root),
        &instance,
        &default_group,
        &groups,
    )
}

#[tauri::command]
fn save_rocket_permissions_raw_cmd(
    state: State<'_, AppState>,
    instance: String,
    raw: String,
) -> Result<RocketPermissionsDocument, String> {
    let settings = current_settings(&state);
    plugins::save_rocket_permissions_raw(Path::new(&settings.u3ds_root), &instance, &raw)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_handle = app.handle().clone();
            let sink = Arc::new(move |event: RuntimeEvent| match event {
                RuntimeEvent::ConsoleLine(payload) => {
                    let _ = app_handle.emit("u3ds://console-line", payload);
                }
                RuntimeEvent::StatusChanged(payload) => {
                    let _ = app_handle.emit("u3ds://status-changed", payload);
                }
                RuntimeEvent::ServerCode(payload) => {
                    let _ = app_handle.emit("u3ds://server-code", payload);
                }
                RuntimeEvent::FakeIp(payload) => {
                    let _ = app_handle.emit("u3ds://fake-ip", payload);
                }
                RuntimeEvent::PlayersChanged(payload) => {
                    let _ = app_handle.emit("u3ds://players-changed", payload);
                }
            });

            let settings = instances::load_settings();
            let state = AppState {
                settings: Mutex::new(settings),
                process_manager: ProcessManager::new(sink),
                steamcmd_manager: SteamCmdManager::new(),
                asset_cache: Mutex::new(HashMap::new()),
            };
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            auto_detect_u3ds_cmd,
            detect_steamcmd_cmd,
            download_steamcmd_cmd,
            run_steamcmd_update_cmd,
            cancel_steamcmd_cmd,
            list_instances,
            create_instance,
            clone_instance,
            rename_instance,
            delete_instance,
            set_instance_hosting_mode,
            start_server,
            stop_server,
            restart_server,
            save_server,
            send_server_command,
            get_console_logs,
            clear_console_logs,
            get_connected_players,
            read_commands_dat,
            preview_commands_raw,
            save_commands_form,
            save_commands_raw,
            read_config_txt,
            audit_server_config,
            populate_missing_config_keys,
            migrate_legacy_config_json,
            read_aux_dat_files,
            save_aux_dat_file,
            save_config_updates,
            save_config_raw,
            read_workshop_config,
            add_workshop_items,
            remove_workshop_item,
            save_workshop_raw,
            index_server_assets,
            scan_plugin_workspace_cmd,
            install_rocket_cmd,
            uninstall_rocket_cmd,
            install_openmod_cmd,
            uninstall_openmod_cmd,
            import_plugin_files_cmd,
            import_library_files_cmd,
            toggle_plugin_cmd,
            delete_plugin_cmd,
            delete_library_cmd,
            read_plugin_config_file_cmd,
            save_plugin_config_file_cmd,
            read_rocket_permissions_cmd,
            save_rocket_permissions_cmd,
            save_rocket_permissions_raw_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running U3DS Manager");
}
