// Who is Spy: a party word game for 4-8 players.
// Everyone gets the same secret word except the spy (or two spies in a big group), who gets a
// similar but different word, and nobody is told which one they have. Players take turns giving
// a short clue about their word, then everyone votes for who they think is the spy.
// Civilians win when every spy is voted out; spies win when they are as many as the civilians.

export const SPY_MIN_PLAYERS = 4;
export const SPY_MAX_PLAYERS = 8;
export const SPY_CLUE_MS = 30_000;
export const SPY_VOTE_MS = 30_000;
export const SPY_REVEAL_MS = 5_000;
/** after a vote everyone first sees who voted for whom, for this long */
export const SPY_BALLOT_MS = 3_000;
export const SPY_AWAY_MS = 5_000;
export const SPY_CLUE_MAX = 40;

/** How many spies a group of n players gets. */
export const spyCount = (n: number) => (n >= 7 ? 2 : 1);

/** Word categories (shown to everyone, so the clues have a theme). */
export const SPY_CATS: { en: string; bn: string }[] = [
  { en: "Food & drink", bn: "খাবার ও পানীয়" },
  { en: "Animals", bn: "প্রাণী" },
  { en: "Places", bn: "জায়গা" },
  { en: "Things", bn: "জিনিসপত্র" },
  { en: "People & jobs", bn: "মানুষ ও পেশা" },
  { en: "Nature", bn: "প্রকৃতি" },
  { en: "Sports & fun", bn: "খেলা ও আনন্দ" },
  { en: "Travel", bn: "যাতায়াত" },
];

/** Word pairs: [civilian or spy word, the other one] and their category. Which side the spies get is picked each game. */
export const SPY_WORDS: { en: [string, string]; bn: [string, string]; cat: number }[] = [
  { en: ["Tea", "Coffee"], bn: ["চা", "কফি"], cat: 0 },
  { en: ["Mango", "Jackfruit"], bn: ["আম", "কাঁঠাল"], cat: 0 },
  { en: ["Cat", "Tiger"], bn: ["বিড়াল", "বাঘ"], cat: 1 },
  { en: ["Rickshaw", "Bus"], bn: ["রিকশা", "বাস"], cat: 7 },
  { en: ["River", "Sea"], bn: ["নদী", "সাগর"], cat: 5 },
  { en: ["Cricket", "Football"], bn: ["ক্রিকেট", "ফুটবল"], cat: 6 },
  { en: ["Doctor", "Nurse"], bn: ["ডাক্তার", "নার্স"], cat: 4 },
  { en: ["Phone", "Laptop"], bn: ["ফোন", "ল্যাপটপ"], cat: 3 },
  { en: ["Rice", "Bread"], bn: ["ভাত", "রুটি"], cat: 0 },
  { en: ["Rain", "Storm"], bn: ["বৃষ্টি", "ঝড়"], cat: 5 },
  { en: ["Moon", "Sun"], bn: ["চাঁদ", "সূর্য"], cat: 5 },
  { en: ["School", "University"], bn: ["স্কুল", "বিশ্ববিদ্যালয়"], cat: 2 },
  { en: ["Train", "Plane"], bn: ["ট্রেন", "বিমান"], cat: 7 },
  { en: ["Pen", "Pencil"], bn: ["কলম", "পেন্সিল"], cat: 3 },
  { en: ["Milk", "Yogurt"], bn: ["দুধ", "দই"], cat: 0 },
  { en: ["Hilsa", "Rohu"], bn: ["ইলিশ", "রুই"], cat: 1 },
  { en: ["Guitar", "Violin"], bn: ["গিটার", "বেহালা"], cat: 6 },
  { en: ["Shoes", "Sandals"], bn: ["জুতা", "স্যান্ডেল"], cat: 3 },
  { en: ["Umbrella", "Raincoat"], bn: ["ছাতা", "রেইনকোট"], cat: 3 },
  { en: ["Chicken", "Duck"], bn: ["মুরগি", "হাঁস"], cat: 1 },
  { en: ["Lion", "Elephant"], bn: ["সিংহ", "হাতি"], cat: 1 },
  { en: ["Pizza", "Burger"], bn: ["পিৎজা", "বার্গার"], cat: 0 },
  { en: ["Wedding", "Birthday"], bn: ["বিয়ে", "জন্মদিন"], cat: 6 },
  { en: ["Teacher", "Student"], bn: ["শিক্ষক", "ছাত্র"], cat: 4 },
  { en: ["Bed", "Sofa"], bn: ["খাট", "সোফা"], cat: 3 },
  { en: ["Mirror", "Window"], bn: ["আয়না", "জানালা"], cat: 3 },
  { en: ["Watermelon", "Pumpkin"], bn: ["তরমুজ", "কুমড়া"], cat: 0 },
  { en: ["Kite", "Balloon"], bn: ["ঘুড়ি", "বেলুন"], cat: 6 },
  { en: ["Fan", "Air conditioner"], bn: ["ফ্যান", "এসি"], cat: 3 },
  { en: ["Spoon", "Fork"], bn: ["চামচ", "কাঁটাচামচ"], cat: 3 },
  { en: ["Honey", "Sugar"], bn: ["মধু", "চিনি"], cat: 0 },
  { en: ["Police", "Soldier"], bn: ["পুলিশ", "সৈনিক"], cat: 4 },
  { en: ["Village", "City"], bn: ["গ্রাম", "শহর"], cat: 2 },
  { en: ["Boat", "Ship"], bn: ["নৌকা", "জাহাজ"], cat: 7 },
  { en: ["Ice cream", "Cake"], bn: ["আইসক্রিম", "কেক"], cat: 0 },
  { en: ["Singer", "Actor"], bn: ["গায়ক", "অভিনেতা"], cat: 4 },
  { en: ["Winter", "Summer"], bn: ["শীত", "গ্রীষ্ম"], cat: 5 },
  { en: ["Biryani", "Khichuri"], bn: ["বিরিয়ানি", "খিচুড়ি"], cat: 0 },
  { en: ["Rose", "Sunflower"], bn: ["গোলাপ", "সূর্যমুখী"], cat: 5 },
  { en: ["Hospital", "Pharmacy"], bn: ["হাসপাতাল", "ফার্মেসি"], cat: 2 },
  { en: ["Library", "Bookshop"], bn: ["লাইব্রেরি", "বইয়ের দোকান"], cat: 2 },
  { en: ["Doll", "Teddy bear"], bn: ["পুতুল", "টেডি বিয়ার"], cat: 3 },
  { en: ["Bicycle", "Motorbike"], bn: ["সাইকেল", "মোটরসাইকেল"], cat: 7 },
  { en: ["Dentist", "Barber"], bn: ["দাঁতের ডাক্তার", "নাপিত"], cat: 4 },
  { en: ["Goat", "Cow"], bn: ["ছাগল", "গরু"], cat: 1 },
  { en: ["Mosque", "Madrasa"], bn: ["মসজিদ", "মাদ্রাসা"], cat: 2 },
  { en: ["Carrom", "Ludo"], bn: ["ক্যারম", "লুডু"], cat: 6 },
  { en: ["Banana", "Papaya"], bn: ["কলা", "পেঁপে"], cat: 0 },
  { en: ["Crow", "Pigeon"], bn: ["কাক", "কবুতর"], cat: 1 },
  { en: ["Market", "Mall"], bn: ["বাজার", "শপিং মল"], cat: 2 },
  { en: ["Clock", "Watch"], bn: ["দেয়াল ঘড়ি", "হাতঘড়ি"], cat: 3 },
  { en: ["Tree", "Bamboo"], bn: ["গাছ", "বাঁশ"], cat: 5 },
  { en: ["Fish", "Shrimp"], bn: ["মাছ", "চিংড়ি"], cat: 1 },
  { en: ["Pond", "Lake"], bn: ["পুকুর", "হ্রদ"], cat: 5 },
  { en: ["Farmer", "Fisherman"], bn: ["কৃষক", "জেলে"], cat: 4 },
  { en: ["Badminton", "Tennis"], bn: ["ব্যাডমিন্টন", "টেনিস"], cat: 6 },
  { en: ["Launch", "Ferry"], bn: ["লঞ্চ", "ফেরি"], cat: 7 },
  { en: ["Samosa", "Singara"], bn: ["সমুচা", "সিঙ্গারা"], cat: 0 },
];

/** A secret word: which pair, and which side of it. */
export type SpyWord = { pair: number; side: 0 | 1 };

export type SpyPhase = "waiting" | "clue" | "vote" | "reveal" | "over";
/** classic: the spy gets a similar word and doesn't know. blank: the spy gets no word and knows. */
export type SpyMode = "classic" | "blank";
export const SPY_ROOM_FEE = 10;
/** Most saved rooms one player can own. */
export const SPY_MAX_ROOMS = 5;
export const SPY_NAME_MAX = 24;
export const SPY_PASSWORD_MAX = 20;
/** A kicked player can't come back for this long. */
export const SPY_KICK_MS = 10 * 60_000;

export type SpyPlayer = {
  id: string; name: string; connected: boolean; alive: boolean;
  /** every clue this player gave, one per round (null = ran out of time, "🎙️" = said it out loud) */
  clues: (string | null)[];
  voted: boolean;
  /** votes this player got; secret during the vote, shown when the votes are revealed */
  votes: number;
  /** known once they are out, or for everyone at the end */
  role: "spy" | "civ" | null;
};

/** A line in the room's log: system news, the judge running the game, or a player's message.
 *  text is English with {placeholders}; the app translates it. */
export type SpyLog = { k: "sys" | "judge" | "chat"; text: string; vars?: Record<string, string | number>; seat?: number | null; name?: string; from?: string; at: number };

export type SpyView = {
  code: string;
  name: string;
  /** a saved room someone paid for (null owner = a free quick-match room) */
  ownerId: string | null;
  admins: string[];
  /** who can start the game and change things: owner, admins, or the first player in a quick room */
  hostId: string;
  visibility: "public" | "private";
  locked: boolean;
  mode: SpyMode;
  /** number of seats (4-8) */
  size: number;
  phase: SpyPhase;
  round: number;
  /** seat by seat; null = empty */
  seats: (SpyPlayer | null)[];
  /** people watching (not seated) */
  audience: { id: string; name: string; connected: boolean }[];
  /** my seat index, or null when I'm watching */
  mySeat: number | null;
  /** my own secret word (null while waiting, when watching, or for the spy in blank mode) */
  word: SpyWord | null;
  /** the category of this game's words */
  cat: number | null;
  /** blank mode: the spy is told */
  iAmSpy: boolean;
  /** seat index whose turn it is to give a clue */
  turn: number;
  myVote: string | null;
  left: number;
  /** stage "ballots": everyone sees who voted for whom; then "out": who leaves the table */
  result: { out: string | null; tally: Record<string, number>; ballots: { from: string; to: string | null }[]; stage: "ballots" | "out" } | null;
  winner: "spy" | "civ" | null;
  /** both words, shown at the end: [civilian word, spy word (null in blank mode)] */
  words: [SpyWord, SpyWord | null] | null;
  log: SpyLog[];
  game: number;
};

export type PublicSpy = { code: string; name: string; host: string; players: number; size: number; locked: boolean; mode: SpyMode; playing: boolean };
/** One of my saved rooms (as owner or admin). */
export type MySpyRoom = { code: string; name: string; visibility: "public" | "private"; locked: boolean; mode: SpyMode; size: number; owner: boolean; inside: number };

/** The word itself, in the app's language. */
export const spyWordText = (w: SpyWord, lang: "en" | "bn") => SPY_WORDS[w.pair][lang][w.side];
export const spyCatText = (cat: number, lang: "en" | "bn") => SPY_CATS[cat]?.[lang] ?? "";
