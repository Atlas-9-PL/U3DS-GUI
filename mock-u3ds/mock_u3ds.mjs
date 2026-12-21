#!/usr/bin/env node
/**
 * Mock Unturned Dedicated Server (U3DS) CLI script for testing the U3DS GUI Manager
 * without downloading the full Steam app (1110390).
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const args = process.argv.slice(2);
let mode = 'LanServer';
let serverName = 'Default';

for (const arg of args) {
  if (arg.startsWith('+LanServer/')) {
    mode = 'LanServer';
    serverName = arg.slice('+LanServer/'.length) || 'Default';
  } else if (arg.startsWith('+InternetServer/')) {
    mode = 'InternetServer';
    serverName = arg.slice('+InternetServer/'.length) || 'Default';
  }
}

const cwd = process.cwd();
const commandsPath = path.join(cwd, 'Servers', serverName, 'Server', 'Commands.dat');
const configRootPath = path.join(cwd, 'Servers', serverName, 'Config.txt');
const configServerPath = path.join(cwd, 'Servers', serverName, 'Server', 'Config.txt');

function readCommandsSummary() {
  const summary = { name: serverName, map: 'PEI', maxplayers: '24', gslt: '' };
  if (!fs.existsSync(commandsPath)) return summary;
  const raw = fs.readFileSync(commandsPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
    const idx = trimmed.search(/\s/);
    const key = (idx === -1 ? trimmed : trimmed.slice(0, idx)).toLowerCase();
    const val = idx === -1 ? '' : trimmed.slice(idx).trim();
    if (key === 'name' && val) summary.name = val;
    if (key === 'map' && val) summary.map = val;
    if (key === 'maxplayers' && val) summary.maxplayers = val;
    if (key === 'gslt' && val) summary.gslt = val;
  }
  return summary;
}

function readUseFakeIp() {
  const target = fs.existsSync(configRootPath)
    ? configRootPath
    : fs.existsSync(configServerPath)
      ? configServerPath
      : null;
  if (!target) return false;
  const raw = fs.readFileSync(target, 'utf8');
  return /^\s*Use_FakeIP\s+true\b/im.test(raw);
}

function deterministicCode(name) {
  if (name === 'Default' || name === 'TestServer' || name === 'Survival-Alpha') {
    return '90184726193847561';
  }
  let hash = 90184726193847561n;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31n + BigInt(name.charCodeAt(i))) % 1000000000000000n;
  }
  return '90' + hash.toString().padStart(15, '0').slice(0, 15);
}

const cmdInfo = readCommandsSummary();
const useFakeIp = readUseFakeIp();
const serverCode = deterministicCode(serverName);

const onlinePlayers = [
  { name: 'SurvivorAlex', steamId: '76561198011223344' },
  { name: 'RangerKai', steamId: '76561198055667788' },
];

function log(line) {
  process.stdout.write(`${line}\n`);
}

log(`[U3DS-Mock] Starting Unturned Dedicated Server (AppID 1110390)...`);
log(`[U3DS-Mock] Mode: +${mode}/${serverName}`);
log(`[U3DS-Mock] Loaded Commands.dat -> Name="${cmdInfo.name}", Map="${cmdInfo.map}", Maxplayers=${cmdInfo.maxplayers}`);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function boot() {
  await sleep(100);
  log(`Loading level: 25% (${cmdInfo.map})`);
  await sleep(100);
  log(`Loading level: 50% (${cmdInfo.map})`);
  await sleep(100);
  log(`Loading level: 100% (${cmdInfo.map})`);

  if (mode === 'InternetServer') {
    if (useFakeIp) {
      log(`Using Steam Datagram Relay FakeIP: 169.254.42.19:27015`);
      if (!cmdInfo.gslt) {
        log(`[Warning] No GSLT configured in Commands.dat; server may not list in public Internet browser.`);
      } else {
        log(`[Steam] Authenticated GSLT token (${cmdInfo.gslt.slice(0, 4)}****) on public relay.`);
      }
    } else {
      log(`[Network] Listening on UDP 0.0.0.0:27015 (Direct IP mode - Use_FakeIP is false)`);
    }
  }

  log(`Server Code: ${serverCode}`);
  log(`Server is ready! Type 'help' or 'shutdown'.`);

  await sleep(80);
  for (const p of onlinePlayers) {
    log(`Player ${p.name} (${p.steamId}) connected`);
  }
}

boot();

function removePlayerByTarget(targetToken) {
  const target = (targetToken || '').trim().toLowerCase();
  if (!target) return null;
  const idx = onlinePlayers.findIndex(
    (p) => p.steamId === target || p.name.toLowerCase() === target,
  );
  if (idx === -1) return null;
  const [removed] = onlinePlayers.splice(idx, 1);
  return removed;
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (rawLine) => {
  const line = rawLine.trim();
  if (!line) return;

  const spaceIdx = line.search(/\s/);
  const cmd = (spaceIdx === -1 ? line : line.slice(0, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : line.slice(spaceIdx).trim();

  switch (cmd) {
    case 'help':
      log('Available commands: save, say <msg>/<r>/<g>/<b>, give <p>/<id>/<amt>, vehicle <p>/<id>, experience <p>/<amt>, reputation <p>/<amt>, teleport <p>/<dest>, admin <p>, unadmin <p>, kick <p>/<reason>, ban <p>/<reason>/<duration>, spy <p>, airdrop, day, night, weather <storm|none>, players, shutdown');
      break;
    case 'save':
      log('[U3DS] Saved server state.');
      break;
    case 'say':
      log(`[Chat] [Server]: ${arg || '(empty)'}`);
      break;
    case 'give':
      log(`[Cheats] Give executed: ${arg}`);
      break;
    case 'vehicle':
      log(`[Cheats] Spawned vehicle: ${arg}`);
      break;
    case 'experience':
      log(`[Cheats] Granted experience: ${arg}`);
      break;
    case 'reputation':
      log(`[Cheats] Adjusted reputation: ${arg}`);
      break;
    case 'teleport':
      log(`[Admin] Teleported: ${arg}`);
      break;
    case 'admin':
      log(`[Admin] Granted admin to ${arg || 'unknown'}`);
      break;
    case 'unadmin':
      log(`[Admin] Revoked admin from ${arg || 'unknown'}`);
      break;
    case 'kick': {
      const target = arg.split(/[\/\s]+/)[0];
      const removed = removePlayerByTarget(target);
      log(`[Admin] Kicked player: ${arg || 'unknown'}`);
      if (removed) {
        log(`Player ${removed.name} (${removed.steamId}) disconnected`);
      }
      break;
    }
    case 'ban': {
      const target = arg.split(/[\/\s]+/)[0];
      const removed = removePlayerByTarget(target);
      log(`[Admin] Banned player: ${arg || 'unknown'}`);
      if (removed) {
        log(`Player ${removed.name} (${removed.steamId}) disconnected`);
      }
      break;
    }
    case 'spy':
      log(`[Admin] Requested screenshot from: ${arg || 'unknown'}`);
      break;
    case 'airdrop':
      log('[World] Dispatched supply airdrop.');
      break;
    case 'day':
      log('[World] Time set to Day.');
      break;
    case 'night':
      log('[World] Time set to Night.');
      break;
    case 'storm':
    case 'weather':
      log(`[World] Toggled weather: ${line}`);
      break;
    case 'players':
      log(`${onlinePlayers.length} players are online:`);
      onlinePlayers.forEach((p, idx) => {
        log(`${idx}. ${p.name} (SteamID64: ${p.steamId}, IP: 127.0.0.1)`);
      });
      break;
    case 'p':
    case 'rocket':
      log(`[Rocket] Executed RocketMod command: ${line}`);
      break;
    case 'openmod':
    case 'om':
      log(`[OpenMod] Executed OpenMod command: ${line}`);
      break;
    case 'test_error':
      process.stderr.write('[MockError] Simulated stderr diagnostic line.\n');
      break;
    case 'shutdown':
      log('[U3DS] Saving world before shutdown...');
      log('[U3DS] Server shutdown complete.');
      rl.close();
      process.exit(0);
      break;
    default:
      log(`[U3DS] Executed command: ${line}`);
      break;
  }
});

rl.on('close', () => {
  process.exit(0);
});
