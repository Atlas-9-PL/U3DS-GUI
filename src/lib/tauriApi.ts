import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { ALL_CONFIG_SCHEMA_KEYS, COMMANDS_BOOLEAN_FLAGS_META } from '../data/configSchema';
import type {
  AppSettings,
  AssetCatalogIndex,
  AuxDatFiles,
  CommandsDocument,
  CommandsForm,
  ConfigAuditReport,
  ConfigDocument,
  ConfigFieldUpdate,
  ConnectedPlayer,
  ConsoleLineEvent,
  FakeIpEvent,
  HostingMode,
  IndexedAsset,
  PlayersChangedEvent,
  PluginFrameworkStatus,
  PluginWorkspaceSnapshot,
  RocketPermissionGroup,
  RocketPermissionsDocument,
  ServerCodeEvent,
  ServerInstanceInfo,
  StatusChangedEvent,
  SteamCmdEvent,
  SteamCmdStatus,
  WorkshopDocument,
} from '../types/u3ds';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// =============================================================================
// Browser Preview Fallback Store (used ONLY when opened outside Tauri runtime)
// =============================================================================
const DEFAULT_PREVIEW_COMMANDS = `// Unturned Dedicated Server startup commands
Name Survival Alpha (Relay)
Map PEI
Maxplayers 24
Mode Normal
Perspective Both
Port 27015
Cycle 3600
Welcome Welcome to Survival Alpha!
`;

// Intentionally starts as a partial modern 3.25.8.0+ flat Config.txt so the Schema Audit
// banner & "Populate Missing Keys (as Defaults)" button can be tested in browser preview.
const DEFAULT_PREVIEW_CONFIG = `> Modern Unturned 3.25.8.0+ Flat Config.txt
// User custom comment preserved
Use_FakeIP false
Enable_VAC true
Enable_BattlEye true
Allow_Crosshair true
Allow_Hitmarkers true
Zombie_Spawn_Chance 
Vehicle_Spawn_Chance 0.35
Item_Spawn_Chance 0.45
Lose_Items_PvP true
Lose_Items_PvE false
`;

const DEFAULT_PREVIEW_WORKSHOP = `{
  "File_IDs": [
    2136497468,
    2483365750
  ],
  "Ignore_Children_File_IDs": [],
  "Query_Cache_Max_Age_Seconds": 600,
  "Use_Cached_Downloads": true
}
`;

type PreviewInstanceData = {
  info: ServerInstanceInfo;
  commandsRaw: string;
  configRaw: string;
  workshopRaw: string;
  aux: AuxDatFiles;
  players: ConnectedPlayer[];
  logs: ConsoleLineEvent[];
};

const previewListeners = {
  console: new Set<(p: ConsoleLineEvent) => void>(),
  status: new Set<(p: StatusChangedEvent) => void>(),
  code: new Set<(p: ServerCodeEvent) => void>(),
  fakeIp: new Set<(p: FakeIpEvent) => void>(),
  players: new Set<(p: PlayersChangedEvent) => void>(),
  steamcmd: new Set<(p: SteamCmdEvent) => void>(),
};

function makeAux(admins: string[], whitelist: string[], blacklist: string[]): AuxDatFiles {
  return {
    admins: { name: 'Admins.dat', entries: admins, raw: admins.join('\n') },
    whitelist: { name: 'Whitelist.dat', entries: whitelist, raw: whitelist.join('\n') },
    blacklist: { name: 'Blacklist.dat', entries: blacklist, raw: blacklist.join('\n') },
  };
}

const previewState: {
  settings: AppSettings;
  instances: Record<string, PreviewInstanceData>;
} = {
  settings: {
    u3dsRoot: 'C:\\SteamLibrary\\steamapps\\common\\U3DS',
    steamcmdPath: 'C:\\SteamLibrary\\steamapps\\common\\U3DS\\steamcmd\\steamcmd.exe',
    mockMode: true,
    mockScriptPath: 'mock-u3ds/mock_u3ds.mjs',
    instanceModes: {
      'Survival-Alpha': 'LanServer',
      'Escalation-PvP': 'InternetServer',
    },
  },
  instances: {
    'Survival-Alpha': {
      info: {
        name: 'Survival-Alpha',
        path: 'C:\\SteamLibrary\\steamapps\\common\\U3DS\\Servers\\Survival-Alpha',
        status: 'Online',
        hostingMode: 'LanServer',
        serverCode: '90184726193847561',
        fakeIp: null,
        displayName: 'Survival Alpha (Relay)',
        map: 'PEI',
        maxplayers: 24,
      },
      commandsRaw: DEFAULT_PREVIEW_COMMANDS,
      configRaw: DEFAULT_PREVIEW_CONFIG,
      workshopRaw: DEFAULT_PREVIEW_WORKSHOP,
      aux: makeAux(['76561198012345678'], [], []),
      players: [
        {
          steamId: '76561198011223344',
          name: 'SurvivorAlex',
          connectedAtMs: Date.now() - 185_000,
        },
        {
          steamId: '76561198055667788',
          name: 'RangerKai',
          connectedAtMs: Date.now() - 42_000,
        },
      ],
      logs: [
        {
          instance: 'Survival-Alpha',
          timestamp: '20:55:01',
          stream: 'system',
          level: 'system',
          text: 'Launching: node mock-u3ds/mock_u3ds.mjs -batchmode -nographics +LanServer/Survival-Alpha',
        },
        {
          instance: 'Survival-Alpha',
          timestamp: '20:55:01',
          stream: 'stdout',
          level: 'info',
          text: '[U3DS-Mock] Loaded Commands.dat -> Name="Survival Alpha (Relay)", Map="PEI", Maxplayers=24',
        },
        {
          instance: 'Survival-Alpha',
          timestamp: '20:55:02',
          stream: 'stdout',
          level: 'info',
          text: 'Loading level: 100% (PEI)',
        },
        {
          instance: 'Survival-Alpha',
          timestamp: '20:55:02',
          stream: 'stdout',
          level: 'code',
          text: 'Server Code: 90184726193847561',
        },
        {
          instance: 'Survival-Alpha',
          timestamp: '20:55:02',
          stream: 'stdout',
          level: 'info',
          text: "Server is ready! Type 'help' or 'shutdown'.",
        },
      ],
    },
    'Escalation-PvP': {
      info: {
        name: 'Escalation-PvP',
        path: 'C:\\SteamLibrary\\steamapps\\common\\U3DS\\Servers\\Escalation-PvP',
        status: 'Offline',
        hostingMode: 'InternetServer',
        serverCode: null,
        fakeIp: null,
        displayName: 'Escalation FakeIP Public',
        map: 'Escalation',
        maxplayers: 32,
      },
      commandsRaw:
        'Name Escalation FakeIP Public\nMap Escalation\nMaxplayers 32\nMode Normal\nPerspective First\nPort 27015\nGSLT 7F91A0C4DEMO123456\nCheats\n',
      configRaw: DEFAULT_PREVIEW_CONFIG.replace('Use_FakeIP false', 'Use_FakeIP true'),
      workshopRaw: DEFAULT_PREVIEW_WORKSHOP,
      aux: makeAux([], [], []),
      players: [],
      logs: [],
    },
  },
};

function isFlagEnabled(v: string): boolean {
  const low = v.trim().toLowerCase();
  return low !== 'false' && low !== '0';
}

function previewParseCommands(raw: string): CommandsDocument {
  const form: CommandsForm = {
    name: '',
    password: '',
    maxplayers: null,
    queueSize: null,
    welcome: '',
    owner: '',
    map: '',
    mode: '',
    perspective: '',
    cycle: null,
    decay: null,
    loadout: '',
    port: null,
    bind: '',
    gslt: '',
    chatrate: null,
    timeout: null,
    votify: '',
    pve: false,
    cheats: false,
    whitelisted: false,
    gold: false,
    hideAdmins: false,
    filter: false,
  };
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('//') || t.startsWith('#')) continue;
    const idx = t.search(/\s/);
    const k = (idx === -1 ? t : t.slice(0, idx)).toLowerCase();
    const v = idx === -1 ? '' : t.slice(idx).trim();
    if (k === 'name') form.name = v;
    else if (k === 'password') form.password = v;
    else if (k === 'maxplayers' && v && !Number.isNaN(Number(v))) form.maxplayers = Number(v);
    else if (k === 'queue_size' && v && !Number.isNaN(Number(v))) form.queueSize = Number(v);
    else if (k === 'welcome') form.welcome = v;
    else if (k === 'owner') form.owner = v;
    else if (k === 'map') form.map = v;
    else if (k === 'mode' && v) form.mode = v;
    else if (k === 'perspective' && v) form.perspective = v;
    else if (k === 'cycle' && v && !Number.isNaN(Number(v))) form.cycle = Number(v);
    else if (k === 'decay' && v && !Number.isNaN(Number(v))) form.decay = Number(v);
    else if (k === 'loadout') form.loadout = v;
    else if (k === 'port' && v && !Number.isNaN(Number(v))) form.port = Number(v);
    else if (k === 'bind') form.bind = v;
    else if (k === 'gslt') form.gslt = v;
    else if (k === 'chatrate' && v && !Number.isNaN(Number(v))) form.chatrate = Number(v);
    else if (k === 'timeout' && v && !Number.isNaN(Number(v))) form.timeout = Number(v);
    else if (k === 'votify') form.votify = v;
    else if (k === 'pve') form.pve = isFlagEnabled(v);
    else if (k === 'cheats') form.cheats = isFlagEnabled(v);
    else if (k === 'whitelisted') form.whitelisted = isFlagEnabled(v);
    else if (k === 'gold') form.gold = isFlagEnabled(v);
    else if (k === 'hide_admins') form.hideAdmins = isFlagEnabled(v);
    else if (k === 'filter') form.filter = isFlagEnabled(v);
  }
  return { form, raw };
}

function previewApplyCommands(existing: string, form: CommandsForm): string {
  const mapVals: Record<string, string | null> = {
    name: form.name.trim() || null,
    password: form.password.trim() || null,
    maxplayers: form.maxplayers !== null ? String(form.maxplayers) : null,
    queue_size: form.queueSize !== null ? String(form.queueSize) : null,
    welcome: form.welcome.trim() || null,
    owner: form.owner.trim() || null,
    map: form.map.trim() || null,
    mode: form.mode.trim() || null,
    perspective: form.perspective.trim() || null,
    cycle: form.cycle !== null ? String(form.cycle) : null,
    decay: form.decay !== null ? String(form.decay) : null,
    loadout: form.loadout.trim() || null,
    port: form.port !== null ? String(form.port) : null,
    bind: form.bind.trim() || null,
    gslt: form.gslt.trim() || null,
    chatrate: form.chatrate !== null ? String(form.chatrate) : null,
    timeout: form.timeout !== null ? String(form.timeout) : null,
    votify: form.votify.trim() || null,
    pve: form.pve ? '' : null,
    cheats: form.cheats ? '' : null,
    whitelisted: form.whitelisted ? '' : null,
    gold: form.gold ? '' : null,
    hide_admins: form.hideAdmins ? '' : null,
    filter: form.filter ? '' : null,
  };
  const canonical: Record<string, string> = {
    name: 'Name',
    map: 'Map',
    maxplayers: 'Maxplayers',
    queue_size: 'Queue_Size',
    password: 'Password',
    mode: 'Mode',
    perspective: 'Perspective',
    cycle: 'Cycle',
    decay: 'Decay',
    loadout: 'Loadout',
    port: 'Port',
    bind: 'Bind',
    gslt: 'GSLT',
    owner: 'Owner',
    chatrate: 'Chatrate',
    timeout: 'Timeout',
    votify: 'Votify',
    welcome: 'Welcome',
    pve: 'PvE',
    cheats: 'Cheats',
    whitelisted: 'Whitelisted',
    gold: 'Gold',
    hide_admins: 'Hide_Admins',
    filter: 'Filter',
  };
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of existing.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('//') || t.startsWith('#')) {
      out.push(line);
      continue;
    }
    const idx = t.search(/\s/);
    const tok = idx === -1 ? t : t.slice(0, idx);
    const low = tok.toLowerCase();
    if (low in mapVals) {
      if (seen.has(low)) continue;
      seen.add(low);
      const val = mapVals[low];
      if (val !== null) {
        out.push(val === '' ? tok : `${tok} ${val}`);
      }
    } else {
      out.push(line);
    }
  }
  for (const key of Object.keys(canonical)) {
    if (!seen.has(key) && mapVals[key] !== null) {
      const val = mapVals[key];
      out.push(val === '' ? canonical[key] : `${canonical[key]} ${val}`);
    }
  }
  return `${out.filter((_, i, arr) => !(i === arr.length - 1 && arr[i] === '')).join('\n')}\n`;
}

function previewParseConfig(raw: string): ConfigDocument {
  const values: Record<string, string> = {};
  const presentKeys: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('//') || t.startsWith('>') || t.startsWith('#')) continue;
    const ws = t.search(/\s/);
    const k = ws === -1 ? t : t.slice(0, ws);
    const v = ws === -1 ? '' : t.slice(ws).trim();
    values[k] = v;
    if (!presentKeys.some((pk) => pk.toLowerCase() === k.toLowerCase())) {
      presentKeys.push(k);
    }
  }
  return { raw, values, presentKeys, sections: [], format: raw.trim() ? 'flat' : 'empty' };
}

function previewApplyConfig(raw: string, updates: ConfigFieldUpdate[]): string {
  const lines = raw.split(/\r?\n/);
  for (const upd of updates) {
    let replaced = false;
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || t.startsWith('//') || t.startsWith('>') || t.startsWith('#')) continue;
      const ws = t.search(/\s/);
      const k = ws === -1 ? t : t.slice(0, ws);
      if (k.toLowerCase() === upd.key.toLowerCase()) {
        lines[i] = upd.value.trim() ? `${k} ${upd.value.trim()}` : `${k} `;
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      lines.push(upd.value.trim() ? `${upd.key} ${upd.value.trim()}` : `${upd.key} `);
    }
  }
  return `${lines.filter((_, i, arr) => !(i === arr.length - 1 && arr[i] === '')).join('\n')}\n`;
}

function previewPopulateMissing(raw: string): string {
  const doc = previewParseConfig(raw);
  const presentLower = new Set(doc.presentKeys.map((k) => k.toLowerCase()));
  const lines = raw.trimEnd().split(/\r?\n/);
  for (const spec of ALL_CONFIG_SCHEMA_KEYS) {
    if (!presentLower.has(spec.key.toLowerCase())) {
      lines.push(`> ${spec.description}`);
      lines.push(`${spec.key} `);
    }
  }
  return `${lines.join('\n')}\n`;
}

function previewAudit(item: PreviewInstanceData): ConfigAuditReport {
  const cmd = previewParseCommands(item.commandsRaw);
  const cfg = previewParseConfig(item.configRaw);
  const presentLower = new Set(cfg.presentKeys.map((k) => k.toLowerCase()));
  const missingConfigKeys = ALL_CONFIG_SCHEMA_KEYS.filter(
    (s) => !presentLower.has(s.key.toLowerCase()),
  ).map((s) => s.key);
  const activeFlags: string[] = [];
  const inactiveFlags: string[] = [];
  for (const f of COMMANDS_BOOLEAN_FLAGS_META) {
    if (cmd.form[f.field]) activeFlags.push(f.keyword);
    else inactiveFlags.push(f.keyword);
  }
  const missingRecommendedCommands: string[] = [];
  if (!cmd.form.name.trim()) missingRecommendedCommands.push('Name');
  if (!cmd.form.map.trim()) missingRecommendedCommands.push('Map');
  if (cmd.form.maxplayers === null) missingRecommendedCommands.push('Maxplayers');
  if (!cmd.form.mode.trim()) missingRecommendedCommands.push('Mode');
  if (!cmd.form.perspective.trim()) missingRecommendedCommands.push('Perspective');
  if (cmd.form.port === null) missingRecommendedCommands.push('Port');

  return {
    configFormat: cfg.format,
    hasLegacyConfigJson: false,
    totalConfigSchemaKeys: ALL_CONFIG_SCHEMA_KEYS.length,
    presentConfigSchemaKeys: ALL_CONFIG_SCHEMA_KEYS.length - missingConfigKeys.length,
    missingConfigKeys,
    missingRecommendedCommands,
    activeFlags,
    inactiveFlags,
    workshopValid: true,
    workshopError: null,
    auxFilesCreated: [],
  };
}

const DEFAULT_PREVIEW_PERMISSIONS_XML = `<?xml version="1.0" encoding="utf-8"?>
<RocketPermissions xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <DefaultGroup>default</DefaultGroup>
  <Groups>
    <Group>
      <Id>default</Id>
      <DisplayName>Guest</DisplayName>
      <Prefix />
      <Suffix />
      <Color>white</Color>
      <Members />
      <Priority>100</Priority>
      <Permissions>
        <Permission Cooldown="0">p</Permission>
        <Permission Cooldown="0">compass</Permission>
        <Permission Cooldown="30">kits</Permission>
      </Permissions>
    </Group>
    <Group>
      <Id>vip</Id>
      <DisplayName>VIP</DisplayName>
      <Prefix>[VIP] </Prefix>
      <Suffix />
      <Color>#FF9900</Color>
      <Members>
        <Member>76561198011223344</Member>
      </Members>
      <ParentGroup>default</ParentGroup>
      <Priority>50</Priority>
      <Permissions>
        <Permission Cooldown="0">kit.vip</Permission>
        <Permission Cooldown="15">heal</Permission>
      </Permissions>
    </Group>
  </Groups>
</RocketPermissions>
`;

const previewPluginState: {
  frameworks: PluginFrameworkStatus;
  pluginsByInstance: Record<
    string,
    {
      plugins: PluginWorkspaceSnapshot['plugins'];
      libraries: PluginWorkspaceSnapshot['libraries'];
      configs: Record<string, { framework: string; format: string; content: string }>;
      permissions: RocketPermissionsDocument;
    }
  >;
} = {
  frameworks: {
    rocketInstalled: true,
    rocketAvailableInExtras: true,
    openmodInstalled: true,
    modulesDir: 'C:\\SteamLibrary\\steamapps\\common\\U3DS\\Modules',
  },
  pluginsByInstance: {
    'Survival-Alpha': {
      plugins: [
        {
          fileName: 'Uconomy.dll',
          name: 'Uconomy',
          framework: 'rocket',
          enabled: true,
          sizeBytes: 49152,
          path: 'Rocket/Plugins/Uconomy.dll',
        },
        {
          fileName: 'Kits.dll',
          name: 'Kits',
          framework: 'rocket',
          enabled: true,
          sizeBytes: 36864,
          path: 'Rocket/Plugins/Kits.dll',
        },
        {
          fileName: 'TPA.dll.disabled',
          name: 'TPA',
          framework: 'rocket',
          enabled: false,
          sizeBytes: 24576,
          path: 'Rocket/Plugins/TPA.dll.disabled',
        },
        {
          fileName: 'OpenMod.SamplePlugin.dll',
          name: 'OpenMod.SamplePlugin',
          framework: 'openmod',
          enabled: true,
          sizeBytes: 61440,
          path: 'openmod/plugins/OpenMod.SamplePlugin.dll',
        },
      ],
      libraries: [
        {
          fileName: 'MySql.Data.dll',
          sizeBytes: 432128,
          path: 'Rocket/Libraries/MySql.Data.dll',
        },
      ],
      configs: {
        'Rocket/Permissions.config.xml': {
          framework: 'rocket',
          format: 'xml',
          content: DEFAULT_PREVIEW_PERMISSIONS_XML,
        },
        'Rocket/Plugins/Kits/Kits.configuration.xml': {
          framework: 'rocket',
          format: 'xml',
          content: `<?xml version="1.0" encoding="utf-8"?>\n<KitsConfiguration>\n  <GlobalCooldown>60</GlobalCooldown>\n  <Kits>\n    <Kit>\n      <Name>Starter</Name>\n      <Cooldown>300</Cooldown>\n    </Kit>\n  </Kits>\n</KitsConfiguration>\n`,
        },
        'openmod/openmod.yaml': {
          framework: 'openmod',
          format: 'yaml',
          content: `# OpenMod Configuration\nlogging:\n  level: Information\nnuget:\n  autoUpdatePackages: false\n`,
        },
      },
      permissions: {
        defaultGroup: 'default',
        groups: [
          {
            id: 'default',
            displayName: 'Guest',
            prefix: '',
            suffix: '',
            color: 'white',
            parentGroup: '',
            priority: 100,
            members: [],
            permissions: [
              { node: 'p', cooldown: 0 },
              { node: 'compass', cooldown: 0 },
              { node: 'kits', cooldown: 30 },
            ],
          },
          {
            id: 'vip',
            displayName: 'VIP',
            prefix: '[VIP] ',
            suffix: '',
            color: '#FF9900',
            parentGroup: 'default',
            priority: 50,
            members: ['76561198011223344'],
            permissions: [
              { node: 'kit.vip', cooldown: 0 },
              { node: 'heal', cooldown: 15 },
            ],
          },
        ],
        raw: DEFAULT_PREVIEW_PERMISSIONS_XML,
      },
    },
  },
};

function getPreviewPluginBucket(instance: string) {
  if (!previewPluginState.pluginsByInstance[instance]) {
    previewPluginState.pluginsByInstance[instance] = {
      plugins: [],
      libraries: [],
      configs: {
        'Rocket/Permissions.config.xml': {
          framework: 'rocket',
          format: 'xml',
          content: DEFAULT_PREVIEW_PERMISSIONS_XML,
        },
      },
      permissions: structuredClone(
        previewPluginState.pluginsByInstance['Survival-Alpha'].permissions,
      ),
    };
  }
  return previewPluginState.pluginsByInstance[instance];
}

function nowTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

// =============================================================================
// Unified Public API
// =============================================================================
export const api = {
  async pickDirectory(defaultPath?: string): Promise<string | null> {
    if (!isTauriRuntime()) {
      return defaultPath ?? 'C:\\SteamLibrary\\steamapps\\common\\U3DS';
    }
    const selected = await openDialog({
      directory: true,
      multiple: false,
      defaultPath,
      title: 'Select Unturned Dedicated Server (U3DS) Folder',
    });
    return typeof selected === 'string' ? selected : null;
  },

  async pickPluginFiles(acceptZip = true): Promise<string[]> {
    if (!isTauriRuntime()) {
      return ['CustomPlugin.dll'];
    }
    const extensions = acceptZip ? ['dll', 'zip'] : ['dll'];
    const selected = await openDialog({
      directory: false,
      multiple: true,
      title: acceptZip ? 'Select Plugin Files (.dll or .zip)' : 'Select Library DLL Files (.dll)',
      filters: [{ name: acceptZip ? 'Plugins (.dll, .zip)' : 'Libraries (.dll)', extensions }],
    });
    if (Array.isArray(selected)) return selected;
    if (typeof selected === 'string') return [selected];
    return [];
  },

  async getSettings(): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke<AppSettings>('get_settings');
    return structuredClone(previewState.settings);
  },

  async updateSettings(newSettings: AppSettings): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke<AppSettings>('update_settings', { newSettings });
    previewState.settings = structuredClone(newSettings);
    return structuredClone(previewState.settings);
  },

  async autoDetectU3ds(): Promise<AppSettings> {
    if (isTauriRuntime()) return invoke<AppSettings>('auto_detect_u3ds_cmd');
    return structuredClone(previewState.settings);
  },

  async detectSteamCmd(): Promise<SteamCmdStatus> {
    if (isTauriRuntime()) return invoke<SteamCmdStatus>('detect_steamcmd_cmd');
    return {
      installed: Boolean(previewState.settings.steamcmdPath),
      path: previewState.settings.steamcmdPath,
      u3dsInstalled: true,
      serverExecutable: `${previewState.settings.u3dsRoot}\\Unturned.exe`,
      running: false,
    };
  },

  async downloadSteamCmd(): Promise<string> {
    if (isTauriRuntime()) return invoke<string>('download_steamcmd_cmd');
    const fakePath = `${previewState.settings.u3dsRoot}\\steamcmd\\steamcmd.exe`;
    previewListeners.steamcmd.forEach((cb) =>
      cb({ stage: 'downloading', progress: 50, line: 'Downloading steamcmd.zip...', finished: false, success: null }),
    );
    await new Promise((r) => setTimeout(r, 300));
    previewState.settings.steamcmdPath = fakePath;
    previewListeners.steamcmd.forEach((cb) =>
      cb({ stage: 'complete', progress: 100, line: `SteamCMD ready at ${fakePath}`, finished: true, success: true }),
    );
    return fakePath;
  },

  async runSteamCmdUpdate(validate: boolean): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('run_steamcmd_update_cmd', { validate });
    previewListeners.steamcmd.forEach((cb) =>
      cb({
        stage: 'running',
        progress: 45,
        line: `steamcmd +login anonymous +app_update 1110390 ${validate ? 'validate ' : ''}+quit (Preview)`,
        finished: false,
        success: null,
      }),
    );
    await new Promise((r) => setTimeout(r, 400));
    previewListeners.steamcmd.forEach((cb) =>
      cb({
        stage: 'complete',
        progress: 100,
        line: 'AppID 1110390 update complete (Preview).',
        finished: true,
        success: true,
      }),
    );
  },

  async cancelSteamCmd(): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('cancel_steamcmd_cmd');
  },

  async listInstances(): Promise<ServerInstanceInfo[]> {
    if (isTauriRuntime()) return invoke<ServerInstanceInfo[]>('list_instances');
    return Object.values(previewState.instances).map((item) => structuredClone(item.info));
  },

  async createInstance(name: string): Promise<ServerInstanceInfo[]> {
    if (isTauriRuntime()) return invoke<ServerInstanceInfo[]>('create_instance', { name });
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Server name cannot be empty.');
    if (previewState.instances[trimmed]) throw new Error(`Instance '${trimmed}' already exists.`);
    previewState.instances[trimmed] = {
      info: {
        name: trimmed,
        path: `${previewState.settings.u3dsRoot}\\Servers\\${trimmed}`,
        status: 'Offline',
        hostingMode: 'LanServer',
        serverCode: null,
        fakeIp: null,
        displayName: trimmed,
        map: 'PEI',
        maxplayers: 24,
      },
      commandsRaw: DEFAULT_PREVIEW_COMMANDS.replace(/Survival Alpha \(Relay\)/g, trimmed),
      configRaw: DEFAULT_PREVIEW_CONFIG,
      workshopRaw: DEFAULT_PREVIEW_WORKSHOP,
      aux: makeAux([], [], []),
      players: [],
      logs: [],
    };
    return this.listInstances();
  },

  async cloneInstance(
    sourceName: string,
    targetName: string,
    includeWorld = false,
  ): Promise<ServerInstanceInfo[]> {
    if (isTauriRuntime()) {
      return invoke<ServerInstanceInfo[]>('clone_instance', {
        sourceName,
        targetName,
        includeWorld,
      });
    }
    const src = previewState.instances[sourceName];
    if (!src) throw new Error(`Source '${sourceName}' not found.`);
    const target = targetName.trim();
    if (!target || previewState.instances[target]) throw new Error('Invalid target name.');
    previewState.instances[target] = {
      info: {
        ...structuredClone(src.info),
        name: target,
        status: 'Offline',
        serverCode: null,
        fakeIp: null,
        path: `${previewState.settings.u3dsRoot}\\Servers\\${target}`,
      },
      commandsRaw: src.commandsRaw,
      configRaw: src.configRaw,
      workshopRaw: src.workshopRaw,
      aux: structuredClone(src.aux),
      players: [],
      logs: [],
    };
    return this.listInstances();
  },

  async renameInstance(oldName: string, newName: string): Promise<ServerInstanceInfo[]> {
    if (isTauriRuntime()) {
      return invoke<ServerInstanceInfo[]>('rename_instance', { oldName, newName });
    }
    const src = previewState.instances[oldName];
    if (!src) throw new Error(`Instance '${oldName}' not found.`);
    const target = newName.trim();
    if (!target || previewState.instances[target]) throw new Error('Invalid new name.');
    delete previewState.instances[oldName];
    src.info.name = target;
    previewState.instances[target] = src;
    return this.listInstances();
  },

  async deleteInstance(name: string): Promise<ServerInstanceInfo[]> {
    if (isTauriRuntime()) return invoke<ServerInstanceInfo[]>('delete_instance', { name });
    delete previewState.instances[name];
    return this.listInstances();
  },

  async setHostingMode(instance: string, mode: HostingMode): Promise<AppSettings> {
    if (isTauriRuntime()) {
      return invoke<AppSettings>('set_instance_hosting_mode', { instance, mode });
    }
    previewState.settings.instanceModes[instance] = mode;
    if (previewState.instances[instance]) {
      previewState.instances[instance].info.hostingMode = mode;
    }
    return structuredClone(previewState.settings);
  },

  async startServer(instance: string): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('start_server', { instance });
    const item = previewState.instances[instance];
    if (!item) return;
    item.info.status = 'Starting';
    previewListeners.status.forEach((cb) => cb({ instance, status: 'Starting' }));
    const emitLine = (stream: string, level: string, text: string) => {
      const ev: ConsoleLineEvent = { instance, timestamp: nowTime(), stream, level, text };
      item.logs.push(ev);
      previewListeners.console.forEach((cb) => cb(ev));
    };
    emitLine('system', 'system', `Launching mock U3DS (+${item.info.hostingMode}/${instance})...`);
    setTimeout(() => {
      emitLine('stdout', 'info', `Loading level: 100% (${item.info.map ?? 'PEI'})`);
      const code = '90184726193847561';
      item.info.serverCode = code;
      item.info.status = 'Online';
      emitLine('stdout', 'code', `Server Code: ${code}`);
      if (item.info.hostingMode === 'InternetServer') {
        item.info.fakeIp = '169.254.42.19:27015';
        emitLine('stdout', 'info', 'Using Steam Datagram Relay FakeIP: 169.254.42.19:27015');
        previewListeners.fakeIp.forEach((cb) => cb({ instance, fakeIp: item.info.fakeIp }));
      }
      previewListeners.code.forEach((cb) => cb({ instance, serverCode: code }));
      previewListeners.status.forEach((cb) => cb({ instance, status: 'Online' }));
      item.players = [
        { steamId: '76561198011223344', name: 'SurvivorAlex', connectedAtMs: Date.now() },
        { steamId: '76561198055667788', name: 'RangerKai', connectedAtMs: Date.now() },
      ];
      previewListeners.players.forEach((cb) =>
        cb({ instance, players: structuredClone(item.players) }),
      );
    }, 350);
  },

  async stopServer(instance: string): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('stop_server', { instance });
    const item = previewState.instances[instance];
    if (!item) return;
    item.info.status = 'Offline';
    item.info.serverCode = null;
    item.info.fakeIp = null;
    item.players = [];
    const ev: ConsoleLineEvent = {
      instance,
      timestamp: nowTime(),
      stream: 'stdout',
      level: 'info',
      text: '[U3DS] Server shutdown complete.',
    };
    item.logs.push(ev);
    previewListeners.console.forEach((cb) => cb(ev));
    previewListeners.code.forEach((cb) => cb({ instance, serverCode: null }));
    previewListeners.fakeIp.forEach((cb) => cb({ instance, fakeIp: null }));
    previewListeners.players.forEach((cb) => cb({ instance, players: [] }));
    previewListeners.status.forEach((cb) => cb({ instance, status: 'Offline' }));
  },

  async restartServer(instance: string): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('restart_server', { instance });
    await this.stopServer(instance);
    await this.startServer(instance);
  },

  async saveServer(instance: string): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('save_server', { instance });
    return this.sendServerCommand(instance, 'save');
  },

  async sendServerCommand(instance: string, command: string): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('send_server_command', { instance, command });
    const item = previewState.instances[instance];
    if (!item || item.info.status === 'Offline') {
      throw new Error(`Server '${instance}' is offline.`);
    }
    const cmdEv: ConsoleLineEvent = {
      instance,
      timestamp: nowTime(),
      stream: 'command',
      level: 'command',
      text: `> ${command}`,
    };
    const resEv: ConsoleLineEvent = {
      instance,
      timestamp: nowTime(),
      stream: 'stdout',
      level: 'info',
      text: `[U3DS] Executed command: ${command}`,
    };
    item.logs.push(cmdEv, resEv);
    previewListeners.console.forEach((cb) => cb(cmdEv));
    previewListeners.console.forEach((cb) => cb(resEv));

    const trimmed = command.trim();
    const spaceIdx = trimmed.search(/\s/);
    const verb = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
    const rest = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx).trim();
    if (verb === 'players') {
      previewListeners.players.forEach((cb) =>
        cb({ instance, players: structuredClone(item.players) }),
      );
    } else if ((verb === 'kick' || verb === 'ban') && rest) {
      const target = rest.split(/\s+/)[0].toLowerCase();
      const before = item.players.length;
      item.players = item.players.filter(
        (p) => p.steamId !== target && p.name.toLowerCase() !== target,
      );
      if (item.players.length !== before) {
        previewListeners.players.forEach((cb) =>
          cb({ instance, players: structuredClone(item.players) }),
        );
      }
    }
  },

  async getConnectedPlayers(instance: string): Promise<ConnectedPlayer[]> {
    if (isTauriRuntime()) return invoke<ConnectedPlayer[]>('get_connected_players', { instance });
    return structuredClone(previewState.instances[instance]?.players ?? []);
  },

  async getConsoleLogs(instance: string): Promise<ConsoleLineEvent[]> {
    if (isTauriRuntime()) return invoke<ConsoleLineEvent[]>('get_console_logs', { instance });
    return structuredClone(previewState.instances[instance]?.logs ?? []);
  },

  async clearConsoleLogs(instance: string): Promise<void> {
    if (isTauriRuntime()) return invoke<void>('clear_console_logs', { instance });
    if (previewState.instances[instance]) {
      previewState.instances[instance].logs = [];
    }
  },

  async readCommandsDat(instance: string): Promise<CommandsDocument> {
    if (isTauriRuntime()) return invoke<CommandsDocument>('read_commands_dat', { instance });
    return previewParseCommands(
      previewState.instances[instance]?.commandsRaw ?? DEFAULT_PREVIEW_COMMANDS,
    );
  },

  async previewCommandsRaw(existingRaw: string, form: CommandsForm): Promise<CommandsDocument> {
    if (isTauriRuntime()) return invoke<CommandsDocument>('preview_commands_raw', { existingRaw, form });
    const raw = previewApplyCommands(existingRaw, form);
    return previewParseCommands(raw);
  },

  async saveCommandsForm(
    instance: string,
    form: CommandsForm,
    existingRaw?: string,
  ): Promise<CommandsDocument> {
    if (isTauriRuntime()) {
      return invoke<CommandsDocument>('save_commands_form', {
        instance,
        form,
        existingRaw: existingRaw ?? null,
      });
    }
    const item = previewState.instances[instance];
    const base = existingRaw ?? item?.commandsRaw ?? DEFAULT_PREVIEW_COMMANDS;
    const raw = previewApplyCommands(base, form);
    if (item) {
      item.commandsRaw = raw;
      item.info.displayName = form.name || null;
      item.info.map = form.map || null;
      item.info.maxplayers = form.maxplayers;
    }
    return previewParseCommands(raw);
  },

  async saveCommandsRaw(instance: string, raw: string): Promise<CommandsDocument> {
    if (isTauriRuntime()) return invoke<CommandsDocument>('save_commands_raw', { instance, raw });
    const parsed = previewParseCommands(raw);
    const item = previewState.instances[instance];
    if (item) {
      item.commandsRaw = raw;
      item.info.displayName = parsed.form.name || null;
      item.info.map = parsed.form.map || null;
      item.info.maxplayers = parsed.form.maxplayers;
    }
    return parsed;
  },

  async readConfigTxt(instance: string): Promise<ConfigDocument> {
    if (isTauriRuntime()) return invoke<ConfigDocument>('read_config_txt', { instance });
    return previewParseConfig(previewState.instances[instance]?.configRaw ?? DEFAULT_PREVIEW_CONFIG);
  },

  async auditServerConfig(instance: string): Promise<ConfigAuditReport> {
    if (isTauriRuntime()) return invoke<ConfigAuditReport>('audit_server_config', { instance });
    const item = previewState.instances[instance];
    if (!item) throw new Error(`Instance '${instance}' not found.`);
    return previewAudit(item);
  },

  async populateMissingConfigKeys(instance: string): Promise<ConfigDocument> {
    if (isTauriRuntime()) {
      return invoke<ConfigDocument>('populate_missing_config_keys', { instance });
    }
    const item = previewState.instances[instance];
    const populated = previewPopulateMissing(item?.configRaw ?? DEFAULT_PREVIEW_CONFIG);
    if (item) item.configRaw = populated;
    return previewParseConfig(populated);
  },

  async migrateLegacyConfigJson(instance: string): Promise<ConfigDocument> {
    if (isTauriRuntime()) {
      return invoke<ConfigDocument>('migrate_legacy_config_json', { instance });
    }
    return this.populateMissingConfigKeys(instance);
  },

  async readAuxDatFiles(instance: string): Promise<AuxDatFiles> {
    if (isTauriRuntime()) return invoke<AuxDatFiles>('read_aux_dat_files', { instance });
    return structuredClone(previewState.instances[instance]?.aux ?? makeAux([], [], []));
  },

  async saveAuxDatFile(
    instance: string,
    kind: 'admins' | 'whitelist' | 'blacklist',
    entries: string[],
  ): Promise<AuxDatFiles> {
    if (isTauriRuntime()) {
      return invoke<AuxDatFiles>('save_aux_dat_file', { instance, kind, entries });
    }
    const item = previewState.instances[instance];
    if (!item) throw new Error(`Instance '${instance}' not found.`);
    const cleaned = entries.map((e) => e.trim()).filter(Boolean);
    const nameMap = {
      admins: 'Admins.dat',
      whitelist: 'Whitelist.dat',
      blacklist: 'Blacklist.dat',
    };
    item.aux[kind] = { name: nameMap[kind], entries: cleaned, raw: cleaned.join('\n') };
    return structuredClone(item.aux);
  },

  async saveConfigUpdates(
    instance: string,
    updates: ConfigFieldUpdate[],
    existingRaw?: string,
  ): Promise<ConfigDocument> {
    if (isTauriRuntime()) {
      return invoke<ConfigDocument>('save_config_updates', {
        instance,
        updates,
        existingRaw: existingRaw ?? null,
      });
    }
    const item = previewState.instances[instance];
    const updated = previewApplyConfig(existingRaw ?? item?.configRaw ?? DEFAULT_PREVIEW_CONFIG, updates);
    if (item) item.configRaw = updated;
    return previewParseConfig(updated);
  },

  async saveConfigRaw(instance: string, raw: string): Promise<ConfigDocument> {
    if (isTauriRuntime()) return invoke<ConfigDocument>('save_config_raw', { instance, raw });
    const item = previewState.instances[instance];
    if (item) item.configRaw = raw;
    return previewParseConfig(raw);
  },

  async readWorkshopConfig(instance: string): Promise<WorkshopDocument> {
    if (isTauriRuntime()) return invoke<WorkshopDocument>('read_workshop_config', { instance });
    const raw = previewState.instances[instance]?.workshopRaw ?? DEFAULT_PREVIEW_WORKSHOP;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const fileIds = Array.isArray(obj.File_IDs) ? (obj.File_IDs as number[]) : [];
    const extraKeys = Object.keys(obj).filter((k) => k !== 'File_IDs');
    return { fileIds, raw, extraKeys };
  },

  async addWorkshopItems(instance: string, input: string): Promise<WorkshopDocument> {
    if (isTauriRuntime()) return invoke<WorkshopDocument>('add_workshop_items', { instance, input });
    const doc = await this.readWorkshopConfig(instance);
    const obj = JSON.parse(doc.raw) as Record<string, unknown>;
    const tokens = input.trim().split(/[\s,;]+/).filter(Boolean);
    const ids = [...doc.fileIds];
    for (const tok of tokens) {
      let idNum: number | null = null;
      if (/^\d+$/.test(tok)) idNum = Number(tok);
      else {
        const m = tok.match(/[?&]id=(\d{5,15})/i);
        if (m) idNum = Number(m[1]);
      }
      if (!idNum) throw new Error(`Could not extract Workshop ID from '${tok}'.`);
      if (!ids.includes(idNum)) ids.push(idNum);
    }
    obj.File_IDs = ids;
    const nextRaw = `${JSON.stringify(obj, null, 2)}\n`;
    if (previewState.instances[instance]) {
      previewState.instances[instance].workshopRaw = nextRaw;
    }
    return this.readWorkshopConfig(instance);
  },

  async removeWorkshopItem(instance: string, id: number): Promise<WorkshopDocument> {
    if (isTauriRuntime()) return invoke<WorkshopDocument>('remove_workshop_item', { instance, id });
    const doc = await this.readWorkshopConfig(instance);
    const obj = JSON.parse(doc.raw) as Record<string, unknown>;
    obj.File_IDs = doc.fileIds.filter((x) => x !== id);
    const nextRaw = `${JSON.stringify(obj, null, 2)}\n`;
    if (previewState.instances[instance]) {
      previewState.instances[instance].workshopRaw = nextRaw;
    }
    return this.readWorkshopConfig(instance);
  },

  async saveWorkshopRaw(instance: string, raw: string): Promise<WorkshopDocument> {
    if (isTauriRuntime()) return invoke<WorkshopDocument>('save_workshop_raw', { instance, raw });
    JSON.parse(raw);
    if (previewState.instances[instance]) {
      previewState.instances[instance].workshopRaw = raw;
    }
    return this.readWorkshopConfig(instance);
  },

  async indexServerAssets(instance: string, forceRefresh = false): Promise<AssetCatalogIndex> {
    if (isTauriRuntime()) {
      return invoke<AssetCatalogIndex>('index_server_assets', { instance, forceRefresh });
    }
    const previewAssets: IndexedAsset[] = [
      {
        key: 'guid:11111111111111111111111111111111',
        id: 363,
        guid: '11111111111111111111111111111111',
        name: 'Maplestrike',
        description: 'Canadian military assault rifle chambered in Ranger/Military ammo.',
        kind: 'Item',
        assetType: 'Gun',
        rarity: 'Rare',
        slot: 'Primary',
        size: '5x2',
        paintColor: null,
        isPro: false,
        sourceKind: 'Vanilla',
        sourceLabel: 'Vanilla',
        workshopId: null,
        relativePath: 'Bundles/Items/Guns/Maplestrike/Maplestrike.dat',
      },
      {
        key: 'guid:22222222222222222222222222222222',
        id: 15,
        guid: '22222222222222222222222222222222',
        name: 'Medkit',
        description: 'Restores health and stops bleeding.',
        kind: 'Item',
        assetType: 'Medical',
        rarity: 'Uncommon',
        slot: null,
        size: '2x2',
        paintColor: null,
        isPro: false,
        sourceKind: 'Vanilla',
        sourceLabel: 'Vanilla',
        workshopId: null,
        relativePath: 'Bundles/Items/Medical/Medkit/Medkit.dat',
      },
      {
        key: 'guid:33333333333333333333333333333333',
        id: 53,
        guid: '33333333333333333333333333333333',
        name: 'APC (Forest)',
        description: 'Armored amphibious personnel carrier.',
        kind: 'Vehicle',
        assetType: 'Vehicle Variant',
        rarity: 'Legendary',
        slot: null,
        size: null,
        paintColor: '#437c44',
        isPro: false,
        sourceKind: 'Vanilla',
        sourceLabel: 'Vanilla',
        workshopId: null,
        relativePath: 'Bundles/Vehicles/Redirectors/APC/APC_Forest.asset',
      },
      {
        key: 'guid:44444444444444444444444444444444',
        id: 5,
        guid: '44444444444444444444444444444444',
        name: 'Bear',
        description: 'Aggressive wildlife found in forests.',
        kind: 'Animal',
        assetType: 'Animal',
        rarity: 'Common',
        slot: null,
        size: null,
        paintColor: null,
        isPro: false,
        sourceKind: 'Vanilla',
        sourceLabel: 'Vanilla',
        workshopId: null,
        relativePath: 'Bundles/Animals/Bear/Bear.dat',
      },
      {
        key: 'guid:55555555555555555555555555555555',
        id: null,
        guid: '55555555555555555555555555555555',
        name: 'Tactical Rail Repeater',
        description: 'Sample GUID-only Workshop weapon (preview mode).',
        kind: 'Item',
        assetType: 'Gun',
        rarity: 'Mythical',
        slot: 'Primary',
        size: '5x2',
        paintColor: null,
        isPro: false,
        sourceKind: 'Workshop',
        sourceLabel: 'Workshop #2136497468',
        workshopId: 2136497468,
        relativePath: `Servers/${instance}/Workshop/Steam/content/304930/2136497468/TacticalRail.asset`,
      },
    ];
    return {
      assets: previewAssets,
      sources: [
        { label: 'Vanilla', kind: 'Vanilla', workshopId: null, count: 4 },
        { label: 'Workshop #2136497468', kind: 'Workshop', workshopId: 2136497468, count: 1 },
      ],
      scannedRoots: ['Bundles/Items', 'Bundles/Vehicles', 'Bundles/Animals'],
      pendingWorkshopIds: [2483365750],
      itemCount: 3,
      vehicleCount: 1,
      animalCount: 1,
      modAssetCount: 1,
      scanDurationMs: 12,
      usedFallbackCatalog: true,
    };
  },

  async scanPluginWorkspace(instance: string): Promise<PluginWorkspaceSnapshot> {
    if (isTauriRuntime()) {
      return invoke<PluginWorkspaceSnapshot>('scan_plugin_workspace_cmd', { instance });
    }
    const b = getPreviewPluginBucket(instance);
    return {
      frameworks: structuredClone(previewPluginState.frameworks),
      plugins: structuredClone(b.plugins),
      libraries: structuredClone(b.libraries),
      configFiles: Object.entries(b.configs).map(([id, meta]) => ({
        id,
        label: id,
        framework: meta.framework,
        format: meta.format,
      })),
    };
  },

  async installRocket(): Promise<PluginFrameworkStatus> {
    if (isTauriRuntime()) return invoke<PluginFrameworkStatus>('install_rocket_cmd');
    previewPluginState.frameworks.rocketInstalled = true;
    return structuredClone(previewPluginState.frameworks);
  },

  async uninstallRocket(): Promise<PluginFrameworkStatus> {
    if (isTauriRuntime()) return invoke<PluginFrameworkStatus>('uninstall_rocket_cmd');
    previewPluginState.frameworks.rocketInstalled = false;
    return structuredClone(previewPluginState.frameworks);
  },

  async installOpenMod(): Promise<PluginFrameworkStatus> {
    if (isTauriRuntime()) return invoke<PluginFrameworkStatus>('install_openmod_cmd');
    previewPluginState.frameworks.openmodInstalled = true;
    return structuredClone(previewPluginState.frameworks);
  },

  async uninstallOpenMod(): Promise<PluginFrameworkStatus> {
    if (isTauriRuntime()) return invoke<PluginFrameworkStatus>('uninstall_openmod_cmd');
    previewPluginState.frameworks.openmodInstalled = false;
    return structuredClone(previewPluginState.frameworks);
  },

  async importPluginFiles(
    instance: string,
    framework: 'rocket' | 'openmod',
    filePaths: string[],
  ): Promise<PluginWorkspaceSnapshot> {
    if (isTauriRuntime()) {
      return invoke<PluginWorkspaceSnapshot>('import_plugin_files_cmd', {
        instance,
        framework,
        filePaths,
      });
    }
    const b = getPreviewPluginBucket(instance);
    for (const p of filePaths) {
      const fname = p.split(/[\\/]/).pop() ?? 'Custom.dll';
      const name = fname.replace(/\.dll$/i, '');
      if (!b.plugins.some((x) => x.fileName === fname && x.framework === framework)) {
        b.plugins.push({
          fileName: fname,
          name,
          framework,
          enabled: true,
          sizeBytes: 32768,
          path: `${framework}/${fname}`,
        });
      }
    }
    return this.scanPluginWorkspace(instance);
  },

  async importLibraryFiles(
    instance: string,
    filePaths: string[],
  ): Promise<PluginWorkspaceSnapshot> {
    if (isTauriRuntime()) {
      return invoke<PluginWorkspaceSnapshot>('import_library_files_cmd', {
        instance,
        filePaths,
      });
    }
    const b = getPreviewPluginBucket(instance);
    for (const p of filePaths) {
      const fname = p.split(/[\\/]/).pop() ?? 'Dep.dll';
      if (!b.libraries.some((x) => x.fileName === fname)) {
        b.libraries.push({ fileName: fname, sizeBytes: 65536, path: `Rocket/Libraries/${fname}` });
      }
    }
    return this.scanPluginWorkspace(instance);
  },

  async togglePlugin(
    instance: string,
    framework: string,
    fileName: string,
    enable: boolean,
  ): Promise<PluginWorkspaceSnapshot> {
    if (isTauriRuntime()) {
      return invoke<PluginWorkspaceSnapshot>('toggle_plugin_cmd', {
        instance,
        framework,
        fileName,
        enable,
      });
    }
    const b = getPreviewPluginBucket(instance);
    const target = b.plugins.find((p) => p.framework === framework && p.fileName === fileName);
    if (target) {
      target.enabled = enable;
      target.fileName = enable
        ? target.fileName.replace(/\.disabled$/i, '')
        : `${target.fileName}.disabled`;
    }
    return this.scanPluginWorkspace(instance);
  },

  async deletePlugin(
    instance: string,
    framework: string,
    fileName: string,
  ): Promise<PluginWorkspaceSnapshot> {
    if (isTauriRuntime()) {
      return invoke<PluginWorkspaceSnapshot>('delete_plugin_cmd', {
        instance,
        framework,
        fileName,
      });
    }
    const b = getPreviewPluginBucket(instance);
    b.plugins = b.plugins.filter((p) => !(p.framework === framework && p.fileName === fileName));
    return this.scanPluginWorkspace(instance);
  },

  async deleteLibrary(instance: string, fileName: string): Promise<PluginWorkspaceSnapshot> {
    if (isTauriRuntime()) {
      return invoke<PluginWorkspaceSnapshot>('delete_library_cmd', { instance, fileName });
    }
    const b = getPreviewPluginBucket(instance);
    b.libraries = b.libraries.filter((l) => l.fileName !== fileName);
    return this.scanPluginWorkspace(instance);
  },

  async readPluginConfigFile(instance: string, relPath: string): Promise<string> {
    if (isTauriRuntime()) {
      return invoke<string>('read_plugin_config_file_cmd', { instance, relPath });
    }
    return getPreviewPluginBucket(instance).configs[relPath]?.content ?? '';
  },

  async savePluginConfigFile(instance: string, relPath: string, content: string): Promise<void> {
    if (isTauriRuntime()) {
      return invoke<void>('save_plugin_config_file_cmd', { instance, relPath, content });
    }
    const b = getPreviewPluginBucket(instance);
    if (b.configs[relPath]) {
      b.configs[relPath].content = content;
    }
  },

  async readRocketPermissions(instance: string): Promise<RocketPermissionsDocument> {
    if (isTauriRuntime()) {
      return invoke<RocketPermissionsDocument>('read_rocket_permissions_cmd', { instance });
    }
    return structuredClone(getPreviewPluginBucket(instance).permissions);
  },

  async saveRocketPermissions(
    instance: string,
    defaultGroup: string,
    groups: RocketPermissionGroup[],
  ): Promise<RocketPermissionsDocument> {
    if (isTauriRuntime()) {
      return invoke<RocketPermissionsDocument>('save_rocket_permissions_cmd', {
        instance,
        defaultGroup,
        groups,
      });
    }
    const b = getPreviewPluginBucket(instance);
    b.permissions = {
      defaultGroup,
      groups: structuredClone(groups),
      raw: b.permissions.raw,
    };
    return structuredClone(b.permissions);
  },

  async saveRocketPermissionsRaw(
    instance: string,
    raw: string,
  ): Promise<RocketPermissionsDocument> {
    if (isTauriRuntime()) {
      return invoke<RocketPermissionsDocument>('save_rocket_permissions_raw_cmd', {
        instance,
        raw,
      });
    }
    const b = getPreviewPluginBucket(instance);
    b.permissions = { ...b.permissions, raw };
    return structuredClone(b.permissions);
  },

  async onConsoleLine(cb: (payload: ConsoleLineEvent) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<ConsoleLineEvent>('u3ds://console-line', (e) => cb(e.payload));
    previewListeners.console.add(cb);
    return () => previewListeners.console.delete(cb);
  },

  async onStatusChanged(cb: (payload: StatusChangedEvent) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<StatusChangedEvent>('u3ds://status-changed', (e) => cb(e.payload));
    previewListeners.status.add(cb);
    return () => previewListeners.status.delete(cb);
  },

  async onServerCode(cb: (payload: ServerCodeEvent) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<ServerCodeEvent>('u3ds://server-code', (e) => cb(e.payload));
    previewListeners.code.add(cb);
    return () => previewListeners.code.delete(cb);
  },

  async onFakeIp(cb: (payload: FakeIpEvent) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<FakeIpEvent>('u3ds://fake-ip', (e) => cb(e.payload));
    previewListeners.fakeIp.add(cb);
    return () => previewListeners.fakeIp.delete(cb);
  },

  async onPlayersChanged(cb: (payload: PlayersChangedEvent) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) {
      return listen<PlayersChangedEvent>('u3ds://players-changed', (e) => cb(e.payload));
    }
    previewListeners.players.add(cb);
    return () => previewListeners.players.delete(cb);
  },

  async onSteamCmdProgress(cb: (payload: SteamCmdEvent) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<SteamCmdEvent>('u3ds://steamcmd-progress', (e) => cb(e.payload));
    previewListeners.steamcmd.add(cb);
    return () => previewListeners.steamcmd.delete(cb);
  },
};
