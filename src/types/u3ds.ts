export type HostingMode = 'LanServer' | 'InternetServer';

export type ServerStatus = 'Offline' | 'Starting' | 'Online' | 'Stopping';

export type NavTab =
  | 'console'
  | 'players'
  | 'explorer'
  | 'plugins'
  | 'commands'
  | 'config'
  | 'workshop'
  | 'steamcmd';

export interface AppSettings {
  u3dsRoot: string;
  steamcmdPath: string | null;
  mockMode: boolean;
  mockScriptPath: string | null;
  instanceModes: Record<string, HostingMode>;
}

export interface ServerInstanceInfo {
  name: string;
  path: string;
  status: ServerStatus;
  hostingMode: HostingMode;
  serverCode: string | null;
  fakeIp: string | null;
  displayName: string | null;
  map: string | null;
  maxplayers: number | null;
}

export interface CommandsForm {
  // Identity & Access
  name: string;
  password: string;
  maxplayers: number | null;
  queueSize: number | null;
  welcome: string;
  owner: string;
  map: string;

  // Rules & World
  mode: string;
  perspective: string;
  cycle: number | null;
  decay: number | null;
  loadout: string;

  // Networking & Moderation
  port: number | null;
  bind: string;
  gslt: string;
  chatrate: number | null;
  timeout: number | null;
  votify: string;

  // Standalone Boolean Flags
  pve: boolean;
  cheats: boolean;
  whitelisted: boolean;
  gold: boolean;
  hideAdmins: boolean;
  filter: boolean;
}

export interface CommandsDocument {
  form: CommandsForm;
  raw: string;
}

export interface ConfigFieldUpdate {
  sectionPath?: string[];
  key: string;
  value: string;
}

export interface ConfigDocument {
  raw: string;
  values: Record<string, string>;
  presentKeys: string[];
  sections: string[];
  format: 'flat' | 'legacy_nested' | 'legacy_json' | 'empty' | string;
}

export interface AuxDatFile {
  name: string;
  entries: string[];
  raw: string;
}

export interface AuxDatFiles {
  admins: AuxDatFile;
  whitelist: AuxDatFile;
  blacklist: AuxDatFile;
}

export interface ConfigAuditReport {
  configFormat: string;
  hasLegacyConfigJson: boolean;
  totalConfigSchemaKeys: number;
  presentConfigSchemaKeys: number;
  missingConfigKeys: string[];
  missingRecommendedCommands: string[];
  activeFlags: string[];
  inactiveFlags: string[];
  workshopValid: boolean;
  workshopError: string | null;
  auxFilesCreated: string[];
}

export interface WorkshopDocument {
  fileIds: number[];
  raw: string;
  extraKeys: string[];
}

export interface ConsoleLineEvent {
  instance: string;
  timestamp: string;
  stream: 'stdout' | 'stderr' | 'command' | 'system' | string;
  level: 'info' | 'warn' | 'error' | 'code' | 'command' | 'system' | string;
  text: string;
}

export interface StatusChangedEvent {
  instance: string;
  status: ServerStatus;
}

export interface ServerCodeEvent {
  instance: string;
  serverCode: string | null;
}

export interface FakeIpEvent {
  instance: string;
  fakeIp: string | null;
}

export interface ConnectedPlayer {
  steamId: string;
  name: string;
  connectedAtMs: number;
}

export interface PlayersChangedEvent {
  instance: string;
  players: ConnectedPlayer[];
}

export interface SteamCmdStatus {
  installed: boolean;
  path: string | null;
  u3dsInstalled: boolean;
  serverExecutable: string | null;
  running: boolean;
}

export interface SteamCmdEvent {
  stage: string;
  progress: number | null;
  line: string;
  finished: boolean;
  success: boolean | null;
}

export interface PluginFrameworkStatus {
  rocketInstalled: boolean;
  rocketAvailableInExtras: boolean;
  openmodInstalled: boolean;
  modulesDir: string;
}

export interface InstalledPlugin {
  fileName: string;
  name: string;
  framework: 'rocket' | 'openmod' | string;
  enabled: boolean;
  sizeBytes: number;
  path: string;
}

export interface InstalledLibrary {
  fileName: string;
  sizeBytes: number;
  path: string;
}

export interface PluginConfigFile {
  id: string;
  label: string;
  framework: 'rocket' | 'openmod' | string;
  format: 'xml' | 'yaml' | 'json' | string;
}

export interface PluginWorkspaceSnapshot {
  frameworks: PluginFrameworkStatus;
  plugins: InstalledPlugin[];
  libraries: InstalledLibrary[];
  configFiles: PluginConfigFile[];
}

export interface RocketPermissionEntry {
  node: string;
  cooldown: number;
}

export interface RocketPermissionGroup {
  id: string;
  displayName: string;
  prefix: string;
  suffix: string;
  color: string;
  parentGroup: string;
  priority: number;
  members: string[];
  permissions: RocketPermissionEntry[];
}

export interface RocketPermissionsDocument {
  defaultGroup: string;
  groups: RocketPermissionGroup[];
  raw: string;
}

export type AssetKind = 'Item' | 'Vehicle' | 'Animal';

export type AssetSourceKind = 'Vanilla' | 'Workshop' | 'Map' | 'ServerCustom';

export interface IndexedAsset {
  key: string;
  id: number | null;
  guid: string | null;
  name: string;
  description: string | null;
  kind: AssetKind;
  assetType: string;
  rarity: string;
  slot: string | null;
  size: string | null;
  paintColor: string | null;
  isPro: boolean;
  sourceKind: AssetSourceKind;
  sourceLabel: string;
  workshopId: number | null;
  relativePath: string;
}

export interface AssetSourceSummary {
  label: string;
  kind: AssetSourceKind;
  workshopId: number | null;
  count: number;
}

export interface AssetCatalogIndex {
  assets: IndexedAsset[];
  sources: AssetSourceSummary[];
  scannedRoots: string[];
  pendingWorkshopIds: number[];
  itemCount: number;
  vehicleCount: number;
  animalCount: number;
  modAssetCount: number;
  scanDurationMs: number;
  usedFallbackCatalog: boolean;
}
