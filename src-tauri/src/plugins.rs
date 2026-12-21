use crate::instances;
use crate::models::{
    InstalledLibrary, InstalledPlugin, PluginConfigFile, PluginFrameworkStatus,
    PluginWorkspaceSnapshot, RocketPermissionGroup, RocketPermissionsDocument,
};
use crate::parsers::rocket_permissions::{
    default_permissions_xml, parse_rocket_permissions, serialize_rocket_permissions,
};
use serde_json::Value;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};

fn modules_dir(u3ds_root: &Path) -> PathBuf {
    u3ds_root.join("Modules")
}

fn rocket_module_dir(u3ds_root: &Path) -> PathBuf {
    modules_dir(u3ds_root).join("Rocket.Unturned")
}

fn openmod_module_dir(u3ds_root: &Path) -> PathBuf {
    modules_dir(u3ds_root).join("OpenMod.Unturned")
}

fn extras_rocket_dir(u3ds_root: &Path) -> PathBuf {
    u3ds_root.join("Extras").join("Rocket.Unturned")
}

fn rocket_instance_dir(u3ds_root: &Path, instance: &str) -> PathBuf {
    instances::instance_dir(u3ds_root, instance).join("Rocket")
}

fn openmod_instance_dir(u3ds_root: &Path, instance: &str) -> PathBuf {
    let base = instances::instance_dir(u3ds_root, instance);
    let lower = base.join("openmod");
    if lower.exists() {
        return lower;
    }
    let pascal = base.join("OpenMod");
    if pascal.exists() {
        return pascal;
    }
    lower
}

fn openmod_plugins_dir(u3ds_root: &Path, instance: &str) -> PathBuf {
    let base = openmod_instance_dir(u3ds_root, instance);
    let lower = base.join("plugins");
    if lower.exists() {
        return lower;
    }
    let pascal = base.join("Plugins");
    if pascal.exists() {
        return pascal;
    }
    lower
}

pub fn detect_frameworks(u3ds_root: &Path) -> PluginFrameworkStatus {
    let m_dir = modules_dir(u3ds_root);
    let rocket_dir = rocket_module_dir(u3ds_root);
    let rocket_installed = rocket_dir.join("Rocket.Unturned.dll").is_file()
        || rocket_dir.join("Rocket.Unturned.module").is_file();
    let rocket_available_in_extras = extras_rocket_dir(u3ds_root).is_dir();

    let om_dir = openmod_module_dir(u3ds_root);
    let openmod_installed = om_dir.is_dir()
        && fs::read_dir(&om_dir)
            .map(|mut it| it.next().is_some())
            .unwrap_or(false);

    PluginFrameworkStatus {
        rocket_installed,
        rocket_available_in_extras,
        openmod_installed,
        modules_dir: m_dir.to_string_lossy().to_string(),
    }
}

pub fn install_rocket_from_extras(u3ds_root: &Path) -> Result<PluginFrameworkStatus, String> {
    let src = extras_rocket_dir(u3ds_root);
    if !src.is_dir() {
        return Err(format!(
            "Rocket.Unturned was not found in '{}'. Verify U3DS Root Directory in Settings.",
            src.display()
        ));
    }
    let dst = rocket_module_dir(u3ds_root);
    copy_tree_recursive(&src, &dst)?;
    Ok(detect_frameworks(u3ds_root))
}

pub fn uninstall_rocket(u3ds_root: &Path) -> Result<PluginFrameworkStatus, String> {
    let dst = rocket_module_dir(u3ds_root);
    if dst.exists() {
        fs::remove_dir_all(&dst)
            .map_err(|e| format!("Failed removing Rocket.Unturned module: {e}"))?;
    }
    Ok(detect_frameworks(u3ds_root))
}

pub async fn install_openmod_latest(u3ds_root: &Path) -> Result<PluginFrameworkStatus, String> {
    let client = reqwest::Client::builder()
        .user_agent("u3ds-gui-manager/0.1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let release_resp = client
        .get("https://api.github.com/repos/openmod/openmod/releases/latest")
        .send()
        .await
        .map_err(|e| format!("Failed querying OpenMod GitHub releases: {e}"))?;

    if !release_resp.status().is_success() {
        return Err(format!(
            "GitHub API returned HTTP {} while fetching OpenMod release.",
            release_resp.status()
        ));
    }

    let release_text = release_resp
        .text()
        .await
        .map_err(|e| format!("Failed reading OpenMod release metadata: {e}"))?;
    let release_json: Value = serde_json::from_str(&release_text)
        .map_err(|e| format!("Invalid GitHub release JSON: {e}"))?;

    let assets = release_json
        .get("assets")
        .and_then(Value::as_array)
        .ok_or_else(|| "OpenMod release metadata missing assets list.".to_string())?;

    let download_url = assets
        .iter()
        .find_map(|asset| {
            let name = asset.get("name")?.as_str()?;
            let lower = name.to_ascii_lowercase();
            if lower.starts_with("openmod.unturned.module") && lower.ends_with(".zip") {
                asset
                    .get("browser_download_url")
                    .and_then(Value::as_str)
                    .map(String::from)
            } else {
                None
            }
        })
        .ok_or_else(|| {
            "Could not find OpenMod.Unturned.Module*.zip in latest OpenMod GitHub release."
                .to_string()
        })?;

    let zip_resp = client
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("Failed downloading OpenMod archive: {e}"))?;
    if !zip_resp.status().is_success() {
        return Err(format!(
            "OpenMod download returned HTTP {}.",
            zip_resp.status()
        ));
    }

    let zip_bytes = zip_resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading OpenMod archive bytes: {e}"))?
        .to_vec();

    let mod_dir = modules_dir(u3ds_root);
    tokio::task::spawn_blocking(move || extract_openmod_zip(&zip_bytes, &mod_dir))
        .await
        .map_err(|e| format!("OpenMod extraction task panicked: {e}"))??;

    Ok(detect_frameworks(u3ds_root))
}

pub fn uninstall_openmod(u3ds_root: &Path) -> Result<PluginFrameworkStatus, String> {
    let dst = openmod_module_dir(u3ds_root);
    if dst.exists() {
        fs::remove_dir_all(&dst)
            .map_err(|e| format!("Failed removing OpenMod.Unturned module: {e}"))?;
    }
    Ok(detect_frameworks(u3ds_root))
}

fn extract_openmod_zip(bytes: &[u8], modules_root: &Path) -> Result<(), String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Invalid OpenMod zip archive: {e}"))?;

    let mut has_top_openmod_dir = false;
    for i in 0..archive.len() {
        let file = archive
            .by_index(i)
            .map_err(|e| format!("Zip entry error: {e}"))?;
        if let Some(enclosed) = file.enclosed_name() {
            if let Some(first) = enclosed.components().next() {
                if first
                    .as_os_str()
                    .to_string_lossy()
                    .eq_ignore_ascii_case("OpenMod.Unturned")
                {
                    has_top_openmod_dir = true;
                    break;
                }
            }
        }
    }

    let extract_root = if has_top_openmod_dir {
        modules_root.to_path_buf()
    } else {
        modules_root.join("OpenMod.Unturned")
    };
    fs::create_dir_all(&extract_root)
        .map_err(|e| format!("Failed creating '{}': {e}", extract_root.display()))?;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Zip entry error: {e}"))?;
        let Some(rel_path) = file.enclosed_name().map(|p| p.to_path_buf()) else {
            return Err("OpenMod archive contained unsafe path.".to_string());
        };
        let out_path = extract_root.join(&rel_path);
        if file.is_dir() {
            fs::create_dir_all(&out_path)
                .map_err(|e| format!("Failed creating '{}': {e}", out_path.display()))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed creating '{}': {e}", parent.display()))?;
            }
            let mut buf = Vec::new();
            file.read_to_end(&mut buf)
                .map_err(|e| format!("Failed reading zip entry '{}': {e}", rel_path.display()))?;
            fs::write(&out_path, &buf)
                .map_err(|e| format!("Failed writing '{}': {e}", out_path.display()))?;
        }
    }

    Ok(())
}

pub fn scan_plugin_workspace(
    u3ds_root: &Path,
    instance: &str,
) -> Result<PluginWorkspaceSnapshot, String> {
    let valid = instances::validate_instance_name(instance)?;
    let frameworks = detect_frameworks(u3ds_root);

    let mut plugins = Vec::new();
    collect_plugins_in_dir(
        &rocket_instance_dir(u3ds_root, &valid).join("Plugins"),
        "rocket",
        &mut plugins,
    );
    collect_plugins_in_dir(
        &openmod_plugins_dir(u3ds_root, &valid),
        "openmod",
        &mut plugins,
    );
    plugins.sort_by_key(|p| (p.framework.clone(), p.name.to_lowercase()));

    let mut libraries = Vec::new();
    let lib_dir = rocket_instance_dir(u3ds_root, &valid).join("Libraries");
    if lib_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&lib_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let fname = entry.file_name().to_string_lossy().to_string();
                    if fname.to_ascii_lowercase().ends_with(".dll") {
                        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
                        libraries.push(InstalledLibrary {
                            file_name: fname,
                            size_bytes,
                            path: p.to_string_lossy().to_string(),
                        });
                    }
                }
            }
        }
    }
    libraries.sort_by_key(|l| l.file_name.to_lowercase());

    let inst_root = instances::instance_dir(u3ds_root, &valid);
    let mut config_files = Vec::new();
    scan_config_files_in_dir(
        &rocket_instance_dir(u3ds_root, &valid),
        &inst_root,
        "rocket",
        0,
        &mut config_files,
    );
    scan_config_files_in_dir(
        &openmod_instance_dir(u3ds_root, &valid),
        &inst_root,
        "openmod",
        0,
        &mut config_files,
    );
    config_files.sort_by_key(|c| (c.framework.clone(), c.label.to_lowercase()));

    Ok(PluginWorkspaceSnapshot {
        frameworks,
        plugins,
        libraries,
        config_files,
    })
}

fn collect_plugins_in_dir(dir: &Path, framework: &str, out: &mut Vec<InstalledPlugin>) {
    if !dir.is_dir() {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let fname = entry.file_name().to_string_lossy().to_string();
        let lower = fname.to_ascii_lowercase();
        let (enabled, display_name) = if lower.ends_with(".dll") {
            (true, fname[..fname.len() - 4].to_string())
        } else if lower.ends_with(".dll.disabled") {
            (false, fname[..fname.len() - ".dll.disabled".len()].to_string())
        } else {
            continue;
        };

        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        out.push(InstalledPlugin {
            file_name: fname,
            name: display_name,
            framework: framework.to_string(),
            enabled,
            size_bytes,
            path: p.to_string_lossy().to_string(),
        });
    }
}

fn scan_config_files_in_dir(
    dir: &Path,
    inst_root: &Path,
    framework: &str,
    depth: usize,
    out: &mut Vec<PluginConfigFile>,
) {
    if depth > 3 || !dir.is_dir() {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if p.is_dir() {
            if lower == "logs" || lower == "libraries" || lower == "cache" {
                continue;
            }
            scan_config_files_in_dir(&p, inst_root, framework, depth + 1, out);
        } else if p.is_file() {
            let format = if lower.ends_with(".xml") {
                "xml"
            } else if lower.ends_with(".yaml") || lower.ends_with(".yml") {
                "yaml"
            } else if lower.ends_with(".json") {
                "json"
            } else {
                continue;
            };

            if let Ok(rel) = p.strip_prefix(inst_root) {
                let rel_str = rel
                    .components()
                    .map(|c| c.as_os_str().to_string_lossy().to_string())
                    .collect::<Vec<_>>()
                    .join("/");
                out.push(PluginConfigFile {
                    id: rel_str.clone(),
                    label: rel_str,
                    framework: framework.to_string(),
                    format: format.to_string(),
                });
            }
        }
    }
}

fn validate_single_filename(file_name: &str) -> Result<String, String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty() {
        return Err("Filename cannot be empty.".to_string());
    }
    let mut comps = Path::new(trimmed).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) => Ok(trimmed.to_string()),
        _ => Err(format!("Invalid plugin filename '{trimmed}'.")),
    }
}

fn target_plugins_dir(u3ds_root: &Path, instance: &str, framework: &str) -> Result<PathBuf, String> {
    match framework.to_ascii_lowercase().as_str() {
        "rocket" => Ok(rocket_instance_dir(u3ds_root, instance).join("Plugins")),
        "openmod" => Ok(openmod_plugins_dir(u3ds_root, instance)),
        other => Err(format!("Unknown plugin framework '{other}'.")),
    }
}

pub fn import_plugin_files(
    u3ds_root: &Path,
    instance: &str,
    framework: &str,
    file_paths: &[String],
) -> Result<PluginWorkspaceSnapshot, String> {
    let valid = instances::validate_instance_name(instance)?;
    let plugins_dir = target_plugins_dir(u3ds_root, &valid, framework)?;
    let libs_dir = rocket_instance_dir(u3ds_root, &valid).join("Libraries");

    fs::create_dir_all(&plugins_dir)
        .map_err(|e| format!("Failed creating plugins directory: {e}"))?;

    for raw_path in file_paths {
        let src = PathBuf::from(raw_path);
        if !src.is_file() {
            return Err(format!("File not found: '{}'", src.display()));
        }
        let lower = src
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();

        if lower.ends_with(".dll") {
            let fname = src.file_name().unwrap();
            fs::copy(&src, plugins_dir.join(fname))
                .map_err(|e| format!("Failed copying plugin '{}': {e}", src.display()))?;
        } else if lower.ends_with(".zip") {
            let bytes =
                fs::read(&src).map_err(|e| format!("Failed reading '{}': {e}", src.display()))?;
            let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
                .map_err(|e| format!("Invalid zip archive '{}': {e}", src.display()))?;
            for i in 0..archive.len() {
                let mut entry = archive
                    .by_index(i)
                    .map_err(|e| format!("Zip read error: {e}"))?;
                if entry.is_dir() {
                    continue;
                }
                let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                    return Err("Zip archive contains unsafe path traversal.".to_string());
                };
                let Some(fname) = enclosed.file_name() else {
                    continue;
                };
                let fname_str = fname.to_string_lossy().to_string();
                if !fname_str.to_ascii_lowercase().ends_with(".dll") {
                    continue;
                }

                let in_libraries = enclosed.components().any(|c| {
                    c.as_os_str()
                        .to_string_lossy()
                        .eq_ignore_ascii_case("libraries")
                });
                let dest_dir = if in_libraries {
                    fs::create_dir_all(&libs_dir)
                        .map_err(|e| format!("Failed creating Libraries directory: {e}"))?;
                    &libs_dir
                } else {
                    &plugins_dir
                };

                let mut buf = Vec::new();
                entry
                    .read_to_end(&mut buf)
                    .map_err(|e| format!("Failed reading '{}': {e}", enclosed.display()))?;
                fs::write(dest_dir.join(fname), &buf)
                    .map_err(|e| format!("Failed extracting '{fname_str}': {e}"))?;
            }
        } else {
            return Err(format!(
                "Unsupported plugin file '{}'. Select .dll or .zip files.",
                src.display()
            ));
        }
    }

    scan_plugin_workspace(u3ds_root, &valid)
}

pub fn import_library_files(
    u3ds_root: &Path,
    instance: &str,
    file_paths: &[String],
) -> Result<PluginWorkspaceSnapshot, String> {
    let valid = instances::validate_instance_name(instance)?;
    let libs_dir = rocket_instance_dir(u3ds_root, &valid).join("Libraries");
    fs::create_dir_all(&libs_dir)
        .map_err(|e| format!("Failed creating Libraries directory: {e}"))?;

    for raw_path in file_paths {
        let src = PathBuf::from(raw_path);
        if !src.is_file() {
            return Err(format!("Library file not found: '{}'", src.display()));
        }
        let fname = src.file_name().ok_or_else(|| "Invalid filename".to_string())?;
        if !fname
            .to_string_lossy()
            .to_ascii_lowercase()
            .ends_with(".dll")
        {
            return Err(format!(
                "Library '{}' must be a .dll file.",
                src.display()
            ));
        }
        fs::copy(&src, libs_dir.join(fname))
            .map_err(|e| format!("Failed copying library '{}': {e}", src.display()))?;
    }

    scan_plugin_workspace(u3ds_root, &valid)
}

pub fn toggle_plugin(
    u3ds_root: &Path,
    instance: &str,
    framework: &str,
    file_name: &str,
    enable: bool,
) -> Result<PluginWorkspaceSnapshot, String> {
    let valid = instances::validate_instance_name(instance)?;
    let fname = validate_single_filename(file_name)?;
    let dir = target_plugins_dir(u3ds_root, &valid, framework)?;
    let src = dir.join(&fname);
    if !src.is_file() {
        return Err(format!("Plugin '{fname}' was not found."));
    }

    let lower = fname.to_ascii_lowercase();
    let dest_name = if enable {
        if lower.ends_with(".dll.disabled") {
            fname[..fname.len() - ".disabled".len()].to_string()
        } else {
            fname.clone()
        }
    } else if lower.ends_with(".dll") {
        format!("{fname}.disabled")
    } else {
        fname.clone()
    };

    if dest_name != fname {
        fs::rename(&src, dir.join(&dest_name))
            .map_err(|e| format!("Failed toggling plugin '{fname}': {e}"))?;
    }

    scan_plugin_workspace(u3ds_root, &valid)
}

pub fn delete_plugin(
    u3ds_root: &Path,
    instance: &str,
    framework: &str,
    file_name: &str,
) -> Result<PluginWorkspaceSnapshot, String> {
    let valid = instances::validate_instance_name(instance)?;
    let fname = validate_single_filename(file_name)?;
    let target = target_plugins_dir(u3ds_root, &valid, framework)?.join(&fname);
    if target.is_file() {
        fs::remove_file(&target)
            .map_err(|e| format!("Failed deleting plugin '{fname}': {e}"))?;
    }
    scan_plugin_workspace(u3ds_root, &valid)
}

pub fn delete_library(
    u3ds_root: &Path,
    instance: &str,
    file_name: &str,
) -> Result<PluginWorkspaceSnapshot, String> {
    let valid = instances::validate_instance_name(instance)?;
    let fname = validate_single_filename(file_name)?;
    let target = rocket_instance_dir(u3ds_root, &valid)
        .join("Libraries")
        .join(&fname);
    if target.is_file() {
        fs::remove_file(&target)
            .map_err(|e| format!("Failed deleting library '{fname}': {e}"))?;
    }
    scan_plugin_workspace(u3ds_root, &valid)
}

fn resolve_safe_plugin_config_path(
    u3ds_root: &Path,
    instance: &str,
    rel_path: &str,
) -> Result<PathBuf, String> {
    let valid = instances::validate_instance_name(instance)?;
    let trimmed = rel_path.trim().replace('\\', "/");
    if trimmed.is_empty() {
        return Err("Config file path cannot be empty.".to_string());
    }

    let rel = Path::new(&trimmed);
    let mut comps = Vec::new();
    for c in rel.components() {
        match c {
            Component::Normal(part) => comps.push(part.to_string_lossy().to_string()),
            _ => {
                return Err(format!(
                    "Unsafe plugin config path '{rel_path}': path traversal is not allowed."
                ))
            }
        }
    }

    let first = comps.first().map(|s| s.to_ascii_lowercase());
    if !matches!(first.as_deref(), Some("rocket") | Some("openmod")) {
        return Err(format!(
            "Plugin config path '{rel_path}' must reside inside Rocket/ or OpenMod/."
        ));
    }

    Ok(instances::instance_dir(u3ds_root, &valid).join(rel))
}

pub fn read_plugin_config_file(
    u3ds_root: &Path,
    instance: &str,
    rel_path: &str,
) -> Result<String, String> {
    let target = resolve_safe_plugin_config_path(u3ds_root, instance, rel_path)?;
    if !target.is_file() {
        return Err(format!("Plugin config file '{}' does not exist.", rel_path));
    }
    fs::read_to_string(&target).map_err(|e| format!("Failed reading '{}': {e}", rel_path))
}

pub fn save_plugin_config_file(
    u3ds_root: &Path,
    instance: &str,
    rel_path: &str,
    content: &str,
) -> Result<(), String> {
    let target = resolve_safe_plugin_config_path(u3ds_root, instance, rel_path)?;
    instances::atomic_write_with_backup(&target, content)
}

fn permissions_xml_path(u3ds_root: &Path, instance: &str) -> PathBuf {
    rocket_instance_dir(u3ds_root, instance).join("Permissions.config.xml")
}

pub fn read_rocket_permissions(
    u3ds_root: &Path,
    instance: &str,
) -> Result<RocketPermissionsDocument, String> {
    let valid = instances::validate_instance_name(instance)?;
    let path = permissions_xml_path(u3ds_root, &valid);
    let raw = if path.is_file() {
        fs::read_to_string(&path)
            .map_err(|e| format!("Failed reading Permissions.config.xml: {e}"))?
    } else {
        default_permissions_xml()
    };
    parse_rocket_permissions(&raw)
}

pub fn save_rocket_permissions(
    u3ds_root: &Path,
    instance: &str,
    default_group: &str,
    groups: &[RocketPermissionGroup],
) -> Result<RocketPermissionsDocument, String> {
    let valid = instances::validate_instance_name(instance)?;
    let xml = serialize_rocket_permissions(default_group, groups);
    let path = permissions_xml_path(u3ds_root, &valid);
    instances::atomic_write_with_backup(&path, &xml)?;
    parse_rocket_permissions(&xml)
}

pub fn save_rocket_permissions_raw(
    u3ds_root: &Path,
    instance: &str,
    raw: &str,
) -> Result<RocketPermissionsDocument, String> {
    let valid = instances::validate_instance_name(instance)?;
    let parsed = parse_rocket_permissions(raw)?;
    let path = permissions_xml_path(u3ds_root, &valid);
    instances::atomic_write_with_backup(&path, raw)?;
    Ok(parsed)
}

fn copy_tree_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst)
        .map_err(|e| format!("Failed creating '{}': {e}", dst.display()))?;
    let entries =
        fs::read_dir(src).map_err(|e| format!("Failed reading '{}': {e}", src.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("Directory entry error: {e}"))?;
        let s = entry.path();
        let d = dst.join(entry.file_name());
        if s.is_dir() {
            copy_tree_recursive(&s, &d)?;
        } else {
            fs::copy(&s, &d)
                .map_err(|e| format!("Failed copying '{}': {e}", s.display()))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::TempDir;
    use zip::write::SimpleFileOptions;

    #[test]
    fn installs_rocket_from_extras_and_manages_plugins_and_zip_bundles() {
        let dir = TempDir::new().expect("temp dir");
        let root = dir.path();

        // Mock Extras/Rocket.Unturned
        let extras = root.join("Extras").join("Rocket.Unturned");
        fs::create_dir_all(&extras).unwrap();
        fs::write(extras.join("Rocket.Unturned.dll"), b"dll").unwrap();
        fs::write(extras.join("Rocket.Unturned.module"), b"mod").unwrap();

        let status0 = detect_frameworks(root);
        assert!(!status0.rocket_installed);
        assert!(status0.rocket_available_in_extras);

        let status1 = install_rocket_from_extras(root).expect("install rocket");
        assert!(status1.rocket_installed);
        assert!(root.join("Modules/Rocket.Unturned/Rocket.Unturned.dll").is_file());

        // Create instance & zip bundle containing Plugins/Foo.dll + Libraries/Dep.dll
        instances::create_instance(root, "Alpha").unwrap();
        let zip_path = root.join("bundle.zip");
        {
            let f = fs::File::create(&zip_path).unwrap();
            let mut zw = zip::ZipWriter::new(f);
            let opts = SimpleFileOptions::default();
            zw.start_file("Plugins/CoolPlugin.dll", opts).unwrap();
            zw.write_all(b"plugin-bytes").unwrap();
            zw.start_file("Libraries/MySql.Data.dll", opts).unwrap();
            zw.write_all(b"lib-bytes").unwrap();
            zw.finish().unwrap();
        }

        let snap = import_plugin_files(
            root,
            "Alpha",
            "rocket",
            &[zip_path.to_string_lossy().to_string()],
        )
        .expect("import zip");
        assert_eq!(snap.plugins.len(), 1);
        assert_eq!(snap.plugins[0].name, "CoolPlugin");
        assert!(snap.plugins[0].enabled);
        assert_eq!(snap.libraries.len(), 1);
        assert_eq!(snap.libraries[0].file_name, "MySql.Data.dll");

        // Toggle disable -> enable
        let disabled = toggle_plugin(root, "Alpha", "rocket", "CoolPlugin.dll", false).unwrap();
        assert!(!disabled.plugins[0].enabled);
        assert_eq!(disabled.plugins[0].file_name, "CoolPlugin.dll.disabled");

        let enabled =
            toggle_plugin(root, "Alpha", "rocket", "CoolPlugin.dll.disabled", true).unwrap();
        assert!(enabled.plugins[0].enabled);
        assert_eq!(enabled.plugins[0].file_name, "CoolPlugin.dll");

        // Path traversal rejection
        assert!(read_plugin_config_file(root, "Alpha", "../../outside.txt").is_err());
        assert!(save_plugin_config_file(root, "Alpha", "Server/Commands.dat", "bad").is_err());

        // Safe config write + atomic backup
        let cfg_rel = "Rocket/Plugins/CoolPlugin/CoolPlugin.configuration.xml";
        let cfg_abs = instances::instance_dir(root, "Alpha").join(cfg_rel);
        fs::create_dir_all(cfg_abs.parent().unwrap()).unwrap();
        fs::write(&cfg_abs, "<Cfg>1</Cfg>").unwrap();
        save_plugin_config_file(root, "Alpha", cfg_rel, "<Cfg>2</Cfg>").unwrap();
        assert_eq!(read_plugin_config_file(root, "Alpha", cfg_rel).unwrap(), "<Cfg>2</Cfg>");
    }
}
