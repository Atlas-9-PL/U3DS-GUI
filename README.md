# U3DS GUI Manager — Unturned Dedicated Server Control Panel

A cross-platform desktop GUI manager for the **Unturned Dedicated Server** (Steam AppID `1110390`) built with **Tauri v2 (Rust)** and **React / TypeScript / Tailwind CSS**.

Designed around Steam's zero-port-forwarding relay networking (**Server Codes** and **Steam Datagram Relay Fake IP**), safe non-destructive configuration editing with debounced autosave, and live player/admin management.

This Software was created with AI-Assistance and made due to a lack of proper GUIs for handling Unturned Dedicated Server Instances.

---

## Features

- **Multi-Instance Server Profiles**
  - Create, clone, rename, and delete isolated profiles under `<U3DS_Root>/Servers/<ServerName>/`.
  - Auto-detects existing Steam U3DS installations (`libraryfolders.vdf` + `appmanifest_1110390.acf`) on Windows and Linux.
- **SteamCMD Integration**
  - Auto-detect or download `steamcmd` and run `steamcmd +login anonymous +app_update 1110390 validate +quit` with live progress streaming.
- **Zero-Port-Forwarding Networking Modes**
  - **Steam Server Code Mode (`+LanServer/<ServerName>`)**: Extracts the generated Steam Server Code from `stdout` in real time and exposes a one-click **Copy Server Code** button in the header.
  - **Public Internet via Fake IP (`+InternetServer/<ServerName>`)**: Dedicated UI card syncing `Use_FakeIP` in `Config.txt` and `GSLT` in `Commands.dat`.
- **Complete Config Editors + Schema Auditor + Debounced Autosave (`600ms`)**
  - **`Commands.dat`**: Bidirectional Form + Raw Text editor supporting all standalone boolean flags (`PvE`, `Cheats`, `Whitelisted`, `Gold`, `Hide_Admins`, `Filter`), 18 key-value directives, and list editors for `Admins.dat`, `Whitelist.dat`, and `Blacklist.dat`.
  - **`Config.txt` (3.25.8.0+ Flat Syntax & Legacy `Config.json` Migration)**: 104 keys across 8 categorized tabs (`Networking & Browser`, `Gameplay & HUD`, `Death Penalties`, `Zombies`, `Vehicles`, `Items / Loot`, `Players / Barricades`, `World & Events`) plus Raw view, empty-value `"Default (Inherit)"` semantics, comment preservation, and 1-click **Populate Missing Keys**.
  - **`WorkshopDownloadConfig.json`**: Accepts numeric Workshop IDs or full Steam Workshop URLs, prevents duplicates, and preserves unknown keys.
  - **Atomic Rolling Backups**: Autosaves write via `<file>.tmp` + `sync_all()` + atomic rename with a rolling `<file>.bak` backup and live-restart notice when the server is `Online`.
- **Live Console & Players / Admin Tab**
  - Color-coded `stdout`/`stderr` console with stream filter, search, auto-scroll, and `stdin` command history.
  - Live connected player roster (`stdout` + `players` command sync), Admin/Unadmin, Spy, Kick, Ban, Item/Vehicle Spawner (with `Cheats` guardrail), Experience, Reputation, Teleport, World Controls, and colored `say` Broadcasts.

---

## Prerequisites

- **Node.js** `20+` (tested with Node `24`) and **npm**
- **Rust** (`rustup` / `cargo`)
- **Tauri v2 system prerequisites**:
  - **Windows**: MSVC Build Tools & WebView2
  - **Linux**: `webkit2gtk`, `libayatana-appindicator3`, `patchelf`, `build-essential` (see [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/))

---

## Development & Build

```bash
# Install frontend dependencies
npm install

# Run the desktop application in development mode
npm run tauri dev

# Build a release installer/binary
npm run tauri build
```

### Mock U3DS Mode (Development / Testing Without Steam Download)
Enable **Mock U3DS Test Mode** in **SteamCMD & Settings** to run against [mock-u3ds/mock_u3ds.mjs](mock-u3ds/mock_u3ds.mjs). It simulates server boot, Server Code & Fake IP output, mock connected players (`SurvivorAlex`, `RangerKai`), and `stdin` admin commands (`say`, `give`, `vehicle`, `experience`, `teleport`, `kick`, `ban`, `players`, `shutdown`).

---

## Verification & Tests

```bash
# Frontend lint & TypeScript/Vite build
npm run lint
npm run build

# Debounced autosave unit tests
node --test src/lib/debouncedSaver.test.mjs

# Rust unit & mock-process integration tests
cargo test --manifest-path src-tauri/Cargo.toml

# Rust Clippy lint check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```
