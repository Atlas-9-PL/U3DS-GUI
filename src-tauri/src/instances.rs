use crate::models::{AppSettings, HostingMode, ServerInstanceInfo, ServerStatus};
use crate::parsers::{
    commands_dat::{default_commands_dat, parse_commands_dat},
    config_txt::default_config_txt,
    workshop_json::default_workshop_json,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

pub fn validate_instance_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("Server name cannot be empty.".to_string());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Invalid server name.".to_string());
    }
    if trimmed.len() > 64 {
        return Err("Server name must be 64 characters or fewer.".to_string());
    }
    let forbidden = ['/', '\\', ':', '*', '?', '"', '<', '>', '|'];
    if trimmed.chars().any(|c| forbidden.contains(&c) || c.is_control()) {
        return Err("Server name contains invalid path characters.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn servers_dir(u3ds_root: &Path) -> PathBuf {
    u3ds_root.join("Servers")
}

pub fn instance_dir(u3ds_root: &Path, name: &str) -> PathBuf {
    servers_dir(u3ds_root).join(name)
}

pub fn commands_dat_path(u3ds_root: &Path, name: &str) -> PathBuf {
    instance_dir(u3ds_root, name)
        .join("Server")
        .join("Commands.dat")
}

pub fn config_txt_path_for_read(u3ds_root: &Path, name: &str) -> PathBuf {
    let primary = instance_dir(u3ds_root, name).join("Config.txt");
    if primary.exists() {
        return primary;
    }
    let fallback = instance_dir(u3ds_root, name)
        .join("Server")
        .join("Config.txt");
    if fallback.exists() {
        return fallback;
    }
    primary
}

pub fn config_txt_path_for_write(u3ds_root: &Path, name: &str) -> PathBuf {
    let fallback = instance_dir(u3ds_root, name)
        .join("Server")
        .join("Config.txt");
    let primary = instance_dir(u3ds_root, name).join("Config.txt");
    if !primary.exists() && fallback.exists() {
        fallback
    } else {
        primary
    }
}

pub fn workshop_json_path(u3ds_root: &Path, name: &str) -> PathBuf {
    instance_dir(u3ds_root, name).join("WorkshopDownloadConfig.json")
}

pub fn legacy_config_json_path(u3ds_root: &Path, name: &str) -> PathBuf {
    let primary = instance_dir(u3ds_root, name).join("Config.json");
    if primary.exists() {
        return primary;
    }
    let fallback = instance_dir(u3ds_root, name)
        .join("Server")
        .join("Config.json");
    if fallback.exists() {
        return fallback;
    }
    primary
}

pub fn admins_dat_path(u3ds_root: &Path, name: &str) -> PathBuf {
    instance_dir(u3ds_root, name)
        .join("Server")
        .join("Admins.dat")
}

pub fn whitelist_dat_path(u3ds_root: &Path, name: &str) -> PathBuf {
    instance_dir(u3ds_root, name)
        .join("Server")
        .join("Whitelist.dat")
}

pub fn blacklist_dat_path(u3ds_root: &Path, name: &str) -> PathBuf {
    instance_dir(u3ds_root, name)
        .join("Server")
        .join("Blacklist.dat")
}

pub fn settings_file_path() -> PathBuf {
    let base = dirs::config_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("u3ds-gui-manager").join("settings.json")
}

pub fn detect_default_mock_script() -> Option<String> {
    let mut candidates = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("mock-u3ds").join("mock_u3ds.mjs"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("mock-u3ds").join("mock_u3ds.mjs"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("mock-u3ds").join("mock_u3ds.mjs"));
            for ancestor in dir.ancestors().take(5) {
                candidates.push(ancestor.join("mock-u3ds").join("mock_u3ds.mjs"));
            }
        }
    }
    candidates
        .into_iter()
        .find(|p| p.is_file())
        .map(|p| p.to_string_lossy().to_string())
}

pub fn default_u3ds_root() -> PathBuf {
    if let Some(steam_u3ds) = crate::steamcmd::detect_steam_u3ds_dir() {
        return steam_u3ds;
    }
    if let Ok(cwd) = std::env::current_dir() {
        let local_u3ds = cwd.join("U3DS");
        if local_u3ds.exists() {
            return local_u3ds;
        }
    }
    dirs::data_local_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("U3DS")
}

pub fn load_settings() -> AppSettings {
    let path = settings_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<AppSettings>(&raw) {
            if parsed.mock_script_path.is_none() {
                parsed.mock_script_path = detect_default_mock_script();
            }
            return parsed;
        }
    }

    AppSettings {
        u3ds_root: default_u3ds_root().to_string_lossy().to_string(),
        steamcmd_path: None,
        mock_mode: false,
        mock_script_path: detect_default_mock_script(),
        instance_modes: HashMap::new(),
    }
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = settings_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create settings directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to save settings: {e}"))
}

pub fn ensure_instance_files(u3ds_root: &Path, name: &str) -> Result<(), String> {
    let valid_name = validate_instance_name(name)?;
    let cmd_path = commands_dat_path(u3ds_root, &valid_name);
    if let Some(parent) = cmd_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create instance Server directory: {e}"))?;
    }
    if !cmd_path.exists() {
        fs::write(&cmd_path, default_commands_dat(&valid_name))
            .map_err(|e| format!("Failed to write default Commands.dat: {e}"))?;
    }

    let cfg_path = config_txt_path_for_read(u3ds_root, &valid_name);
    let legacy_json = legacy_config_json_path(u3ds_root, &valid_name);
    if !cfg_path.exists() && !legacy_json.exists() {
        fs::write(config_txt_path_for_write(u3ds_root, &valid_name), default_config_txt())
            .map_err(|e| format!("Failed to write default Config.txt: {e}"))?;
    }

    let ws_path = workshop_json_path(u3ds_root, &valid_name);
    if !ws_path.exists() {
        fs::write(&ws_path, default_workshop_json())
            .map_err(|e| format!("Failed to write default WorkshopDownloadConfig.json: {e}"))?;
    }

    for aux in [
        admins_dat_path(u3ds_root, &valid_name),
        whitelist_dat_path(u3ds_root, &valid_name),
        blacklist_dat_path(u3ds_root, &valid_name),
    ] {
        if !aux.exists() {
            fs::write(&aux, "")
                .map_err(|e| format!("Failed creating '{}': {e}", aux.display()))?;
        }
    }

    Ok(())
}

pub fn create_instance(u3ds_root: &Path, name: &str) -> Result<(), String> {
    let valid_name = validate_instance_name(name)?;
    let dir = instance_dir(u3ds_root, &valid_name);
    if dir.exists() {
        return Err(format!("Server instance '{valid_name}' already exists."));
    }
    ensure_instance_files(u3ds_root, &valid_name)
}

pub fn clone_instance(
    u3ds_root: &Path,
    source: &str,
    target: &str,
    include_world: bool,
) -> Result<(), String> {
    let src_name = validate_instance_name(source)?;
    let dst_name = validate_instance_name(target)?;
    let src_dir = instance_dir(u3ds_root, &src_name);
    let dst_dir = instance_dir(u3ds_root, &dst_name);

    if !src_dir.exists() {
        return Err(format!("Source instance '{src_name}' does not exist."));
    }
    if dst_dir.exists() {
        return Err(format!("Target instance '{dst_name}' already exists."));
    }

    let excluded_top_dirs: &[&str] = if include_world {
        &[]
    } else {
        &["level", "players", "workshop", "spy", "logs"]
    };

    copy_dir_recursive(&src_dir, &dst_dir, excluded_top_dirs, !include_world, true)?;
    ensure_instance_files(u3ds_root, &dst_name)?;
    Ok(())
}

pub fn rename_instance(u3ds_root: &Path, old_name: &str, new_name: &str) -> Result<(), String> {
    let old_valid = validate_instance_name(old_name)?;
    let new_valid = validate_instance_name(new_name)?;
    if old_valid == new_valid {
        return Ok(());
    }
    let old_dir = instance_dir(u3ds_root, &old_valid);
    let new_dir = instance_dir(u3ds_root, &new_valid);
    if !old_dir.exists() {
        return Err(format!("Instance '{old_valid}' does not exist."));
    }
    if new_dir.exists() {
        return Err(format!("Instance '{new_valid}' already exists."));
    }
    fs::rename(&old_dir, &new_dir)
        .map_err(|e| format!("Failed to rename instance '{old_valid}': {e}"))
}

pub fn delete_instance(u3ds_root: &Path, name: &str) -> Result<(), String> {
    let valid = validate_instance_name(name)?;
    let dir = instance_dir(u3ds_root, &valid);
    if !dir.exists() {
        return Err(format!("Instance '{valid}' does not exist."));
    }
    fs::remove_dir_all(&dir).map_err(|e| format!("Failed to delete instance '{valid}': {e}"))
}

pub fn list_instances_from_disk(
    settings: &AppSettings,
    runtime_lookup: &HashMap<String, (ServerStatus, Option<String>, Option<String>)>,
) -> Result<Vec<ServerInstanceInfo>, String> {
    let root = Path::new(&settings.u3ds_root);
    let s_dir = servers_dir(root);
    if !s_dir.exists() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(&s_dir)
        .map_err(|e| format!("Failed to read Servers directory '{}': {e}", s_dir.display()))?;

    let mut list = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()).map(String::from) else {
            continue;
        };

        let cmd_path = commands_dat_path(root, &name);
        let (display_name, map, maxplayers) = if let Ok(raw) = fs::read_to_string(&cmd_path) {
            let parsed = parse_commands_dat(&raw);
            (
                (!parsed.form.name.is_empty()).then_some(parsed.form.name),
                (!parsed.form.map.is_empty()).then_some(parsed.form.map),
                parsed.form.maxplayers,
            )
        } else {
            (None, None, None)
        };

        let (status, server_code, fake_ip) = runtime_lookup
            .get(&name)
            .cloned()
            .unwrap_or((ServerStatus::Offline, None, None));

        let hosting_mode = settings
            .instance_modes
            .get(&name)
            .copied()
            .unwrap_or(HostingMode::LanServer);

        list.push(ServerInstanceInfo {
            name,
            path: path.to_string_lossy().to_string(),
            status,
            hosting_mode,
            server_code,
            fake_ip,
            display_name,
            map,
            maxplayers,
        });
    }

    list.sort_by_key(|a| a.name.to_lowercase());
    Ok(list)
}

fn copy_dir_recursive(
    src: &Path,
    dst: &Path,
    excluded_top_dirs: &[&str],
    skip_temp_and_backups: bool,
    is_root: bool,
) -> Result<(), String> {
    fs::create_dir_all(dst)
        .map_err(|e| format!("Failed to create directory '{}': {e}", dst.display()))?;
    let entries = fs::read_dir(src)
        .map_err(|e| format!("Failed to read directory '{}': {e}", src.display()))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("Directory entry error: {e}"))?;
        let src_path = entry.path();
        let file_name = entry.file_name();
        let name_lower = file_name.to_string_lossy().to_ascii_lowercase();
        let dst_path = dst.join(&file_name);

        if src_path.is_dir() {
            if is_root && excluded_top_dirs.iter().any(|ex| *ex == name_lower) {
                continue;
            }
            copy_dir_recursive(
                &src_path,
                &dst_path,
                excluded_top_dirs,
                skip_temp_and_backups,
                false,
            )?;
        } else {
            if skip_temp_and_backups
                && (name_lower.ends_with(".tmp") || name_lower.ends_with(".bak"))
            {
                continue;
            }
            fs::copy(&src_path, &dst_path).map_err(|e| {
                format!(
                    "Failed to copy '{}' to '{}': {e}",
                    src_path.display(),
                    dst_path.display()
                )
            })?;
        }
    }
    Ok(())
}

pub fn atomic_write_with_backup(path: &Path, content: &str) -> Result<(), String> {
    use std::io::Write;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent directory '{}': {e}", parent.display()))?;
    }

    let tmp_path = PathBuf::from(format!("{}.tmp", path.display()));
    let bak_path = PathBuf::from(format!("{}.bak", path.display()));

    if path.exists() {
        fs::copy(path, &bak_path).map_err(|e| {
            format!(
                "Failed creating rolling backup '{}' before saving: {e}",
                bak_path.display()
            )
        })?;
    }

    {
        let mut tmp_file = fs::File::create(&tmp_path)
            .map_err(|e| format!("Failed creating temp file '{}': {e}", tmp_path.display()))?;
        if let Err(e) = tmp_file.write_all(content.as_bytes()) {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Failed writing temp file '{}': {e}", tmp_path.display()));
        }
        if let Err(e) = tmp_file.sync_all() {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("Failed flushing temp file '{}': {e}", tmp_path.display()));
        }
    }

    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!(
            "Failed replacing '{}' from temp file: {e}",
            path.display()
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn atomic_write_creates_rolling_backup_and_cleans_tmp() {
        let dir = TempDir::new().expect("temp dir");
        let target = dir.path().join("Server").join("Commands.dat");
        let tmp = PathBuf::from(format!("{}.tmp", target.display()));
        let bak = PathBuf::from(format!("{}.bak", target.display()));

        atomic_write_with_backup(&target, "Name First\n").expect("initial atomic write");
        assert_eq!(fs::read_to_string(&target).unwrap(), "Name First\n");
        assert!(!tmp.exists());
        assert!(!bak.exists());

        atomic_write_with_backup(&target, "Name Second\n").expect("second atomic write");
        assert_eq!(fs::read_to_string(&target).unwrap(), "Name Second\n");
        assert_eq!(fs::read_to_string(&bak).unwrap(), "Name First\n");
        assert!(!tmp.exists());

        atomic_write_with_backup(&target, "Name Third\n").expect("third atomic write");
        assert_eq!(fs::read_to_string(&target).unwrap(), "Name Third\n");
        assert_eq!(fs::read_to_string(&bak).unwrap(), "Name Second\n");
        assert!(!tmp.exists());
    }

    #[test]
    fn clone_instance_excludes_world_by_default_and_copies_when_requested() {
        let dir = TempDir::new().expect("temp dir");
        let root = dir.path();

        create_instance(root, "SourceSrv").expect("create source");
        let src_dir = instance_dir(root, "SourceSrv");
        fs::create_dir_all(src_dir.join("Level").join("PEI")).unwrap();
        fs::write(src_dir.join("Level").join("PEI").join("Objects.dat"), "world").unwrap();
        fs::create_dir_all(src_dir.join("Players")).unwrap();
        fs::write(src_dir.join("Players").join("player.dat"), "pdata").unwrap();
        fs::create_dir_all(src_dir.join("Workshop")).unwrap();
        fs::write(src_dir.join("Workshop").join("mod.bin"), "cache").unwrap();
        fs::write(src_dir.join("Config.txt.bak"), "oldbak").unwrap();
        fs::write(src_dir.join("Config.txt"), "Use_FakeIP true\n").unwrap();

        // Default config-only clone
        clone_instance(root, "SourceSrv", "FreshWorld", false).expect("config-only clone");
        let fresh = instance_dir(root, "FreshWorld");
        assert_eq!(
            fs::read_to_string(fresh.join("Config.txt")).unwrap(),
            "Use_FakeIP true\n"
        );
        assert!(fresh.join("Server").join("Commands.dat").is_file());
        assert!(fresh.join("WorkshopDownloadConfig.json").is_file());
        assert!(!fresh.join("Level").exists());
        assert!(!fresh.join("Players").exists());
        assert!(!fresh.join("Workshop").exists());
        assert!(!fresh.join("Config.txt.bak").exists());

        // Full clone including world saves
        clone_instance(root, "SourceSrv", "WithWorld", true).expect("full clone");
        let with_world = instance_dir(root, "WithWorld");
        assert!(with_world.join("Level").join("PEI").join("Objects.dat").is_file());
        assert!(with_world.join("Players").join("player.dat").is_file());
    }
}
