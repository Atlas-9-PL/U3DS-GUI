use crate::models::{CommandsDocument, CommandsForm};

fn detect_line_ending(raw: &str) -> &'static str {
    if raw.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}

fn split_directive(trimmed: &str) -> (&str, &str) {
    match trimmed.find(char::is_whitespace) {
        Some(idx) => (&trimmed[..idx], trimmed[idx..].trim_start()),
        None => (trimmed, ""),
    }
}

fn is_comment_or_blank(trimmed: &str) -> bool {
    trimmed.is_empty() || trimmed.starts_with("//") || trimmed.starts_with('#')
}

pub fn default_commands_dat(server_name: &str) -> String {
    format!(
        "// Unturned Dedicated Server startup commands\n\
         Name {server_name}\n\
         Map PEI\n\
         Maxplayers 24\n\
         Mode Normal\n\
         Perspective Both\n\
         Port 27015\n\
         Welcome Welcome to {server_name}!\n"
    )
}

pub fn parse_commands_dat(raw: &str) -> CommandsDocument {
    let mut form = CommandsForm {
        name: String::new(),
        password: String::new(),
        maxplayers: None,
        queue_size: None,
        welcome: String::new(),
        owner: String::new(),
        map: String::new(),
        mode: String::new(),
        perspective: String::new(),
        cycle: None,
        decay: None,
        loadout: String::new(),
        port: None,
        bind: String::new(),
        gslt: String::new(),
        chatrate: None,
        timeout: None,
        votify: String::new(),
        pve: false,
        cheats: false,
        whitelisted: false,
        gold: false,
        hide_admins: false,
        filter: false,
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        if is_comment_or_blank(trimmed) {
            continue;
        }
        let (key, value) = split_directive(trimmed);
        match key.to_ascii_lowercase().as_str() {
            "name" => form.name = value.to_string(),
            "password" => form.password = value.to_string(),
            "maxplayers" => {
                if let Ok(n) = value.trim().parse::<u32>() {
                    form.maxplayers = Some(n);
                }
            }
            "queue_size" => {
                if let Ok(n) = value.trim().parse::<u32>() {
                    form.queue_size = Some(n);
                }
            }
            "welcome" => form.welcome = value.to_string(),
            "owner" => form.owner = value.to_string(),
            "map" => form.map = value.to_string(),
            "mode" => {
                if !value.is_empty() {
                    form.mode = normalize_mode(value);
                }
            }
            "perspective" => {
                if !value.is_empty() {
                    form.perspective = normalize_perspective(value);
                }
            }
            "cycle" => {
                if let Ok(n) = value.trim().parse::<u32>() {
                    form.cycle = Some(n);
                }
            }
            "decay" => {
                if let Ok(n) = value.trim().parse::<u32>() {
                    form.decay = Some(n);
                }
            }
            "loadout" => form.loadout = value.to_string(),
            "port" => {
                if let Ok(p) = value.trim().parse::<u16>() {
                    form.port = Some(p);
                }
            }
            "bind" => form.bind = value.to_string(),
            "gslt" => form.gslt = value.to_string(),
            "chatrate" => {
                if let Ok(n) = value.trim().parse::<u32>() {
                    form.chatrate = Some(n);
                }
            }
            "timeout" => {
                if let Ok(n) = value.trim().parse::<u32>() {
                    form.timeout = Some(n);
                }
            }
            "votify" => form.votify = value.to_string(),
            "pve" => form.pve = is_flag_enabled(value),
            "cheats" => form.cheats = is_flag_enabled(value),
            "whitelisted" => form.whitelisted = is_flag_enabled(value),
            "gold" => form.gold = is_flag_enabled(value),
            "hide_admins" => form.hide_admins = is_flag_enabled(value),
            "filter" => form.filter = is_flag_enabled(value),
            _ => {}
        }
    }

    CommandsDocument {
        form,
        raw: raw.to_string(),
    }
}

fn is_flag_enabled(value: &str) -> bool {
    !value.eq_ignore_ascii_case("false") && !value.eq_ignore_ascii_case("0")
}

fn normalize_mode(val: &str) -> String {
    match val.trim().to_ascii_lowercase().as_str() {
        "easy" => "Easy".to_string(),
        "hard" => "Hard".to_string(),
        "normal" => "Normal".to_string(),
        other => {
            if other.is_empty() {
                String::new()
            } else {
                val.trim().to_string()
            }
        }
    }
}

fn normalize_perspective(val: &str) -> String {
    match val.trim().to_ascii_lowercase().as_str() {
        "first" => "First".to_string(),
        "third" => "Third".to_string(),
        "both" => "Both".to_string(),
        "vehicle" => "Vehicle".to_string(),
        _ => val.trim().to_string(),
    }
}

pub fn apply_commands_form(existing_raw: &str, form: &CommandsForm) -> String {
    let eol = detect_line_ending(existing_raw);
    let had_trailing_newline = existing_raw.ends_with('\n');

    #[derive(Clone, Copy, PartialEq, Eq)]
    enum KnownKey {
        Name,
        Password,
        Maxplayers,
        QueueSize,
        Welcome,
        Owner,
        Map,
        Mode,
        Perspective,
        Cycle,
        Decay,
        Loadout,
        Port,
        Bind,
        Gslt,
        Chatrate,
        Timeout,
        Votify,
        Pve,
        Cheats,
        Whitelisted,
        Gold,
        HideAdmins,
        Filter,
    }

    impl KnownKey {
        fn from_str(s: &str) -> Option<Self> {
            match s.to_ascii_lowercase().as_str() {
                "name" => Some(Self::Name),
                "password" => Some(Self::Password),
                "maxplayers" => Some(Self::Maxplayers),
                "queue_size" => Some(Self::QueueSize),
                "welcome" => Some(Self::Welcome),
                "owner" => Some(Self::Owner),
                "map" => Some(Self::Map),
                "mode" => Some(Self::Mode),
                "perspective" => Some(Self::Perspective),
                "cycle" => Some(Self::Cycle),
                "decay" => Some(Self::Decay),
                "loadout" => Some(Self::Loadout),
                "port" => Some(Self::Port),
                "bind" => Some(Self::Bind),
                "gslt" => Some(Self::Gslt),
                "chatrate" => Some(Self::Chatrate),
                "timeout" => Some(Self::Timeout),
                "votify" => Some(Self::Votify),
                "pve" => Some(Self::Pve),
                "cheats" => Some(Self::Cheats),
                "whitelisted" => Some(Self::Whitelisted),
                "gold" => Some(Self::Gold),
                "hide_admins" => Some(Self::HideAdmins),
                "filter" => Some(Self::Filter),
                _ => None,
            }
        }

        fn canonical(self) -> &'static str {
            match self {
                Self::Name => "Name",
                Self::Password => "Password",
                Self::Maxplayers => "Maxplayers",
                Self::QueueSize => "Queue_Size",
                Self::Welcome => "Welcome",
                Self::Owner => "Owner",
                Self::Map => "Map",
                Self::Mode => "Mode",
                Self::Perspective => "Perspective",
                Self::Cycle => "Cycle",
                Self::Decay => "Decay",
                Self::Loadout => "Loadout",
                Self::Port => "Port",
                Self::Bind => "Bind",
                Self::Gslt => "GSLT",
                Self::Chatrate => "Chatrate",
                Self::Timeout => "Timeout",
                Self::Votify => "Votify",
                Self::Pve => "PvE",
                Self::Cheats => "Cheats",
                Self::Whitelisted => "Whitelisted",
                Self::Gold => "Gold",
                Self::HideAdmins => "Hide_Admins",
                Self::Filter => "Filter",
            }
        }

        fn idx(self) -> usize {
            match self {
                Self::Name => 0,
                Self::Password => 1,
                Self::Maxplayers => 2,
                Self::QueueSize => 3,
                Self::Welcome => 4,
                Self::Owner => 5,
                Self::Map => 6,
                Self::Mode => 7,
                Self::Perspective => 8,
                Self::Cycle => 9,
                Self::Decay => 10,
                Self::Loadout => 11,
                Self::Port => 12,
                Self::Bind => 13,
                Self::Gslt => 14,
                Self::Chatrate => 15,
                Self::Timeout => 16,
                Self::Votify => 17,
                Self::Pve => 18,
                Self::Cheats => 19,
                Self::Whitelisted => 20,
                Self::Gold => 21,
                Self::HideAdmins => 22,
                Self::Filter => 23,
            }
        }

        fn desired_value(self, form: &CommandsForm) -> Option<String> {
            match self {
                Self::Name => non_empty(&form.name),
                Self::Password => non_empty(&form.password),
                Self::Maxplayers => form.maxplayers.map(|v| v.to_string()),
                Self::QueueSize => form.queue_size.map(|v| v.to_string()),
                Self::Welcome => non_empty(&form.welcome),
                Self::Owner => non_empty(&form.owner),
                Self::Map => non_empty(&form.map),
                Self::Mode => non_empty(&form.mode),
                Self::Perspective => non_empty(&form.perspective),
                Self::Cycle => form.cycle.map(|v| v.to_string()),
                Self::Decay => form.decay.map(|v| v.to_string()),
                Self::Loadout => non_empty(&form.loadout),
                Self::Port => form.port.map(|v| v.to_string()),
                Self::Bind => non_empty(&form.bind),
                Self::Gslt => non_empty(&form.gslt),
                Self::Chatrate => form.chatrate.map(|v| v.to_string()),
                Self::Timeout => form.timeout.map(|v| v.to_string()),
                Self::Votify => non_empty(&form.votify),
                Self::Pve => form.pve.then(String::new),
                Self::Cheats => form.cheats.then(String::new),
                Self::Whitelisted => form.whitelisted.then(String::new),
                Self::Gold => form.gold.then(String::new),
                Self::HideAdmins => form.hide_admins.then(String::new),
                Self::Filter => form.filter.then(String::new),
            }
        }
    }

    let ordered_keys = [
        KnownKey::Name,
        KnownKey::Map,
        KnownKey::Maxplayers,
        KnownKey::QueueSize,
        KnownKey::Password,
        KnownKey::Mode,
        KnownKey::Perspective,
        KnownKey::Cycle,
        KnownKey::Decay,
        KnownKey::Loadout,
        KnownKey::Port,
        KnownKey::Bind,
        KnownKey::Gslt,
        KnownKey::Owner,
        KnownKey::Chatrate,
        KnownKey::Timeout,
        KnownKey::Votify,
        KnownKey::Welcome,
        KnownKey::Pve,
        KnownKey::Cheats,
        KnownKey::Whitelisted,
        KnownKey::Gold,
        KnownKey::HideAdmins,
        KnownKey::Filter,
    ];

    let mut seen = [false; 24];
    let mut out_lines: Vec<String> = Vec::new();

    for raw_line in existing_raw.lines() {
        let trimmed = raw_line.trim();
        if is_comment_or_blank(trimmed) {
            out_lines.push(raw_line.to_string());
            continue;
        }

        let leading_ws_len = raw_line.len() - raw_line.trim_start().len();
        let leading_ws = &raw_line[..leading_ws_len];
        let (key_token, _) = split_directive(trimmed);

        if let Some(known) = KnownKey::from_str(key_token) {
            let idx = known.idx();
            if seen[idx] {
                continue;
            }
            seen[idx] = true;
            if let Some(val) = known.desired_value(form) {
                if val.is_empty() {
                    out_lines.push(format!("{leading_ws}{key_token}"));
                } else {
                    out_lines.push(format!("{leading_ws}{key_token} {val}"));
                }
            }
        } else {
            out_lines.push(raw_line.to_string());
        }
    }

    for key in ordered_keys {
        let idx = key.idx();
        if !seen[idx] {
            if let Some(val) = key.desired_value(form) {
                if val.is_empty() {
                    out_lines.push(key.canonical().to_string());
                } else {
                    out_lines.push(format!("{} {}", key.canonical(), val));
                }
            }
        }
    }

    let mut result = out_lines.join(eol);
    if (had_trailing_newline || !existing_raw.is_empty()) && !result.is_empty() {
        result.push_str(eol);
    }
    result
}

pub fn set_command_value(existing_raw: &str, key: &str, value: Option<&str>) -> String {
    let eol = detect_line_ending(existing_raw);
    let had_trailing_newline = existing_raw.ends_with('\n') || existing_raw.is_empty();
    let trimmed_val = value.map(str::trim).filter(|s| !s.is_empty());

    let mut out_lines = Vec::new();
    let mut found = false;

    for raw_line in existing_raw.lines() {
        let trimmed = raw_line.trim();
        if is_comment_or_blank(trimmed) {
            out_lines.push(raw_line.to_string());
            continue;
        }

        let leading_ws_len = raw_line.len() - raw_line.trim_start().len();
        let leading_ws = &raw_line[..leading_ws_len];
        let (key_token, _) = split_directive(trimmed);

        if key_token.eq_ignore_ascii_case(key) {
            if !found {
                found = true;
                if let Some(v) = trimmed_val {
                    out_lines.push(format!("{leading_ws}{key_token} {v}"));
                }
            }
        } else {
            out_lines.push(raw_line.to_string());
        }
    }

    if !found {
        if let Some(v) = trimmed_val {
            out_lines.push(format!("{key} {v}"));
        }
    }

    let mut result = out_lines.join(eol);
    if had_trailing_newline && !result.is_empty() {
        result.push_str(eol);
    }
    result
}

fn non_empty(s: &str) -> Option<String> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_preserves_comments_blank_lines_and_unknown_directives() {
        let sample = "\
// Header comment
# Custom hash comment

Name Alpha Survival
Map Washington
MaxPlayers 16
Queue_Size 8
Bind 0.0.0.0
Cycle 420
Decay 604800
Loadout 255/15/16
Chatrate 2
Timeout 350
Votify Y 60 30 30 0.6 3
CustomDirective foo bar baz

PvE
Cheats
Whitelisted
Gold
Hide_Admins
Filter
";
        let doc = parse_commands_dat(sample);
        assert_eq!(doc.form.name, "Alpha Survival");
        assert_eq!(doc.form.map, "Washington");
        assert_eq!(doc.form.maxplayers, Some(16));
        assert_eq!(doc.form.queue_size, Some(8));
        assert_eq!(doc.form.bind, "0.0.0.0");
        assert_eq!(doc.form.cycle, Some(420));
        assert_eq!(doc.form.decay, Some(604800));
        assert_eq!(doc.form.loadout, "255/15/16");
        assert_eq!(doc.form.chatrate, Some(2));
        assert_eq!(doc.form.timeout, Some(350));
        assert_eq!(doc.form.votify, "Y 60 30 30 0.6 3");
        assert!(doc.form.pve);
        assert!(doc.form.cheats);
        assert!(doc.form.whitelisted);
        assert!(doc.form.gold);
        assert!(doc.form.hide_admins);
        assert!(doc.form.filter);

        let updated = apply_commands_form(sample, &doc.form);
        assert_eq!(updated, sample);
    }

    #[test]
    fn toggling_standalone_flags_writes_bare_keywords_and_removes_cleanly() {
        let initial = "Name My Server\nMap PEI\nMaxplayers 24\n";
        let mut doc = parse_commands_dat(initial);
        assert!(!doc.form.pve);
        assert!(!doc.form.cheats);
        assert!(!doc.form.whitelisted);

        // Toggle PvE and Cheats ON
        doc.form.pve = true;
        doc.form.cheats = true;
        doc.form.whitelisted = true;
        doc.form.hide_admins = true;
        let with_flags = apply_commands_form(initial, &doc.form);
        assert_eq!(
            with_flags,
            "Name My Server\nMap PEI\nMaxplayers 24\nPvE\nCheats\nWhitelisted\nHide_Admins\n"
        );

        // Toggle PvE and Cheats OFF cleanly without leaving blank lines
        let mut doc2 = parse_commands_dat(&with_flags);
        doc2.form.pve = false;
        doc2.form.cheats = false;
        let removed_some = apply_commands_form(&with_flags, &doc2.form);
        assert_eq!(
            removed_some,
            "Name My Server\nMap PEI\nMaxplayers 24\nWhitelisted\nHide_Admins\n"
        );
        assert!(!removed_some.contains("\n\n"));
    }

    #[test]
    fn form_updates_modify_known_keys_and_keep_unknowns() {
        let sample = "\
// Keep me
Name Old Server
Map PEI
Maxplayers 10
Loadout 255/99/100
Cheats
";
        let mut doc = parse_commands_dat(sample);
        doc.form.name = "New Relay Server".to_string();
        doc.form.map = "Escalation".to_string();
        doc.form.maxplayers = Some(32);
        doc.form.gslt = "ABC123GSLT".to_string();
        doc.form.owner = "76561198000000001".to_string();
        doc.form.welcome = "Have fun!".to_string();
        doc.form.pve = true;
        doc.form.cheats = false;
        doc.form.gold = true;
        doc.form.filter = true;

        let serialized = apply_commands_form(sample, &doc.form);
        assert!(serialized.contains("// Keep me"));
        assert!(serialized.contains("Loadout 255/99/100"));
        assert!(serialized.contains("Name New Relay Server"));
        assert!(serialized.contains("Map Escalation"));
        assert!(serialized.contains("Maxplayers 32"));
        assert!(serialized.contains("GSLT ABC123GSLT"));
        assert!(serialized.contains("Owner 76561198000000001"));
        assert!(serialized.contains("Welcome Have fun!"));
        assert!(serialized.contains("PvE"));
        assert!(serialized.contains("Gold"));
        assert!(serialized.contains("Filter"));
        assert!(!serialized.contains("Cheats"));
    }

    #[test]
    fn set_command_value_updates_and_removes_gslt_cleanly() {
        let sample = "Name Test\nMap PEI\n";
        let with_gslt = set_command_value(sample, "GSLT", Some("TOKEN_XYZ"));
        assert_eq!(with_gslt, "Name Test\nMap PEI\nGSLT TOKEN_XYZ\n");

        let updated_gslt = set_command_value(&with_gslt, "GSLT", Some("TOKEN_999"));
        assert_eq!(updated_gslt, "Name Test\nMap PEI\nGSLT TOKEN_999\n");

        let removed_gslt = set_command_value(&updated_gslt, "GSLT", None);
        assert_eq!(removed_gslt, "Name Test\nMap PEI\n");
    }
}
