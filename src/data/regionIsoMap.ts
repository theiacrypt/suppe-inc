import { haversineKm } from '../engine/mapProjection';
import countriesSimRaw from './countries_sim.json';

const countriesSim = countriesSimRaw as unknown as {
  countryLonLat: Record<string, { lon: number; lat: number }>;
  isoToCountryId: Record<string, string>;
};

/**
 * Real geographic anchor centers (lon, lat) for the 28 legacy macro-regions.
 */
export const LEGACY_REGION_LON_LAT: Record<string, { lon: number; lat: number }> = {
  reg_de: { lon: 10.5, lat: 50.8 },       // Deutschland & Alpenraum
  reg_fr: { lon: 2.5, lat: 47.4 },        // Frankreich & Benelux
  reg_it: { lon: 12.6, lat: 42.6 },       // Italien
  reg_es: { lon: -4.2, lat: 40.1 },       // Spanien & Portugal
  reg_uk: { lon: -2.2, lat: 54.0 },       // Großbritannien & Irland
  reg_scand: { lon: 15.8, lat: 62.6 },    // Skandinavien
  reg_is: { lon: -19.0, lat: 64.9 },      // Island
  reg_east_eu: { lon: 21.5, lat: 48.2 },  // Osteuropa & Balkan
  reg_ru: { lon: 88.0, lat: 61.5 },       // Russland & Sibirien
  reg_gl: { lon: -42.0, lat: 72.0 },      // Grönland
  reg_ca: { lon: -102.0, lat: 56.5 },     // Kanada
  reg_us: { lon: -97.5, lat: 39.2 },      // USA
  reg_mx: { lon: -96.5, lat: 19.5 },      // Mexiko & Mittelamerika
  reg_car: { lon: -74.5, lat: 19.5 },     // Karibik
  reg_sa_n: { lon: -56.0, lat: -8.0 },    // Brasilien & Nord-Südamerika
  reg_sa_s: { lon: -65.0, lat: -32.5 },   // Anden & Süd-Südamerika
  reg_me: { lon: 43.0, lat: 29.0 },       // Naher Osten & Türkei
  reg_nafr: { lon: 10.5, lat: 26.5 },     // Nordafrika
  reg_wafr: { lon: 5.5, lat: 8.5 },       // West- & Zentralafrika
  reg_eafr: { lon: 31.0, lat: -10.5 },    // Ost- & Südafrika
  reg_mg: { lon: 46.8, lat: -19.0 },      // Madagaskar
  reg_casia: { lon: 65.5, lat: 43.5 },    // Zentralasien
  reg_in: { lon: 79.0, lat: 22.0 },       // Indien & Südasien
  reg_cn: { lon: 108.5, lat: 34.5 },      // China & Ostasien
  reg_jp: { lon: 138.3, lat: 36.4 },      // Japan
  reg_sea: { lon: 106.5, lat: 8.5 },      // Südostasien
  reg_au: { lon: 134.5, lat: -25.2 },     // Australien
  reg_nz: { lon: 172.8, lat: -41.5 },     // Neuseeland
};

/** Per-country anchor centers (lon, lat) generated from countries-50m.json. */
export const REGION_LON_LAT: Record<string, { lon: number; lat: number }> = {
  ...LEGACY_REGION_LON_LAT,
  ...countriesSim.countryLonLat,
};

/**
 * Legacy ISO-3166-1 numeric code -> macro-region ID (used as template source during country baking).
 */
export const LEGACY_ISO_TO_REGION: Record<string, string> = {
  // Deutschland & Alpenraum (reg_de)
  '276': 'reg_de', // Germany
  '040': 'reg_de', // Austria
  '756': 'reg_de', // Switzerland
  '438': 'reg_de', // Liechtenstein

  // Frankreich & Benelux (reg_fr)
  '250': 'reg_fr', // France
  '056': 'reg_fr', // Belgium
  '528': 'reg_fr', // Netherlands
  '442': 'reg_fr', // Luxembourg
  '492': 'reg_fr', // Monaco

  // Italien (reg_it)
  '380': 'reg_it', // Italy
  '674': 'reg_it', // San Marino
  '336': 'reg_it', // Vatican
  '470': 'reg_it', // Malta

  // Spanien & Portugal (reg_es)
  '724': 'reg_es', // Spain
  '620': 'reg_es', // Portugal
  '020': 'reg_es', // Andorra

  // Großbritannien & Irland (reg_uk)
  '826': 'reg_uk', // United Kingdom
  '372': 'reg_uk', // Ireland
  '831': 'reg_uk', // Guernsey
  '832': 'reg_uk', // Jersey
  '833': 'reg_uk', // Isle of Man
  '234': 'reg_uk', // Faroe Islands

  // Skandinavien (reg_scand)
  '208': 'reg_scand', // Denmark
  '578': 'reg_scand', // Norway
  '752': 'reg_scand', // Sweden
  '246': 'reg_scand', // Finland
  '248': 'reg_scand', // Åland

  // Island (reg_is)
  '352': 'reg_is', // Iceland

  // Osteuropa & Balkan (reg_east_eu)
  '616': 'reg_east_eu', // Poland
  '203': 'reg_east_eu', // Czechia
  '703': 'reg_east_eu', // Slovakia
  '348': 'reg_east_eu', // Hungary
  '642': 'reg_east_eu', // Romania
  '100': 'reg_east_eu', // Bulgaria
  '300': 'reg_east_eu', // Greece
  '191': 'reg_east_eu', // Croatia
  '705': 'reg_east_eu', // Slovenia
  '688': 'reg_east_eu', // Serbia
  '070': 'reg_east_eu', // Bosnia and Herz.
  '499': 'reg_east_eu', // Montenegro
  '008': 'reg_east_eu', // Albania
  '807': 'reg_east_eu', // North Macedonia
  '498': 'reg_east_eu', // Moldova
  '804': 'reg_east_eu', // Ukraine
  '112': 'reg_east_eu', // Belarus
  '440': 'reg_east_eu', // Lithuania
  '428': 'reg_east_eu', // Latvia
  '233': 'reg_east_eu', // Estonia
  '196': 'reg_east_eu', // Cyprus

  // Russland & Sibirien (reg_ru)
  '643': 'reg_ru', // Russia

  // Grönland (reg_gl)
  '304': 'reg_gl', // Greenland

  // Kanada (reg_ca)
  '124': 'reg_ca', // Canada
  '666': 'reg_ca', // St. Pierre & Miquelon

  // USA (reg_us)
  '840': 'reg_us', // United States
  '060': 'reg_us', // Bermuda

  // Mexiko & Mittelamerika (reg_mx)
  '484': 'reg_mx', // Mexico
  '320': 'reg_mx', // Guatemala
  '084': 'reg_mx', // Belize
  '340': 'reg_mx', // Honduras
  '222': 'reg_mx', // El Salvador
  '558': 'reg_mx', // Nicaragua
  '188': 'reg_mx', // Costa Rica
  '591': 'reg_mx', // Panama

  // Karibik (reg_car)
  '192': 'reg_car', // Cuba
  '388': 'reg_car', // Jamaica
  '332': 'reg_car', // Haiti
  '214': 'reg_car', // Dominican Rep.
  '630': 'reg_car', // Puerto Rico
  '044': 'reg_car', // Bahamas
  '780': 'reg_car', // Trinidad and Tobago
  '052': 'reg_car', // Barbados
  '662': 'reg_car', // Saint Lucia
  '308': 'reg_car', // Grenada
  '670': 'reg_car', // St. Vincent & Gren.
  '028': 'reg_car', // Antigua & Barbuda
  '212': 'reg_car', // Dominica
  '659': 'reg_car', // St. Kitts & Nevis
  '136': 'reg_car', // Cayman Is.
  '796': 'reg_car', // Turks & Caicos
  '092': 'reg_car', // British Virgin Is.
  '850': 'reg_car', // U.S. Virgin Is.
  '660': 'reg_car', // Anguilla
  '500': 'reg_car', // Montserrat
  '533': 'reg_car', // Aruba
  '531': 'reg_car', // Curaçao
  '534': 'reg_car', // Sint Maarten
  '663': 'reg_car', // St-Martin
  '652': 'reg_car', // St-Barthélemy

  // Brasilien & Nord-Südamerika (reg_sa_n)
  '076': 'reg_sa_n', // Brazil
  '170': 'reg_sa_n', // Colombia
  '862': 'reg_sa_n', // Venezuela
  '328': 'reg_sa_n', // Guyana
  '740': 'reg_sa_n', // Suriname
  '218': 'reg_sa_n', // Ecuador

  // Anden & Süd-Südamerika (reg_sa_s)
  '604': 'reg_sa_s', // Peru
  '068': 'reg_sa_s', // Bolivia
  '152': 'reg_sa_s', // Chile
  '032': 'reg_sa_s', // Argentina
  '858': 'reg_sa_s', // Uruguay
  '600': 'reg_sa_s', // Paraguay
  '238': 'reg_sa_s', // Falkland Is.
  '239': 'reg_sa_s', // S. Georgia

  // Naher Osten & Türkei (reg_me)
  '792': 'reg_me', // Turkey
  '760': 'reg_me', // Syria
  '422': 'reg_me', // Lebanon
  '376': 'reg_me', // Israel
  '400': 'reg_me', // Jordan
  '368': 'reg_me', // Iraq
  '364': 'reg_me', // Iran
  '682': 'reg_me', // Saudi Arabia
  '414': 'reg_me', // Kuwait
  '048': 'reg_me', // Bahrain
  '634': 'reg_me', // Qatar
  '784': 'reg_me', // UAE
  '512': 'reg_me', // Oman
  '887': 'reg_me', // Yemen
  '268': 'reg_me', // Georgia
  '051': 'reg_me', // Armenia
  '031': 'reg_me', // Azerbaijan

  // Nordafrika (reg_nafr)
  '818': 'reg_nafr', // Egypt
  '434': 'reg_nafr', // Libya
  '788': 'reg_nafr', // Tunisia
  '012': 'reg_nafr', // Algeria
  '504': 'reg_nafr', // Morocco
  '732': 'reg_nafr', // Western Sahara

  // West- & Zentralafrika (reg_wafr)
  '566': 'reg_wafr', // Nigeria
  '288': 'reg_wafr', // Ghana
  '384': 'reg_wafr', // Côte d'Ivoire
  '686': 'reg_wafr', // Senegal
  '466': 'reg_wafr', // Mali
  '562': 'reg_wafr', // Niger
  '148': 'reg_wafr', // Chad
  '854': 'reg_wafr', // Burkina Faso
  '478': 'reg_wafr', // Mauritania
  '324': 'reg_wafr', // Guinea
  '624': 'reg_wafr', // Guinea-Bissau
  '270': 'reg_wafr', // Gambia
  '694': 'reg_wafr', // Sierra Leone
  '430': 'reg_wafr', // Liberia
  '768': 'reg_wafr', // Togo
  '204': 'reg_wafr', // Benin
  '132': 'reg_wafr', // Cabo Verde
  '120': 'reg_wafr', // Cameroon
  '140': 'reg_wafr', // Central African Rep.
  '266': 'reg_wafr', // Gabon
  '226': 'reg_wafr', // Eq. Guinea
  '678': 'reg_wafr', // São Tomé and Principe
  '178': 'reg_wafr', // Congo
  '180': 'reg_wafr', // Dem. Rep. Congo

  // Ost- & Südafrika (reg_eafr)
  '729': 'reg_eafr', // Sudan
  '728': 'reg_eafr', // S. Sudan
  '231': 'reg_eafr', // Ethiopia
  '232': 'reg_eafr', // Eritrea
  '262': 'reg_eafr', // Djibouti
  '706': 'reg_eafr', // Somalia
  '404': 'reg_eafr', // Kenya
  '800': 'reg_eafr', // Uganda
  '834': 'reg_eafr', // Tanzania
  '646': 'reg_eafr', // Rwanda
  '108': 'reg_eafr', // Burundi
  '024': 'reg_eafr', // Angola
  '894': 'reg_eafr', // Zambia
  '454': 'reg_eafr', // Malawi
  '508': 'reg_eafr', // Mozambique
  '716': 'reg_eafr', // Zimbabwe
  '072': 'reg_eafr', // Botswana
  '516': 'reg_eafr', // Namibia
  '710': 'reg_eafr', // South Africa
  '426': 'reg_eafr', // Lesotho
  '748': 'reg_eafr', // eSwatini
  '654': 'reg_eafr', // Saint Helena

  // Madagaskar (reg_mg)
  '450': 'reg_mg', // Madagascar
  '174': 'reg_mg', // Comoros
  '480': 'reg_mg', // Mauritius
  '690': 'reg_mg', // Seychelles

  // Zentralasien (reg_casia)
  '398': 'reg_casia', // Kazakhstan
  '860': 'reg_casia', // Uzbekistan
  '795': 'reg_casia', // Turkmenistan
  '417': 'reg_casia', // Kyrgyzstan
  '762': 'reg_casia', // Tajikistan
  '004': 'reg_casia', // Afghanistan

  // Indien & Südasien (reg_in)
  '356': 'reg_in', // India
  '586': 'reg_in', // Pakistan
  '050': 'reg_in', // Bangladesh
  '144': 'reg_in', // Sri Lanka
  '524': 'reg_in', // Nepal
  '064': 'reg_in', // Bhutan
  '462': 'reg_in', // Maldives
  '086': 'reg_in', // Br. Indian Ocean Ter.

  // China & Ostasien (reg_cn)
  '156': 'reg_cn', // China
  '496': 'reg_cn', // Mongolia
  '410': 'reg_cn', // South Korea
  '408': 'reg_cn', // North Korea
  '158': 'reg_cn', // Taiwan
  '344': 'reg_cn', // Hong Kong
  '446': 'reg_cn', // Macao

  // Japan (reg_jp)
  '392': 'reg_jp', // Japan

  // Südostasien (reg_sea)
  '764': 'reg_sea', // Thailand
  '704': 'reg_sea', // Vietnam
  '418': 'reg_sea', // Laos
  '116': 'reg_sea', // Cambodia
  '104': 'reg_sea', // Myanmar
  '458': 'reg_sea', // Malaysia
  '702': 'reg_sea', // Singapore
  '360': 'reg_sea', // Indonesia
  '096': 'reg_sea', // Brunei
  '626': 'reg_sea', // Timor-Leste
  '608': 'reg_sea', // Philippines

  // Australien (reg_au)
  '036': 'reg_au', // Australia
  '598': 'reg_au', // Papua New Guinea
  '540': 'reg_au', // New Caledonia
  '090': 'reg_au', // Solomon Is.
  '548': 'reg_au', // Vanuatu
  '316': 'reg_au', // Guam
  '580': 'reg_au', // N. Mariana Is.
  '583': 'reg_au', // Micronesia
  '584': 'reg_au', // Marshall Is.
  '585': 'reg_au', // Palau
  '520': 'reg_au', // Nauru
  '334': 'reg_au', // Heard & McDonald Is.
  '574': 'reg_au', // Norfolk Island

  // Neuseeland (reg_nz)
  '554': 'reg_nz', // New Zealand
  '242': 'reg_nz', // Fiji
  '882': 'reg_nz', // Samoa
  '776': 'reg_nz', // Tonga
  '570': 'reg_nz', // Niue
  '184': 'reg_nz', // Cook Is.
  '258': 'reg_nz', // Fr. Polynesia
  '016': 'reg_nz', // American Samoa
  '876': 'reg_nz', // Wallis & Futuna
  '296': 'reg_nz', // Kiribati
  '612': 'reg_nz', // Pitcairn Is.
};

/** Active ISO-3166-1 numeric code -> per-country simulation ID. */
export const ISO_TO_REGION: Record<string, string> = {
  ...LEGACY_ISO_TO_REGION,
  ...countriesSim.isoToCountryId,
};

/** Named fallback map for Natural Earth territories lacking numeric ISO codes */
export const NAME_TO_REGION: Record<string, string> = {
  Kosovo: 'reg_east_eu',
  Somaliland: 'reg_eafr',
  'N. Cyprus': 'reg_east_eu',
  'Siachen Glacier': 'reg_in',
  'Indian Ocean Ter.': 'reg_au',
  'Ashmore and Cartier Is.': 'reg_au',
  'Fr. S. Antarctic Lands': 'reg_eafr',
};

export function padIsoCode(iso: string | number | undefined | null): string | null {
  if (iso === undefined || iso === null || iso === '') return null;
  const s = String(iso).trim();
  if (!/^\d+$/.test(s)) return null;
  return s.padStart(3, '0');
}

export function getNearestRegionByLonLat(lon: number, lat: number): string {
  let bestId = 'reg_de';
  let bestKm = Infinity;
  for (const [regId, pt] of Object.entries(REGION_LON_LAT)) {
    const km = haversineKm(lon, lat, pt.lon, pt.lat);
    if (km < bestKm) {
      bestKm = km;
      bestId = regId;
    }
  }
  return bestId;
}

export function getRegionIdForIso(
  isoNum: string | number | undefined | null,
  fallbackLon?: number,
  fallbackLat?: number,
  countryName?: string
): string {
  const padded = padIsoCode(isoNum);
  const baseReg =
    (padded && ISO_TO_REGION[padded]) ||
    (countryName && NAME_TO_REGION[countryName]) ||
    null;

  // Exclave filter: when pixel coordinates are known, reassign overseas territories
  // belonging to European/distant ISO codes to their true geographic region.
  if (baseReg && fallbackLon !== undefined && fallbackLat !== undefined) {
    // France (250): French Guiana, Caribbean (Guadeloupe/Martinique), Reunion/Mayotte, St. Pierre, Pacific
    if (padded === '250') {
      if (fallbackLon < -40 && fallbackLat < 10) return 'reg_sa_n'; // French Guiana
      if (fallbackLon < -40 && fallbackLat >= 10 && fallbackLat < 30) return 'reg_car'; // Guadeloupe / Martinique
      if (fallbackLon < -40 && fallbackLat >= 30) return 'reg_ca'; // St. Pierre & Miquelon
      if (fallbackLon > 35 && fallbackLat < 0) return 'reg_mg'; // Réunion / Mayotte
      if (fallbackLon > 130 || fallbackLon < -120) return 'reg_nz'; // Pacific territories
    }
    // Netherlands (528): Caribbean islands
    if (padded === '528' && fallbackLon < -40) return 'reg_car';
    // United Kingdom (826): Caribbean, South Atlantic, Pacific
    if (padded === '826') {
      if (fallbackLon < -40 && fallbackLat > 0 && fallbackLat < 30) return 'reg_car';
      if (fallbackLon < -40 && fallbackLat <= 0) return 'reg_sa_s';
      if (fallbackLon > 100 || fallbackLon < -100) return 'reg_nz';
    }
    // Portugal (620) & Spain (724): keep Azores/Madeira/Canaries near parent, only remap extreme far outliers
    if (padded === '208' && fallbackLon < -15 && fallbackLat > 55) return 'reg_gl'; // Greenland tagged as Denmark
    // General anti-teleport guard: if a European region code appears in the Americas, Asia-Pacific, or Sub-Saharan Africa
    const isEuroRegion =
      baseReg === 'reg_fr' ||
      baseReg === 'reg_de' ||
      baseReg === 'reg_it' ||
      baseReg === 'reg_es' ||
      baseReg === 'reg_uk' ||
      baseReg === 'reg_scand' ||
      baseReg === 'reg_east_eu';
    if (isEuroRegion) {
      if (fallbackLon < -35 || fallbackLon > 55 || fallbackLat < 22) {
        return getNearestRegionByLonLat(fallbackLon, fallbackLat);
      }
    }
    // Russia (643) stays reg_ru across Eurasia
    // USA (840): Alaska/Hawaii stay reg_us unless far western Pacific
    if (padded === '840' && fallbackLon > 130 && fallbackLat < 25) return 'reg_au';
    return baseReg;
  }

  if (baseReg) return baseReg;
  if (fallbackLon !== undefined && fallbackLat !== undefined) {
    return getNearestRegionByLonLat(fallbackLon, fallbackLat);
  }
  return 'reg_de';
}

/** Inverted ISO -> list of ISO codes per region (used by validation) */
export function getIsoCodesForRegion(regionId: string): string[] {
  return Object.entries(ISO_TO_REGION)
    .filter(([, reg]) => reg === regionId)
    .map(([iso]) => iso);
}
