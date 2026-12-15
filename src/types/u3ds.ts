export type HostingMode = 'LanServer' | 'InternetServer';

export type ServerStatus = 'Offline' | 'Starting' | 'Online' | 'Stopping';

export type NavTab =
  | 'console'
  | 'players'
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
