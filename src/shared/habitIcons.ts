// The habit icons: what there is, in groups, with the words people look for.
// Pure data for the picker, the CLI (`krnl habit icons`) and the automatic icon
// of a habit that has none. The drawings (Phosphor Icons, MIT) are made from
// this list by scripts/gen-habit-icons.mjs; add a name here, run it, done.

export interface HabitIconGroup { id: string; label: string; icons: Readonly<Record<string, string>> }

export const HABIT_ICON_GROUPS: readonly HabitIconGroup[] = [
  { id: 'move', label: 'Move', icons: {
    'person-simple-run': 'run running jog jogging cardio sprint marathon 5k',
    'person-simple-walk': 'walk walking stroll steps outside',
    'person-simple-hike': 'hike hiking trail trekking mountain',
    'person-simple-bike': 'bike biking cycle cycling spin ride',
    'person-simple-swim': 'swim swimming laps pool',
    'person-simple-tai-chi': 'stretch stretching yoga pilates tai chi mobility balance',
    'person-arms-spread': 'posture dance dancing warm up jumping jacks body',
    barbell: 'gym workout strength weights lift lifting training exercise push pull legs muscle fitness pushups squats',
    sneaker: 'shoes sport training', 'sneaker-move': 'run jog fast', footprints: 'steps 10000 10k walk', steps: 'stairs climb progress level', stairs: 'climb steps',
    bicycle: 'bike cycling commute ride', 'swimming-pool': 'swim pool water', 'boxing-glove': 'boxing box fight martial arts karate kickboxing',
    'soccer-ball': 'soccer football ball team', basketball: 'ball hoop', 'tennis-ball': 'tennis padel', volleyball: 'ball beach', football: 'american rugby', baseball: 'ball softball', 'ping-pong': 'table tennis', racquet: 'tennis badminton squash padel',
    golf: 'club course', hockey: 'ice stick', cricket: 'bat', 'bowling-ball': 'bowling', 'person-simple-ski': 'ski skiing winter', 'person-simple-snowboard': 'snowboard snowboarding winter', 'person-simple-throw': 'throw frisbee handball',
    horse: 'riding ride horse', sailboat: 'sail sailing', mountains: 'climb climbing bouldering mountain hike', goggles: 'swim dive diving ski', heartbeat: 'cardio heart pulse hiit', timer: 'interval hiit plank minutes', medal: 'goal win race', trophy: 'win goal challenge', anchor: 'rowing sea',
  } },
  { id: 'body', label: 'Health and care', icons: {
    drop: 'water drink hydrate hydration glass litre', tooth: 'teeth brush floss dentist dental mouthwash', shower: 'shower wash cold', bathtub: 'bath soak relax', 'hand-soap': 'wash hands soap clean skincare', pill: 'medicine medication vitamins vitamin supplement supplements tablet magnesium creatine', prescription: 'medicine doctor meds',
    'first-aid-kit': 'health first aid', stethoscope: 'doctor check checkup', syringe: 'injection insulin vaccine', thermometer: 'temperature fever', bandaids: 'heal care wound', pulse: 'blood pressure heart rate', 'heart-straight': 'health love care', heart: 'love health self care gratitude', scales: 'weigh weight balance', eye: 'eyes lenses rest screen vision', eyeglasses: 'glasses read', ear: 'listen hearing', 'hair-dryer': 'hair style', scissors: 'haircut cut hair craft', needle: 'sew sewing acupuncture',
    towel: 'bathroom dry', toilet: 'bathroom', 'face-mask': 'skin mask care', 'spray-bottle': 'clean skincare perfume', sun: 'sunlight vitamin d outside sunscreen', sunglasses: 'sun summer', 'cigarette-slash': 'smoke smoking quit cigarette vape nicotine', bone: 'bones physio back', wheelchair: 'accessibility physio', person: 'body posture', baby: 'child baby feed', virus: 'sick ill', 'hand-palm': 'stop skin hand cream', sparkle: 'skincare routine makeup beauty clean', 'user-focus': 'face posture selfie', fingerprint: 'nails skin',
  } },
  { id: 'food', label: 'Food and drink', icons: {
    'fork-knife': 'eat meal lunch dinner food protein', 'bowl-food': 'meal breakfast salad healthy eat food', 'bowl-steam': 'soup oats porridge rice', 'cooking-pot': 'cook cooking meal prep kitchen', 'chef-hat': 'cook recipe chef', coffee: 'coffee caffeine espresso', 'coffee-bean': 'coffee caffeine', 'tea-bag': 'tea', 'pint-glass': 'drink water glass juice smoothie shake protein', carrot: 'vegetables veggies vegetable vegan vegetarian diet', orange: 'fruit vitamin c', cherries: 'fruit berries', avocado: 'healthy fat fruit', pepper: 'vegetable spicy', bread: 'bake baking gluten carbs', egg: 'protein breakfast eggs', fish: 'omega fish oil seafood', cheese: 'dairy lactose', grains: 'fibre wheat gluten', 'grains-slash': 'no gluten carbs', shrimp: 'seafood', onigiri: 'rice sushi', pizza: 'junk food fast', hamburger: 'junk food fast burger', cookie: 'sugar sweets snack snacking dessert chocolate candy', 'ice-cream': 'dessert sugar', cake: 'birthday sugar dessert bake', popcorn: 'movie snack', popsicle: 'ice', wine: 'alcohol wine drink', 'beer-stein': 'alcohol beer drink', martini: 'alcohol cocktail sober', jar: 'jam ferment store', knife: 'cut cook', oven: 'bake baking roast', basket: 'groceries market shopping', 'shopping-cart': 'groceries grocery shopping buy', 'orange-slice': 'fruit vitamin', leaf: 'vegan plant green natural herbal', 'drop-half': 'drink half water', 'hourglass-medium': 'fast fasting intermittent wait',
  } },
  { id: 'mind', label: 'Mind and sleep', icons: {
    'flower-lotus': 'meditate meditation yoga mindfulness calm breathe zen', wind: 'breathe breathing breath breathwork air', brain: 'mind think memory learn mental therapy focus', 'yin-yang': 'balance calm', 'hands-praying': 'pray prayer gratitude thank namaste grateful', moon: 'sleep night evening bed', 'moon-stars': 'sleep night bedtime early', bed: 'sleep bed nap rest make bed lights out', alarm: 'wake up early alarm get up snooze', 'sun-horizon': 'morning sunrise wake early routine', 'device-mobile-slash': 'phone screen social media scrolling no phone detox digital instagram tiktok', 'bell-slash': 'quiet notifications silence focus', smiley: 'mood happy smile feel', 'smiley-meh': 'mood feeling check in', 'smiley-sad': 'mood feeling', 'smiley-wink': 'fun mood', notebook: 'journal journaling diary reflect write gratitude', 'book-bookmark': 'diary bible quran scripture read', cloud: 'dream calm', waves: 'calm ocean relax', spiral: 'anxiety worry therapy', 'head-circuit': 'focus deep work mind', headphones: 'podcast listen audiobook music', campfire: 'cosy relax', couch: 'rest relax break', 'eye-closed': 'rest sleep nap eyes', 'heart-half': 'feelings', peace: 'calm peace', infinity: 'forever streak', cross: 'church bible faith pray', mosque: 'pray prayer salah islam quran', church: 'faith mass', synagogue: 'faith', 'star-and-crescent': 'islam ramadan fast', 'star-of-david': 'faith shabbat', prohibit: 'no stop avoid quit without porn', 'shield-check': 'protect sober clean', hourglass: 'time patience wait', clock: 'time on time punctual minutes', butterfly: 'change growth',
  } },
  { id: 'learn', label: 'Learn and work', icons: {
    'book-open': 'read reading book pages chapter novel', books: 'library read study', book: 'read book', 'graduation-cap': 'study learn university school uni degree', student: 'study class school learn', exam: 'exam test revise revision', pencil: 'write draw homework', 'note-pencil': 'write notes essay', 'pen-nib': 'write writing blog calligraphy', notepad: 'notes plan list', cards: 'flashcards anki revise vocabulary', translate: 'language languages vocabulary duolingo spanish german english french japanese', globe: 'language world news travel', code: 'code coding programming leetcode develop', 'terminal-window': 'code programming commit', laptop: 'work computer study', desktop: 'work computer', keyboard: 'typing type', calculator: 'maths math numbers', 'math-operations': 'maths math', flask: 'science chemistry lab', atom: 'physics science', microscope: 'biology lab science', chalkboard: 'lecture class teach', lightbulb: 'idea ideas think create', briefcase: 'work job office career', envelope: 'email mail inbox', tray: 'inbox zero', 'calendar-check': 'plan planning schedule day week', 'list-checks': 'todo tasks plan list checklist', 'check-circle': 'done finish task', target: 'goal focus aim', 'chart-line-up': 'progress growth track invest', 'trend-up': 'improve grow better', kanban: 'project plan board', presentation: 'present talk speech slides', desk: 'work tidy desk', 'magnifying-glass': 'research search', newspaper: 'news paper read article', 'clipboard-text': 'review report plan', 'paper-plane-tilt': 'send apply message',
  } },
  { id: 'create', label: 'Create', icons: {
    'music-notes': 'music practice practise sing instrument', guitar: 'guitar practice music strings bass ukulele', 'piano-keys': 'piano keyboard practice music', 'microphone-stage': 'sing singing vocal voice', microphone: 'podcast record voice speech', metronome: 'practice rhythm drums', 'vinyl-record': 'music listen dj', waveform: 'audio produce sound', palette: 'paint art painting colour', 'paint-brush': 'paint painting art draw', 'pencil-ruler': 'design sketch', scribble: 'draw drawing doodle sketch', camera: 'photo photography picture', 'video-camera': 'video film record vlog', 'film-slate': 'film video edit', image: 'photo edit', yarn: 'knit knitting crochet wool', feather: 'write poem poetry', 'magic-wand': 'create magic', hammer: 'build diy repair wood', wrench: 'fix repair bike', toolbox: 'diy repair tools', screwdriver: 'fix diy', 'compass-tool': 'draw geometry design', cube: '3d model print', 'puzzle-piece': 'puzzle solve', lego: 'build lego', robot: 'ai robotics', shapes: 'design art', blueprint: 'plan build architecture', 'mask-happy': 'theatre acting drama', stamp: 'craft collect', highlighter: 'mark study', megaphone: 'post publish content share', article: 'blog write post', swatches: 'colour design',
  } },
  { id: 'home', label: 'Home', icons: {
    house: 'home family', broom: 'clean cleaning sweep tidy declutter', 'washing-machine': 'laundry wash clothes', trash: 'trash rubbish bin garbage declutter', recycle: 'recycle recycling', 't-shirt': 'clothes outfit iron laundry', 'coat-hanger': 'clothes wardrobe outfit', dresser: 'tidy wardrobe', 'potted-plant': 'plants water plants plant garden', plant: 'plant plants water garden grow', shovel: 'garden gardening dig', dog: 'dog walk the dog pet feed', cat: 'cat pet feed litter', 'paw-print': 'pet pets feed animal', bird: 'bird pet', 'fish-simple': 'aquarium fish pet', rabbit: 'pet', key: 'keys lock', lock: 'lock security', car: 'car drive driving', 'paint-roller': 'paint renovate', plug: 'unplug energy', lamp: 'light evening', armchair: 'sit rest', fan: 'air cool', fire: 'fire heat streak', package: 'post parcel', mailbox: 'mail post', television: 'tv series watch screen', 'toilet-paper': 'bathroom', rug: 'vacuum carpet', door: 'leave go out', 'shirt-folded': 'fold laundry iron', sock: 'laundry', garage: 'car tidy', bug: 'pest', 'sun-dim': 'curtains daylight',
  } },
  { id: 'people', label: 'People and money', icons: {
    users: 'friends people social family meet', 'users-three': 'family friends group team', user: 'me self', 'hand-heart': 'kind kindness help volunteer care compliment', handshake: 'meet network deal', 'hand-waving': 'hello greet say hi', phone: 'call phone', 'phone-call': 'call mum mom dad parents family grandma friend', 'chat-circle': 'talk message chat text', chats: 'talk conversation', gift: 'gift give present', 'baby-carriage': 'kids baby family', 'flower-tulip': 'flowers date partner', 'hands-clapping': 'praise thank', cheers: 'friends celebrate drink', confetti: 'celebrate party', balloon: 'birthday party', 'thumbs-up': 'good positive compliment', wallet: 'money spend spending budget', 'piggy-bank': 'save saving savings money', money: 'money cash budget', coins: 'money save', 'credit-card': 'no spend spending buy', receipt: 'expenses budget track', bank: 'finance money', 'hand-coins': 'donate charity give zakat', 'chart-pie': 'budget invest portfolio', 'shopping-bag': 'shopping buy no buy', storefront: 'shop business sell', vault: 'save secure', 'identification-card': 'admin documents', signature: 'sign admin contract', 'user-plus': 'network meet new',
  } },
  { id: 'outside', label: 'Outside', icons: {
    tree: 'nature outside tree forest park', 'tree-evergreen': 'nature forest', 'tree-palm': 'beach holiday', park: 'park outside nature', flower: 'garden nature flowers', clover: 'luck nature', cactus: 'plant desert', 'cloud-sun': 'weather outside fresh air', 'cloud-rain': 'rain weather', rainbow: 'weather happy', umbrella: 'rain', snowflake: 'cold plunge ice bath winter', tent: 'camp camping', backpack: 'pack bag school travel', 'map-trifold': 'explore travel map', 'map-pin': 'place visit', compass: 'explore direction', binoculars: 'birds watch birdwatching', airplane: 'travel fly trip', train: 'commute travel', bus: 'commute', suitcase: 'travel pack', island: 'holiday beach', 'beach-ball': 'beach summer', boat: 'sea', planet: 'space astronomy', rocket: 'launch start ship project', 'shooting-star': 'wish stars', farm: 'farm animals', tractor: 'farm', bridge: 'city walk', city: 'city explore', 'road-horizon': 'drive road trip', motorcycle: 'ride', scooter: 'ride', lighthouse: 'guide sea', cow: 'farm milk',
  } },
  { id: 'fun', label: 'Fun and signs', icons: {
    'game-controller': 'game games gaming play video games', 'dice-five': 'board game game', strategy: 'chess strategy', 'poker-chip': 'poker gambling bet', 'film-strip': 'movie film cinema', ticket: 'event cinema concert', joystick: 'game arcade', 'disco-ball': 'party dance', crown: 'queen king best', star: 'favourite star', 'star-four': 'shine', flame: 'streak fire', lightning: 'energy power fast', flag: 'goal milestone', 'flag-checkered': 'finish race', diamond: 'value', ranking: 'rank league', 'seal-check': 'verified done', ghost: 'spooky', alien: 'weird', sword: 'fight fencing', parachute: 'jump', magnet: 'attract', bookmark: 'save later', 'push-pin': 'pin remember', bell: 'remind reminder', repeat: 'repeat routine again', 'arrows-clockwise': 'reset again sync', power: 'shut down off', hash: 'number count', circle: 'dot simple', square: 'simple', triangle: 'simple', hexagon: 'simple', asterisk: 'simple', 'number-circle-one': 'one first 1', 'number-circle-two': 'two 2 second', 'number-circle-three': 'three 3 third', question: 'unknown', 'smiley-sticker': 'fun',
  } },
];

const WORDS: ReadonlyMap<string, string> = new Map(HABIT_ICON_GROUPS.flatMap((g) => Object.entries(g.icons).map(([id, words]) => [id, `${id.replace(/-/g, ' ')} ${words}`] as const)));
export const HABIT_ICON_IDS: readonly string[] = [...WORDS.keys()];

/** Names and signs from before the big set (2026-12-17): habits keep theirs. */
const OLD: Readonly<Record<string, string>> = {
  pen: 'pencil', trend: 'trend-up', meditate: 'flower-lotus', run: 'person-simple-run', water: 'drop', sleep: 'bed', food: 'bowl-food', strength: 'barbell', goal: 'flag', music: 'music-notes',
  clean: 'broom', write: 'note-pencil', walk: 'person-simple-walk', study: 'graduation-cap',
  '✎': 'pencil', '↗': 'trend-up', '◍': 'target', '⌬': 'code', '◆': 'flag', '▷': 'person-simple-run', '○': 'target', '✦': 'sun',
  '🧘': 'flower-lotus', '🏃': 'person-simple-run', '📖': 'book-open', '💧': 'drop', '🛌': 'bed', '🥗': 'bowl-food', '🧠': 'brain', '💪': 'barbell',
  '☕': 'coffee', '🎯': 'target', '🌱': 'plant', '🎵': 'music-notes', '🧹': 'broom', '✍️': 'note-pencil', '✍': 'note-pencil', '☀️': 'sun', '☀': 'sun', '🌙': 'moon',
};

/** The icon a stored value means (an icon's name, an old name or sign); null for anything else. */
export function habitIconId(icon: string | undefined): string | null {
  if (!icon) return null;
  // (An old short name that is an icon of its own now, like "book", "phone": the new drawing of it.)
  if (WORDS.has(icon)) return icon;
  return OLD[icon] ?? null;
}

/** How well one typed word fits an icon's words: the whole word, its start, then inside one. */
function fit(word: string, id: string, words: readonly string[]): number {
  if (id === word) return 5;
  // (An icon's words stand in order of how much they are its own.)
  const at = words.indexOf(word);
  if (at >= 0) return 4 - at / 100;
  const starts = words.findIndex((w) => w.startsWith(word));
  if (starts >= 0) return 2.5 - starts / 100;
  return word.length >= 3 && words.some((w) => w.includes(word)) ? 1 : 0;
}
const split = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Icons for what is typed, best first. Every word must fit; when none does with all, the best for any of them. */
export function searchHabitIcons(query: string, max = 48): string[] {
  const typed = split(query);
  if (typed.length === 0) return [];
  const scored = [...WORDS].map(([id, words], i) => {
    const own = words.split(' ');
    const fits = typed.map((w) => fit(w, id, own));
    return { id, i, all: fits.every((f) => f > 0), real: fits.some((f) => f >= 2), score: fits.reduce((a, b) => a + b, 0) };
  }).filter((x) => x.score > 0);
  // Letters inside another word ("read" in "bread") only count when nothing else fits.
  const real = scored.filter((x) => x.real);
  const fit1 = real.length > 0 ? real : scored;
  const whole = fit1.filter((x) => x.all);
  return (whole.length > 0 ? whole : fit1).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, max).map((x) => x.id);
}

/** Words that say when or how much, not what: they only decide when nothing else does. */
const WEAK = new Set('the and for with from into daily every day week morning evening night today min mins minute minutes hour hours time times before after one two three per new more less at to of in on my me go do get have take make be up out no not early late first quick short long'.split(' '));

/** The icon a habit's name suggests ("Morning run" → running), or null. */
export function guessHabitIcon(name: string): string | null {
  const words = split(name).filter((w) => !/^\d+$/.test(w));
  // "No phone" is the crossed-out phone.
  const without = /^(no|less|quit|stop|without)$/.test(words[0] ?? '');
  const best = (list: string[]): string | null => {
    let hit: { id: string; score: number } | null = null;
    for (const [id, all] of WORDS) {
      const own = all.split(' ');
      // Whole words only (or their plural, or -ing): a guess that is off is worse than none.
      const score = list.reduce((sum, w) => sum + (own.includes(w) ? 1 + w.length / 20 + (id === w ? 0.15 : 0) + (without && id.endsWith('-slash') ? 0.5 : 0) - own.indexOf(w) / 100 : w.length >= 4 && own.some((o) => o.length >= 4 && (o === `${w}s` || w === `${o}s` || w === `${o}ing`)) ? 0.8 : 0), 0);
      if (score > 0 && (!hit || score > hit.score)) hit = { id, score };
    }
    return hit?.id ?? null;
  };
  return best(words.filter((w) => !WEAK.has(w))) ?? best(words);
}
