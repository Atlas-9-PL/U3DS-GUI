pub struct ConfigKeySpec {
    pub key: &'static str,
    pub category: &'static str,
    pub description: &'static str,
}

pub const RECOMMENDED_COMMANDS: &[&str] =
    &["Name", "Map", "Maxplayers", "Mode", "Perspective", "Port"];

pub const COMMANDS_BOOLEAN_FLAGS: &[&str] =
    &["PvE", "Cheats", "Whitelisted", "Gold", "Hide_Admins", "Filter"];

pub const MASTER_CONFIG_SCHEMA: &[ConfigKeySpec] = &[
    // Networking, Browser & Anti-Cheat (14)
    ConfigKeySpec {
        key: "Use_FakeIP",
        category: "Networking, Browser & Anti-Cheat",
        description: "Use Steam Datagram Relay (SDR) Fake IP so players can join publicly without port forwarding.",
    },
    ConfigKeySpec {
        key: "Browser_Icon",
        category: "Networking, Browser & Anti-Cheat",
        description: "Direct HTTPS URL to a server icon displayed in the server browser.",
    },
    ConfigKeySpec {
        key: "Browser_Thumbnail",
        category: "Networking, Browser & Anti-Cheat",
        description: "Direct HTTPS URL to a thumbnail banner displayed in the server browser.",
    },
    ConfigKeySpec {
        key: "Browser_Desc_Hint",
        category: "Networking, Browser & Anti-Cheat",
        description: "Short tagline shown below the server name in the browser list.",
    },
    ConfigKeySpec {
        key: "Browser_Desc_Full",
        category: "Networking, Browser & Anti-Cheat",
        description: "Full server description shown when inspecting server details.",
    },
    ConfigKeySpec {
        key: "Browser_Desc_Server_List",
        category: "Networking, Browser & Anti-Cheat",
        description: "Short summary text displayed inline on the server browser list.",
    },
    ConfigKeySpec {
        key: "Max_Ping_Ms",
        category: "Networking, Browser & Anti-Cheat",
        description: "Maximum allowed client ping in milliseconds before kicking.",
    },
    ConfigKeySpec {
        key: "Enable_VAC",
        category: "Networking, Browser & Anti-Cheat",
        description: "Enable Valve Anti-Cheat (VAC) verification.",
    },
    ConfigKeySpec {
        key: "Enable_BattlEye",
        category: "Networking, Browser & Anti-Cheat",
        description: "Require BattlEye anti-cheat for joining players.",
    },
    ConfigKeySpec {
        key: "Timeout_Queue_Seconds",
        category: "Networking, Browser & Anti-Cheat",
        description: "Seconds before pending connection queue requests time out.",
    },
    ConfigKeySpec {
        key: "Timeout_Game_Seconds",
        category: "Networking, Browser & Anti-Cheat",
        description: "Seconds before unresponsive active players are disconnected.",
    },
    ConfigKeySpec {
        key: "Max_Packets_Per_Second",
        category: "Networking, Browser & Anti-Cheat",
        description: "Maximum packets per second accepted per client.",
    },
    ConfigKeySpec {
        key: "Scheduled_Restart_Time",
        category: "Networking, Browser & Anti-Cheat",
        description: "Optional UTC time (HH:MM:SS) to automatically restart the server daily.",
    },
    ConfigKeySpec {
        key: "Scheduled_Restart_Warning_Times",
        category: "Networking, Browser & Anti-Cheat",
        description: "Comma-separated warning intervals (e.g. 00:05:00,00:01:00) before scheduled restart.",
    },
    // Gameplay & HUD (18)
    ConfigKeySpec {
        key: "Allow_Crosshair",
        category: "Gameplay & HUD",
        description: "Enable hipfire crosshair on player HUD.",
    },
    ConfigKeySpec {
        key: "Allow_Hitmarkers",
        category: "Gameplay & HUD",
        description: "Display hitmarkers when damaging targets.",
    },
    ConfigKeySpec {
        key: "Allow_Shoulder_Camera",
        category: "Gameplay & HUD",
        description: "Allow third-person shoulder perspective switching.",
    },
    ConfigKeySpec {
        key: "Allow_Static_Groups",
        category: "Gameplay & HUD",
        description: "Allow Steam-group-based persistent groups.",
    },
    ConfigKeySpec {
        key: "Allow_Dynamic_Groups",
        category: "Gameplay & HUD",
        description: "Allow players to form temporary in-game groups.",
    },
    ConfigKeySpec {
        key: "Max_Group_Members",
        category: "Gameplay & HUD",
        description: "Maximum number of players allowed in a dynamic group (0 = unlimited).",
    },
    ConfigKeySpec {
        key: "Chart",
        category: "Gameplay & HUD",
        description: "Players spawn with a paper map chart available.",
    },
    ConfigKeySpec {
        key: "Satellite",
        category: "Gameplay & HUD",
        description: "Players have GPS satellite map view enabled.",
    },
    ConfigKeySpec {
        key: "Compass",
        category: "Gameplay & HUD",
        description: "Players have HUD compass navigation enabled.",
    },
    ConfigKeySpec {
        key: "Timer_Exit",
        category: "Gameplay & HUD",
        description: "Countdown seconds required before disconnecting safely.",
    },
    ConfigKeySpec {
        key: "Timer_Respawn",
        category: "Gameplay & HUD",
        description: "Cooldown seconds before respawning after death.",
    },
    ConfigKeySpec {
        key: "Timer_Home",
        category: "Gameplay & HUD",
        description: "Cooldown seconds before respawning at claimed bedroll.",
    },
    ConfigKeySpec {
        key: "Timer_Leave_Group",
        category: "Gameplay & HUD",
        description: "Delay seconds before leaving a group takes effect.",
    },
    ConfigKeySpec {
        key: "Ballistics",
        category: "Gameplay & HUD",
        description: "Enable projectile travel time and bullet drop physics.",
    },
    ConfigKeySpec {
        key: "ThirdPerson_Recoil_Multiplier",
        category: "Gameplay & HUD",
        description: "Recoil multiplier when firing in third-person perspective.",
    },
    ConfigKeySpec {
        key: "ThirdPerson_Spread_Multiplier",
        category: "Gameplay & HUD",
        description: "Bullet spread multiplier when firing in third-person perspective.",
    },
    ConfigKeySpec {
        key: "Can_Hurt_Self",
        category: "Gameplay & HUD",
        description: "Allow players to take self-inflicted explosive or fall damage.",
    },
    ConfigKeySpec {
        key: "Friendly_Fire",
        category: "Gameplay & HUD",
        description: "Allow group members to damage each other.",
    },
    // Death Penalties (PvP vs PvE) (10)
    ConfigKeySpec {
        key: "Lose_Items_PvP",
        category: "Death Penalties (PvP vs PvE)",
        description: "Drop inventory items on PvP death.",
    },
    ConfigKeySpec {
        key: "Lose_Items_PvE",
        category: "Death Penalties (PvP vs PvE)",
        description: "Drop inventory items on PvE death.",
    },
    ConfigKeySpec {
        key: "Lose_Clothes_PvP",
        category: "Death Penalties (PvP vs PvE)",
        description: "Drop equipped clothing on PvP death.",
    },
    ConfigKeySpec {
        key: "Lose_Clothes_PvE",
        category: "Death Penalties (PvP vs PvE)",
        description: "Drop equipped clothing on PvE death.",
    },
    ConfigKeySpec {
        key: "Lose_Weapons_PvP",
        category: "Death Penalties (PvP vs PvE)",
        description: "Drop equipped primary/secondary weapons on PvP death.",
    },
    ConfigKeySpec {
        key: "Lose_Weapons_PvE",
        category: "Death Penalties (PvP vs PvE)",
        description: "Drop equipped primary/secondary weapons on PvE death.",
    },
    ConfigKeySpec {
        key: "Lose_Experience_PvP",
        category: "Death Penalties (PvP vs PvE)",
        description: "Fraction (0-1) of experience lost on PvP death.",
    },
    ConfigKeySpec {
        key: "Lose_Experience_PvE",
        category: "Death Penalties (PvP vs PvE)",
        description: "Fraction (0-1) of experience lost on PvE death.",
    },
    ConfigKeySpec {
        key: "Lose_Skills_PvP",
        category: "Death Penalties (PvP vs PvE)",
        description: "Fraction (0-1) of skill levels lost on PvP death.",
    },
    ConfigKeySpec {
        key: "Lose_Skills_PvE",
        category: "Death Penalties (PvP vs PvE)",
        description: "Fraction (0-1) of skill levels lost on PvE death.",
    },
    // Zombies (15)
    ConfigKeySpec {
        key: "Zombie_Spawn_Chance",
        category: "Zombies",
        description: "Probability (0-1) of zombies spawning at navigation nodes.",
    },
    ConfigKeySpec {
        key: "Zombie_Loot_Chance",
        category: "Zombies",
        description: "Probability (0-1) of defeated zombies dropping loot.",
    },
    ConfigKeySpec {
        key: "Zombie_Crawler_Chance",
        category: "Zombies",
        description: "Probability of spawned zombies being Crawlers.",
    },
    ConfigKeySpec {
        key: "Zombie_Sprinter_Chance",
        category: "Zombies",
        description: "Probability of spawned zombies being Sprinters.",
    },
    ConfigKeySpec {
        key: "Zombie_Flanker_Chance",
        category: "Zombies",
        description: "Probability of spawned zombies being stealth Flankers.",
    },
    ConfigKeySpec {
        key: "Zombie_Burner_Chance",
        category: "Zombies",
        description: "Probability of spawned zombies being Burners.",
    },
    ConfigKeySpec {
        key: "Zombie_Acid_Chance",
        category: "Zombies",
        description: "Probability of spawned zombies being Acid Spitters.",
    },
    ConfigKeySpec {
        key: "Zombie_Boss_Electric_Chance",
        category: "Zombies",
        description: "Spawn chance for Electric boss zombies.",
    },
    ConfigKeySpec {
        key: "Zombie_Boss_Wind_Chance",
        category: "Zombies",
        description: "Spawn chance for Wind boss zombies.",
    },
    ConfigKeySpec {
        key: "Zombie_Boss_Fire_Chance",
        category: "Zombies",
        description: "Spawn chance for Fire boss zombies.",
    },
    ConfigKeySpec {
        key: "Zombie_Damage_Multiplier",
        category: "Zombies",
        description: "Multiplier applied to zombie melee and special attack damage.",
    },
    ConfigKeySpec {
        key: "Zombie_Armor_Multiplier",
        category: "Zombies",
        description: "Multiplier applied to zombie incoming damage resistance.",
    },
    ConfigKeySpec {
        key: "Zombie_Speed_Multiplier",
        category: "Zombies",
        description: "Multiplier applied to zombie movement speed.",
    },
    ConfigKeySpec {
        key: "Zombie_Min_Drops",
        category: "Zombies",
        description: "Minimum item drops per defeated standard zombie.",
    },
    ConfigKeySpec {
        key: "Zombie_Max_Drops",
        category: "Zombies",
        description: "Maximum item drops per defeated standard zombie.",
    },
    // Vehicles (9)
    ConfigKeySpec {
        key: "Vehicle_Spawn_Chance",
        category: "Vehicles",
        description: "Probability (0-1) of vehicles spawning at vehicle nodes.",
    },
    ConfigKeySpec {
        key: "Vehicle_Despawn_Time",
        category: "Vehicles",
        description: "Seconds before untouched vehicles despawn.",
    },
    ConfigKeySpec {
        key: "Vehicle_Respawn_Time",
        category: "Vehicles",
        description: "Seconds before destroyed vehicles respawn.",
    },
    ConfigKeySpec {
        key: "Vehicle_Armor_Multiplier",
        category: "Vehicles",
        description: "Multiplier applied to vehicle health and armor.",
    },
    ConfigKeySpec {
        key: "Vehicle_Fuel_Multiplier",
        category: "Vehicles",
        description: "Multiplier for starting fuel in newly spawned vehicles.",
    },
    ConfigKeySpec {
        key: "Vehicle_Battery_Multiplier",
        category: "Vehicles",
        description: "Multiplier for starting battery charge in newly spawned vehicles.",
    },
    ConfigKeySpec {
        key: "Vehicle_Tire_Chance",
        category: "Vehicles",
        description: "Probability (0-1) spawned vehicles have intact tires.",
    },
    ConfigKeySpec {
        key: "Vehicle_Has_Tire_Damage",
        category: "Vehicles",
        description: "Allow vehicle tires to be punctured or shot out.",
    },
    ConfigKeySpec {
        key: "Vehicle_Locked_Allow_Pick",
        category: "Vehicles",
        description: "Allow Stealy Wheely Automobiley on locked player vehicles.",
    },
    // Items / Loot (13)
    ConfigKeySpec {
        key: "Item_Spawn_Chance",
        category: "Items / Loot",
        description: "Probability (0-1) of items spawning at loot points.",
    },
    ConfigKeySpec {
        key: "Item_Despawn_Dropped_Time",
        category: "Items / Loot",
        description: "Seconds before player-dropped items despawn.",
    },
    ConfigKeySpec {
        key: "Item_Despawn_Natural_Time",
        category: "Items / Loot",
        description: "Seconds before natural uncollected world loot despawns.",
    },
    ConfigKeySpec {
        key: "Item_Respawn_Time",
        category: "Items / Loot",
        description: "Seconds before empty loot nodes respawn items.",
    },
    ConfigKeySpec {
        key: "Item_Quality_Full_Chance",
        category: "Items / Loot",
        description: "Probability (0-1) spawned items start at 100% quality.",
    },
    ConfigKeySpec {
        key: "Item_Quality_Multiplier",
        category: "Items / Loot",
        description: "Multiplier applied to spawned item starting durability.",
    },
    ConfigKeySpec {
        key: "Item_Gun_Bullets_Full_Chance",
        category: "Items / Loot",
        description: "Chance spawned firearms have full magazines.",
    },
    ConfigKeySpec {
        key: "Item_Gun_Bullets_Multiplier",
        category: "Items / Loot",
        description: "Multiplier for ammo inside spawned firearms.",
    },
    ConfigKeySpec {
        key: "Item_Magazine_Bullets_Full_Chance",
        category: "Items / Loot",
        description: "Chance loose magazines spawn completely full.",
    },
    ConfigKeySpec {
        key: "Item_Magazine_Bullets_Multiplier",
        category: "Items / Loot",
        description: "Multiplier for ammo inside loose magazines.",
    },
    ConfigKeySpec {
        key: "Item_Crate_Bullets_Full_Chance",
        category: "Items / Loot",
        description: "Chance spawned ammo crates are completely full.",
    },
    ConfigKeySpec {
        key: "Item_Crate_Bullets_Multiplier",
        category: "Items / Loot",
        description: "Multiplier for ammo inside spawned ammo crates.",
    },
    ConfigKeySpec {
        key: "Item_Has_Durability",
        category: "Items / Loot",
        description: "Whether weapons and tools lose durability on use.",
    },
    // Players / Barricades (14)
    ConfigKeySpec {
        key: "Player_Health_Regen_Min_Food",
        category: "Players / Barricades",
        description: "Minimum food percentage required for natural health regeneration.",
    },
    ConfigKeySpec {
        key: "Player_Health_Regen_Min_Water",
        category: "Players / Barricades",
        description: "Minimum water percentage required for natural health regeneration.",
    },
    ConfigKeySpec {
        key: "Player_Health_Regen_Ticks",
        category: "Players / Barricades",
        description: "Simulation ticks between natural health regeneration steps.",
    },
    ConfigKeySpec {
        key: "Player_Food_Use_Ticks",
        category: "Players / Barricades",
        description: "Simulation ticks per hunger drain step.",
    },
    ConfigKeySpec {
        key: "Player_Water_Use_Ticks",
        category: "Players / Barricades",
        description: "Simulation ticks per thirst drain step.",
    },
    ConfigKeySpec {
        key: "Player_Virus_Infect",
        category: "Players / Barricades",
        description: "Infection threshold where immunity begins draining health.",
    },
    ConfigKeySpec {
        key: "Player_Experience_Multiplier",
        category: "Players / Barricades",
        description: "Multiplier applied to player XP gains.",
    },
    ConfigKeySpec {
        key: "Player_Armor_Multiplier",
        category: "Players / Barricades",
        description: "Multiplier applied to player damage resistance.",
    },
    ConfigKeySpec {
        key: "Player_Can_Break_Legs",
        category: "Players / Barricades",
        description: "Whether fall damage can fracture player legs.",
    },
    ConfigKeySpec {
        key: "Player_Can_Start_Bleeding",
        category: "Players / Barricades",
        description: "Whether heavy hits can cause player bleeding.",
    },
    ConfigKeySpec {
        key: "Barricade_Decay_Time",
        category: "Players / Barricades",
        description: "Seconds before unmaintained player barricades decay.",
    },
    ConfigKeySpec {
        key: "Barricade_Armor_Lowtier_Multiplier",
        category: "Players / Barricades",
        description: "Armor multiplier for low-tier (wood/makeshift) barricades.",
    },
    ConfigKeySpec {
        key: "Barricade_Armor_Hightier_Multiplier",
        category: "Players / Barricades",
        description: "Armor multiplier for high-tier (metal/vault) barricades.",
    },
    ConfigKeySpec {
        key: "Structure_Decay_Time",
        category: "Players / Barricades",
        description: "Seconds before unmaintained player structures decay.",
    },
    // World, Animals & Events (11)
    ConfigKeySpec {
        key: "Animal_Spawn_Chance",
        category: "World, Animals & Events",
        description: "Probability (0-1) of wildlife spawning at animal nodes.",
    },
    ConfigKeySpec {
        key: "Animal_Respawn_Time",
        category: "World, Animals & Events",
        description: "Seconds before killed animals respawn.",
    },
    ConfigKeySpec {
        key: "Animal_Damage_Multiplier",
        category: "World, Animals & Events",
        description: "Multiplier applied to hostile animal attack damage.",
    },
    ConfigKeySpec {
        key: "Animal_Armor_Multiplier",
        category: "World, Animals & Events",
        description: "Multiplier applied to animal health/armor.",
    },
    ConfigKeySpec {
        key: "Resource_Respawn_Time",
        category: "World, Animals & Events",
        description: "Seconds before harvested trees and metal nodes regrow.",
    },
    ConfigKeySpec {
        key: "Resource_Health_Multiplier",
        category: "World, Animals & Events",
        description: "Multiplier applied to resource node durability.",
    },
    ConfigKeySpec {
        key: "Airdrop_Frequency",
        category: "World, Animals & Events",
        description: "Multiplier controlling how frequently supply airdrops occur.",
    },
    ConfigKeySpec {
        key: "Airdrop_Speed",
        category: "World, Animals & Events",
        description: "Multiplier for airdrop plane and parachute descent speed.",
    },
    ConfigKeySpec {
        key: "Weather_Frequency_Multiplier",
        category: "World, Animals & Events",
        description: "Multiplier for how frequently rain/blizzard events trigger.",
    },
    ConfigKeySpec {
        key: "Weather_Duration_Multiplier",
        category: "World, Animals & Events",
        description: "Multiplier for how long weather events last.",
    },
    ConfigKeySpec {
        key: "Allow_Holiday_Redirects",
        category: "World, Animals & Events",
        description: "Allow seasonal holiday content/map redirects.",
    },
];
