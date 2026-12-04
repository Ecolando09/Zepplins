// Invented naming languages, one per region, so neighbouring names sound related.
// Every name is checked against well-known real places and a rude-word list.
import { makeRng } from '../../src/sim/rng.js';

const LANGS = [
  { // 0 · the home continent: hard consonants, -mark, -heim-like endings of its own
    on: ['b', 'br', 'd', 'dr', 'g', 'gr', 'h', 'k', 'kl', 'l', 'm', 'n', 'r', 's', 'st', 'str', 't', 'tr', 'v', 'w', 'th', 'sk'],
    nu: ['a', 'e', 'i', 'o', 'u', 'ae', 'ei', 'au', 'y'],
    co: ['', '', 'n', 'r', 'l', 'nd', 'rn', 'st', 'th', 'ck', 'm', 'ld'],
    town: ['wick', 'stead', 'mere', 'ford', 'holt', 'brun', 'stow', 'ness', 'by', 'marsh', 'hafen', 'dun'],
    land: ['mark', 'ria', 'land', 'ovia', 'heim'],
  },
  { // 1 · the east: open syllables, -an, -esh, -abad-like endings of its own
    on: ['k', 'kh', 'q', 's', 'sh', 'z', 'zh', 'b', 'd', 'm', 'n', 'r', 't', 'y', 'v', 'j', 'g'],
    nu: ['a', 'a', 'e', 'i', 'o', 'u', 'aa', 'ai', 'ei'],
    co: ['', '', 'n', 'r', 'sh', 'z', 'm', 'k', 'l'],
    town: ['esh', 'and', 'azar', 'ir', 'umar', 'kesh', 'avan', 'ol', 'oruz', 'eyn'],
    land: ['an', 'esh', 'aria', 'ostan', 'avar'],
  },
  { // 2 · the south: soft, many vowels
    on: ['b', 'd', 'g', 'k', 'l', 'm', 'mb', 'n', 'nd', 'ng', 'p', 's', 't', 'w', 'y', 'z'],
    nu: ['a', 'a', 'e', 'i', 'o', 'u', 'ia', 'ua'],
    co: ['', '', '', 'n', 'm', 'l'],
    town: ['ala', 'ombe', 'anga', 'ezi', 'uru', 'abo', 'ika', 'ondo', 'usa'],
    land: ['ia', 'onga', 'awe', 'ala'],
  },
  { // 3 · the west across the ocean: clipped, -quin, -ett
    on: ['c', 'ch', 'f', 'g', 'h', 'j', 'l', 'm', 'p', 'qu', 'r', 's', 't', 'v', 'w'],
    nu: ['a', 'e', 'i', 'o', 'u', 'ea', 'oi'],
    co: ['', 'n', 'r', 't', 'l', 'ck', 's'],
    town: ['quin', 'ette', 'ville', 'ac', 'ot', 'erre', 'ham', 'ois', 'ard'],
    land: ['ia', 'onne', 'acq', 'era'],
  },
  { // 4 · the far side and the islands
    on: ['h', 'k', 'l', 'm', 'n', 'p', 'r', 't', 'v', 'w', 'ng', 'f'],
    nu: ['a', 'e', 'i', 'o', 'u', 'a', 'ai'],
    co: ['', '', '', '', 'n', 'k'],
    town: ['iki', 'ola', 'aru', 'unu', 'evai', 'opa', 'ahi', 'ita'],
    land: ['a', 'ia', 'oa', 'ari'],
  },
];

// Well-known real places (countries, capitals, big cities, seas, rivers, ranges)
// and words a name must not be or contain. Compared without spaces, case ignored.
const REAL = `afghanistan albania algeria andorra angola argentina armenia australia austria azerbaijan bahamas bahrain bangladesh barbados belarus belgium belize benin bhutan bolivia bosnia botswana brazil brunei bulgaria burkina burundi cambodia cameroon canada chad chile china colombia comoros congo croatia cuba cyprus czechia denmark djibouti dominica ecuador egypt eritrea estonia eswatini ethiopia fiji finland france gabon gambia georgia germany ghana greece grenada guatemala guinea guyana haiti honduras hungary iceland india indonesia iran iraq ireland israel italy jamaica japan jordan kazakhstan kenya kiribati korea kosovo kuwait kyrgyzstan laos latvia lebanon lesotho liberia libya liechtenstein lithuania luxembourg madagascar malawi malaysia maldives mali malta mauritania mauritius mexico micronesia moldova monaco mongolia montenegro morocco mozambique myanmar namibia nauru nepal netherlands nicaragua niger nigeria norway oman pakistan palau panama paraguay peru philippines poland portugal qatar romania russia rwanda samoa senegal serbia seychelles singapore slovakia slovenia somalia spain sudan suriname sweden switzerland syria taiwan tajikistan tanzania thailand togo tonga trinidad tunisia turkey turkmenistan tuvalu uganda ukraine uruguay uzbekistan vanuatu venezuela vietnam yemen zambia zimbabwe
prussia bavaria saxony bohemia moravia silesia galicia ottoman persia siam ceylon burma rhodesia abyssinia manchuria tibet bengal punjab natal transvaal zanzibar
london paris berlin rome madrid lisbon vienna prague budapest warsaw moscow kiev kyiv athens oslo stockholm helsinki copenhagen dublin edinburgh brussels amsterdam bern geneva zurich milan naples venice florence turin munich hamburg cologne dresden leipzig frankfurt bremen lyon marseille bordeaux nice seville barcelona valencia porto cairo tunis algiers rabat tripoli khartoum nairobi lagos accra dakar luanda harare durban cape capetown tokyo osaka kyoto beijing peking shanghai canton nanking delhi bombay mumbai calcutta madras karachi lahore kabul tehran baghdad damascus beirut jerusalem mecca medina riyadh muscat aden baku tiflis tbilisi yerevan tashkent samarkand bukhara kashgar lhasa hanoi saigon bangkok manila batavia jakarta sydney melbourne perth auckland wellington ottawa toronto montreal quebec boston york chicago washington philadelphia baltimore orleans havana lima quito bogota caracas santiago valparaiso buenos rio janeiro montevideo asuncion lapaz sucre mexico vera cruz panama kingston nassau honolulu anchorage vancouver seattle portland denver dallas houston phoenix angeles francisco diego oakland
atlantic pacific indian arctic antarctic mediterranean caribbean baltic adriatic aegean caspian aral sahara gobi kalahari amazon nile congo niger zambezi danube rhine rhone seine thames volga don dnieper ganges indus yangtze mekong mississippi missouri hudson orinoco parana alps andes himalaya himalayas rockies urals pyrenees carpathians caucasus atlas apennines balkan balkans everest kilimanjaro olympus etna vesuvius sicily sardinia corsica crete cyprus malta iceland greenland borneo sumatra java ceylon formosa hokkaido luzon tasmania hawaii bermuda azores canary madeira
gotham narnia mordor gondor westeros hyrule tamriel azeroth`.split(/\s+/);
const RUDE = 'arse ass bum butt cock crap cum cunt dick dildo fag fuck gay git jizz kike nazi nig nob piss poo poop porn prick pube puss rape sex shit slag slut smeg spaz tit turd twat wank whore anus anal homo damn hell jap boob coon cuck dyke tard bitch bollock knob hore'.split(' ');

const realSet = new Set(REAL.map((w) => w.replace(/[^a-z]/g, '')));
const tooClose = (n) => {
  const k = n.toLowerCase().replace(/[^a-z]/g, '');
  if (realSet.has(k)) return true;
  for (const w of RUDE) if (k.includes(w)) return true;
  for (const r of realSet) if (r.length >= 5 && (k.startsWith(r) || k.endsWith(r))) return true;
  return false;
};
export const isAllowedName = (n) => !tooClose(n);

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A name generator for one world: unique names, by language and kind. */
export function makeNamer(seed) {
  const used = new Set();
  const rng = makeRng(seed, 'names');
  const word = (L, syl) => {
    let s = '';
    for (let i = 0; i < syl; i++) s += (i === 0 || rng() < 0.7 ? rng.pick(L.on) : '') + rng.pick(L.nu) + (i === syl - 1 || rng() < 0.35 ? rng.pick(L.co) : '');
    return s.replace(/(.)\1\1/g, '$1$1');
  };
  const make = (lang, kind) => {
    const L = LANGS[lang % LANGS.length];
    for (let tries = 0; tries < 400; tries++) {
      let n;
      if (kind === 'town') n = rng() < 0.55 ? word(L, rng.int(1, 2)) + rng.pick(L.town) : word(L, rng.int(2, 3));
      else if (kind === 'nation') n = word(L, rng.int(1, 2)) + rng.pick(L.land);
      else n = word(L, rng.int(2, 3));
      n = cap(n.replace(/([aeiou])\1+/g, '$1'));
      if (n.length < 4 || n.length > 11) continue;
      if (used.has(n.toLowerCase()) || tooClose(n)) continue;
      used.add(n.toLowerCase());
      return n;
    }
    throw new Error('ran out of names');
  };
  return { make, used };
}
