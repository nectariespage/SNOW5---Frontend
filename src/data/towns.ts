import type { TownMeta } from '../types/weather';

export const DEM_BBOX = {
  latMin: 44.855,
  latMax: 45.845,
  lonMin: 25.155,
  lonMax: 26.345,
  H: 100,
  W: 120,
} as const;

export const TOWN_ORDER: string[] = [
  'Vf. Omu', 'Babele', 'Cota 2000', 'Vf. Ciucas', 'Vf. Postavaru',
  'Sinaia 1500', 'Padina', 'Predeal', 'Poiana Bv', 'Azuga', 'Busteni',
  'Cheia', 'Moieciu', 'Sinaia Oras', 'Bran', 'Intorsura Buzaului',
  'Zarnesti', 'Sacele', 'Valea Doftanei', 'Rasnov', 'Codlea', 'Maneciu',
  'Cerasu', 'Comarnic', 'Brasov', 'Breaza', 'Campina', 'Starchiojd',
  'Drajna', 'Slanic', 'Teisani', 'Valenii de Munte', 'Gura Vitioarei',
  'Cocorastii Mislii', 'Baicoi', 'Ploiesti', 'Urlati',
];

export const PRIMARY_MAP_LABELS = new Set<string>([
  'Vf. Omu', 'Sinaia 1500', 'Predeal', 'Poiana Bv', 'Azuga', 'Busteni',
  'Sinaia Oras', 'Comarnic', 'Brasov', 'Campina', 'Starchiojd', 'Ploiesti',
  'Cheia', 'Bran', 'Intorsura Buzaului', 'Valenii de Munte', 'Urlati',
]);

export const DEFAULT_TOWN_META: Record<string, TownMeta> = {
  'Vf. Omu': { name: 'Vf. Omu', displayName: 'Vf. Omu', lat: 45.4460, lon: 25.4570, elev_m: 2504, county: 'Prahova / Bucegi', terrain_class: 'Alpine Summit', terrain_class_ro: 'Vârf Alpin', tpi_11km: 684.9 },
  'Babele': { name: 'Babele', displayName: 'Babele', lat: 45.4069, lon: 25.4728, elev_m: 2292, county: 'Prahova / Bucegi', terrain_class: 'Bucegi Alpine Plateau', terrain_class_ro: 'Platou Alpin Bucegi', tpi_11km: 520.0 },
  'Cota 2000': { name: 'Cota 2000', displayName: 'Cota 2000', lat: 45.3567, lon: 25.4958, elev_m: 2000, county: 'Prahova / Bucegi', terrain_class: 'High Alpine Ridge', terrain_class_ro: 'Creastă Alpină Înaltă', tpi_11km: 340.0 },
  'Vf. Ciucas': { name: 'Vf. Ciucas', displayName: 'Vf. Ciucaș', lat: 45.5206, lon: 25.9261, elev_m: 1954, county: 'Prahova / Ciucaș', terrain_class: 'Alpine Conglomerate Peak', terrain_class_ro: 'Vârf Alpin de Conglomerate', tpi_11km: 610.0 },
  'Vf. Postavaru': { name: 'Vf. Postavaru', displayName: 'Vf. Postăvaru', lat: 45.5686, lon: 25.5669, elev_m: 1799, county: 'Brașov', terrain_class: 'Alpine Ski Summit', terrain_class_ro: 'Vârf Alpin', tpi_11km: 580.0 },
  'Sinaia 1500': { name: 'Sinaia 1500', displayName: 'Sinaia 1500', lat: 45.3550, lon: 25.5150, elev_m: 1510, county: 'Prahova', terrain_class: 'Subalpine Slope', terrain_class_ro: 'Versant Subalpin', tpi_11km: 117.2 },
  'Padina': { name: 'Padina', displayName: 'Padina', lat: 45.3889, lon: 25.4375, elev_m: 1509, county: 'Dâmbovița / Bucegi', terrain_class: 'Ialomița Alpine Basin', terrain_class_ro: 'Depresiune Alpină Ialomița', tpi_11km: -160.0 },
  'Predeal': { name: 'Predeal', displayName: 'Predeal', lat: 45.5050, lon: 25.5750, elev_m: 1090, county: 'Brașov', terrain_class: 'Mountain Pass', terrain_class_ro: 'Trecătoare Montană', tpi_11km: -94.4 },
  'Poiana Bv': { name: 'Poiana Bv', displayName: 'Poiana Brașov', lat: 45.5700, lon: 25.5500, elev_m: 1020, county: 'Brașov', terrain_class: 'Alpine Plateau', terrain_class_ro: 'Platou Montan', tpi_11km: 364.5 },
  'Azuga': { name: 'Azuga', displayName: 'Azuga', lat: 45.4450, lon: 25.5550, elev_m: 930, county: 'Prahova', terrain_class: 'Mountain Valley', terrain_class_ro: 'Vale Montană', tpi_11km: -239.7 },
  'Busteni': { name: 'Busteni', displayName: 'Bușteni', lat: 45.4100, lon: 25.5350, elev_m: 875, county: 'Prahova', terrain_class: 'Deep Gorge Valley', terrain_class_ro: 'Vale Adâncă de Defileu', tpi_11km: -408.6 },
  'Cheia': { name: 'Cheia', displayName: 'Cheia', lat: 45.4608, lon: 25.9383, elev_m: 871, county: 'Prahova', terrain_class: 'Bratocea Pass Valley', terrain_class_ro: 'Valea Pasului Bratocea', tpi_11km: -185.0 },
  'Moieciu': { name: 'Moieciu', displayName: 'Moieciu', lat: 45.4639, lon: 25.3361, elev_m: 860, county: 'Brașov', terrain_class: 'Bran Gorge', terrain_class_ro: 'Cheile Branului', tpi_11km: -175.0 },
  'Sinaia Oras': { name: 'Sinaia Oras', displayName: 'Sinaia Oraș', lat: 45.3500, lon: 25.5514, elev_m: 810, county: 'Prahova', terrain_class: 'Mountain Valley', terrain_class_ro: 'Vale Montană', tpi_11km: -202.1 },
  'Bran': { name: 'Bran', displayName: 'Bran', lat: 45.5150, lon: 25.3672, elev_m: 760, county: 'Brașov', terrain_class: 'Bran-Rucăr Corridor', terrain_class_ro: 'Culoarul Rucăr-Bran', tpi_11km: -130.0 },
  'Intorsura Buzaului': { name: 'Intorsura Buzaului', displayName: 'Întorsura Buzăului', lat: 45.6728, lon: 26.0342, elev_m: 755, county: 'Brașov / Covasna', terrain_class: 'Extreme Cold-Pool Basin', terrain_class_ro: 'Depresiune cu Inversiuni Severe', tpi_11km: -210.0 },
  'Zarnesti': { name: 'Zarnesti', displayName: 'Zărnești', lat: 45.5611, lon: 25.3167, elev_m: 722, county: 'Brașov', terrain_class: 'Piatra Craiului Piedmont', terrain_class_ro: 'Piemontul Pietrei Craiului', tpi_11km: -95.0 },
  'Sacele': { name: 'Sacele', displayName: 'Săcele', lat: 45.6175, lon: 25.6878, elev_m: 660, county: 'Brașov', terrain_class: 'Piatra Mare Foothill', terrain_class_ro: 'Poalele Pietrei Mari', tpi_11km: -85.0 },
  'Valea Doftanei': { name: 'Valea Doftanei', displayName: 'Valea Doftanei', lat: 45.3014, lon: 25.7219, elev_m: 650, county: 'Prahova', terrain_class: 'Doftana Gorge', terrain_class_ro: 'Valea Doftanei', tpi_11km: -165.0 },
  'Rasnov': { name: 'Rasnov', displayName: 'Râșnov', lat: 45.5931, lon: 25.4603, elev_m: 650, county: 'Brașov', terrain_class: 'Bârsa Basin', terrain_class_ro: 'Depresiunea Bârsei', tpi_11km: -80.0 },
  'Codlea': { name: 'Codlea', displayName: 'Codlea', lat: 45.6975, lon: 25.4447, elev_m: 565, county: 'Brașov', terrain_class: 'Bârsa Basin', terrain_class_ro: 'Depresiunea Bârsei', tpi_11km: -65.0 },
  'Maneciu': { name: 'Maneciu', displayName: 'Măneciu', lat: 45.3186, lon: 25.9989, elev_m: 560, county: 'Prahova', terrain_class: 'Upper Teleajen Valley', terrain_class_ro: 'Valea Superioară a Teleajenului', tpi_11km: -140.0 },
  'Cerasu': { name: 'Cerasu', displayName: 'Cerașu', lat: 45.3264, lon: 26.0408, elev_m: 560, county: 'Prahova', terrain_class: 'Upper Drajna Valley', terrain_class_ro: 'Valea Drajnei', tpi_11km: -125.0 },
  'Comarnic': { name: 'Comarnic', displayName: 'Comarnic', lat: 45.2511, lon: 25.6353, elev_m: 555, county: 'Prahova', terrain_class: 'Canyon Valley', terrain_class_ro: 'Vale Îngustă', tpi_11km: -123.1 },
  'Brasov': { name: 'Brasov', displayName: 'Brașov', lat: 45.6500, lon: 25.6000, elev_m: 534, county: 'Brașov', terrain_class: 'Intramountain Basin', terrain_class_ro: 'Depresiune Intramontană', tpi_11km: -73.4 },
  'Breaza': { name: 'Breaza', displayName: 'Breaza', lat: 45.1872, lon: 25.6622, elev_m: 505, county: 'Prahova', terrain_class: 'Prahova Terrace', terrain_class_ro: 'Terasă Subcarpatică Prahova', tpi_11km: -35.0 },
  'Campina': { name: 'Campina', displayName: 'Câmpina', lat: 45.1440, lon: 25.7330, elev_m: 461, county: 'Prahova', terrain_class: 'Subcarpathian Terrace', terrain_class_ro: 'Terasă Subcarpatică', tpi_11km: -22.6 },
  'Starchiojd': { name: 'Starchiojd', displayName: 'Starchiojd', lat: 45.3225, lon: 26.1881, elev_m: 441, county: 'Prahova', terrain_class: 'Sheltered Basin', terrain_class_ro: 'Bazin Adăpostit', tpi_11km: -132.2 },
  'Drajna': { name: 'Drajna', displayName: 'Drajna', lat: 45.2442, lon: 26.0547, elev_m: 420, county: 'Prahova', terrain_class: 'Subcarpathian Basin', terrain_class_ro: 'Bazin Subcarpatic', tpi_11km: -65.0 },
  'Slanic': { name: 'Slanic', displayName: 'Slănic', lat: 45.2333, lon: 25.9392, elev_m: 413, county: 'Prahova', terrain_class: 'Sheltered Salt Basin', terrain_class_ro: 'Depresiune Saliferă Adăpostită', tpi_11km: -115.0 },
  'Teisani': { name: 'Teisani', displayName: 'Teișani', lat: 45.2225, lon: 26.0128, elev_m: 385, county: 'Prahova', terrain_class: 'Teleajen Valley', terrain_class_ro: 'Valea Teleajenului', tpi_11km: -48.0 },
  'Valenii de Munte': { name: 'Valenii de Munte', displayName: 'Vălenii de Munte', lat: 45.1856, lon: 26.0394, elev_m: 350, county: 'Prahova', terrain_class: 'Teleajen Valley', terrain_class_ro: 'Valea Teleajenului', tpi_11km: -42.0 },
  'Gura Vitioarei': { name: 'Gura Vitioarei', displayName: 'Gura Vitioarei', lat: 45.1467, lon: 26.0308, elev_m: 325, county: 'Prahova', terrain_class: 'Teleajen Valley', terrain_class_ro: 'Valea Teleajenului', tpi_11km: -30.0 },
  'Cocorastii Mislii': { name: 'Cocorastii Mislii', displayName: 'Cocorăștii Mislii', lat: 45.0833, lon: 25.9250, elev_m: 310, county: 'Prahova', terrain_class: 'Subcarpathian Foothill', terrain_class_ro: 'Dealuri Subcarpatice', tpi_11km: -18.0 },
  'Baicoi': { name: 'Baicoi', displayName: 'Băicoi', lat: 45.0439, lon: 25.8658, elev_m: 295, county: 'Prahova', terrain_class: 'Subcarpathian Hill', terrain_class_ro: 'Colină Subcarpatică', tpi_11km: -10.0 },
  'Ploiesti': { name: 'Ploiesti', displayName: 'Ploiești', lat: 44.9560, lon: 25.9870, elev_m: 177, county: 'Prahova', terrain_class: 'Southern Plain', terrain_class_ro: 'Câmpia Ploieștiului', tpi_11km: -2.3 },
  'Urlati': { name: 'Urlati', displayName: 'Urlați', lat: 44.9917, lon: 26.2306, elev_m: 145, county: 'Prahova', terrain_class: 'Eastern Plain Transition', terrain_class_ro: 'Tranziție Subcarpatică de Est', tpi_11km: -5.0 },
};

export function getTownDisplayName(asciiKey: string): string {
  return DEFAULT_TOWN_META[asciiKey]?.displayName || asciiKey;
}

export function getTownTerrainLabel(asciiKey: string, lang: 'en' | 'ro', overrideClass?: string): string {
  const meta = DEFAULT_TOWN_META[asciiKey];
  if (lang === 'ro') return meta?.terrain_class_ro || overrideClass || 'Vale Montană';
  return overrideClass || meta?.terrain_class || 'Mountain Valley';
}
