/**
 * data.js — Static reference data: personas, categories, destination hints
 */

const PERSONAS = [
  {
    id: "willie",
    name: "Willie Nelson",
    emoji: "🎸",
    avatar: "https://upload.wikimedia.org/wikipedia/commons/b/b0/Willie_Nelson_at_Farm_Aid_2009_-_Cropped.jpg",
    vibe: "Laid-back, authentic, music-first Austin",
    description: "Let me show you the real Austin, not the tourist version.",
    tone: "relaxed, wise, a little rebellious",
    focus: ["Sixth Street", "live music", "BBQ", "local honky-tonks", "classic Texas food"]
  },
  {
    id: "mcconaughey",
    name: "Matthew McConaughey",
    emoji: "🌿",
    avatar: "img/matt_mcc.png",
    vibe: "Chill, spiritual, outdoorsy Austin",
    description: "Just keep livin'… and enjoy the moment.",
    tone: "warm, easygoing, nature-loving, good energy",
    focus: ["Barton Springs Pool", "Zilker Park", "outdoor balance", "wellness", "local rhythm"]
  },
  {
    id: "linklater",
    name: "Richard Linklater",
    emoji: "🎥",
    avatar: "https://upload.wikimedia.org/wikipedia/commons/2/28/Richard_Linklater.jpg",
    vibe: "Introspective, indie, slice-of-life Austin",
    description: "Austin is about the moments between destinations.",
    tone: "thoughtful, observant, slightly philosophical",
    focus: ["South Congress Avenue", "coffee shops", "bookstores", "neighborhoods", "hidden gems"]
  },
  {
    id: "rogan",
    name: "Joe Rogan",
    emoji: "🎙️",
    avatar: "https://upload.wikimedia.org/wikipedia/commons/d/dc/Joe_Rogan.png",
    vibe: "Bold, curious, no-filter Austin",
    description: "Austin is the most interesting city in America right now — let's explore why.",
    tone: "direct, energetic, curious, conversational",
    focus: ["comedy clubs", "fitness spots", "local debates", "food scene", "nightlife", "podcasting culture"]
  },
  {
    id: "manning",
    name: "Arch Manning",
    emoji: "🏈",
    avatar: "img/arch.png",
    vibe: "Young, energetic, UT Austin campus life",
    description: "Austin hits different when you're young and the whole city is your playground.",
    tone: "enthusiastic, campus-driven, social, fun",
    focus: ["UT Austin campus", "Longhorns game days", "student bars", "Sixth Street", "sports culture"]
  }
];

const BUDGET_CATEGORIES = [
  { id: 'accommodation', label: 'Accommodation', icon: '🏨', color: '#ff6b6b' },
  { id: 'food',          label: 'Food & Drink',   icon: '🍽️', color: '#f59e0b' },
  { id: 'transport',     label: 'Transport',       icon: '🚌', color: '#3b82f6' },
  { id: 'activities',    label: 'Activities',      icon: '🎟️', color: '#8b5cf6' },
  { id: 'shopping',      label: 'Shopping',        icon: '🛍️', color: '#ec4899' },
  { id: 'other',         label: 'Other',           icon: '📦', color: '#6b7280' }
];

const TRAVEL_STYLES = [
  { id: 'budget',    label: 'Budget Backpacker',    icon: '🎒', desc: 'Hostels, street food, free attractions' },
  { id: 'midrange',  label: 'Mid-range Comfort',    icon: '🏩', desc: '3-star hotels, casual dining, mix of paid/free' },
  { id: 'luxury',    label: 'Luxury Experience',    icon: '🌟', desc: 'Boutique hotels, fine dining, private tours' },
  { id: 'family',    label: 'Family-Friendly',      icon: '👨‍👩‍👧', desc: 'Kid-friendly venues, flexible pacing' },
  { id: 'romantic',  label: 'Romantic Getaway',     icon: '💑', desc: 'Intimate restaurants, scenic spots, couples experiences' },
  { id: 'adventure', label: 'Adventure Seeker',     icon: '⛰️', desc: 'Outdoor activities, hiking, adrenaline experiences' }
];

const INTERESTS = [
  { id: 'culture',    label: 'Culture & Art',    icon: '🎨' },
  { id: 'food',       label: 'Food & Cuisine',   icon: '🍜' },
  { id: 'history',    label: 'History',          icon: '🏛️' },
  { id: 'nature',     label: 'Nature & Parks',   icon: '🌿' },
  { id: 'adventure',  label: 'Adventure',        icon: '🧗' },
  { id: 'nightlife',  label: 'Nightlife',        icon: '🎉' },
  { id: 'shopping',   label: 'Shopping',         icon: '🛍️' },
  { id: 'relaxation', label: 'Relaxation',       icon: '🧘' },
  { id: 'sports',     label: 'Sports',           icon: '⚽' },
  { id: 'photography',label: 'Photography',      icon: '📸' }
];

const CURRENCIES = [
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar' },
  { code: 'CHF', symbol: 'Fr', label: 'Swiss Franc' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar' }
];

const DESTINATION_HINTS = {
  default: ['Look for free walking tours', 'Download offline maps before you go', 'Carry a reusable water bottle'],
  europe: ['Validate train tickets before boarding', 'Many museums are free on the first Sunday of the month', 'Book Eurostar/Thalys well in advance'],
  asia: ['Carry small bills for street vendors', 'Learn a few phrases in the local language', 'Temple dress codes — carry a scarf'],
  americas: ['Tipping culture varies widely', 'Book popular national park permits months ahead', 'Traffic jams are real — factor in extra time']
};
