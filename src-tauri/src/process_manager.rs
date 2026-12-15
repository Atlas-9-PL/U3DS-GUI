use crate::instances;
use crate::models::{
    AppSettings, ConnectedPlayer, ConsoleLineEvent, FakeIpEvent, HostingMode,
    PlayersChangedEvent, ServerCodeEvent, ServerStatus, StatusChangedEvent,
};
use crate::parsers::stdout_parser::{
    classify_line_level, extract_fake_ip, extract_server_code, is_server_ready_line,
    parse_player_event, PlayerLogEvent,
};
use chrono::{Local, Utc};
use std::collections::{HashMap, VecDeque};
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::{mpsc, oneshot};

const MAX_LOG_LINES: usize = 2000;

#[derive(Debug, Clone)]
pub enum RuntimeEvent {
    ConsoleLine(ConsoleLineEvent),
    StatusChanged(StatusChangedEvent),
    ServerCode(ServerCodeEvent),
    FakeIp(FakeIpEvent),
    PlayersChanged(PlayersChangedEvent),
}

pub type EventSink = Arc<dyn Fn(RuntimeEvent) + Send + Sync>;

struct ManagedInstance {
    status: ServerStatus,
    server_code: Option<String>,
    fake_ip: Option<String>,
    players: Vec<ConnectedPlayer>,
    stdin_tx: Option<mpsc::UnboundedSender<String>>,
    kill_tx: Option<oneshot::Sender<()>>,
    logs: VecDeque<ConsoleLineEvent>,
    generation: u64,
}

impl Default for ManagedInstance {
    fn default() -> Self {
        Self {
            status: ServerStatus::Offline,
            server_code: None,
            fake_ip: None,
            players: Vec::new(),
            stdin_tx: None,
            kill_tx: None,
            logs: VecDeque::with_capacity(256),
            generation: 0,
        }
    }
}

#[derive(Clone)]
pub struct ProcessManager {
    instances: Arc<Mutex<HashMap<String, ManagedInstance>>>,
    sink: EventSink,
}

impl ProcessManager {
    pub fn new(sink: EventSink) -> Self {
        Self {
            instances: Arc::new(Mutex::new(HashMap::new())),
            sink,
        }
    }

    pub fn runtime_snapshot(
        &self,
    ) -> HashMap<String, (ServerStatus, Option<String>, Option<String>)> {
        let guard = self.instances.lock().expect("process mutex poisoned");
        guard
            .iter()
            .map(|(k, v)| (k.clone(), (v.status, v.server_code.clone(), v.fake_ip.clone())))
            .collect()
    }

    pub fn is_running(&self, instance: &str) -> bool {
        let guard = self.instances.lock().expect("process mutex poisoned");
        matches!(
            guard.get(instance).map(|i| i.status),
            Some(ServerStatus::Starting | ServerStatus::Online | ServerStatus::Stopping)
        )
    }

    pub fn get_logs(&self, instance: &str) -> Vec<ConsoleLineEvent> {
        let guard = self.instances.lock().expect("process mutex poisoned");
        guard
            .get(instance)
            .map(|m| m.logs.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn clear_logs(&self, instance: &str) {
        let mut guard = self.instances.lock().expect("process mutex poisoned");
        if let Some(m) = guard.get_mut(instance) {
            m.logs.clear();
        }
    }

    pub fn get_players(&self, instance: &str) -> Vec<ConnectedPlayer> {
        let guard = self.instances.lock().expect("process mutex poisoned");
        guard
            .get(instance)
            .map(|m| m.players.clone())
            .unwrap_or_default()
    }

    pub fn rename_runtime_key(&self, old_name: &str, new_name: &str) {
        let mut guard = self.instances.lock().expect("process mutex poisoned");
        if let Some(entry) = guard.remove(old_name) {
            guard.insert(new_name.to_string(), entry);
        }
    }

    fn push_log(&self, instance: &str, stream: &str, level: &str, text: String) {
        let event = ConsoleLineEvent {
            instance: instance.to_string(),
            timestamp: Local::now().format("%H:%M:%S").to_string(),
            stream: stream.to_string(),
            level: level.to_string(),
            text,
        };
        {
            let mut guard = self.instances.lock().expect("process mutex poisoned");
            let entry = guard.entry(instance.to_string()).or_default();
            if entry.logs.len() >= MAX_LOG_LINES {
                entry.logs.pop_front();
            }
            entry.logs.push_back(event.clone());
        }
        (self.sink)(RuntimeEvent::ConsoleLine(event));
    }

    fn set_status(&self, instance: &str, status: ServerStatus) {
        let mut emit_players = false;
        {
            let mut guard = self.instances.lock().expect("process mutex poisoned");
            let entry = guard.entry(instance.to_string()).or_default();
            entry.status = status;
            if status == ServerStatus::Offline {
                entry.server_code = None;
                entry.fake_ip = None;
                if !entry.players.is_empty() {
                    entry.players.clear();
                    emit_players = true;
                }
                entry.stdin_tx = None;
                entry.kill_tx = None;
            }
        }
        (self.sink)(RuntimeEvent::StatusChanged(StatusChangedEvent {
            instance: instance.to_string(),
            status,
        }));
        if status == ServerStatus::Offline {
            (self.sink)(RuntimeEvent::ServerCode(ServerCodeEvent {
                instance: instance.to_string(),
                server_code: None,
            }));
            (self.sink)(RuntimeEvent::FakeIp(FakeIpEvent {
                instance: instance.to_string(),
                fake_ip: None,
            }));
            if emit_players {
                (self.sink)(RuntimeEvent::PlayersChanged(PlayersChangedEvent {
                    instance: instance.to_string(),
                    players: Vec::new(),
                }));
            }
        }
    }

    pub async fn start_server(
        &self,
        settings: &AppSettings,
        instance_name: &str,
    ) -> Result<(), String> {
        let valid_name = instances::validate_instance_name(instance_name)?;
        let root = Path::new(&settings.u3ds_root);
        instances::ensure_instance_files(root, &valid_name)?;

        let mode = settings
            .instance_modes
            .get(&valid_name)
            .copied()
            .unwrap_or(HostingMode::LanServer);
        let server_arg = format!("{}/{}", mode.launch_prefix(), valid_name);

        let (program, args) = resolve_launch_command(settings, &server_arg)?;

        let (stdin_tx, mut stdin_rx) = mpsc::unbounded_channel::<String>();
        let (kill_tx, mut kill_rx) = oneshot::channel::<()>();

        let generation = {
            let mut guard = self.instances.lock().expect("process mutex poisoned");
            let entry = guard.entry(valid_name.clone()).or_default();
            if matches!(
                entry.status,
                ServerStatus::Starting | ServerStatus::Online | ServerStatus::Stopping
            ) {
                return Err(format!("Server '{valid_name}' is already running."));
            }
            entry.generation += 1;
            entry.status = ServerStatus::Starting;
            entry.server_code = None;
            entry.fake_ip = None;
            entry.players.clear();
            entry.stdin_tx = Some(stdin_tx);
            entry.kill_tx = Some(kill_tx);
            entry.generation
        };

        (self.sink)(RuntimeEvent::StatusChanged(StatusChangedEvent {
            instance: valid_name.clone(),
            status: ServerStatus::Starting,
        }));
        (self.sink)(RuntimeEvent::ServerCode(ServerCodeEvent {
            instance: valid_name.clone(),
            server_code: None,
        }));
        (self.sink)(RuntimeEvent::FakeIp(FakeIpEvent {
            instance: valid_name.clone(),
            fake_ip: None,
        }));
        (self.sink)(RuntimeEvent::PlayersChanged(PlayersChangedEvent {
            instance: valid_name.clone(),
            players: Vec::new(),
        }));

        self.push_log(
            &valid_name,
            "system",
            "system",
            format!("Launching: {} {}", program, args.join(" ")),
        );

        let mut cmd = Command::new(&program);
        cmd.args(&args)
            .current_dir(root)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                self.set_status(&valid_name, ServerStatus::Offline);
                let msg = format!("Failed to spawn U3DS process ({program}): {e}");
                self.push_log(&valid_name, "stderr", "error", msg.clone());
                return Err(msg);
            }
        };

        let mut child_stdin = child.stdin.take();
        let child_stdout = child.stdout.take();
        let child_stderr = child.stderr.take();

        // Stdin writer task
        let pm_stdin = self.clone();
        let name_stdin = valid_name.clone();
        tokio::spawn(async move {
            while let Some(line) = stdin_rx.recv().await {
                if let Some(ref mut writer) = child_stdin {
                    let payload = format!("{line}\n");
                    if let Err(e) = writer.write_all(payload.as_bytes()).await {
                        pm_stdin.push_log(
                            &name_stdin,
                            "stderr",
                            "error",
                            format!("Failed writing to stdin: {e}"),
                        );
                        break;
                    }
                    let _ = writer.flush().await;
                } else {
                    break;
                }
            }
        });

        // Stdout reader task
        if let Some(stdout) = child_stdout {
            let pm_out = self.clone();
            let name_out = valid_name.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(stdout).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    pm_out.handle_output_line(&name_out, "stdout", line, generation);
                }
            });
        }

        // Stderr reader task
        if let Some(stderr) = child_stderr {
            let pm_err = self.clone();
            let name_err = valid_name.clone();
            tokio::spawn(async move {
                let mut reader = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    pm_err.handle_output_line(&name_err, "stderr", line, generation);
                }
            });
        }

        // Wait / kill monitor task
        let pm_wait = self.clone();
        let name_wait = valid_name.clone();
        tokio::spawn(async move {
            let exit_status = tokio::select! {
                res = child.wait() => res,
                _ = &mut kill_rx => {
                    let _ = child.kill().await;
                    child.wait().await
                }
            };

            let exit_msg = match exit_status {
                Ok(status) => format!("Process exited with status: {status}"),
                Err(e) => format!("Process wait error: {e}"),
            };

            let should_update = {
                let guard = pm_wait.instances.lock().expect("process mutex poisoned");
                guard
                    .get(&name_wait)
                    .map(|m| m.generation == generation)
                    .unwrap_or(false)
            };

            if should_update {
                pm_wait.push_log(&name_wait, "system", "system", exit_msg);
                pm_wait.set_status(&name_wait, ServerStatus::Offline);
            }
        });

        Ok(())
    }

    fn handle_output_line(&self, instance: &str, stream: &str, line: String, generation: u64) {
        let code_found = extract_server_code(&line);
        let fake_ip_found = extract_fake_ip(&line);
        let player_event = parse_player_event(&line);
        let ready = is_server_ready_line(&line);
        let level = classify_line_level(stream, &line, code_found.is_some());

        let (emit_code, emit_ip, emit_online, emit_players) = {
            let mut guard = self.instances.lock().expect("process mutex poisoned");
            let entry = guard.entry(instance.to_string()).or_default();
            if entry.generation != generation {
                return;
            }
            let mut emit_code = None;
            if let Some(code) = code_found {
                if entry.server_code.as_deref() != Some(code.as_str()) {
                    entry.server_code = Some(code.clone());
                    emit_code = Some(code);
                }
            }
            let mut emit_ip = None;
            if let Some(ip) = fake_ip_found {
                if entry.fake_ip.as_deref() != Some(ip.as_str()) {
                    entry.fake_ip = Some(ip.clone());
                    emit_ip = Some(ip);
                }
            }
            let mut emit_online = false;
            if ready && entry.status == ServerStatus::Starting {
                entry.status = ServerStatus::Online;
                emit_online = true;
            }
            let mut emit_players = None;
            if let Some(pev) = player_event {
                let mut changed = false;
                match pev {
                    PlayerLogEvent::Connected { steam_id, name }
                    | PlayerLogEvent::RosterEntry { steam_id, name } => {
                        if let Some(existing) =
                            entry.players.iter_mut().find(|p| p.steam_id == steam_id)
                        {
                            if !name.is_empty() && existing.name != name {
                                existing.name = name;
                                changed = true;
                            }
                        } else {
                            entry.players.push(ConnectedPlayer {
                                steam_id,
                                name,
                                connected_at_ms: Utc::now().timestamp_millis(),
                            });
                            changed = true;
                        }
                    }
                    PlayerLogEvent::Disconnected { steam_id, name } => {
                        let before = entry.players.len();
                        entry.players.retain(|p| {
                            let id_match = steam_id
                                .as_deref()
                                .map(|id| p.steam_id == id)
                                .unwrap_or(false);
                            let name_match = name
                                .as_deref()
                                .map(|n| p.name.eq_ignore_ascii_case(n))
                                .unwrap_or(false);
                            !id_match && !name_match
                        });
                        changed = entry.players.len() != before;
                    }
                    PlayerLogEvent::RosterEmpty => {
                        if !entry.players.is_empty() {
                            entry.players.clear();
                            changed = true;
                        }
                    }
                }
                if changed {
                    emit_players = Some(entry.players.clone());
                }
            }
            (emit_code, emit_ip, emit_online, emit_players)
        };

        self.push_log(instance, stream, &level, line);

        if let Some(code) = emit_code {
            (self.sink)(RuntimeEvent::ServerCode(ServerCodeEvent {
                instance: instance.to_string(),
                server_code: Some(code),
            }));
        }
        if let Some(ip) = emit_ip {
            (self.sink)(RuntimeEvent::FakeIp(FakeIpEvent {
                instance: instance.to_string(),
                fake_ip: Some(ip),
            }));
        }
        if let Some(players) = emit_players {
            (self.sink)(RuntimeEvent::PlayersChanged(PlayersChangedEvent {
                instance: instance.to_string(),
                players,
            }));
        }
        if emit_online {
            (self.sink)(RuntimeEvent::StatusChanged(StatusChangedEvent {
                instance: instance.to_string(),
                status: ServerStatus::Online,
            }));
        }
    }

    pub fn send_command(&self, instance: &str, command: &str) -> Result<(), String> {
        let trimmed = command.trim();
        if trimmed.is_empty() {
            return Ok(());
        }
        let tx = {
            let guard = self.instances.lock().expect("process mutex poisoned");
            guard
                .get(instance)
                .and_then(|m| m.stdin_tx.clone())
                .ok_or_else(|| format!("Server '{instance}' is not running."))?
        };
        tx.send(trimmed.to_string())
            .map_err(|_| format!("Server '{instance}' stdin channel is closed."))?;
        self.push_log(instance, "command", "command", format!("> {trimmed}"));
        Ok(())
    }

    pub async fn stop_server(&self, instance: &str) -> Result<(), String> {
        let (tx, is_active, generation) = {
            let mut guard = self.instances.lock().expect("process mutex poisoned");
            let Some(entry) = guard.get_mut(instance) else {
                return Ok(());
            };
            if entry.status == ServerStatus::Offline {
                return Ok(());
            }
            entry.status = ServerStatus::Stopping;
            (entry.stdin_tx.clone(), true, entry.generation)
        };

        if !is_active {
            return Ok(());
        }

        (self.sink)(RuntimeEvent::StatusChanged(StatusChangedEvent {
            instance: instance.to_string(),
            status: ServerStatus::Stopping,
        }));

        self.push_log(
            instance,
            "system",
            "system",
            "Sending graceful 'shutdown' command...".to_string(),
        );

        if let Some(sender) = tx {
            let _ = sender.send("shutdown".to_string());
        }

        // Wait up to 10 seconds for graceful exit, then force kill
        for _ in 0..100 {
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
            let done = {
                let guard = self.instances.lock().expect("process mutex poisoned");
                guard
                    .get(instance)
                    .map(|m| m.status == ServerStatus::Offline || m.generation != generation)
                    .unwrap_or(true)
            };
            if done {
                return Ok(());
            }
        }

        let kill_tx = {
            let mut guard = self.instances.lock().expect("process mutex poisoned");
            guard
                .get_mut(instance)
                .filter(|m| m.generation == generation && m.status != ServerStatus::Offline)
                .and_then(|m| m.kill_tx.take())
        };

        if let Some(killer) = kill_tx {
            self.push_log(
                instance,
                "stderr",
                "warn",
                "Graceful shutdown timed out after 10s; force terminating process.".to_string(),
            );
            let _ = killer.send(());
        }

        // Brief wait for cleanup
        for _ in 0..20 {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            let done = {
                let guard = self.instances.lock().expect("process mutex poisoned");
                guard
                    .get(instance)
                    .map(|m| m.status == ServerStatus::Offline || m.generation != generation)
                    .unwrap_or(true)
            };
            if done {
                break;
            }
        }

        Ok(())
    }

    pub async fn restart_server(
        &self,
        settings: &AppSettings,
        instance_name: &str,
    ) -> Result<(), String> {
        if self.is_running(instance_name) {
            self.stop_server(instance_name).await?;
        }
        self.start_server(settings, instance_name).await
    }
}

pub fn resolve_launch_command(
    settings: &AppSettings,
    server_arg: &str,
) -> Result<(String, Vec<String>), String> {
    if settings.mock_mode {
        let script = settings
            .mock_script_path
            .clone()
            .or_else(instances::detect_default_mock_script)
            .ok_or_else(|| {
                "Mock mode is enabled, but mock_u3ds.mjs was not found. Configure Mock Script Path in Settings."
                    .to_string()
            })?;
        if !Path::new(&script).exists() {
            return Err(format!("Mock script not found at '{script}'."));
        }
        return Ok((
            "node".to_string(),
            vec![
                script,
                "-batchmode".to_string(),
                "-nographics".to_string(),
                server_arg.to_string(),
            ],
        ));
    }

    let root = Path::new(&settings.u3ds_root);
    let exe_name = if cfg!(target_os = "windows") {
        "Unturned.exe"
    } else {
        "Unturned_Headless.x86_64"
    };
    let exe_path = root.join(exe_name);
    if !exe_path.exists() {
        return Err(format!(
            "U3DS executable not found at '{}'. Install AppID 1110390 via SteamCMD or enable Mock U3DS Test Mode in Settings.",
            exe_path.display()
        ));
    }

    Ok((
        exe_path.to_string_lossy().to_string(),
        vec![
            "-batchmode".to_string(),
            "-nographics".to_string(),
            server_arg.to_string(),
        ],
    ))
}
