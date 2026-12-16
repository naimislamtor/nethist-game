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
export const SPY_AWAY_MS = 5_000;
export const SPY_CLUE_MAX = 40;

/** How many spies a group of n players gets. */
export const spyCount = (n: number) => (n >= 7 ? 2 : 1);

/** Word pairs: [civilian or spy word, the other one]. Which side the spies get is picked each game. */
export const SPY_WORDS: { en: [string, string]; bn: [string, string] }[] = [
  { en: ["Tea", "Coffee"], bn: ["চা", "কফি"] },
  { en: ["Mango", "Jackfruit"], bn: ["আম", "কাঁঠাল"] },
  { en: ["Cat", "Tiger"], bn: ["বিড়াল", "বাঘ"] },
  { en: ["Rickshaw", "Bus"], bn: ["রিকশা", "বাস"] },
  { en: ["River", "Sea"], bn: ["নদী", "সাগর"] },
  { en: ["Cricket", "Football"], bn: ["ক্রিকেট", "ফুটবল"] },
  { en: ["Doctor", "Nurse"], bn: ["ডাক্তার", "নার্স"] },
  { en: ["Phone", "Laptop"], bn: ["ফোন", "ল্যাপটপ"] },
  { en: ["Rice", "Bread"], bn: ["ভাত", "রুটি"] },
  { en: ["Rain", "Storm"], bn: ["বৃষ্টি", "ঝড়"] },
  { en: ["Moon", "Sun"], bn: ["চাঁদ", "সূর্য"] },
  { en: ["School", "University"], bn: ["স্কুল", "বিশ্ববিদ্যালয়"] },
  { en: ["Train", "Plane"], bn: ["ট্রেন", "বিমান"] },
  { en: ["Pen", "Pencil"], bn: ["কলম", "পেন্সিল"] },
  { en: ["Milk", "Yogurt"], bn: ["দুধ", "দই"] },
  { en: ["Hilsa", "Rohu"], bn: ["ইলিশ", "রুই"] },
  { en: ["Guitar", "Violin"], bn: ["গিটার", "বেহালা"] },
  { en: ["Shoes", "Sandals"], bn: ["জুতা", "স্যান্ডেল"] },
  { en: ["Umbrella", "Raincoat"], bn: ["ছাতা", "রেইনকোট"] },
  { en: ["Chicken", "Duck"], bn: ["মুরগি", "হাঁস"] },
  { en: ["Lion", "Elephant"], bn: ["সিংহ", "হাতি"] },
  { en: ["Pizza", "Burger"], bn: ["পিৎজা", "বার্গার"] },
  { en: ["Wedding", "Birthday"], bn: ["বিয়ে", "জন্মদিন"] },
  { en: ["Teacher", "Student"], bn: ["শিক্ষক", "ছাত্র"] },
  { en: ["Bed", "Sofa"], bn: ["খাট", "সোফা"] },
  { en: ["Mirror", "Window"], bn: ["আয়না", "জানালা"] },
  { en: ["Watermelon", "Pumpkin"], bn: ["তরমুজ", "কুমড়া"] },
  { en: ["Kite", "Balloon"], bn: ["ঘুড়ি", "বেলুন"] },
  { en: ["Fan", "Air conditioner"], bn: ["ফ্যান", "এসি"] },
  { en: ["Spoon", "Fork"], bn: ["চামচ", "কাঁটাচামচ"] },
  { en: ["Honey", "Sugar"], bn: ["মধু", "চিনি"] },
  { en: ["Police", "Soldier"], bn: ["পুলিশ", "সৈনিক"] },
  { en: ["Village", "City"], bn: ["গ্রাম", "শহর"] },
  { en: ["Boat", "Ship"], bn: ["নৌকা", "জাহাজ"] },
  { en: ["Ice cream", "Cake"], bn: ["আইসক্রিম", "কেক"] },
  { en: ["Singer", "Actor"], bn: ["গায়ক", "অভিনেতা"] },
  { en: ["Winter", "Summer"], bn: ["শীত", "গ্রীষ্ম"] },
  { en: ["Biryani", "Khichuri"], bn: ["বিরিয়ানি", "খিচুড়ি"] },
  { en: ["Rose", "Sunflower"], bn: ["গোলাপ", "সূর্যমুখী"] },
  { en: ["Hospital", "Pharmacy"], bn: ["হাসপাতাল", "ফার্মেসি"] },
  { en: ["Library", "Bookshop"], bn: ["লাইব্রেরি", "বইয়ের দোকান"] },
  { en: ["Doll", "Teddy bear"], bn: ["পুতুল", "টেডি বিয়ার"] },
  { en: ["Bicycle", "Motorbike"], bn: ["সাইকেল", "মোটরসাইকেল"] },
  { en: ["Dentist", "Barber"], bn: ["দাঁতের ডাক্তার", "নাপিত"] },
];

/** A secret word: which pair, and which side of it. */
export type SpyWord = { pair: number; side: 0 | 1 };

export type SpyPhase = "waiting" | "clue" | "vote" | "reveal" | "over";

export type SpyView = {
  code: string;
  hostId: string;
  visibility: "public" | "private";
  phase: SpyPhase;
  round: number;
  players: {
    id: string; name: string; connected: boolean; alive: boolean;
    /** every clue this player gave, one per round (null = they ran out of time) */
    clues: (string | null)[];
    voted: boolean;
    /** known once they are out, or for everyone at the end */
    role: "spy" | "civ" | null;
  }[];
  /** my own secret word (null while waiting) */
  word: SpyWord | null;
  /** index into players: whose turn to give a clue */
  turn: number;
  /** who I voted for this round ("skip" or a player id) */
  myVote: string | null;
  /** ms left in the current phase when this was sent */
  left: number;
  /** after a vote: who went out (null = nobody, a tie or skips) and the count for each player */
  result: { out: string | null; tally: Record<string, number> } | null;
  winner: "spy" | "civ" | null;
  /** both words, shown at the end: [civilian word, spy word] */
  words: [SpyWord, SpyWord] | null;
  chat: { from: string; name: string; text: string; at: number }[];
  game: number;
};

export type PublicSpy = { code: string; host: string; players: number };

/** The word itself, in the app's language. */
export const spyWordText = (w: SpyWord, lang: "en" | "bn") => SPY_WORDS[w.pair][lang][w.side];
