use crate::instances;
use crate::models::{AuxDatFile, AuxDatFiles, ConfigAuditReport};
use crate::parsers::{
    commands_dat::parse_commands_dat,
    config_schema::{COMMANDS_BOOLEAN_FLAGS, MASTER_CONFIG_SCHEMA, RECOMMENDED_COMMANDS},
    config_txt::{missing_schema_keys, parse_config_txt, parse_legacy_config_json},
    workshop_json::parse_workshop_json,
};
use std::fs;
use std::path::Path;

pub fn audit_profile(u3ds_root: &Path, instance: &str) -> Result<ConfigAuditReport, String> {
    let valid = instances::validate_instance_name(instance)?;
    let aux_files_created = ensure_aux_dat_files(u3ds_root, &valid)?;

    // 1. Audit Commands.dat
    let cmd_path = instances::commands_dat_path(u3ds_root, &valid);
    let cmd_raw = fs::read_to_string(&cmd_path).unwrap_or_default();
    let cmd_doc = parse_commands_dat(&cmd_raw);

    let mut missing_recommended_commands = Vec::new();
    for &rec in RECOMMENDED_COMMANDS {
        let present = match rec {
            "Name" => !cmd_doc.form.name.trim().is_empty(),
            "Map" => !cmd_doc.form.map.trim().is_empty(),
            "Maxplayers" => cmd_doc.form.maxplayers.is_some(),
            "Mode" => !cmd_doc.form.mode.trim().is_empty(),
            "Perspective" => !cmd_doc.form.perspective.trim().is_empty(),
            "Port" => cmd_doc.form.port.is_some(),
            _ => true,
        };
        if !present {
            missing_recommended_commands.push(rec.to_string());
        }
    }

    let mut active_flags = Vec::new();
    let mut inactive_flags = Vec::new();
    for &flag in COMMANDS_BOOLEAN_FLAGS {
        let enabled = match flag {
            "PvE" => cmd_doc.form.pve,
            "Cheats" => cmd_doc.form.cheats,
            "Whitelisted" => cmd_doc.form.whitelisted,
            "Gold" => cmd_doc.form.gold,
            "Hide_Admins" => cmd_doc.form.hide_admins,
            "Filter" => cmd_doc.form.filter,
            _ => false,
        };
        if enabled {
            active_flags.push(flag.to_string());
        } else {
            inactive_flags.push(flag.to_string());
        }
    }

    // 2. Audit Config.txt / legacy Config.json
    let cfg_path = instances::config_txt_path_for_read(u3ds_root, &valid);
    let legacy_json_path = instances::legacy_config_json_path(u3ds_root, &valid);
    let has_legacy_config_json = legacy_json_path.is_file();

    let cfg_doc = if cfg_path.is_file() {
        let raw = fs::read_to_string(&cfg_path).unwrap_or_default();
        parse_config_txt(&raw)
    } else if has_legacy_config_json {
        let raw = fs::read_to_string(&legacy_json_path).unwrap_or_default();
        parse_legacy_config_json(&raw).unwrap_or_else(|_| parse_config_txt(""))
    } else {
        parse_config_txt("")
    };

    let total_config_schema_keys = MASTER_CONFIG_SCHEMA.len();
    let missing_config_keys = missing_schema_keys(&cfg_doc);
    let present_config_schema_keys =
        total_config_schema_keys.saturating_sub(missing_config_keys.len());

    // 3. Audit WorkshopDownloadConfig.json
    let ws_path = instances::workshop_json_path(u3ds_root, &valid);
    let (workshop_valid, workshop_error) = if ws_path.is_file() {
        match fs::read_to_string(&ws_path) {
            Ok(raw) => match parse_workshop_json(&raw) {
                Ok(_) => (true, None),
                Err(e) => (false, Some(e)),
            },
            Err(e) => (false, Some(format!("Failed reading WorkshopDownloadConfig.json: {e}"))),
        }
    } else {
        (true, None)
    };

    Ok(ConfigAuditReport {
        config_format: cfg_doc.format,
        has_legacy_config_json,
        total_config_schema_keys,
        present_config_schema_keys,
        missing_config_keys,
        missing_recommended_commands,
        active_flags,
        inactive_flags,
        workshop_valid,
        workshop_error,
        aux_files_created,
    })
}

pub fn ensure_aux_dat_files(u3ds_root: &Path, instance: &str) -> Result<Vec<String>, String> {
    let valid = instances::validate_instance_name(instance)?;
    let mut created = Vec::new();
    let files = [
        ("Admins.dat", instances::admins_dat_path(u3ds_root, &valid)),
        (
            "Whitelist.dat",
            instances::whitelist_dat_path(u3ds_root, &valid),
        ),
        (
            "Blacklist.dat",
            instances::blacklist_dat_path(u3ds_root, &valid),
        ),
    ];

    for (label, path) in files {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed creating Server folder for {label}: {e}"))?;
        }
        if !path.exists() {
            fs::write(&path, "").map_err(|e| format!("Failed creating {label}: {e}"))?;
            created.push(label.to_string());
        }
    }

    Ok(created)
}

fn parse_aux_file(name: &str, path: &Path) -> Result<AuxDatFile, String> {
    let raw = fs::read_to_string(path).unwrap_or_default();
    let entries = raw
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with("//") && !l.starts_with('#'))
        .map(String::from)
        .collect();
    Ok(AuxDatFile {
        name: name.to_string(),
        entries,
        raw,
    })
}

pub fn read_aux_dat_files(u3ds_root: &Path, instance: &str) -> Result<AuxDatFiles, String> {
    let valid = instances::validate_instance_name(instance)?;
    let _ = ensure_aux_dat_files(u3ds_root, &valid)?;

    Ok(AuxDatFiles {
        admins: parse_aux_file(
            "Admins.dat",
            &instances::admins_dat_path(u3ds_root, &valid),
        )?,
        whitelist: parse_aux_file(
            "Whitelist.dat",
            &instances::whitelist_dat_path(u3ds_root, &valid),
        )?,
        blacklist: parse_aux_file(
            "Blacklist.dat",
            &instances::blacklist_dat_path(u3ds_root, &valid),
        )?,
    })
}

pub fn save_aux_dat_file(
    u3ds_root: &Path,
    instance: &str,
    kind: &str,
    entries: &[String],
) -> Result<AuxDatFiles, String> {
    let valid = instances::validate_instance_name(instance)?;
    let _ = ensure_aux_dat_files(u3ds_root, &valid)?;

    let path = match kind.to_ascii_lowercase().as_str() {
        "admins" | "admins.dat" => instances::admins_dat_path(u3ds_root, &valid),
        "whitelist" | "whitelist.dat" => instances::whitelist_dat_path(u3ds_root, &valid),
        "blacklist" | "blacklist.dat" => instances::blacklist_dat_path(u3ds_root, &valid),
        other => return Err(format!("Unknown auxiliary .dat file kind '{other}'.")),
    };

    let cleaned: Vec<String> = entries
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    let mut content = cleaned.join("\n");
    if !content.is_empty() {
        content.push('\n');
    }

    instances::atomic_write_with_backup(&path, &content)?;
    read_aux_dat_files(u3ds_root, &valid)
}
