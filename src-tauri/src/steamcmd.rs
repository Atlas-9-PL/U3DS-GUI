use crate::models::{SteamCmdEvent, SteamCmdStatus};
use futures_util::StreamExt;
use regex::Regex;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex, OnceLock};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::oneshot;

fn progress_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)progress:\s*([0-9]+(?:\.[0-9]+)?)").expect("valid progress regex")
    })
}

pub type SteamCmdSink = Arc<dyn Fn(SteamCmdEvent) + Send + Sync>;

#[derive(Clone)]
pub struct SteamCmdManager {
    cancel_tx: Arc<Mutex<Option<oneshot::Sender<()>>>>,
    running: Arc<Mutex<bool>>,
}

impl Default for SteamCmdManager {
    fn default() -> Self {
        Self::new()
    }
}

impl SteamCmdManager {
    pub fn new() -> Self {
        Self {
            cancel_tx: Arc::new(Mutex::new(None)),
            running: Arc::new(Mutex::new(false)),
        }
    }

    pub fn is_running(&self) -> bool {
        *self.running.lock().expect("steamcmd running mutex")
    }

    pub fn cancel(&self) -> Result<(), String> {
        let tx = self
            .cancel_tx
            .lock()
            .expect("steamcmd cancel mutex")
            .take();
        if let Some(sender) = tx {
            let _ = sender.send(());
            Ok(())
        } else {
            Err("No SteamCMD operation is currently running.".to_string())
        }
    }

    pub fn detect(&self, u3ds_root: &str, configured_path: Option<&str>) -> SteamCmdStatus {
        let root = Path::new(u3ds_root);
        let server_exe_name = if cfg!(target_os = "windows") {
            "Unturned.exe"
        } else {
            "Unturned_Headless.x86_64"
        };
        let server_exe = root.join(server_exe_name);
        let u3ds_installed = server_exe.is_file();

        let detected_steamcmd = find_steamcmd_binary(root, configured_path);

        SteamCmdStatus {
            installed: detected_steamcmd.is_some(),
            path: detected_steamcmd.map(|p| p.to_string_lossy().to_string()),
            u3ds_installed,
            server_executable: u3ds_installed.then(|| server_exe.to_string_lossy().to_string()),
            running: self.is_running(),
        }
    }

    pub async fn download_steamcmd(
        &self,
        u3ds_root: &str,
        sink: SteamCmdSink,
    ) -> Result<String, String> {
        {
            let mut running = self.running.lock().expect("steamcmd mutex");
            if *running {
                return Err("SteamCMD task is already in progress.".to_string());
            }
            *running = true;
        }

        let result = self.download_steamcmd_inner(u3ds_root, &sink).await;

        *self.running.lock().expect("steamcmd mutex") = false;
        *self.cancel_tx.lock().expect("steamcmd mutex") = None;

        match &result {
            Ok(path) => sink(SteamCmdEvent {
                stage: "complete".to_string(),
                progress: Some(100.0),
                line: format!("SteamCMD ready at {path}"),
                finished: true,
                success: Some(true),
            }),
            Err(err) => sink(SteamCmdEvent {
                stage: "error".to_string(),
                progress: None,
                line: format!("SteamCMD download failed: {err}"),
                finished: true,
                success: Some(false),
            }),
        }

        result
    }

    async fn download_steamcmd_inner(
        &self,
        u3ds_root: &str,
        sink: &SteamCmdSink,
    ) -> Result<String, String> {
        let install_dir = Path::new(u3ds_root).join("steamcmd");
        fs::create_dir_all(&install_dir)
            .map_err(|e| format!("Failed to create steamcmd folder: {e}"))?;

        let (url, is_zip, exe_name) = if cfg!(target_os = "windows") {
            (
                "https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip",
                true,
                "steamcmd.exe",
            )
        } else {
            (
                "https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz",
                false,
                "steamcmd.sh",
            )
        };

        sink(SteamCmdEvent {
            stage: "downloading".to_string(),
            progress: Some(0.0),
            line: format!("Downloading SteamCMD from {url}..."),
            finished: false,
            success: None,
        });

        let client = reqwest::Client::builder()
            .build()
            .map_err(|e| format!("HTTP client error: {e}"))?;
        let response = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("Download request failed: {e}"))?;

        if !response.status().is_success() {
            return Err(format!("Steam CDN returned HTTP {}", response.status()));
        }

        let total = response.content_length();
        let mut downloaded: u64 = 0;
        let mut bytes = Vec::new();
        let mut stream = response.bytes_stream();
        let mut last_pct: i32 = -1;

        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| format!("Download stream error: {e}"))?;
            downloaded += chunk.len() as u64;
            bytes.extend_from_slice(&chunk);
            if let Some(tot) = total {
                if tot > 0 {
                    let pct = ((downloaded as f64 / tot as f64) * 100.0).min(100.0) as f32;
                    let pct_int = pct as i32;
                    if pct_int >= last_pct + 10 {
                        last_pct = pct_int;
                        sink(SteamCmdEvent {
                            stage: "downloading".to_string(),
                            progress: Some(pct),
                            line: format!("Downloaded {downloaded} / {tot} bytes ({pct:.0}%)"),
                            finished: false,
                            success: None,
                        });
                    }
                }
            }
        }

        sink(SteamCmdEvent {
            stage: "extracting".to_string(),
            progress: Some(95.0),
            line: format!("Extracting SteamCMD to {}...", install_dir.display()),
            finished: false,
            success: None,
        });

        let install_dir_clone = install_dir.clone();
        tokio::task::spawn_blocking(move || -> Result<(), String> {
            if is_zip {
                let reader = Cursor::new(bytes);
                let mut archive = zip::ZipArchive::new(reader)
                    .map_err(|e| format!("Invalid steamcmd.zip archive: {e}"))?;
                archive
                    .extract(&install_dir_clone)
                    .map_err(|e| format!("Failed extracting steamcmd.zip: {e}"))?;
            } else {
                let tar_gz = Cursor::new(bytes);
                let dec = flate2::read::GzDecoder::new(tar_gz);
                let mut archive = tar::Archive::new(dec);
                archive
                    .unpack(&install_dir_clone)
                    .map_err(|e| format!("Failed extracting steamcmd_linux.tar.gz: {e}"))?;
            }
            Ok(())
        })
        .await
        .map_err(|e| format!("Extraction task panicked: {e}"))??;

        let exe_path = install_dir.join(exe_name);
        if !exe_path.exists() {
            return Err(format!(
                "SteamCMD archive extracted, but '{}' was not found.",
                exe_path.display()
            ));
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = fs::metadata(&exe_path)
                .map_err(|e| format!("Stat error: {e}"))?
                .permissions();
            perms.set_mode(0o755);
            fs::set_permissions(&exe_path, perms)
                .map_err(|e| format!("Failed marking steamcmd.sh executable: {e}"))?;
        }

        Ok(exe_path.to_string_lossy().to_string())
    }

    pub async fn run_app_update(
        &self,
        steamcmd_path: &str,
        u3ds_root: &str,
        validate: bool,
        sink: SteamCmdSink,
    ) -> Result<(), String> {
        {
            let mut running = self.running.lock().expect("steamcmd mutex");
            if *running {
                return Err("SteamCMD is already running.".to_string());
            }
            *running = true;
        }

        let res = self
            .run_app_update_inner(steamcmd_path, u3ds_root, validate, &sink)
            .await;

        *self.running.lock().expect("steamcmd mutex") = false;
        *self.cancel_tx.lock().expect("steamcmd mutex") = None;

        match &res {
            Ok(()) => sink(SteamCmdEvent {
                stage: "complete".to_string(),
                progress: Some(100.0),
                line: "SteamCMD AppID 1110390 update completed successfully.".to_string(),
                finished: true,
                success: Some(true),
            }),
            Err(e) => sink(SteamCmdEvent {
                stage: "error".to_string(),
                progress: None,
                line: format!("SteamCMD error: {e}"),
                finished: true,
                success: Some(false),
            }),
        }

        res
    }

    async fn run_app_update_inner(
        &self,
        steamcmd_path: &str,
        u3ds_root: &str,
        validate: bool,
        sink: &SteamCmdSink,
    ) -> Result<(), String> {
        fs::create_dir_all(u3ds_root)
            .map_err(|e| format!("Failed creating U3DS root directory: {e}"))?;

        let mut args = vec![
            "+force_install_dir".to_string(),
            u3ds_root.to_string(),
            "+login".to_string(),
            "anonymous".to_string(),
            "+app_update".to_string(),
            "1110390".to_string(),
        ];
        if validate {
            args.push("validate".to_string());
        }
        args.push("+quit".to_string());

        sink(SteamCmdEvent {
            stage: "running".to_string(),
            progress: Some(0.0),
            line: format!("Running: {steamcmd_path} {}", args.join(" ")),
            finished: false,
            success: None,
        });

        let mut cmd = Command::new(steamcmd_path);
        cmd.args(&args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn SteamCMD: {e}"))?;

        let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
        *self.cancel_tx.lock().expect("steamcmd cancel mutex") = Some(cancel_tx);

        if let Some(stdout) = child.stdout.take() {
            let sink_out = Arc::clone(sink);
            tokio::spawn(async move {
                let mut reader = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let progress = progress_re()
                        .captures(&line)
                        .and_then(|c| c[1].parse::<f32>().ok());
                    sink_out(SteamCmdEvent {
                        stage: "running".to_string(),
                        progress,
                        line,
                        finished: false,
                        success: None,
                    });
                }
            });
        }

        if let Some(stderr) = child.stderr.take() {
            let sink_err = Arc::clone(sink);
            tokio::spawn(async move {
                let mut reader = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    sink_err(SteamCmdEvent {
                        stage: "running".to_string(),
                        progress: None,
                        line,
                        finished: false,
                        success: None,
                    });
                }
            });
        }

        let status = tokio::select! {
            res = child.wait() => res.map_err(|e| format!("Wait error: {e}"))?,
            _ = &mut cancel_rx => {
                let _ = child.kill().await;
                let _ = child.wait().await;
                return Err("SteamCMD operation cancelled by user.".to_string());
            }
        };

        if status.success() {
            Ok(())
        } else {
            Err(format!("SteamCMD exited with code {status}"))
        }
    }
}

fn find_steamcmd_binary(u3ds_root: &Path, configured: Option<&str>) -> Option<PathBuf> {
    if let Some(cfg) = configured {
        let p = PathBuf::from(cfg);
        if p.is_file() {
            return Some(p);
        }
    }

    let exe_names: &[&str] = if cfg!(target_os = "windows") {
        &["steamcmd.exe"]
    } else {
        &["steamcmd.sh", "steamcmd"]
    };

    for exe in exe_names {
        let in_sub = u3ds_root.join("steamcmd").join(exe);
        if in_sub.is_file() {
            return Some(in_sub);
        }
        let in_root = u3ds_root.join(exe);
        if in_root.is_file() {
            return Some(in_root);
        }
    }

    if let Ok(path_var) = std::env::var("PATH") {
        let sep = if cfg!(target_os = "windows") { ';' } else { ':' };
        for dir in path_var.split(sep) {
            for exe in exe_names {
                let candidate = Path::new(dir).join(exe);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    None
}

pub fn normalize_u3ds_root(raw_path: &str) -> String {
    let trimmed = raw_path.trim().trim_matches('"').trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let path = PathBuf::from(trimmed);
    if let Some(file_name) = path.file_name().and_then(|n| n.to_str()) {
        if file_name.eq_ignore_ascii_case("Unturned.exe")
            || file_name.eq_ignore_ascii_case("Unturned_Headless.x86_64")
        {
            if let Some(parent) = path.parent() {
                return parent.to_string_lossy().to_string();
            }
        }
    }
    trimmed.to_string()
}

pub fn parse_library_folders_vdf(content: &str) -> Vec<PathBuf> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r#"(?i)"path"\s+"([^"]+)""#).expect("valid vdf path regex")
    });
    let mut libs = Vec::new();
    for caps in re.captures_iter(content) {
        let unescaped = caps[1].replace("\\\\", "\\");
        let p = PathBuf::from(unescaped);
        if !libs.contains(&p) {
            libs.push(p);
        }
    }
    libs
}

pub fn parse_installdir_from_acf(content: &str) -> Option<String> {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| {
        Regex::new(r#"(?i)"installdir"\s+"([^"]+)""#).expect("valid acf installdir regex")
    });
    re.captures(content).map(|c| c[1].trim().to_string())
}

fn u3ds_binary_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "Unturned.exe"
    } else {
        "Unturned_Headless.x86_64"
    }
}

fn collect_steam_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        use winreg::RegKey;

        if let Ok(hkcu) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
            if let Ok(path) = hkcu.get_value::<String, _>("SteamPath") {
                roots.push(PathBuf::from(path));
            }
        }
        if let Ok(hklm) = RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey("SOFTWARE\\WOW6432Node\\Valve\\Steam")
        {
            if let Ok(path) = hklm.get_value::<String, _>("InstallPath") {
                roots.push(PathBuf::from(path));
            }
        }
        roots.push(PathBuf::from(r"C:\Program Files (x86)\Steam"));
        roots.push(PathBuf::from(r"C:\Steam"));
        roots.push(PathBuf::from(r"D:\Steam"));
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(home) = dirs::home_dir() {
            roots.push(home.join(".steam").join("steam"));
            roots.push(home.join(".local").join("share").join("Steam"));
            roots.push(
                home.join(".var")
                    .join("app")
                    .join("com.valvesoftware.Steam")
                    .join(".local")
                    .join("share")
                    .join("Steam"),
            );
        }
    }

    let mut deduped = Vec::new();
    for r in roots {
        if !deduped.contains(&r) {
            deduped.push(r);
        }
    }
    deduped
}

pub fn detect_steam_u3ds_dir() -> Option<PathBuf> {
    let exe_name = u3ds_binary_name();
    let mut library_roots: Vec<PathBuf> = Vec::new();

    for steam_root in collect_steam_roots() {
        if !library_roots.contains(&steam_root) {
            library_roots.push(steam_root.clone());
        }
        let vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
        if let Ok(vdf_content) = fs::read_to_string(&vdf_path) {
            for lib in parse_library_folders_vdf(&vdf_content) {
                if !library_roots.contains(&lib) {
                    library_roots.push(lib);
                }
            }
        }
    }

    for lib in library_roots {
        let acf_path = lib.join("steamapps").join("appmanifest_1110390.acf");
        if let Ok(acf_content) = fs::read_to_string(&acf_path) {
            if let Some(install_dir) = parse_installdir_from_acf(&acf_content) {
                let candidate = lib.join("steamapps").join("common").join(install_dir);
                if candidate.join(exe_name).is_file() {
                    return Some(candidate);
                }
            }
        }

        let default_u3ds = lib.join("steamapps").join("common").join("U3DS");
        if default_u3ds.join(exe_name).is_file() {
            return Some(default_u3ds);
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_steam_library_folders_vdf_entries() {
        let sample = r#"
"libraryfolders"
{
	"0"
	{
		"path"		"C:\\Steam"
		"apps"
		{
			"228980"	"801056976"
		}
	}
	"3"
	{
		"path"		"D:\\SteamLibrary"
		"apps"
		{
			"1110390"	"0"
		}
	}
}
"#;
        let libs = parse_library_folders_vdf(sample);
        assert_eq!(
            libs,
            vec![
                PathBuf::from(r"C:\Steam"),
                PathBuf::from(r"D:\SteamLibrary"),
            ]
        );
    }

    #[test]
    fn parses_installdir_from_acf_and_normalizes_exe_path() {
        let acf = r#"
"AppState"
{
	"appid"		"1110390"
	"name"		"Unturned Dedicated Server"
	"installdir"		"U3DS"
}
"#;
        assert_eq!(parse_installdir_from_acf(acf).as_deref(), Some("U3DS"));
        assert_eq!(
            normalize_u3ds_root(r#" "D:\SteamLibrary\steamapps\common\U3DS\Unturned.exe" "#),
            r"D:\SteamLibrary\steamapps\common\U3DS"
        );
        assert_eq!(
            normalize_u3ds_root("/opt/u3ds/Unturned_Headless.x86_64"),
            "/opt/u3ds"
        );
    }
}
