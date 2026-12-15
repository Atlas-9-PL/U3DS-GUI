export interface CatalogItem {
  id: number;
  name: string;
  category: string;
}

export const VANILLA_ITEM_PRESETS: CatalogItem[] = [
  { id: 363, name: 'Maplestrike', category: 'Assault Rifle' },
  { id: 116, name: 'Honeybadger', category: 'Carbine' },
  { id: 132, name: 'Dragonfang', category: 'LMG' },
  { id: 1441, name: 'Shadowstalker Mk. II', category: 'Railgun' },
  { id: 18, name: 'Timberwolf', category: 'Sniper' },
  { id: 297, name: 'Grizzly', category: 'Anti-Materiel' },
  { id: 122, name: 'Zubeknakov', category: 'Assault Rifle' },
  { id: 1364, name: "Hell's Fury", category: 'Minigun' },
  { id: 1377, name: 'Nightraider', category: 'Assault Rifle' },
  { id: 1382, name: 'Ekho', category: 'Sniper' },
  { id: 15, name: 'Medkit', category: 'Medical' },
  { id: 394, name: 'Dressing', category: 'Medical' },
  { id: 95, name: 'Bandage', category: 'Medical' },
  { id: 81, name: 'MRE', category: 'Food' },
  { id: 14, name: 'Bottled Water', category: 'Drink' },
  { id: 277, name: 'Canteen', category: 'Drink' },
  { id: 253, name: 'Alicepack', category: 'Backpack' },
  { id: 1451, name: 'Military Nightvision', category: 'Gear' },
  { id: 76, name: 'Blowtorch', category: 'Tool' },
  { id: 28, name: 'Gas Can', category: 'Fuel' },
  { id: 1241, name: 'Portable Generator', category: 'Base' },
  { id: 288, name: 'Bedroll', category: 'Base' },
];

export const VANILLA_VEHICLE_PRESETS: CatalogItem[] = [
  { id: 33, name: 'Police Car', category: 'Land' },
  { id: 53, name: 'APC', category: 'Armored' },
  { id: 1, name: 'Offroader', category: 'Land' },
  { id: 34, name: 'Firetruck', category: 'Utility' },
  { id: 54, name: 'Ambulance', category: 'Utility' },
  { id: 120, name: 'Tank', category: 'Armored' },
  { id: 186, name: 'Humvee', category: 'Armored' },
  { id: 92, name: 'Sandpiper Plane', category: 'Air' },
  { id: 93, name: 'Annushka', category: 'Air' },
  { id: 94, name: 'Huey Helicopter', category: 'Air' },
  { id: 95, name: 'Skycrane', category: 'Air' },
  { id: 96, name: 'Otter Seaplane', category: 'Air' },
  { id: 107, name: 'Hummingbird', category: 'Air' },
  { id: 137, name: 'Hind Helicopter', category: 'Air' },
  { id: 140, name: 'Fighter Jet', category: 'Air' },
  { id: 97, name: 'Runabout Boat', category: 'Sea' },
];
