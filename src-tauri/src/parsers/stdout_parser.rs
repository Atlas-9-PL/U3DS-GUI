use regex::Regex;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlayerLogEvent {
    Connected { steam_id: String, name: String },
    Disconnected { steam_id: Option<String>, name: Option<String> },
    RosterEntry { steam_id: String, name: String },
    RosterEmpty,
}

fn ansi_escape_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?:\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[@-Z\\\-_=<>])")
            .expect("valid ansi escape regex")
    })
}

/// Strip ANSI/VT100 escape sequences (OSC, CSI, 2-byte ESC) and control characters from ConPTY output.
pub fn strip_ansi_sequences(input: &str) -> String {
    let without_ansi = ansi_escape_re().replace_all(input, "");
    let cleaned: String = without_ansi
        .chars()
        .filter(|&c| c == '\t' || (c >= ' ' && c != '\x7f'))
        .collect();
    cleaned.trim_end().to_string()
}

fn server_code_labeled_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:server\s*code|lobby\s*code|steam\s*server\s*code)\s*[:=]\s*([A-Za-z0-9_-]{6,32})")
            .expect("valid server code regex")
    })
}

fn steam_id_labeled_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        // Dedicated server Steam Server Codes are anonymous game-server IDs (90...), never user IDs (7656...).
        Regex::new(r"(?i)(?:steam\s*id|server\s*steam\s*id)\s*[:=]\s*(90\d{15})\b")
            .expect("valid steam id regex")
    })
}

fn fake_ip_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)fake\s*ip\s*[:=]\s*(\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?)")
            .expect("valid fake ip regex")
    })
}

// Disconnecting: PlayerID: 76561198106504952 Name: ATLAS-9 Character: Ooga
fn disconnecting_playerid_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)Disconnecting:\s*PlayerID:\s*(7656\d{13})\s+Name:\s*(.+?)(?:\s+Character:|$)")
            .expect("valid disconnecting playerid regex")
    })
}

// Removing player steamid:76561198106504952 after graceful disconnect message
fn removing_player_steamid_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)Removing\s+player\s+steamid:(7656\d{13})\b")
            .expect("valid removing player steamid regex")
    })
}

// `players` command output in real U3DS:
// PlayerID: 76561198160102283 Name: john Character: john Ping: 42
fn roster_entry_playerid_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:^|\])\s*PlayerID:\s*(7656\d{13})\s+Name:\s*(.+?)\s+Character:.*?\s+Ping:")
            .expect("valid real u3ds roster entry regex")
    })
}

// Connecting: PlayerID: 76561198000000000 Name: PlayerName Character: 0
fn connecting_playerid_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)Connecting:\s*PlayerID:\s*(7656\d{13})\s+Name:\s*(.+?)(?:\s+Character:|$)")
            .expect("valid connecting playerid regex")
    })
}

// Player SurvivorAlex (76561198011223344) connected | joined | [Info] Connected: SurvivorAlex [76561198011223344]
fn player_connected_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:player\s+(.+?)\s*[\(\[]\s*(7656\d{13})\s*[\)\]]\s*(?:connected|joined)|connected:\s*(.+?)\s*[\(\[]\s*(7656\d{13})\s*[\)\]])")
            .expect("valid player connected regex")
    })
}

// Player SurvivorAlex (76561198011223344) disconnected | Disconnected: 76561198011223344 | PlayerName disconnected from the server
fn player_disconnected_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:player\s+(.+?)\s*[\(\[]\s*(7656\d{13})\s*[\)\]]\s*(?:disconnected|left)|disconnected:\s*(?:player\s*)?(7656\d{13})|(?:>>\s*)?([^\s:]+)\s+disconnected\s+from\s+the\s+server)")
            .expect("valid player disconnected regex")
    })
}

// `players` command output:
// 0. PlayerName (SteamID64: 76561198000000000, IP: 123.45.67.89)
// - PlayerName (76561198000000000)
fn roster_entry_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)^\s*(?:\d+\.|-)\s+(.+?)\s*\((?:SteamID64:\s*)?(7656\d{13})(?:,|\))")
            .expect("valid roster entry regex")
    })
}

fn roster_empty_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)(?:^\s*0\s+players\s+are\s+online|\[Players\]\s*0/\d+\s+online|Failed\s+to\s+find\s+any\s+players\.?)")
            .expect("valid roster empty regex")
    })
}

pub fn extract_server_code(line: &str) -> Option<String> {
    if let Some(caps) = server_code_labeled_re().captures(line) {
        return Some(caps[1].to_string());
    }
    if let Some(caps) = steam_id_labeled_re().captures(line) {
        return Some(caps[1].to_string());
    }
    None
}

pub fn extract_fake_ip(line: &str) -> Option<String> {
    fake_ip_re().captures(line).map(|caps| caps[1].to_string())
}

pub fn parse_player_event(line: &str) -> Option<PlayerLogEvent> {
    if let Some(caps) = disconnecting_playerid_re().captures(line) {
        return Some(PlayerLogEvent::Disconnected {
            steam_id: Some(caps[1].to_string()),
            name: Some(caps[2].trim().to_string()),
        });
    }
    if let Some(caps) = removing_player_steamid_re().captures(line) {
        return Some(PlayerLogEvent::Disconnected {
            steam_id: Some(caps[1].to_string()),
            name: None,
        });
    }
    if roster_empty_re().is_match(line) {
        return Some(PlayerLogEvent::RosterEmpty);
    }
    if let Some(caps) = roster_entry_playerid_re().captures(line) {
        return Some(PlayerLogEvent::RosterEntry {
            steam_id: caps[1].to_string(),
            name: caps[2].trim().to_string(),
        });
    }
    if let Some(caps) = roster_entry_re().captures(line) {
        return Some(PlayerLogEvent::RosterEntry {
            name: caps[1].trim().to_string(),
            steam_id: caps[2].to_string(),
        });
    }
    if let Some(caps) = connecting_playerid_re().captures(line) {
        return Some(PlayerLogEvent::Connected {
            steam_id: caps[1].to_string(),
            name: caps[2].trim().to_string(),
        });
    }
    if let Some(caps) = player_connected_re().captures(line) {
        let (name, steam_id) = if let (Some(n), Some(id)) = (caps.get(1), caps.get(2)) {
            (n.as_str().trim().to_string(), id.as_str().to_string())
        } else {
            (
                caps.get(3).map(|m| m.as_str().trim().to_string()).unwrap_or_default(),
                caps.get(4).map(|m| m.as_str().to_string()).unwrap_or_default(),
            )
        };
        if !steam_id.is_empty() {
            return Some(PlayerLogEvent::Connected { steam_id, name });
        }
    }
    if let Some(caps) = player_disconnected_re().captures(line) {
        if let (Some(n), Some(id)) = (caps.get(1), caps.get(2)) {
            return Some(PlayerLogEvent::Disconnected {
                name: Some(n.as_str().trim().to_string()),
                steam_id: Some(id.as_str().to_string()),
            });
        }
        if let Some(id) = caps.get(3) {
            return Some(PlayerLogEvent::Disconnected {
                name: None,
                steam_id: Some(id.as_str().to_string()),
            });
        }
        if let Some(n) = caps.get(4) {
            return Some(PlayerLogEvent::Disconnected {
                name: Some(n.as_str().trim().to_string()),
                steam_id: None,
            });
        }
    }
    None
}

pub fn is_server_ready_line(line: &str) -> bool {
    let lower = line.to_ascii_lowercase();
    lower.contains("loading level: 100%")
        || lower.contains("server is ready")
        || lower.contains("listening on")
        || extract_server_code(line).is_some()
}

pub fn classify_line_level(stream: &str, line: &str, has_code: bool) -> String {
    if has_code {
        return "code".to_string();
    }
    if stream == "stderr" {
        return "error".to_string();
    }
    let lower = line.to_ascii_lowercase();
    if lower.contains("error") || lower.contains("exception") || lower.contains("failed") {
        "error".to_string()
    } else if lower.contains("warn") {
        "warn".to_string()
    } else {
        "info".to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_server_codes_and_fake_ip() {
        assert_eq!(
            extract_server_code("Server Code: 90184726193847561").as_deref(),
            Some("90184726193847561")
        );
        assert_eq!(
            extract_server_code("[Relay] Server code = ABCDEF123456").as_deref(),
            Some("ABCDEF123456")
        );
        assert_eq!(
            extract_server_code("Logged on with SteamID: 90123456789012345").as_deref(),
            Some("90123456789012345")
        );
        assert_eq!(extract_server_code("SteamID: 76561197960265728"), None);
        assert_eq!(
            extract_fake_ip("Using Steam Datagram Relay FakeIP: 169.254.42.19:27015").as_deref(),
            Some("169.254.42.19:27015")
        );
        assert_eq!(extract_server_code("Loading level: 50%"), None);
        assert!(is_server_ready_line("Server is ready! Type 'help'."));
    }

    #[test]
    fn parses_player_join_leave_and_roster_events() {
        assert_eq!(
            parse_player_event("Connecting: PlayerID: 76561198011223344 Name: SurvivorAlex Character: 0"),
            Some(PlayerLogEvent::Connected {
                steam_id: "76561198011223344".to_string(),
                name: "SurvivorAlex".to_string(),
            })
        );
        assert_eq!(
            parse_player_event("Player RangerKai (76561198055667788) connected"),
            Some(PlayerLogEvent::Connected {
                steam_id: "76561198055667788".to_string(),
                name: "RangerKai".to_string(),
            })
        );
        assert_eq!(
            parse_player_event("0. SurvivorAlex (SteamID64: 76561198011223344, IP: 127.0.0.1)"),
            Some(PlayerLogEvent::RosterEntry {
                steam_id: "76561198011223344".to_string(),
                name: "SurvivorAlex".to_string(),
            })
        );
        assert_eq!(
            parse_player_event("Player SurvivorAlex (76561198011223344) disconnected"),
            Some(PlayerLogEvent::Disconnected {
                steam_id: Some("76561198011223344".to_string()),
                name: Some("SurvivorAlex".to_string()),
            })
        );
        assert_eq!(
            parse_player_event("[Info] JoinLeaveMessages >> RangerKai disconnected from the server"),
            Some(PlayerLogEvent::Disconnected {
                steam_id: None,
                name: Some("RangerKai".to_string()),
            })
        );
        assert_eq!(
            parse_player_event("0 players are online:"),
            Some(PlayerLogEvent::RosterEmpty)
        );
    }

    #[test]
    fn strips_ansi_and_parses_real_u3ds_log_lines() {
        assert_eq!(
            strip_ansi_sequences("\x1b]0;Unturned Dedicated Server\x07\x1b[32mServer Code: 90299699000778770\x1b[0m\r"),
            "Server Code: 90299699000778770"
        );
        assert_eq!(
            strip_ansi_sequences("\x1b[2K\x1b[1G   "),
            ""
        );
        assert_eq!(
            extract_server_code("Server Code: 90299699000778770").as_deref(),
            Some("90299699000778770")
        );
        assert_eq!(
            parse_player_event(
                "[2026-12-15 14:25:48] Connecting: PlayerID: 76561198138588564 Name: Lemon Character: Limon"
            ),
            Some(PlayerLogEvent::Connected {
                steam_id: "76561198138588564".to_string(),
                name: "Lemon".to_string(),
            })
        );
        assert_eq!(
            parse_player_event(
                "[2026-12-15 15:42:40] Disconnecting: PlayerID: 76561198106504952 Name: ATLAS-9 Character: Ooga"
            ),
            Some(PlayerLogEvent::Disconnected {
                steam_id: Some("76561198106504952".to_string()),
                name: Some("ATLAS-9".to_string()),
            })
        );
        assert_eq!(
            parse_player_event(
                "[2026-12-15 15:42:45] Removing player steamid:76561198160102283 after graceful disconnect message"
            ),
            Some(PlayerLogEvent::Disconnected {
                steam_id: Some("76561198160102283".to_string()),
                name: None,
            })
        );
        assert_eq!(
            parse_player_event("PlayerID: 76561198160102283 Name: john Character: john Ping: 42"),
            Some(PlayerLogEvent::RosterEntry {
                steam_id: "76561198160102283".to_string(),
                name: "john".to_string(),
            })
        );
        assert_eq!(
            parse_player_event("Failed to find any players."),
            Some(PlayerLogEvent::RosterEmpty)
        );
    }
}
