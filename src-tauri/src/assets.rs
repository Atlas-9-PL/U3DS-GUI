use crate::models::{
    AssetCatalogIndex, AssetKind, AssetSourceKind, AssetSourceSummary, IndexedAsset,
};
use crate::parsers::workshop_json::parse_workshop_json;
use regex::Regex;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Instant;

const SKIP_EXACT_FILES: &[&str] = &[
    "english.dat",
    "masterbundle.dat",
    "config.dat",
    "level.dat",
    "commands.dat",
    "admins.dat",
    "whitelist.dat",
    "blacklist.dat",
];

const KNOWN_ITEM_TYPES: &[&str] = &[
    "gun",
    "magazine",
    "melee",
    "throwable",
    "charge",
    "detonator",
    "sight",
    "barrel",
    "tactical",
    "grip",
    "optic",
    "food",
    "water",
    "medical",
    "refill",
    "filter",
    "shirt",
    "hat",
    "pants",
    "vest",
    "backpack",
    "mask",
    "glasses",
    "barricade",
    "structure",
    "storage",
    "farm",
    "trap",
    "library",
    "sentry",
    "tank",
    "generator",
    "beacon",
    "grower",
    "oil_pump",
    "supply",
    "vehicle_paint_tool",
    "key",
    "fuel",
    "fisher",
    "tool",
    "map",
    "arrest_start",
    "arrest_end",
    "tire",
    "vehicle_repair_tool",
    "vehicle_lockpick_tool",
    "compass",
    "crate",
    "parachute",
];

const SKIP_TYPE_SUBSTRINGS: &[&str] = &[
    "outfitasset",
    "weatherasset",
    "vehiclephysicsprofileasset",
    "itemcurrencyasset",
    "spawntable",
    "effectasset",
    "dialogueasset",
    "vendorasset",
    "questasset",
    "mythicasset",
    "skinasset",
    "foliage",
    "landscape",
    "resourceasset",
    "objectasset",
];

const SKIP_EXACT_TYPES: &[&str] = &[
    "box",
    "cloud",
    "effect",
    "object",
    "large",
    "medium",
    "small",
    "decal",
    "resource",
    "spawn",
    "npc",
    "dialogue",
    "vendor",
    "quest",
    "mythic",
    "skin",
];

#[derive(Debug, Clone)]
struct ScanTarget {
    dir: PathBuf,
    source_kind: AssetSourceKind,
    source_label: String,
    workshop_id: Option<u64>,
    priority: u8,
}

#[derive(Debug, Default)]
struct ParsedRawAsset {
    guid: Option<String>,
    raw_type: Option<String>,
    id: Option<u32>,
    rarity: Option<String>,
    slot: Option<String>,
    size_x: Option<String>,
    size_y: Option<String>,
    paint_color: Option<String>,
    target_vehicle: Option<String>,
    is_pro: bool,
}

#[derive(Debug)]
struct InternalAsset {
    asset: IndexedAsset,
    target_vehicle: Option<String>,
    priority: u8,
    has_localized_name: bool,
    stem: String,
    has_explicit_rarity: bool,
}

fn rich_text_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)</?(?:color|b|i|size|material|quad)(?:=[^>]*)?>")
            .expect("valid rich text regex")
    })
}

fn strip_rich_text(input: &str) -> String {
    let stripped = rich_text_re().replace_all(input, "");
    stripped.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn strip_inline_comment(line: &str) -> &str {
    let mut in_quotes = false;
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'"' {
            // Handle simple escaped quotes
            if i == 0 || bytes[i - 1] != b'\\' {
                in_quotes = !in_quotes;
            }
        } else if !in_quotes && b == b'/' && i + 1 < bytes.len() && bytes[i + 1] == b'/' {
            return &line[..i];
        }
        i += 1;
    }
    line
}

fn unquote(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        trimmed[1..trimmed.len() - 1].trim().to_string()
    } else {
        trimmed.to_string()
    }
}

fn humanize_identifier(raw: &str) -> String {
    raw.replace('_', " ").split_whitespace().collect::<Vec<_>>().join(" ")
}

fn normalize_type_name(raw_type: &str) -> String {
    let short = raw_type.split(',').next().unwrap_or(raw_type).trim();
    let short = short.rsplit('.').next().unwrap_or(short);
    if let Some(stripped) = short.strip_suffix("Asset") {
        let stripped = stripped
            .strip_prefix("Item")
            .filter(|s| !s.is_empty())
            .unwrap_or(stripped);
        let mut spaced = String::with_capacity(stripped.len() + 6);
        for (idx, ch) in stripped.chars().enumerate() {
            if idx > 0 && ch.is_uppercase() {
                let prev = stripped.chars().nth(idx - 1).unwrap_or('a');
                if prev.is_lowercase() {
                    spaced.push(' ');
                }
            }
            spaced.push(ch);
        }
        return humanize_identifier(&spaced);
    }
    humanize_identifier(short)
}

fn classify_asset_type(raw_type: &str) -> Option<(AssetKind, String, bool)> {
    let low = raw_type.trim().to_ascii_lowercase();
    if low.is_empty() {
        return None;
    }
    if SKIP_EXACT_TYPES.contains(&low.as_str())
        || SKIP_TYPE_SUBSTRINGS.iter().any(|s| low.contains(s))
    {
        return None;
    }
    if low.contains("vehicleredirectorasset") {
        return Some((AssetKind::Vehicle, "Vehicle Variant".to_string(), true));
    }
    if low == "vehicle" || low.contains("vehicleasset") {
        return Some((AssetKind::Vehicle, "Vehicle".to_string(), false));
    }
    if low == "animal" || low.contains("animalasset") {
        return Some((AssetKind::Animal, "Animal".to_string(), false));
    }
    if KNOWN_ITEM_TYPES.contains(&low.as_str()) {
        return Some((AssetKind::Item, humanize_identifier(raw_type), false));
    }
    if low.contains("item") && low.contains("asset") {
        return Some((AssetKind::Item, normalize_type_name(raw_type), false));
    }
    None
}

fn parse_raw_asset_file(path: &Path) -> Option<ParsedRawAsset> {
    let content = fs::read(path).ok()?;
    let text = String::from_utf8_lossy(&content);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);

    let mut parsed = ParsedRawAsset::default();
    let mut depth: i32 = 0;
    let mut prev_top_key = String::new();
    let mut current_top_block = String::new();

    for raw_line in text.lines() {
        let no_comment = strip_inline_comment(raw_line).trim();
        if no_comment.is_empty() {
            continue;
        }

        if no_comment == "{" {
            if depth == 0 {
                current_top_block = prev_top_key.clone();
            }
            depth += 1;
            continue;
        }
        if no_comment == "}" {
            depth = (depth - 1).max(0);
            if depth == 0 {
                current_top_block.clear();
            }
            continue;
        }

        // Support trailing `{` on same line (e.g. `Metadata {`)
        let opens_inline = no_comment.ends_with('{');
        let closes_inline = no_comment.ends_with('}');
        let effective = no_comment
            .trim_end_matches('{')
            .trim_end_matches('}')
            .trim();

        let in_relevant_scope = depth == 0
            || (depth == 1
                && (current_top_block == "metadata" || current_top_block == "asset"));

        if in_relevant_scope && !effective.is_empty() {
            let split_idx = effective.find(char::is_whitespace);
            let (key, val_raw) = match split_idx {
                Some(i) => (&effective[..i], effective[i..].trim()),
                None => (effective, ""),
            };
            let key_low = key.to_ascii_lowercase();
            let val = unquote(val_raw);

            if depth == 0 && !opens_inline {
                prev_top_key = key_low.clone();
            }

            match key_low.as_str() {
                "guid" if !val.is_empty() && parsed.guid.is_none() => {
                    parsed.guid = Some(val.to_ascii_lowercase());
                }
                "type" if !val.is_empty() && parsed.raw_type.is_none() => {
                    parsed.raw_type = Some(val);
                }
                "id" if parsed.id.is_none() => {
                    if let Ok(n) = val.parse::<u32>() {
                        if n > 0 {
                            parsed.id = Some(n);
                        }
                    }
                }
                "rarity" if !val.is_empty() && parsed.rarity.is_none() => {
                    parsed.rarity = Some(val);
                }
                "slot" if !val.is_empty() && parsed.slot.is_none() => {
                    parsed.slot = Some(humanize_identifier(&val));
                }
                "size_x" if !val.is_empty() && parsed.size_x.is_none() => {
                    parsed.size_x = Some(val);
                }
                "size_y" if !val.is_empty() && parsed.size_y.is_none() => {
                    parsed.size_y = Some(val);
                }
                "targetvehicle" if !val.is_empty() && parsed.target_vehicle.is_none() => {
                    parsed.target_vehicle = Some(val.to_ascii_lowercase());
                }
                "loadpaintcolor" | "spawnpaintcolor"
                    if !val.is_empty() && parsed.paint_color.is_none() =>
                {
                    parsed.paint_color = Some(val);
                }
                "pro" => {
                    let vlow = val.to_ascii_lowercase();
                    if vlow.is_empty() || vlow == "true" || vlow == "1" {
                        parsed.is_pro = true;
                    }
                }
                _ => {}
            }
        }

        if opens_inline {
            if depth == 0 {
                if let Some(tok) = effective.split_whitespace().next() {
                    current_top_block = tok.to_ascii_lowercase();
                }
            }
            depth += 1;
        }
        if closes_inline {
            depth = (depth - 1).max(0);
            if depth == 0 {
                current_top_block.clear();
            }
        }
    }

    if parsed.guid.is_none() && parsed.id.is_none() {
        return None;
    }
    parsed.raw_type.as_ref()?;
    Some(parsed)
}

fn parse_localization_file(path: &Path) -> (Option<String>, Option<String>) {
    let Ok(bytes) = fs::read(path) else {
        return (None, None);
    };
    let text = String::from_utf8_lossy(&bytes);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);

    let mut name = None;
    let mut description = None;

    for raw_line in text.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() || trimmed.starts_with("//") {
            continue;
        }
        let Some(idx) = trimmed.find(char::is_whitespace) else {
            continue;
        };
        let key = trimmed[..idx].to_ascii_lowercase();
        let val = strip_rich_text(&unquote(&trimmed[idx..]));
        if val.is_empty() {
            continue;
        }
        if key == "name" && name.is_none() {
            name = Some(val);
        } else if key == "description" && description.is_none() {
            description = Some(val);
        }
        if name.is_some() && description.is_some() {
            break;
        }
    }
    (name, description)
}

fn find_localization(asset_path: &Path) -> (Option<String>, Option<String>) {
    let Some(parent) = asset_path.parent() else {
        return (None, None);
    };
    let ext = asset_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default();
    let stem = asset_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or_default();

    if ext.eq_ignore_ascii_case("asset") && !stem.is_empty() {
        let specific = parent.join(format!("{stem}_English.dat"));
        if specific.is_file() {
            let res = parse_localization_file(&specific);
            if res.0.is_some() || res.1.is_some() {
                return res;
            }
        }
    }

    let english = parent.join("English.dat");
    if english.is_file() {
        return parse_localization_file(&english);
    }
    (None, None)
}

fn should_skip_file(path: &Path) -> bool {
    let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
        return true;
    };
    let low = file_name.to_ascii_lowercase();
    if SKIP_EXACT_FILES.contains(&low.as_str()) || low.ends_with("_english.dat") {
        return true;
    }
    !low.ends_with(".dat") && !low.ends_with(".asset")
}

fn fallback_name_from_path(path: &Path) -> String {
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown");
    if stem.eq_ignore_ascii_case("asset") {
        if let Some(parent_name) = path.parent().and_then(|p| p.file_name()).and_then(|n| n.to_str())
        {
            return humanize_identifier(parent_name);
        }
    }
    humanize_identifier(stem)
}

fn walk_dir_assets(
    dir: &Path,
    base_root: &Path,
    target: &ScanTarget,
    out: &mut Vec<InternalAsset>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            walk_dir_assets(&path, base_root, target, out);
            continue;
        }
        if !meta.is_file() || should_skip_file(&path) {
            continue;
        }
        let Some(parsed) = parse_raw_asset_file(&path) else {
            continue;
        };
        let Some(raw_type) = parsed.raw_type.as_deref() else {
            continue;
        };
        let Some((kind, asset_type, _is_redirector)) = classify_asset_type(raw_type) else {
            continue;
        };

        let (loc_name, loc_desc) = find_localization(&path);
        let has_localized_name = loc_name.is_some();
        let name = loc_name.unwrap_or_else(|| fallback_name_from_path(&path));
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();

        let size = match (parsed.size_x, parsed.size_y) {
            (Some(x), Some(y)) => Some(format!("{x}x{y}")),
            _ => None,
        };
        let has_explicit_rarity = parsed.rarity.is_some();
        let rarity = parsed.rarity.unwrap_or_else(|| "Common".to_string());

        let relative_path = path
            .strip_prefix(base_root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");

        let key = if let Some(ref guid) = parsed.guid {
            format!("guid:{guid}")
        } else if let Some(id) = parsed.id {
            format!("id:{kind:?}:{id}:{stem}")
        } else {
            format!("path:{relative_path}")
        };

        out.push(InternalAsset {
            asset: IndexedAsset {
                key,
                id: parsed.id,
                guid: parsed.guid,
                name,
                description: loc_desc,
                kind,
                asset_type,
                rarity,
                slot: parsed.slot,
                size,
                paint_color: parsed.paint_color,
                is_pro: parsed.is_pro,
                source_kind: target.source_kind,
                source_label: target.source_label.clone(),
                workshop_id: target.workshop_id,
                relative_path,
            },
            target_vehicle: parsed.target_vehicle,
            priority: target.priority,
            has_localized_name,
            stem,
            has_explicit_rarity,
        });
    }
}

fn push_workshop_subdirs(
    parent: &Path,
    suffix: &str,
    priority: u8,
    targets: &mut Vec<ScanTarget>,
    seen_workshop_ids: &mut HashSet<u64>,
) {
    let Ok(entries) = fs::read_dir(parent) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let folder = entry.file_name().to_string_lossy().to_string();
        let workshop_id = folder.parse::<u64>().ok();
        if let Some(wid) = workshop_id {
            seen_workshop_ids.insert(wid);
        }
        let label = match workshop_id {
            Some(wid) => {
                if suffix.is_empty() {
                    format!("Workshop #{wid}")
                } else {
                    format!("Workshop #{wid} {suffix}")
                }
            }
            None => format!("Workshop: {folder}"),
        };
        targets.push(ScanTarget {
            dir: path,
            source_kind: AssetSourceKind::Workshop,
            source_label: label,
            workshop_id,
            priority,
        });
    }
}

fn derive_variant_name(target_name: &str, stem: &str) -> String {
    let target_prefix = format!("{}_", target_name.replace(' ', "_"));
    let suffix = if let Some(rest) = stem
        .len()
        .checked_sub(target_prefix.len())
        .filter(|_| stem.to_ascii_lowercase().starts_with(&target_prefix.to_ascii_lowercase()))
        .map(|_| &stem[target_prefix.len()..])
    {
        rest
    } else if let Some((_, rest)) = stem.split_once('_') {
        rest
    } else {
        return humanize_identifier(stem);
    };
    let clean_suffix = humanize_identifier(suffix);
    if clean_suffix.is_empty() {
        target_name.to_string()
    } else {
        format!("{target_name} ({clean_suffix})")
    }
}

fn read_configured_workshop_ids(u3ds_root: &Path, instance: &str) -> Vec<u64> {
    let path = u3ds_root
        .join("Servers")
        .join(instance)
        .join("WorkshopDownloadConfig.json");
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    parse_workshop_json(&raw)
        .map(|doc| doc.file_ids)
        .unwrap_or_default()
}

pub fn index_server_assets(u3ds_root: &Path, instance: &str) -> AssetCatalogIndex {
    let started = Instant::now();
    let mut targets: Vec<ScanTarget> = Vec::new();
    let mut found_workshop_ids: HashSet<u64> = HashSet::new();

    // 1. Vanilla core directories
    let bundles_dir = u3ds_root.join("Bundles");
    let has_vanilla_bundles = bundles_dir.is_dir();
    for sub in ["Items", "Vehicles", "Animals"] {
        let dir = bundles_dir.join(sub);
        if dir.is_dir() {
            targets.push(ScanTarget {
                dir,
                source_kind: AssetSourceKind::Vanilla,
                source_label: "Vanilla".to_string(),
                workshop_id: None,
                priority: 1,
            });
        }
    }

    // 2. Shared legacy Workshop Content
    let legacy_ws = bundles_dir.join("Workshop").join("Content");
    if legacy_ws.is_dir() {
        push_workshop_subdirs(&legacy_ws, "(Legacy)", 2, &mut targets, &mut found_workshop_ids);
    }

    // 3. Map-bundled custom assets
    let maps_dir = u3ds_root.join("Maps");
    if let Ok(entries) = fs::read_dir(&maps_dir) {
        for entry in entries.flatten() {
            let map_path = entry.path();
            let map_bundles = map_path.join("Bundles");
            if map_bundles.is_dir() {
                let map_name = entry.file_name().to_string_lossy().to_string();
                targets.push(ScanTarget {
                    dir: map_bundles,
                    source_kind: AssetSourceKind::Map,
                    source_label: format!("Map: {map_name}"),
                    workshop_id: None,
                    priority: 3,
                });
            }
        }
    }

    // 4. Per-server Steam Workshop downloads (both common U3DS layouts)
    let server_dir = u3ds_root.join("Servers").join(instance);
    let server_ws_steam_a = server_dir
        .join("Workshop")
        .join("Steam")
        .join("content")
        .join("304930");
    if server_ws_steam_a.is_dir() {
        push_workshop_subdirs(&server_ws_steam_a, "", 4, &mut targets, &mut found_workshop_ids);
    }
    let server_ws_steam_b = server_dir
        .join("Workshop")
        .join("Steam")
        .join("steamapps")
        .join("workshop")
        .join("content")
        .join("304930");
    if server_ws_steam_b.is_dir() {
        push_workshop_subdirs(&server_ws_steam_b, "", 4, &mut targets, &mut found_workshop_ids);
    }

    // 5. Per-server manual Workshop & Map bundles & custom Bundles
    let server_ws_content = server_dir.join("Workshop").join("Content");
    if server_ws_content.is_dir() {
        push_workshop_subdirs(&server_ws_content, "", 5, &mut targets, &mut found_workshop_ids);
    }
    let server_ws_maps = server_dir.join("Workshop").join("Maps");
    if let Ok(entries) = fs::read_dir(&server_ws_maps) {
        for entry in entries.flatten() {
            let map_bundles = entry.path().join("Bundles");
            if map_bundles.is_dir() {
                let map_name = entry.file_name().to_string_lossy().to_string();
                targets.push(ScanTarget {
                    dir: map_bundles,
                    source_kind: AssetSourceKind::Map,
                    source_label: format!("Map: {map_name}"),
                    workshop_id: None,
                    priority: 5,
                });
            }
        }
    }
    let server_custom_bundles = server_dir.join("Bundles");
    if server_custom_bundles.is_dir() {
        targets.push(ScanTarget {
            dir: server_custom_bundles,
            source_kind: AssetSourceKind::ServerCustom,
            source_label: "Server Bundles".to_string(),
            workshop_id: None,
            priority: 6,
        });
    }

    // 6. Configured WorkshopDownloadConfig.json IDs vs sibling Steam client cache
    let configured_ids = read_configured_workshop_ids(u3ds_root, instance);
    let sibling_steam_ws = u3ds_root
        .parent()
        .and_then(|p| p.parent())
        .map(|steamapps| steamapps.join("workshop").join("content").join("304930"));
    let mut pending_workshop_ids = Vec::new();
    for wid in configured_ids {
        if found_workshop_ids.contains(&wid) {
            continue;
        }
        if let Some(ref ws_root) = sibling_steam_ws {
            let cached_mod = ws_root.join(wid.to_string());
            if cached_mod.is_dir() {
                found_workshop_ids.insert(wid);
                targets.push(ScanTarget {
                    dir: cached_mod,
                    source_kind: AssetSourceKind::Workshop,
                    source_label: format!("Workshop #{wid} (Steam Cache)"),
                    workshop_id: Some(wid),
                    priority: 4,
                });
                continue;
            }
        }
        pending_workshop_ids.push(wid);
    }

    let scanned_roots: Vec<String> = targets
        .iter()
        .map(|t| {
            t.dir
                .strip_prefix(u3ds_root)
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| t.dir.to_string_lossy().to_string())
        })
        .collect();

    // Pass 1: parse all discovered files
    let mut raw_records: Vec<InternalAsset> = Vec::new();
    for target in &targets {
        walk_dir_assets(&target.dir, u3ds_root, target, &mut raw_records);
    }

    // Deduplicate by GUID (or fallback key); higher priority overwrites lower priority.
    let mut dedup: HashMap<String, InternalAsset> = HashMap::with_capacity(raw_records.len());
    for rec in raw_records {
        let key = rec.asset.key.clone();
        match dedup.get(&key) {
            Some(existing) if existing.priority > rec.priority => {}
            _ => {
                dedup.insert(key, rec);
            }
        }
    }

    // Pass 2: enrich VehicleRedirectorAsset entries from target vehicle GUIDs
    let target_vehicle_meta: HashMap<String, (String, String)> = dedup
        .values()
        .filter(|r| r.asset.kind == AssetKind::Vehicle && r.target_vehicle.is_none())
        .filter_map(|r| {
            r.asset
                .guid
                .as_ref()
                .map(|g| (g.clone(), (r.asset.name.clone(), r.asset.rarity.clone())))
        })
        .collect();

    for rec in dedup.values_mut() {
        if let Some(ref target_guid) = rec.target_vehicle {
            if let Some((target_name, target_rarity)) = target_vehicle_meta.get(target_guid) {
                if !rec.has_explicit_rarity {
                    rec.asset.rarity = target_rarity.clone();
                }
                if !rec.has_localized_name {
                    rec.asset.name = derive_variant_name(target_name, &rec.stem);
                }
            }
        }
    }

    let mut assets: Vec<IndexedAsset> = dedup.into_values().map(|r| r.asset).collect();
    assets.sort_by(|a, b| {
        a.name
            .to_ascii_lowercase()
            .cmp(&b.name.to_ascii_lowercase())
            .then_with(|| a.id.unwrap_or(u32::MAX).cmp(&b.id.unwrap_or(u32::MAX)))
    });

    let mut item_count = 0usize;
    let mut vehicle_count = 0usize;
    let mut animal_count = 0usize;
    let mut mod_asset_count = 0usize;
    let mut source_counts: BTreeMap<(AssetSourceKind, String, Option<u64>), usize> = BTreeMap::new();

    for a in &assets {
        if !a.is_pro {
            match a.kind {
                AssetKind::Item => item_count += 1,
                AssetKind::Vehicle => vehicle_count += 1,
                AssetKind::Animal => animal_count += 1,
            }
            if a.source_kind != AssetSourceKind::Vanilla {
                mod_asset_count += 1;
            }
        }
        *source_counts
            .entry((a.source_kind, a.source_label.clone(), a.workshop_id))
            .or_insert(0) += 1;
    }

    let sources: Vec<AssetSourceSummary> = source_counts
        .into_iter()
        .map(|((kind, label, workshop_id), count)| AssetSourceSummary {
            label,
            kind,
            workshop_id,
            count,
        })
        .collect();

    let used_fallback_catalog = !has_vanilla_bundles && assets.is_empty();
    let scan_duration_ms = started.elapsed().as_millis() as u64;

    AssetCatalogIndex {
        assets,
        sources,
        scanned_roots,
        pending_workshop_ids,
        item_count,
        vehicle_count,
        animal_count,
        mod_asset_count,
        scan_duration_ms,
        used_fallback_catalog,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn indexes_vanilla_dat_asset_redirectors_animals_pro_and_workshop_mods() {
        let tmp = TempDir::new().expect("temp dir");
        let root = tmp.path();

        // 1. Flat .dat gun with rich-text English.dat
        let gun_dir = root.join("Bundles/Items/Guns/Maplestrike");
        fs::create_dir_all(&gun_dir).unwrap();
        fs::write(
            gun_dir.join("Maplestrike.dat"),
            "GUID 11111111111111111111111111111111\nType Gun\nRarity Rare\nSlot Primary\nID 363\nSize_X 5\nSize_Y 2\nBlueprints\n{\n  0\n  {\n    ID 9999\n  }\n}\n",
        )
        .unwrap();
        fs::write(
            gun_dir.join("English.dat"),
            "Name <color=#38bdf8>Maplestrike</color>\nDescription Reliable <b>military</b> rifle.\n",
        )
        .unwrap();

        // 2. Asset.dat fallback name from parent folder
        let bp_dir = root.join("Bundles/Items/Blueprints/Blueprint_Cake");
        fs::create_dir_all(&bp_dir).unwrap();
        fs::write(
            bp_dir.join("Asset.dat"),
            "GUID 22222222222222222222222222222222\nType Supply\nID 1430\n",
        )
        .unwrap();

        // 3. Structured Metadata/Asset .asset item
        let struct_dir = root.join("Bundles/Items/Custom/FancyBlade");
        fs::create_dir_all(&struct_dir).unwrap();
        fs::write(
            struct_dir.join("FancyBlade.asset"),
            "Metadata\n{\n  GUID 33333333333333333333333333333333\n  Type SDG.Unturned.ItemMeleeAsset, Assembly-CSharp\n}\nAsset\n{\n  Rarity Epic\n  Size_X 2\n  Size_Y 4\n}\n",
        )
        .unwrap();
        fs::write(
            struct_dir.join("FancyBlade_English.dat"),
            "Name Fancy Blade\nDescription GUID-only modern melee weapon.\n",
        )
        .unwrap();

        // 4. Pro cosmetic hat (should be flagged is_pro = true)
        let pro_dir = root.join("Bundles/Items/Hats/TopHat");
        fs::create_dir_all(&pro_dir).unwrap();
        fs::write(
            pro_dir.join("TopHat.dat"),
            "GUID 44444444444444444444444444444444\nType Hat\nPro\n",
        )
        .unwrap();
        fs::write(pro_dir.join("English.dat"), "Name Top Hat\n").unwrap();

        // 5. Base Vehicle + VehicleRedirectorAsset
        let apc_dir = root.join("Bundles/Vehicles/APC");
        fs::create_dir_all(&apc_dir).unwrap();
        fs::write(
            apc_dir.join("APC.dat"),
            "GUID 6f56dc58382349b79793f9ba8839774e\nType Vehicle\nRarity Legendary\n",
        )
        .unwrap();
        fs::write(apc_dir.join("English.dat"), "Name APC\n").unwrap();

        let redir_dir = root.join("Bundles/Vehicles/Redirectors/APC");
        fs::create_dir_all(&redir_dir).unwrap();
        fs::write(
            redir_dir.join("APC_Forest.asset"),
            "GUID 637f80cc18844d1db30f5f43080b2334\nType SDG.Unturned.VehicleRedirectorAsset, Assembly-CSharp\nID 53\nTargetVehicle 6f56dc58382349b79793f9ba8839774e\nLoadPaintColor \"#437c44\" // Forest\n",
        )
        .unwrap();

        // 6. Animal
        let bear_dir = root.join("Bundles/Animals/Bear");
        fs::create_dir_all(&bear_dir).unwrap();
        fs::write(
            bear_dir.join("Bear.dat"),
            "GUID b1db3548447c4cde9f92d274e22f57a2\nType Animal\nID 5\n",
        )
        .unwrap();
        fs::write(bear_dir.join("English.dat"), "Name Bear\n").unwrap();

        // 7. Non-spawnable OutfitAsset (must be ignored)
        let outfit_dir = root.join("Bundles/Items/Outfits/Test");
        fs::create_dir_all(&outfit_dir).unwrap();
        fs::write(
            outfit_dir.join("Test.asset"),
            "GUID 55555555555555555555555555555555\nType SDG.Unturned.OutfitAsset, Assembly-CSharp\n",
        )
        .unwrap();

        // 8. Per-server downloaded Workshop mod + one pending ID
        let mod_dir = root.join("Servers/MySrv/Workshop/Steam/content/304930/123456789/ModCar");
        fs::create_dir_all(&mod_dir).unwrap();
        fs::write(
            mod_dir.join("ModCar.dat"),
            "GUID 77777777777777777777777777777777\nType Vehicle\nRarity Rare\nID 55100\n",
        )
        .unwrap();
        fs::write(mod_dir.join("English.dat"), "Name Hyper Coupe\n").unwrap();

        fs::create_dir_all(root.join("Servers/MySrv")).unwrap();
        fs::write(
            root.join("Servers/MySrv/WorkshopDownloadConfig.json"),
            r#"{"File_IDs": [123456789, 987654321]}"#,
        )
        .unwrap();

        let catalog = index_server_assets(root, "MySrv");
        assert!(!catalog.used_fallback_catalog);
        assert_eq!(catalog.pending_workshop_ids, vec![987654321]);

        let gun = catalog
            .assets
            .iter()
            .find(|a| a.id == Some(363))
            .expect("Maplestrike");
        assert_eq!(gun.name, "Maplestrike");
        assert_eq!(gun.description.as_deref(), Some("Reliable military rifle."));
        assert_eq!(gun.slot.as_deref(), Some("Primary"));
        assert_eq!(gun.size.as_deref(), Some("5x2"));

        let bp = catalog
            .assets
            .iter()
            .find(|a| a.id == Some(1430))
            .expect("Blueprint Cake");
        assert_eq!(bp.name, "Blueprint Cake");

        let guid_weapon = catalog
            .assets
            .iter()
            .find(|a| a.guid.as_deref() == Some("33333333333333333333333333333333"))
            .expect("Fancy Blade");
        assert_eq!(guid_weapon.id, None);
        assert_eq!(guid_weapon.asset_type, "Melee");
        assert_eq!(guid_weapon.rarity, "Epic");

        let pro_hat = catalog
            .assets
            .iter()
            .find(|a| a.name == "Top Hat")
            .expect("Top Hat");
        assert!(pro_hat.is_pro);

        let apc_forest = catalog
            .assets
            .iter()
            .find(|a| a.id == Some(53))
            .expect("APC Forest");
        assert_eq!(apc_forest.name, "APC (Forest)");
        assert_eq!(apc_forest.rarity, "Legendary");
        assert_eq!(apc_forest.paint_color.as_deref(), Some("#437c44"));

        let bear = catalog
            .assets
            .iter()
            .find(|a| a.kind == AssetKind::Animal && a.id == Some(5))
            .expect("Bear");
        assert_eq!(bear.name, "Bear");

        let mod_car = catalog
            .assets
            .iter()
            .find(|a| a.id == Some(55100))
            .expect("Hyper Coupe");
        assert_eq!(mod_car.source_kind, AssetSourceKind::Workshop);
        assert_eq!(mod_car.workshop_id, Some(123456789));
        assert_eq!(catalog.mod_asset_count, 1);

        assert!(!catalog.assets.iter().any(|a| a.guid.as_deref() == Some("55555555555555555555555555555555")));
        assert_eq!(catalog.item_count, 3); // excludes pro Top Hat
        assert_eq!(catalog.vehicle_count, 3);
        assert_eq!(catalog.animal_count, 1);
    }

    #[test]
    #[ignore = "Requires local U3DS installation via U3DS_LIVE_VERIFY_ROOT env var"]
    fn live_indexes_real_u3ds_installation_quickly() {
        let root_str = std::env::var("U3DS_LIVE_VERIFY_ROOT")
            .expect("Set U3DS_LIVE_VERIFY_ROOT to your U3DS directory");
        let root = Path::new(&root_str);
        let catalog = index_server_assets(root, "Humin");
        eprintln!(
            "Real U3DS index: items={} vehicles={} animals={} mod_assets={} total_records={} sources={} elapsed={}ms",
            catalog.item_count,
            catalog.vehicle_count,
            catalog.animal_count,
            catalog.mod_asset_count,
            catalog.assets.len(),
            catalog.sources.len(),
            catalog.scan_duration_ms
        );
        assert!(!catalog.used_fallback_catalog);
        assert!(catalog.assets.iter().any(|a| a.kind == AssetKind::Item && a.id == Some(363) && a.name == "Maplestrike"));
        assert!(catalog.assets.iter().any(|a| a.kind == AssetKind::Vehicle && a.id == Some(53)));
        assert!(catalog.assets.iter().any(|a| a.kind == AssetKind::Animal && a.id == Some(5)));
    }
}
