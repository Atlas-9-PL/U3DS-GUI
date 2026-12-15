use crate::models::WorkshopDocument;
use regex::Regex;
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::sync::OnceLock;

fn id_url_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)[?&]id=(\d{5,15})").expect("valid workshop regex"))
}

pub fn default_workshop_json() -> String {
    "{\n  \"File_IDs\": [],\n  \"Ignore_Children_File_IDs\": [],\n  \"Query_Cache_Max_Age_Seconds\": 600,\n  \"Max_Query_Retries\": 2,\n  \"Use_Cached_Downloads\": true,\n  \"Should_Monitor_Updates\": true,\n  \"Shutdown_Update_Detected_Timer\": 600,\n  \"Shutdown_Update_Detected_Message\": \"Workshop file update detected, shutdown in: {0}\",\n  \"Shutdown_Kick_Message\": \"Shutdown for Workshop file update.\"\n}\n".to_string()
}

pub fn extract_workshop_ids(input: &str) -> Result<Vec<u64>, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Enter a Steam Workshop ID or URL.".to_string());
    }

    let mut ids = Vec::new();
    let mut seen = HashSet::new();

    for token in trimmed.split(|c: char| c.is_whitespace() || c == ',' || c == ';') {
        let tok = token.trim();
        if tok.is_empty() {
            continue;
        }

        let parsed_id = if tok.chars().all(|c| c.is_ascii_digit()) {
            tok.parse::<u64>()
                .map_err(|_| format!("Invalid Workshop ID '{tok}'."))?
        } else if let Some(caps) = id_url_regex().captures(tok) {
            caps[1]
                .parse::<u64>()
                .map_err(|_| format!("Invalid Workshop ID in URL '{tok}'."))?
        } else {
            return Err(format!(
                "Could not extract a numeric Workshop ID from '{tok}'."
            ));
        };

        if parsed_id == 0 {
            return Err("Workshop ID cannot be 0.".to_string());
        }

        if seen.insert(parsed_id) {
            ids.push(parsed_id);
        }
    }

    if ids.is_empty() {
        return Err("No valid Workshop IDs found.".to_string());
    }

    Ok(ids)
}

pub fn parse_workshop_json(raw: &str) -> Result<WorkshopDocument, String> {
    let trimmed = raw.trim();
    let map: Map<String, Value> = if trimmed.is_empty() {
        Map::new()
    } else {
        serde_json::from_str(trimmed)
            .map_err(|e| format!("Invalid WorkshopDownloadConfig.json: {e}"))?
    };

    let mut file_ids = Vec::new();
    let mut seen = HashSet::new();
    if let Some(Value::Array(arr)) = map.get("File_IDs") {
        for item in arr {
            if let Some(id) = item.as_u64() {
                if seen.insert(id) {
                    file_ids.push(id);
                }
            } else if let Some(s) = item.as_str() {
                if let Ok(id) = s.trim().parse::<u64>() {
                    if seen.insert(id) {
                        file_ids.push(id);
                    }
                }
            }
        }
    }

    let extra_keys = map
        .keys()
        .filter(|k| k.as_str() != "File_IDs")
        .cloned()
        .collect();

    Ok(WorkshopDocument {
        file_ids,
        raw: raw.to_string(),
        extra_keys,
    })
}

pub fn update_workshop_file_ids(existing_raw: &str, ids: &[u64]) -> Result<String, String> {
    let trimmed = existing_raw.trim();
    let mut map: Map<String, Value> = if trimmed.is_empty() {
        serde_json::from_str(&default_workshop_json())
            .map_err(|e| format!("Default template error: {e}"))?
    } else {
        serde_json::from_str(trimmed)
            .map_err(|e| format!("Cannot update invalid WorkshopDownloadConfig.json: {e}"))?
    };

    let mut deduped = Vec::new();
    let mut seen = HashSet::new();
    for &id in ids {
        if id > 0 && seen.insert(id) {
            deduped.push(Value::from(id));
        }
    }

    map.insert("File_IDs".to_string(), Value::Array(deduped));

    let mut out = serde_json::to_string_pretty(&Value::Object(map))
        .map_err(|e| format!("Failed to serialize WorkshopDownloadConfig.json: {e}"))?;
    out.push('\n');
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_raw_ids_urls_and_bulk_inputs() {
        let single = extract_workshop_ids("2136497468").unwrap();
        assert_eq!(single, vec![2136497468]);

        let url = extract_workshop_ids(
            "https://steamcommunity.com/sharedfiles/filedetails/?id=2136497468&searchtext=elver",
        )
        .unwrap();
        assert_eq!(url, vec![2136497468]);

        let bulk = extract_workshop_ids(
            "123456789, https://steamcommunity.com/sharedfiles/filedetails/?id=987654321\n123456789",
        )
        .unwrap();
        assert_eq!(bulk, vec![123456789, 987654321]);

        assert!(extract_workshop_ids("https://steamcommunity.com/app/304930").is_err());
    }

    #[test]
    fn preserves_unknown_json_fields_and_deduplicates_file_ids() {
        let existing = r#"{
  "File_IDs": [111111, 222222],
  "Ignore_Children_File_IDs": [999999],
  "Query_Cache_Max_Age_Seconds": 900,
  "Custom_User_Note": "Do not erase me"
}"#;

        let updated = update_workshop_file_ids(existing, &[111111, 333333, 111111, 222222]).unwrap();
        let parsed_doc = parse_workshop_json(&updated).unwrap();

        assert_eq!(parsed_doc.file_ids, vec![111111, 333333, 222222]);
        assert!(parsed_doc
            .extra_keys
            .contains(&"Custom_User_Note".to_string()));
        assert!(parsed_doc
            .extra_keys
            .contains(&"Ignore_Children_File_IDs".to_string()));

        let value: Value = serde_json::from_str(&updated).unwrap();
        assert_eq!(value["Query_Cache_Max_Age_Seconds"], 900);
        assert_eq!(value["Custom_User_Note"], "Do not erase me");
        assert_eq!(value["Ignore_Children_File_IDs"][0], 999999);
    }
}
