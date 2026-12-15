use crate::models::{ConfigDocument, ConfigFieldUpdate};
use crate::parsers::config_schema::MASTER_CONFIG_SCHEMA;
use serde_json::Value;
use std::collections::{BTreeSet, HashMap, HashSet};

fn detect_line_ending(raw: &str) -> &'static str {
    if raw.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}

fn is_blank_or_comment(trimmed: &str) -> bool {
    trimmed.is_empty()
        || trimmed.starts_with("//")
        || trimmed.starts_with('>')
        || trimmed.starts_with('#')
}

fn split_key_value(trimmed: &str) -> (&str, &str) {
    match trimmed.find(char::is_whitespace) {
        Some(idx) => (&trimmed[..idx], trimmed[idx..].trim()),
        None => (trimmed, ""),
    }
}

fn has_nested_braces(raw: &str) -> bool {
    let mut saw_open = false;
    let mut saw_close = false;
    for line in raw.lines() {
        let t = line.trim();
        if is_blank_or_comment(t) {
            continue;
        }
        if t == "{" || t.ends_with('{') {
            saw_open = true;
        } else if t == "}" {
            saw_close = true;
        }
        if saw_open && saw_close {
            return true;
        }
    }
    false
}

fn next_significant_line(lines: &[&str], start: usize) -> Option<&'static str> {
    let mut i = start;
    while i < lines.len() {
        let t = lines[i].trim();
        if !is_blank_or_comment(t) {
            if t.starts_with('{') {
                return Some("{");
            }
            if t.starts_with('}') {
                return Some("}");
            }
            return Some("other");
        }
        i += 1;
    }
    None
}

#[derive(Debug, Clone)]
struct SectionSpan {
    path: Vec<String>,
    close_line: usize,
    child_indent: String,
}

#[derive(Debug, Clone)]
struct KeyLocation {
    line_idx: usize,
    indent: String,
    key_token: String,
}

struct AnalyzedConfig {
    values: HashMap<String, String>,
    present_keys: Vec<String>,
    sections: Vec<String>,
    key_locations: HashMap<String, KeyLocation>,
    section_spans: Vec<SectionSpan>,
    format: String,
}

fn analyze_config(raw: &str) -> AnalyzedConfig {
    if raw.trim().is_empty() {
        return AnalyzedConfig {
            values: HashMap::new(),
            present_keys: Vec::new(),
            sections: Vec::new(),
            key_locations: HashMap::new(),
            section_spans: Vec::new(),
            format: "empty".to_string(),
        };
    }

    let is_nested = has_nested_braces(raw);
    let lines: Vec<&str> = raw.lines().collect();
    let mut stack: Vec<(String, String, usize)> = Vec::new();
    let mut pending_header: Option<(String, String)> = None;

    let mut values = HashMap::new();
    let mut present_keys = Vec::new();
    let mut present_set = HashSet::new();
    let mut sections_set = BTreeSet::new();
    let mut key_locations = HashMap::new();
    let mut section_spans = Vec::new();

    for (idx, raw_line) in lines.iter().enumerate() {
        let trimmed = raw_line.trim();
        if is_blank_or_comment(trimmed) {
            continue;
        }

        let indent_len = raw_line.len() - raw_line.trim_start().len();
        let indent = raw_line[..indent_len].to_string();

        if is_nested && trimmed == "{" {
            let (name, hdr_indent) = pending_header
                .take()
                .unwrap_or_else(|| (format!("_anon_{idx}"), indent.clone()));
            stack.push((name, hdr_indent, idx));
            let path = stack
                .iter()
                .map(|(n, _, _)| n.clone())
                .collect::<Vec<_>>()
                .join(".");
            sections_set.insert(path);
            continue;
        }

        if is_nested && trimmed == "}" {
            if let Some((_, hdr_indent, open_line)) = stack.last().cloned() {
                let path_vec: Vec<String> = stack.iter().map(|(n, _, _)| n.clone()).collect();
                let mut child_indent = format!("{hdr_indent}    ");
                for inner in &lines[open_line + 1..idx] {
                    let it = inner.trim();
                    if !is_blank_or_comment(it) {
                        let il = inner.len() - inner.trim_start().len();
                        child_indent = inner[..il].to_string();
                        break;
                    }
                }
                section_spans.push(SectionSpan {
                    path: path_vec,
                    close_line: idx,
                    child_indent,
                });
                stack.pop();
            }
            pending_header = None;
            continue;
        }

        if is_nested && trimmed.ends_with('{') && trimmed.len() > 1 {
            let name = trimmed[..trimmed.len() - 1].trim().to_string();
            stack.push((name, indent, idx));
            let path = stack
                .iter()
                .map(|(n, _, _)| n.clone())
                .collect::<Vec<_>>()
                .join(".");
            sections_set.insert(path);
            pending_header = None;
            continue;
        }

        if is_nested && next_significant_line(&lines, idx + 1) == Some("{") {
            pending_header = Some((trimmed.to_string(), indent));
            continue;
        }

        let (key_token, value_str) = split_key_value(trimmed);
        let mut full_path: Vec<String> = stack.iter().map(|(n, _, _)| n.clone()).collect();
        full_path.push(key_token.to_string());
        let dotted = full_path.join(".");

        values.insert(dotted.clone(), value_str.to_string());
        if present_set.insert(dotted.to_ascii_lowercase()) {
            present_keys.push(dotted.clone());
        }
        key_locations.insert(
            dotted.clone(),
            KeyLocation {
                line_idx: idx,
                indent: indent.clone(),
                key_token: key_token.to_string(),
            },
        );

        // Provide flat aliases for legacy nested files (e.g., Server.Use_FakeIP -> Use_FakeIP)
        if is_nested {
            if let Some(flat_alias) = map_nested_to_flat_key(&full_path) {
                values
                    .entry(flat_alias.clone())
                    .or_insert_with(|| value_str.to_string());
                if present_set.insert(flat_alias.to_ascii_lowercase()) {
                    present_keys.push(flat_alias);
                }
            }
        }
    }

    AnalyzedConfig {
        values,
        present_keys,
        sections: sections_set.into_iter().collect(),
        key_locations,
        section_spans,
        format: if is_nested {
            "legacy_nested".to_string()
        } else {
            "flat".to_string()
        },
    }
}

fn map_nested_to_flat_key(path: &[String]) -> Option<String> {
    if path.len() == 2 {
        let sec = path[0].to_ascii_lowercase();
        let key = path[1].as_str();
        if sec == "server" {
            return match key.to_ascii_lowercase().as_str() {
                "battleye_secure" => Some("Enable_BattlEye".to_string()),
                "vac_secure" => Some("Enable_VAC".to_string()),
                _ => Some(key.to_string()),
            };
        }
        if sec == "browser" {
            return match key.to_ascii_lowercase().as_str() {
                "icon" => Some("Browser_Icon".to_string()),
                "thumbnail" => Some("Browser_Thumbnail".to_string()),
                "desc_hint" => Some("Browser_Desc_Hint".to_string()),
                "desc_full" => Some("Browser_Desc_Full".to_string()),
                "desc_server_list" => Some("Browser_Desc_Server_List".to_string()),
                _ => Some(format!("Browser_{key}")),
            };
        }
    } else if path.len() == 3 && path[0].eq_ignore_ascii_case("normal") {
        let cat = path[1].to_ascii_lowercase();
        let key = path[2].as_str();
        return match cat.as_str() {
            "zombies" => Some(format!("Zombie_{key}")),
            "vehicles" => Some(format!("Vehicle_{key}")),
            "items" => Some(format!("Item_{key}")),
            "barricades" => Some(format!("Barricade_{key}")),
            "players" => Some(format!("Player_{key}")),
            _ => None,
        };
    }
    None
}

pub fn parse_config_txt(raw: &str) -> ConfigDocument {
    let analyzed = analyze_config(raw);
    ConfigDocument {
        raw: raw.to_string(),
        values: analyzed.values,
        present_keys: analyzed.present_keys,
        sections: analyzed.sections,
        format: analyzed.format,
    }
}

pub fn apply_config_updates(existing_raw: &str, updates: &[ConfigFieldUpdate]) -> String {
    if updates.is_empty() {
        return existing_raw.to_string();
    }

    let eol = detect_line_ending(existing_raw);
    let had_trailing_newline = existing_raw.ends_with('\n') || existing_raw.is_empty();
    let mut current = existing_raw.to_string();

    for update in updates {
        current = apply_single_update(&current, update, eol);
    }

    if had_trailing_newline && !current.is_empty() && !current.ends_with(eol) {
        current.push_str(eol);
    }
    current
}

fn format_kv_line(indent: &str, key: &str, value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        // Unturned 3.25.8.0+ flat Config.txt uses `Key ` for inherit default
        format!("{indent}{key} ")
    } else {
        format!("{indent}{key} {trimmed}")
    }
}

fn find_key_case_insensitive<'a>(
    locations: &'a HashMap<String, KeyLocation>,
    dotted: &str,
) -> Option<&'a KeyLocation> {
    if let Some(exact) = locations.get(dotted) {
        return Some(exact);
    }
    locations
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(dotted))
        .map(|(_, v)| v)
}

fn find_section_case_insensitive<'a>(
    spans: &'a [SectionSpan],
    path: &[String],
) -> Option<&'a SectionSpan> {
    spans.iter().find(|s| {
        s.path.len() == path.len()
            && s.path
                .iter()
                .zip(path.iter())
                .all(|(a, b)| a.eq_ignore_ascii_case(b))
    })
}

fn find_legacy_nested_alias_for_flat<'a>(
    locations: &'a HashMap<String, KeyLocation>,
    flat_key: &str,
) -> Option<&'a KeyLocation> {
    let candidates: Vec<String> = match flat_key.to_ascii_lowercase().as_str() {
        "use_fakeip" => vec!["Server.Use_FakeIP".to_string()],
        "enable_battleye" => vec!["Server.BattlEye_Secure".to_string()],
        "enable_vac" => vec!["Server.VAC_Secure".to_string()],
        "browser_icon" => vec!["Browser.Icon".to_string()],
        "browser_thumbnail" => vec!["Browser.Thumbnail".to_string()],
        "browser_desc_hint" => vec!["Browser.Desc_Hint".to_string()],
        "browser_desc_full" => vec!["Browser.Desc_Full".to_string()],
        "browser_desc_server_list" => vec!["Browser.Desc_Server_List".to_string()],
        _ => vec![format!("Server.{flat_key}")],
    };

    for cand in candidates {
        if let Some(loc) = find_key_case_insensitive(locations, &cand) {
            return Some(loc);
        }
    }
    None
}

fn apply_single_update(raw: &str, update: &ConfigFieldUpdate, eol: &str) -> String {
    let had_trailing = raw.ends_with('\n');
    let mut lines: Vec<String> = raw.lines().map(|l| l.to_string()).collect();
    let analyzed = analyze_config(raw);

    let mut full_path = update.section_path.clone();
    full_path.push(update.key.clone());
    let dotted = full_path.join(".");

    // 1. Exact key match (flat or nested)
    if let Some(loc) = find_key_case_insensitive(&analyzed.key_locations, &dotted) {
        lines[loc.line_idx] = format_kv_line(&loc.indent, &loc.key_token, &update.value);
        let mut out = lines.join(eol);
        if had_trailing && !out.is_empty() {
            out.push_str(eol);
        }
        return out;
    }

    // 2. If flat update on a legacy nested file, check legacy alias location
    if update.section_path.is_empty() && analyzed.format == "legacy_nested" {
        if let Some(loc) = find_legacy_nested_alias_for_flat(&analyzed.key_locations, &update.key)
        {
            lines[loc.line_idx] = format_kv_line(&loc.indent, &loc.key_token, &update.value);
            let mut out = lines.join(eol);
            if had_trailing && !out.is_empty() {
                out.push_str(eol);
            }
            return out;
        }
    }

    // 3. Target section exists -> insert right before its closing '}'
    if !update.section_path.is_empty() {
        if let Some(span) =
            find_section_case_insensitive(&analyzed.section_spans, &update.section_path)
        {
            let new_line = format_kv_line(&span.child_indent, &update.key, &update.value);
            lines.insert(span.close_line, new_line);
            let mut out = lines.join(eol);
            if had_trailing && !out.is_empty() {
                out.push_str(eol);
            }
            return out;
        }
    }

    // 4. Flat key (or missing nested section)
    if update.section_path.is_empty() {
        if let Some(spec) = MASTER_CONFIG_SCHEMA
            .iter()
            .find(|s| s.key.eq_ignore_ascii_case(&update.key))
        {
            lines.push(format!("> {}", spec.description));
        }
        lines.push(format_kv_line("", &update.key, &update.value));
    } else {
        let mut existing_prefix_len = 0;
        for len in (1..=update.section_path.len()).rev() {
            if find_section_case_insensitive(&analyzed.section_spans, &update.section_path[..len])
                .is_some()
            {
                existing_prefix_len = len;
                break;
            }
        }

        if existing_prefix_len > 0 {
            let parent = find_section_case_insensitive(
                &analyzed.section_spans,
                &update.section_path[..existing_prefix_len],
            )
            .expect("prefix span checked");

            let mut block_lines = Vec::new();
            let mut cur_indent = parent.child_indent.clone();
            for sec in &update.section_path[existing_prefix_len..] {
                block_lines.push(format!("{cur_indent}{sec}"));
                block_lines.push(format!("{cur_indent}{{"));
                cur_indent.push_str("    ");
            }
            block_lines.push(format_kv_line(&cur_indent, &update.key, &update.value));
            for depth in (0..(update.section_path.len() - existing_prefix_len)).rev() {
                let close_indent = format!("{}{}", parent.child_indent, "    ".repeat(depth));
                block_lines.push(format!("{close_indent}}}"));
            }

            for (offset, line) in block_lines.into_iter().enumerate() {
                lines.insert(parent.close_line + offset, line);
            }
        } else {
            if !lines.is_empty() && !lines.last().unwrap().trim().is_empty() {
                lines.push(String::new());
            }
            let mut cur_indent = String::new();
            for sec in &update.section_path {
                lines.push(format!("{cur_indent}{sec}"));
                lines.push(format!("{cur_indent}{{"));
                cur_indent.push_str("    ");
            }
            lines.push(format_kv_line(&cur_indent, &update.key, &update.value));
            for depth in (0..update.section_path.len()).rev() {
                lines.push(format!("{}}}", "    ".repeat(depth)));
            }
        }
    }

    let mut out = lines.join(eol);
    if (had_trailing || !raw.is_empty()) && !out.is_empty() {
        out.push_str(eol);
    }
    out
}

pub fn missing_schema_keys(doc: &ConfigDocument) -> Vec<String> {
    let present: HashSet<String> = doc
        .present_keys
        .iter()
        .map(|k| k.to_ascii_lowercase())
        .collect();
    MASTER_CONFIG_SCHEMA
        .iter()
        .filter(|spec| !present.contains(&spec.key.to_ascii_lowercase()))
        .map(|spec| spec.key.to_string())
        .collect()
}

pub fn populate_missing_keys(existing_raw: &str) -> String {
    let doc = parse_config_txt(existing_raw);
    let missing = missing_schema_keys(&doc);
    if missing.is_empty() {
        return existing_raw.to_string();
    }

    let missing_set: HashSet<String> = missing.iter().map(|k| k.to_ascii_lowercase()).collect();
    let eol = detect_line_ending(existing_raw);
    let mut lines: Vec<String> = existing_raw.lines().map(|l| l.to_string()).collect();

    if !lines.is_empty() && !lines.last().unwrap().trim().is_empty() {
        lines.push(String::new());
    }

    let mut current_cat: Option<&str> = None;
    for spec in MASTER_CONFIG_SCHEMA {
        if !missing_set.contains(&spec.key.to_ascii_lowercase()) {
            continue;
        }
        if current_cat != Some(spec.category) {
            if current_cat.is_some() {
                lines.push(String::new());
            }
            lines.push(format!("> === {} ===", spec.category));
            current_cat = Some(spec.category);
        }
        lines.push(format!("> {}", spec.description));
        lines.push(format!("{} ", spec.key));
    }

    let mut out = lines.join(eol);
    if !out.is_empty() {
        out.push_str(eol);
    }
    out
}

pub fn default_config_txt() -> String {
    let mut lines = vec![
        "// Unturned Dedicated Server Configuration (Config.txt - 3.25.8.0+ Flat Syntax)".to_string(),
        "// Lines starting with '>' are official descriptions; '//' or '#' are user comments.".to_string(),
        "// Keys with a trailing space ('Key ') inherit the active difficulty default.".to_string(),
        String::new(),
    ];

    let mut current_cat: Option<&str> = None;
    for spec in MASTER_CONFIG_SCHEMA {
        if current_cat != Some(spec.category) {
            if current_cat.is_some() {
                lines.push(String::new());
            }
            lines.push(format!("> === {} ===", spec.category));
            current_cat = Some(spec.category);
        }
        lines.push(format!("> {}", spec.description));
        if spec.key == "Use_FakeIP" {
            lines.push("Use_FakeIP false".to_string());
        } else {
            lines.push(format!("{} ", spec.key));
        }
    }

    let mut out = lines.join("\n");
    out.push('\n');
    out
}

fn json_scalar_to_string(v: &Value) -> Option<String> {
    match v {
        Value::Null => None,
        Value::Bool(b) => Some(b.to_string()),
        Value::Number(n) => Some(n.to_string()),
        Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        _ => None,
    }
}

fn extract_legacy_json_pairs(root: &Value) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Some(obj) = root.as_object() else {
        return out;
    };

    if let Some(browser) = obj.get("Browser").and_then(Value::as_object) {
        let map = [
            ("Icon", "Browser_Icon"),
            ("Thumbnail", "Browser_Thumbnail"),
            ("Desc_Hint", "Browser_Desc_Hint"),
            ("Desc_Full", "Browser_Desc_Full"),
            ("Desc_Server_List", "Browser_Desc_Server_List"),
            ("Links", "Browser_Links"),
        ];
        for (old_k, new_k) in map {
            if let Some(val) = browser.get(old_k).and_then(json_scalar_to_string) {
                out.insert(new_k.to_string(), val);
            }
        }
    }

    if let Some(server) = obj.get("Server").and_then(Value::as_object) {
        for (k, v) in server {
            if let Some(val) = json_scalar_to_string(v) {
                let target = match k.as_str() {
                    "VAC_Secure" => "Enable_VAC",
                    "BattlEye_Secure" => "Enable_BattlEye",
                    other => other,
                };
                out.insert(target.to_string(), val);
            }
        }
    }

    // Extract gameplay overrides from Normal (or Easy/Hard fallback)
    let diff_obj = obj
        .get("Normal")
        .or_else(|| obj.get("Easy"))
        .or_else(|| obj.get("Hard"))
        .and_then(Value::as_object);

    if let Some(diff) = diff_obj {
        let sub_prefixes = [
            ("Items", "Item_"),
            ("Vehicles", "Vehicle_"),
            ("Zombies", "Zombie_"),
            ("Barricades", "Barricade_"),
            ("Players", "Player_"),
            ("Animals", "Animal_"),
        ];
        for (sub_name, prefix) in sub_prefixes {
            if let Some(sub) = diff.get(sub_name).and_then(Value::as_object) {
                for (k, v) in sub {
                    if let Some(val) = json_scalar_to_string(v) {
                        let mapped = if sub_name == "Players" && k.starts_with("Lose_") {
                            format!("{k}_PvP")
                        } else if sub_name == "Barricades" && k == "Armor_Multiplier" {
                            "Barricade_Armor_Lowtier_Multiplier".to_string()
                        } else {
                            format!("{prefix}{k}")
                        };
                        out.insert(mapped, val);
                    }
                }
            }
        }

        if let Some(gameplay) = diff.get("Gameplay").and_then(Value::as_object) {
            for (k, v) in gameplay {
                if let Some(val) = json_scalar_to_string(v) {
                    let mapped = match k.as_str() {
                        "Crosshair" => "Allow_Crosshair".to_string(),
                        "Hitmarkers" => "Allow_Hitmarkers".to_string(),
                        "Group_Player_List" => "Allow_Static_Groups".to_string(),
                        other => other.to_string(),
                    };
                    out.insert(mapped, val);
                }
            }
        }

        if let Some(events) = diff.get("Events").and_then(Value::as_object) {
            for (k, v) in events {
                if let Some(val) = json_scalar_to_string(v) {
                    out.insert(k.clone(), val);
                }
            }
        }
    }

    out
}

pub fn parse_legacy_config_json(raw: &str) -> Result<ConfigDocument, String> {
    let val: Value =
        serde_json::from_str(raw).map_err(|e| format!("Invalid legacy Config.json: {e}"))?;
    let pairs = extract_legacy_json_pairs(&val);
    let present_keys = pairs.keys().cloned().collect();
    Ok(ConfigDocument {
        raw: raw.to_string(),
        values: pairs,
        present_keys,
        sections: Vec::new(),
        format: "legacy_json".to_string(),
    })
}

pub fn migrate_legacy_json_to_config_txt(raw: &str) -> Result<String, String> {
    let val: Value =
        serde_json::from_str(raw).map_err(|e| format!("Invalid legacy Config.json: {e}"))?;
    let pairs = extract_legacy_json_pairs(&val);

    let mut lines = vec![
        "// Migrated from legacy Config.json by U3DS Manager".to_string(),
        "// Keys with a trailing space inherit the active difficulty default.".to_string(),
        String::new(),
    ];

    let mut seen = HashSet::new();
    let mut current_cat: Option<&str> = None;

    for spec in MASTER_CONFIG_SCHEMA {
        if current_cat != Some(spec.category) {
            if current_cat.is_some() {
                lines.push(String::new());
            }
            lines.push(format!("> === {} ===", spec.category));
            current_cat = Some(spec.category);
        }
        lines.push(format!("> {}", spec.description));
        seen.insert(spec.key.to_ascii_lowercase());
        if let Some(v) = pairs.get(spec.key) {
            lines.push(format!("{} {}", spec.key, v));
        } else {
            lines.push(format!("{} ", spec.key));
        }
    }

    // Preserve any extra keys extracted from legacy JSON that aren't in the schema
    let mut extras: Vec<(&String, &String)> = pairs
        .iter()
        .filter(|(k, _)| !seen.contains(&k.to_ascii_lowercase()))
        .collect();
    extras.sort_by_key(|(k, _)| k.to_ascii_lowercase());
    if !extras.is_empty() {
        lines.push(String::new());
        lines.push("// Additional legacy Config.json properties".to_string());
        for (k, v) in extras {
            lines.push(format!("{k} {v}"));
        }
    }

    let mut out = lines.join("\n");
    out.push('\n');
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flat_config_preserves_comments_urls_and_blank_inherit_semantics() {
        let sample = "\
> Official description comment
// Custom user comment
# Hash comment
Use_FakeIP false
Browser_Icon https://example.com/icon.png
Zombie_Spawn_Chance 
Allow_Crosshair true
Custom_Plugin_Setting hello world
";
        let doc = parse_config_txt(sample);
        assert_eq!(doc.format, "flat");
        assert_eq!(doc.values.get("Use_FakeIP").map(String::as_str), Some("false"));
        assert_eq!(
            doc.values.get("Browser_Icon").map(String::as_str),
            Some("https://example.com/icon.png")
        );
        assert_eq!(
            doc.values.get("Zombie_Spawn_Chance").map(String::as_str),
            Some("")
        );
        assert!(doc
            .present_keys
            .iter()
            .any(|k| k == "Zombie_Spawn_Chance"));

        // Update Use_FakeIP to true, revert Allow_Crosshair to blank inherit default
        let updated = apply_config_updates(
            sample,
            &[
                ConfigFieldUpdate {
                    section_path: vec![],
                    key: "Use_FakeIP".to_string(),
                    value: "true".to_string(),
                },
                ConfigFieldUpdate {
                    section_path: vec![],
                    key: "Allow_Crosshair".to_string(),
                    value: "".to_string(),
                },
            ],
        );

        assert!(updated.contains("> Official description comment"));
        assert!(updated.contains("// Custom user comment"));
        assert!(updated.contains("# Hash comment"));
        assert!(updated.contains("Custom_Plugin_Setting hello world"));
        assert!(updated.contains("Use_FakeIP true"));
        assert!(updated.contains("Allow_Crosshair \n"));
    }

    #[test]
    fn populate_missing_keys_adds_defaults_without_touching_existing_values_or_comments() {
        let partial = "\
# My personal server tweaks
// Do not overwrite my spawn chance!
Zombie_Spawn_Chance 0.75
Use_FakeIP true
";
        let populated = populate_missing_keys(partial);

        // Existing custom lines & comments preserved identically
        assert!(populated.contains("# My personal server tweaks"));
        assert!(populated.contains("// Do not overwrite my spawn chance!"));
        assert!(populated.contains("Zombie_Spawn_Chance 0.75"));
        assert!(populated.contains("Use_FakeIP true"));

        // Missing keys added with blank default (`Key `) and `> ` description
        assert!(populated.contains("Allow_Crosshair \n"));
        assert!(populated.contains("Lose_Items_PvP \n"));
        assert!(populated.contains("Lose_Items_PvE \n"));
        assert!(populated.contains("Animal_Spawn_Chance \n"));
        assert!(populated.contains("> "));

        // Running populate_missing_keys again is a no-op
        assert_eq!(populate_missing_keys(&populated), populated);

        let parsed = parse_config_txt(&populated);
        assert!(missing_schema_keys(&parsed).is_empty());
        assert_eq!(
            parsed.values.get("Zombie_Spawn_Chance").map(String::as_str),
            Some("0.75")
        );
    }

    #[test]
    fn legacy_config_json_parses_and_migrates_gracefully() {
        let legacy = r#"{
  "Browser": {
    "Icon": "https://cdn.example.com/server.png",
    "Desc_Hint": "Legacy server"
  },
  "Server": {
    "Use_FakeIP": true,
    "VAC_Secure": true,
    "BattlEye_Secure": false,
    "Custom_Legacy_Field": 123
  },
  "Normal": {
    "Zombies": {
      "Spawn_Chance": 0.42
    },
    "Items": {
      "Has_Durability": false
    }
  }
}"#;

        let parsed = parse_legacy_config_json(legacy).expect("parse legacy json");
        assert_eq!(parsed.format, "legacy_json");
        assert_eq!(parsed.values.get("Use_FakeIP").map(String::as_str), Some("true"));
        assert_eq!(
            parsed.values.get("Browser_Icon").map(String::as_str),
            Some("https://cdn.example.com/server.png")
        );
        assert_eq!(
            parsed.values.get("Zombie_Spawn_Chance").map(String::as_str),
            Some("0.42")
        );
        assert_eq!(
            parsed.values.get("Item_Has_Durability").map(String::as_str),
            Some("false")
        );

        let migrated = migrate_legacy_json_to_config_txt(legacy).expect("migrate legacy json");
        let reparsed = parse_config_txt(&migrated);
        assert_eq!(reparsed.format, "flat");
        assert_eq!(
            reparsed.values.get("Use_FakeIP").map(String::as_str),
            Some("true")
        );
        assert_eq!(
            reparsed.values.get("Enable_BattlEye").map(String::as_str),
            Some("false")
        );
        assert_eq!(
            reparsed
                .values
                .get("Custom_Legacy_Field")
                .map(String::as_str),
            Some("123")
        );
        assert!(missing_schema_keys(&reparsed).is_empty());

        // Partial/empty JSON object should not crash
        let minimal = parse_legacy_config_json("{}").expect("empty json object");
        assert!(minimal.values.is_empty());
    }

    #[test]
    fn lossless_roundtrip_still_supports_legacy_nested_config_txt() {
        let sample = "\
// Top-level comment
Server
{
    Use_FakeIP false
    Custom_Unknown_Flag 42
}
";
        let doc = parse_config_txt(sample);
        assert_eq!(doc.format, "legacy_nested");
        assert_eq!(
            doc.values.get("Server.Use_FakeIP").map(String::as_str),
            Some("false")
        );
        assert_eq!(
            doc.values.get("Use_FakeIP").map(String::as_str),
            Some("false")
        );

        let updated = apply_config_updates(
            sample,
            &[ConfigFieldUpdate {
                section_path: vec![],
                key: "Use_FakeIP".to_string(),
                value: "true".to_string(),
            }],
        );
        assert!(updated.contains("    Use_FakeIP true"));
        assert!(updated.contains("Custom_Unknown_Flag 42"));
    }
}
