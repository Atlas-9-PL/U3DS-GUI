use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum HostingMode {
    #[default]
    LanServer,
    InternetServer,
}

impl HostingMode {
    pub fn launch_prefix(self) -> &'static str {
        match self {
            HostingMode::LanServer => "+LanServer",
            HostingMode::InternetServer => "+InternetServer",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum ServerStatus {
    #[default]
    Offline,
    Starting,
    Online,
    Stopping,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub u3ds_root: String,
    pub steamcmd_path: Option<String>,
    pub mock_mode: bool,
    pub mock_script_path: Option<String>,
    #[serde(default)]
    pub instance_modes: HashMap<String, HostingMode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInstanceInfo {
    pub name: String,
    pub path: String,
    pub status: ServerStatus,
    pub hosting_mode: HostingMode,
    pub server_code: Option<String>,
    pub fake_ip: Option<String>,
    pub display_name: Option<String>,
    pub map: Option<String>,
    pub maxplayers: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommandsForm {
    // Identity & Access
    pub name: String,
    pub password: String,
    pub maxplayers: Option<u32>,
    #[serde(default)]
    pub queue_size: Option<u32>,
    pub welcome: String,
    pub owner: String,
    pub map: String,

    // Rules & World
    pub mode: String,
    pub perspective: String,
    #[serde(default)]
    pub cycle: Option<u32>,
    #[serde(default)]
    pub decay: Option<u32>,
    #[serde(default)]
    pub loadout: String,

    // Networking & Moderation
    pub port: Option<u16>,
    #[serde(default)]
    pub bind: String,
    pub gslt: String,
    #[serde(default)]
    pub chatrate: Option<u32>,
    #[serde(default)]
    pub timeout: Option<u32>,
    #[serde(default)]
    pub votify: String,

    // Standalone Boolean Flags (Present = Enabled, Omitted = Disabled)
    pub pve: bool,
    pub cheats: bool,
    #[serde(default)]
    pub whitelisted: bool,
    #[serde(default)]
    pub gold: bool,
    #[serde(default)]
    pub hide_admins: bool,
    #[serde(default)]
    pub filter: bool,
}

impl Default for CommandsForm {
    fn default() -> Self {
        Self {
            name: "Unturned Server".to_string(),
            password: String::new(),
            maxplayers: Some(24),
            queue_size: None,
            welcome: "Welcome to the server!".to_string(),
            owner: String::new(),
            map: "PEI".to_string(),
            mode: "Normal".to_string(),
            perspective: "Both".to_string(),
            cycle: None,
            decay: None,
            loadout: String::new(),
            port: Some(27015),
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
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandsDocument {
    pub form: CommandsForm,
    pub raw: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigFieldUpdate {
    #[serde(default)]
    pub section_path: Vec<String>,
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigDocument {
    pub raw: String,
    pub values: HashMap<String, String>,
    pub present_keys: Vec<String>,
    pub sections: Vec<String>,
    pub format: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuxDatFile {
    pub name: String,
    pub entries: Vec<String>,
    pub raw: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuxDatFiles {
    pub admins: AuxDatFile,
    pub whitelist: AuxDatFile,
    pub blacklist: AuxDatFile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigAuditReport {
    pub config_format: String,
    pub has_legacy_config_json: bool,
    pub total_config_schema_keys: usize,
    pub present_config_schema_keys: usize,
    pub missing_config_keys: Vec<String>,
    pub missing_recommended_commands: Vec<String>,
    pub active_flags: Vec<String>,
    pub inactive_flags: Vec<String>,
    pub workshop_valid: bool,
    pub workshop_error: Option<String>,
    pub aux_files_created: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkshopDocument {
    pub file_ids: Vec<u64>,
    pub raw: String,
    pub extra_keys: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsoleLineEvent {
    pub instance: String,
    pub timestamp: String,
    pub stream: String,
    pub level: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusChangedEvent {
    pub instance: String,
    pub status: ServerStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerCodeEvent {
    pub instance: String,
    pub server_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FakeIpEvent {
    pub instance: String,
    pub fake_ip: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectedPlayer {
    pub steam_id: String,
    pub name: String,
    pub connected_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayersChangedEvent {
    pub instance: String,
    pub players: Vec<ConnectedPlayer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamCmdStatus {
    pub installed: bool,
    pub path: Option<String>,
    pub u3ds_installed: bool,
    pub server_executable: Option<String>,
    pub running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamCmdEvent {
    pub stage: String,
    pub progress: Option<f32>,
    pub line: String,
    pub finished: bool,
    pub success: Option<bool>,
}
