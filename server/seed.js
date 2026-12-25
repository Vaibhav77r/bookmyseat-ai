import crypto from 'node:crypto';
import { getDb, closeDb } from './db.js';
import { hashPassword } from './auth.js';
import { signQrToken } from './qr.js';

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rowLetter(i) {
  return String.fromCharCode(65 + i);
}

function futureMs(hoursAhead) {
  return Date.now() + Math.round(hoursAhead * 60 * 60 * 1000);
}

function alignToHour(ms, minutes = 0) {
  const d = new Date(ms);
  d.setMinutes(minutes, 0, 0);
  return d.getTime();
}

export function seedDatabase({ force = false } = {}) {
  const db = getDb();
  const existingEvents = db.prepare('SELECT COUNT(*) as cnt FROM events').get().cnt;
  if (existingEvents > 0 && !force) {
    return false;
  }

  if (force) {
    const tables = [
      'booking_velocity_snapshots',
      'user_saved_events',
      'reviews',
      'refunds',
      'booking_tickets',
      'bookings',
      'payments',
      'seats',
      'showtimes',
      'events',
      'venues',
      'promo_codes',
      'users',
    ];
    db.exec('PRAGMA foreign_keys = OFF;');
    for (const t of tables) {
      db.exec(`DELETE FROM ${t};`);
    }
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const rand = seededRandom(20261221);
  const now = Date.now();
  const demoPass = hashPassword('demo1234');

  // 1. Promo codes
  const promos = [
    ['FIRST100', '₹100 off your first booking above ₹399', 'flat', 100, 100, 399, null],
    ['WEEKEND15', '15% off weekend movies & live shows (up to ₹250)', 'percent', 15, 250, 500, null],
    ['CONCERT20', '20% off Arena & Acoustic Concerts (up to ₹600)', 'percent', 20, 600, 900, 'concert'],
    ['IMAX50', '₹120 off movie bookings above ₹600', 'flat', 120, 120, 600, 'movie'],
  ];
  const insertPromo = db.prepare(
    `INSERT OR REPLACE INTO promo_codes (code, description, discount_type, discount_value, max_discount, min_amount, category_filter, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
  );
  for (const p of promos) insertPromo.run(...p);

  // 2. Users (distinct personas so AI Personalized Recommendations clearly differentiate!)
  const users = [
    {
      id: 'usr_scifi',
      name: 'Aarav Mehta',
      email: 'aarav@bookmyseat.ai',
      role: 'user',
      city: 'Mumbai',
      preferred_genres: ['Sci-Fi', 'Thriller', 'Anime', 'Cyberpunk', 'Action'],
      preferred_languages: ['English', 'Japanese'],
      preferred_formats: ['IMAX 3D', '4DX', 'Dolby Atmos'],
      budget_tier: 'premium',
      avatar_color: '#f43f5e',
      persona_label: 'Sci-Fi & IMAX Enthusiast',
    },
    {
      id: 'usr_music',
      name: 'Priya Nair',
      email: 'priya@bookmyseat.ai',
      role: 'user',
      city: 'Bengaluru',
      preferred_genres: ['Electronic', 'Indie', 'Rock', 'Acoustic', 'Musical'],
      preferred_languages: ['English', 'Hindi'],
      preferred_formats: ['Live Arena', 'Unplugged', 'Dolby Atmos'],
      budget_tier: 'mid',
      avatar_color: '#8b5cf6',
      persona_label: 'Live Music & Indie Fan',
    },
    {
      id: 'usr_comedy',
      name: 'Rohan Kapoor',
      email: 'rohan@bookmyseat.ai',
      role: 'user',
      city: 'Delhi',
      preferred_genres: ['Comedy', 'Adventure', 'Drama', 'Stand-Up', 'Theatre'],
      preferred_languages: ['Hindi', 'English'],
      preferred_formats: ['Club Live', 'Standard', 'Grand Stage'],
      budget_tier: 'budget',
      avatar_color: '#f59e0b',
      persona_label: 'Comedy & Theatre Explorer',
    },
    {
      id: 'usr_admin',
      name: 'Ananya Verma',
      email: 'organizer@bookmyseat.ai',
      role: 'organizer',
      city: 'Mumbai',
      preferred_genres: ['Sci-Fi', 'Electronic', 'Theatre', 'Thriller'],
      preferred_languages: ['English', 'Hindi'],
      preferred_formats: ['IMAX 3D', 'Live Arena', 'Grand Stage'],
      budget_tier: 'premium',
      avatar_color: '#10b981',
      persona_label: 'Organizer & Admin',
    },
  ];
  const insertUser = db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, city, preferred_genres, preferred_languages, preferred_formats, budget_tier, avatar_color, persona_label, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const u of users) {
    insertUser.run(
      u.id,
      u.name,
      u.email,
      demoPass,
      u.role,
      u.city,
      JSON.stringify(u.preferred_genres),
      JSON.stringify(u.preferred_languages),
      JSON.stringify(u.preferred_formats),
      u.budget_tier,
      u.avatar_color,
      u.persona_label,
      now - 15 * 86400000
    );
  }

  // 3. Venues (6 realistic venues across 3 cities)
  const venues = [
    {
      id: 'ven_pvr_icon',
      name: 'PVR ICON: Phoenix Palladium',
      city: 'Mumbai',
      area: 'Lower Parel',
      address: 'High Street Phoenix, Senapati Bapat Marg, Lower Parel, Mumbai',
      type: 'cinema',
      rows: 9,
      cols: 12,
      aisle_after_cols: [3, 9],
      layout_config: {
        stageLabel: 'IMAX LASER SCREEN',
        zones: [
          { name: 'Classic', rows: [0, 1, 2], priceFactor: 1.0, seatType: 'standard', color: '#64748b' },
          { name: 'Prime', rows: [3, 4, 5, 6], priceFactor: 1.35, seatType: 'prime', color: '#38bdf8' },
          { name: 'Recliner VIP', rows: [7, 8], priceFactor: 2.05, seatType: 'recliner', color: '#f59e0b' },
        ],
        accessibleSeats: ['A1', 'A2', 'A11', 'A12'],
      },
    },
    {
      id: 'ven_inox_indiranagar',
      name: 'INOX Laserplex: Garuda Mall',
      city: 'Bengaluru',
      area: 'Indiranagar',
      address: 'Magrath Road, Ashok Nagar, Bengaluru',
      type: 'cinema',
      rows: 8,
      cols: 12,
      aisle_after_cols: [3, 9],
      layout_config: {
        stageLabel: 'DOLBY ATMOS SCREEN',
        zones: [
          { name: 'Classic', rows: [0, 1], priceFactor: 1.0, seatType: 'standard', color: '#64748b' },
          { name: 'Prime', rows: [2, 3, 4, 5], priceFactor: 1.3, seatType: 'prime', color: '#38bdf8' },
          { name: 'Lounger', rows: [6, 7], priceFactor: 1.9, seatType: 'recliner', color: '#f59e0b' },
        ],
        accessibleSeats: ['A1', 'A12'],
      },
    },
    {
      id: 'ven_pvr_director',
      name: "PVR Director's Cut: Ambience",
      city: 'Delhi',
      area: 'Vasant Kunj',
      address: 'Ambience Mall, Nelson Mandela Marg, Vasant Kunj, New Delhi',
      type: 'cinema',
      rows: 8,
      cols: 10,
      aisle_after_cols: [2, 8],
      layout_config: {
        stageLabel: 'CURVED 4DX / LASER SCREEN',
        zones: [
          { name: 'Classic', rows: [0, 1], priceFactor: 1.0, seatType: 'standard', color: '#64748b' },
          { name: 'Prime', rows: [2, 3, 4, 5], priceFactor: 1.4, seatType: 'prime', color: '#38bdf8' },
          { name: 'Gold Recliner', rows: [6, 7], priceFactor: 2.1, seatType: 'recliner', color: '#f59e0b' },
        ],
        accessibleSeats: ['A1', 'A10'],
      },
    },
    {
      id: 'ven_jio_arena',
      name: 'Jio World Arena',
      city: 'Mumbai',
      area: 'Bandra Kurla Complex',
      address: 'G Block, BKC, Bandra East, Mumbai',
      type: 'arena',
      rows: 9,
      cols: 14,
      aisle_after_cols: [4, 10],
      layout_config: {
        stageLabel: 'MAIN FESTIVAL STAGE',
        zones: [
          { name: 'Fan Pit', rows: [0, 1, 2], priceFactor: 2.1, seatType: 'vip', color: '#f43f5e' },
          { name: 'Platinum Floor', rows: [3, 4, 5], priceFactor: 1.5, seatType: 'prime', color: '#a78bfa' },
          { name: 'Upper Deck', rows: [6, 7, 8], priceFactor: 1.0, seatType: 'standard', color: '#64748b' },
        ],
        accessibleSeats: ['D1', 'D14'],
      },
    },
    {
      id: 'ven_ncpa',
      name: 'NCPA Tata Theatre',
      city: 'Mumbai',
      area: 'Nariman Point',
      address: 'NCPA Marg, Nariman Point, Mumbai',
      type: 'theatre',
      rows: 8,
      cols: 12,
      aisle_after_cols: [3, 9],
      layout_config: {
        stageLabel: 'GRAND PROSCENIUM STAGE',
        zones: [
          { name: 'Front Orchestra', rows: [0, 1, 2], priceFactor: 1.85, seatType: 'vip', color: '#f59e0b' },
          { name: 'Center Stalls', rows: [3, 4, 5], priceFactor: 1.4, seatType: 'prime', color: '#38bdf8' },
          { name: 'Balcony', rows: [6, 7], priceFactor: 1.0, seatType: 'standard', color: '#64748b' },
        ],
        accessibleSeats: ['C1', 'C12'],
      },
    },
    {
      id: 'ven_indiranagar_club',
      name: 'The Habitat & Arena Club',
      city: 'Bengaluru',
      area: 'Koramangala',
      address: '80 Feet Road, 4th Block, Koramangala, Bengaluru',
      type: 'club',
      rows: 7,
      cols: 10,
      aisle_after_cols: [5],
      layout_config: {
        stageLabel: 'INTIMATE LIVE STAGE',
        zones: [
          { name: 'Front Row VIP', rows: [0, 1], priceFactor: 1.7, seatType: 'vip', color: '#f43f5e' },
          { name: 'Main Floor', rows: [2, 3, 4], priceFactor: 1.25, seatType: 'prime', color: '#38bdf8' },
          { name: 'Gallery', rows: [5, 6], priceFactor: 1.0, seatType: 'standard', color: '#64748b' },
        ],
        accessibleSeats: ['C1', 'C10'],
      },
    },
  ];
  const insertVenue = db.prepare(
    `INSERT INTO venues (id, name, city, area, address, type, rows, cols, aisle_after_cols, layout_config)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const v of venues) {
    insertVenue.run(
      v.id,
      v.name,
      v.city,
      v.area,
      v.address,
      v.type,
      v.rows,
      v.cols,
      JSON.stringify(v.aisle_after_cols),
      JSON.stringify(v.layout_config)
    );
  }

  // 4. Events (12 rich original events across movies, concerts, comedy, theatre, esports)
  const events = [
    {
      id: 'evt_solaris',
      slug: 'solaris-drift',
      title: 'Solaris Drift',
      subtitle: 'Beyond the final orbit lies the signal.',
      category: 'movie',
      genres: ['Sci-Fi', 'Adventure', 'Drama'],
      language: 'English',
      formats: ['IMAX 3D', 'Dolby Atmos', '2D'],
      duration_mins: 148,
      certificate: 'UA',
      rating: 4.8,
      vote_count: 14280,
      popularity_score: 97,
      base_price: 280,
      max_price: 780,
      poster_url: '/posters/solaris-drift.svg',
      accent_color: '#f59e0b',
      description:
        'When a deep-space relay intercepts a rhythmic broadcast from a rogue ringed exoplanet, a retired orbital navigator and an AI archivist embark on a one-way descent that blurs human memory and cosmic physics.',
      director_or_artist: 'Vikramaditya Sen',
      cast_list: ['Rhea Deshmukh', 'Devon Clarke', 'Kenji Takahashi', 'Meera Rao'],
      tags: ['mind-bending', 'space', 'visual-masterpiece', 'imax', 'epic', 'date-night'],
      release_date: '2026-12-11',
      is_featured: 1,
    },
    {
      id: 'evt_monsoon',
      slug: 'monsoon-noir',
      title: 'Monsoon Noir',
      subtitle: 'Every reflection hides a second alibi.',
      category: 'movie',
      genres: ['Thriller', 'Crime', 'Mystery'],
      language: 'Hindi',
      formats: ['Dolby Atmos', '2D'],
      duration_mins: 131,
      certificate: 'UA 16+',
      rating: 4.6,
      vote_count: 9840,
      popularity_score: 91,
      base_price: 220,
      max_price: 560,
      poster_url: '/posters/monsoon-noir.svg',
      accent_color: '#0ea5e9',
      description:
        'During the heaviest cloudburst in Mumbai history, a forensic sound engineer decodes a 4-second voicemail recorded at a locked marina warehouse—pulling him into a web of harbor politics and vanishing witnesses.',
      director_or_artist: 'Kabir Malhotra',
      cast_list: ['Arjun Bedi', 'Tara Sethi', 'Imran Qureshi', 'Nandini Iyer'],
      tags: ['neo-noir', 'suspense', 'rain', 'mystery', 'gripping', 'late-night'],
      release_date: '2026-12-04',
      is_featured: 1,
    },
    {
      id: 'evt_kaguya',
      slug: 'kaguya-protocol',
      title: 'Kaguya Protocol',
      subtitle: 'Memory is the last unregulated currency.',
      category: 'movie',
      genres: ['Anime', 'Cyberpunk', 'Sci-Fi', 'Action'],
      language: 'Japanese',
      formats: ['IMAX 3D', '4DX', '2D'],
      duration_mins: 118,
      certificate: 'UA 13+',
      rating: 4.9,
      vote_count: 11320,
      popularity_score: 94,
      base_price: 260,
      max_price: 720,
      poster_url: '/posters/kaguya-protocol.jpg',
      accent_color: '#e11d48',
      description:
        'Under a crimson eclipse in Neo-Kyoto, a rookie courier discovers that her stolen neural cartridge contains the banned blueprint to erase the city’s surveillance lattice. Hand-drawn spectacle fused with pulse-pounding synth scores.',
      director_or_artist: 'Haruto Sato',
      cast_list: ['Aoi Nakamura', 'Renji Kobayashi', 'Yuki Morita'],
      tags: ['adrenaline', 'cyberpunk', 'anime', 'mind-bending', 'stunning-animation', 'imax'],
      release_date: '2026-12-18',
      is_featured: 1,
    },
    {
      id: 'evt_raga',
      slug: 'the-last-raga',
      title: 'The Last Raga',
      subtitle: 'Some melodies refuse to end at dusk.',
      category: 'movie',
      genres: ['Drama', 'Musical'],
      language: 'Hindi',
      formats: ['Dolby Atmos', '2D'],
      duration_mins: 138,
      certificate: 'U',
      rating: 4.5,
      vote_count: 6410,
      popularity_score: 79,
      base_price: 190,
      max_price: 490,
      poster_url: '/posters/the-last-raga.jpg',
      accent_color: '#d97706',
      description:
        'In a crumbling sandstone haveli in Jaipur, an aging sitar maestro trains his estranged granddaughter for one final monsoon-night recital that could save their ancestral music archive.',
      director_or_artist: 'Siddharth Kulkarni',
      cast_list: ['Raghuveer Joshi', 'Diya Menon', 'Sameer Khan'],
      tags: ['emotional', 'family', 'classical', 'heartwarming', 'soulful'],
      release_date: '2026-11-28',
      is_featured: 0,
    },
    {
      id: 'evt_velvet',
      slug: 'velvet-heist',
      title: 'Velvet Heist',
      subtitle: 'Seven charmers. One diamond chandelier. Zero backup plan.',
      category: 'movie',
      genres: ['Comedy', 'Adventure', 'Action'],
      language: 'English',
      formats: ['2D', 'Dolby Atmos'],
      duration_mins: 124,
      certificate: 'UA',
      rating: 4.3,
      vote_count: 8120,
      popularity_score: 84,
      base_price: 210,
      max_price: 540,
      poster_url: '/posters/velvet-heist.svg',
      accent_color: '#10b981',
      description:
        'A breezy, razor-sharp caper following a retired wedding planner who recruits an escape magician, a pastry chef, and a skeptical auditor to pull off the most flamboyant emerald vault switch in Monaco.',
      director_or_artist: 'Neha Sharma',
      cast_list: ['Zoya Ali', 'Marcus Bennett', 'Varun Kapoor', 'Elena Novak'],
      tags: ['fun', 'family', 'heist', 'weekend', 'date-night', 'lighthearted'],
      release_date: '2026-12-06',
      is_featured: 0,
    },
    {
      id: 'evt_pines',
      slug: 'whispering-pines',
      title: 'Whispering Pines',
      subtitle: 'Never answer the knock before sunrise.',
      category: 'movie',
      genres: ['Horror', 'Mystery', 'Thriller'],
      language: 'English',
      formats: ['Dolby Atmos', '2D'],
      duration_mins: 112,
      certificate: 'A',
      rating: 4.2,
      vote_count: 5290,
      popularity_score: 76,
      base_price: 200,
      max_price: 480,
      poster_url: '/posters/whispering-pines.svg',
      accent_color: '#6366f1',
      description:
        'Three acoustic researchers hike into a fog-locked Himalayan cedar valley to map mysterious low-frequency hums—only to realize the sound mimics the voices of everyone who enters the cabin.',
      director_or_artist: 'Daniel Mathews',
      cast_list: ['Clara Reyes', 'Karan Gill', 'Maya Sengupta'],
      tags: ['horror', 'atmospheric', 'late-night', 'chilling', 'suspense'],
      release_date: '2026-12-12',
      is_featured: 0,
    },
    {
      id: 'evt_aurora',
      slug: 'aurora-pulse-live',
      title: 'Aurora Pulse: World Tour',
      subtitle: '360° holographic stadium sound experience.',
      category: 'concert',
      genres: ['Electronic', 'Indie', 'Synthpop'],
      language: 'English',
      formats: ['Live Arena', 'Dolby Spatial'],
      duration_mins: 150,
      certificate: 'UA',
      rating: 4.9,
      vote_count: 18400,
      popularity_score: 99,
      base_price: 1299,
      max_price: 3499,
      poster_url: '/posters/aurora-live.jpg',
      accent_color: '#d946ef',
      description:
        'Electronic duo Aurora Pulse brings their sold-out European arena rig to Mumbai—featuring a 40-foot circular LED halo, synchronized laser domes, live analog synths, and surprise orchestral guests.',
      director_or_artist: 'Aurora Pulse',
      cast_list: ['Aurora Pulse', 'DJ Kora (Opening)', 'Vayu Strings'],
      tags: ['live-energy', 'festival', 'edm', 'weekend', 'date-night', 'sold-out-fast'],
      release_date: '2026-12-22',
      is_featured: 1,
    },
    {
      id: 'evt_strings',
      slug: 'strings-and-echoes',
      title: 'Strings & Echoes: Unplugged',
      subtitle: 'An intimate candlelit indie-fusion evening.',
      category: 'concert',
      genres: ['Indie', 'Acoustic', 'Classical'],
      language: 'Hindi',
      formats: ['Unplugged', 'Club Live'],
      duration_mins: 120,
      certificate: 'U',
      rating: 4.7,
      vote_count: 4210,
      popularity_score: 82,
      base_price: 799,
      max_price: 1699,
      poster_url: '/posters/strings-echoes.svg',
      accent_color: '#f59e0b',
      description:
        'Strip away the distortion for a warm acoustic session blending indie storytelling, fretless bass, acoustic guitar, and gentle ambient tabla in a cozy tiered amphitheater setting.',
      director_or_artist: 'The Banyan Collective',
      cast_list: ['Anirudh Rao', 'Kavya Krishnan', 'Devika Bose'],
      tags: ['chill', 'acoustic', 'intimate', 'date-night', 'soulful', 'affordable'],
      release_date: '2026-12-23',
      is_featured: 0,
    },
    {
      id: 'evt_iron',
      slug: 'iron-horizon-rock',
      title: 'Iron Horizon: Rock Fest',
      subtitle: 'Loud riffs, pyrotechnics, zero compromise.',
      category: 'concert',
      genres: ['Rock', 'Alternative', 'Live'],
      language: 'English',
      formats: ['Live Arena'],
      duration_mins: 180,
      certificate: 'UA 13+',
      rating: 4.6,
      vote_count: 7930,
      popularity_score: 88,
      base_price: 999,
      max_price: 2799,
      poster_url: '/posters/steel-anthem.jpg',
      accent_color: '#ef4444',
      description:
        'Three powerhouse rock acts collide on one monumental stage with blistering solos, thunderous drum kits, and fiery visual production built for pure crowd catharsis.',
      director_or_artist: 'Iron Horizon & Guests',
      cast_list: ['Iron Horizon', 'Velvet Riot', 'Glass Transit'],
      tags: ['adrenaline', 'rock', 'festival', 'loud', 'weekend', 'group'],
      release_date: '2026-12-25',
      is_featured: 0,
    },
    {
      id: 'evt_comedy',
      slug: 'late-night-roast',
      title: 'Late Night Roast & Improv',
      subtitle: 'Unfiltered stand-up and audience crowd-work.',
      category: 'comedy',
      genres: ['Comedy', 'Stand-Up'],
      language: 'Hindi',
      formats: ['Club Live'],
      duration_mins: 95,
      certificate: 'A',
      rating: 4.7,
      vote_count: 6850,
      popularity_score: 86,
      base_price: 499,
      max_price: 999,
      poster_url: '/posters/laugh-circuit.svg',
      accent_color: '#f97316',
      description:
        'Four of India’s sharpest touring comics trade improvised roasts, startup nightmares, dating disasters, and spontaneous crowd-work rounds. Every show is completely unscripted after the first 20 minutes.',
      director_or_artist: 'Kunal Deshpande & Crew',
      cast_list: ['Kunal Deshpande', 'Shreya Menon', 'Tushar Jain', 'Aditi Rao'],
      tags: ['funny', 'weekend', 'affordable', 'chill', 'group', 'late-night'],
      release_date: '2026-12-22',
      is_featured: 0,
    },
    {
      id: 'evt_musical',
      slug: 'dynasty-of-light',
      title: 'Dynasty of Light: The Musical',
      subtitle: 'A grand theatrical epic with a 28-piece live orchestra.',
      category: 'theatre',
      genres: ['Theatre', 'Musical', 'Drama'],
      language: 'Hindi',
      formats: ['Grand Stage'],
      duration_mins: 155,
      certificate: 'U',
      rating: 4.8,
      vote_count: 5120,
      popularity_score: 85,
      base_price: 650,
      max_price: 2100,
      poster_url: '/posters/dynasty-of-light.svg',
      accent_color: '#eab308',
      description:
        'Opulent hand-painted backdrops, sweeping aerial choreography, rich period costumes, and an exhilarating live orchestral score illuminate a timeless tale of rival royal architects racing to build a palace of glass.',
      director_or_artist: 'Meghna Chatterjee',
      cast_list: ['Vikram Oberoi', 'Sana Mirza', 'Pranav Joshi'],
      tags: ['family', 'cultural', 'grand', 'weekend', 'orchestra', 'classic'],
      release_date: '2026-12-24',
      is_featured: 0,
    },
    {
      id: 'evt_esports',
      slug: 'apex-arena-finals',
      title: 'Apex Arena: Grand Finals',
      subtitle: 'Top 4 pro squads battle live for the championship trophy.',
      category: 'sports',
      genres: ['Esports', 'Action', 'Live'],
      language: 'English',
      formats: ['Live Arena'],
      duration_mins: 210,
      certificate: 'U',
      rating: 4.6,
      vote_count: 9340,
      popularity_score: 90,
      base_price: 599,
      max_price: 1799,
      poster_url: '/posters/apex-arena.svg',
      accent_color: '#06b6d4',
      description:
        'Experience championship-caliber tactical esports inside a roaring arena with panoramic LED replay screens, live caster booths, cosplay showcases, and team meet-and-greets.',
      director_or_artist: 'Apex Championship League',
      cast_list: ['Team Nova', 'Obsidian Pulse', 'Vortex India', 'Kyoto Zero'],
      tags: ['adrenaline', 'gaming', 'group', 'weekend', 'live-energy', 'youth'],
      release_date: '2026-12-26',
      is_featured: 0,
    },
  ];

  const insertEvent = db.prepare(
    `INSERT INTO events (
      id, slug, title, subtitle, category, genres, language, formats,
      duration_mins, certificate, rating, vote_count, popularity_score,
      base_price, max_price, poster_url, accent_color, description,
      director_or_artist, cast_list, tags, release_date, is_featured, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const e of events) {
    insertEvent.run(
      e.id,
      e.slug,
      e.title,
      e.subtitle,
      e.category,
      JSON.stringify(e.genres),
      e.language,
      JSON.stringify(e.formats),
      e.duration_mins,
      e.certificate,
      e.rating,
      e.vote_count,
      e.popularity_score,
      e.base_price,
      e.max_price,
      e.poster_url,
      e.accent_color,
      e.description,
      e.director_or_artist,
      JSON.stringify(e.cast_list),
      JSON.stringify(e.tags),
      e.release_date,
      e.is_featured,
      now - 10 * 86400000
    );
  }

  // 5. Showtimes + Seats + Velocity Curves
  // Mix of near-term (<2h, 8h, 24h, 54h, 96h, 120h) so all refund policy tiers and demand forecasts are demonstrable!
  const showtimeSpecs = [
    // Solaris Drift (hot demand!)
    { id: 'st_sol_1', event_id: 'evt_solaris', venue_id: 'ven_pvr_icon', screen: 'IMAX Audi 1', format: 'IMAX 3D', language: 'English', hrs: 7, mult: 1.15, occ: 0.72 },
    { id: 'st_sol_2', event_id: 'evt_solaris', venue_id: 'ven_pvr_icon', screen: 'IMAX Audi 1', format: 'IMAX 3D', language: 'English', hrs: 28, mult: 1.1, occ: 0.56 },
    { id: 'st_sol_3', event_id: 'evt_solaris', venue_id: 'ven_inox_indiranagar', screen: 'Atmos Screen 2', format: 'Dolby Atmos', language: 'English', hrs: 56, mult: 1.0, occ: 0.34 },
    { id: 'st_sol_4', event_id: 'evt_solaris', venue_id: 'ven_pvr_director', screen: 'Laser Audi 1', format: 'IMAX 3D', language: 'English', hrs: 78, mult: 1.05, occ: 0.29 },

    // Monsoon Noir
    { id: 'st_mon_1', event_id: 'evt_monsoon', venue_id: 'ven_pvr_icon', screen: 'Audi 3', format: 'Dolby Atmos', language: 'Hindi', hrs: 10, mult: 1.0, occ: 0.58 },
    { id: 'st_mon_2', event_id: 'evt_monsoon', venue_id: 'ven_pvr_director', screen: 'Audi 2', format: 'Dolby Atmos', language: 'Hindi', hrs: 32, mult: 0.95, occ: 0.42 },
    { id: 'st_mon_3', event_id: 'evt_monsoon', venue_id: 'ven_inox_indiranagar', screen: 'Screen 4', format: '2D', language: 'Hindi', hrs: 62, mult: 0.9, occ: 0.24 },

    // Kaguya Protocol
    { id: 'st_kag_1', event_id: 'evt_kaguya', venue_id: 'ven_pvr_icon', screen: 'IMAX Audi 2', format: 'IMAX 3D', language: 'Japanese', hrs: 9, mult: 1.12, occ: 0.78 },
    { id: 'st_kag_2', event_id: 'evt_kaguya', venue_id: 'ven_pvr_director', screen: '4DX Arena', format: '4DX', language: 'Japanese', hrs: 36, mult: 1.18, occ: 0.64 },
    { id: 'st_kag_3', event_id: 'evt_kaguya', venue_id: 'ven_inox_indiranagar', screen: 'Screen 1', format: '2D', language: 'Japanese', hrs: 74, mult: 0.95, occ: 0.37 },

    // The Last Raga
    { id: 'st_rag_1', event_id: 'evt_raga', venue_id: 'ven_pvr_director', screen: 'Audi 4', format: 'Dolby Atmos', language: 'Hindi', hrs: 18, mult: 0.95, occ: 0.38 },
    { id: 'st_rag_2', event_id: 'evt_raga', venue_id: 'ven_pvr_icon', screen: 'Audi 5', format: '2D', language: 'Hindi', hrs: 58, mult: 0.9, occ: 0.22 },

    // Velvet Heist
    { id: 'st_vel_1', event_id: 'evt_velvet', venue_id: 'ven_inox_indiranagar', screen: 'Screen 3', format: 'Dolby Atmos', language: 'English', hrs: 14, mult: 1.0, occ: 0.44 },
    { id: 'st_vel_2', event_id: 'evt_velvet', venue_id: 'ven_pvr_icon', screen: 'Audi 4', format: '2D', language: 'English', hrs: 52, mult: 0.95, occ: 0.28 },

    // Whispering Pines (includes one late show <2h away? Better 1.5h away for non-refundable test)
    { id: 'st_pin_1', event_id: 'evt_pines', venue_id: 'ven_pvr_icon', screen: 'Audi 6', format: 'Dolby Atmos', language: 'English', hrs: 1.5, mult: 1.0, occ: 0.49 },
    { id: 'st_pin_2', event_id: 'evt_pines', venue_id: 'ven_pvr_director', screen: 'Audi 3', format: '2D', language: 'English', hrs: 30, mult: 0.92, occ: 0.31 },

    // Aurora Pulse Live (mega surge!)
    { id: 'st_aur_1', event_id: 'evt_aurora', venue_id: 'ven_jio_arena', screen: 'Main Bowl', format: 'Live Arena', language: 'English', hrs: 30, mult: 1.1, occ: 0.84 },
    { id: 'st_aur_2', event_id: 'evt_aurora', venue_id: 'ven_jio_arena', screen: 'Main Bowl', format: 'Live Arena', language: 'English', hrs: 54, mult: 1.05, occ: 0.69 },

    // Strings & Echoes
    { id: 'st_str_1', event_id: 'evt_strings', venue_id: 'ven_indiranagar_club', screen: 'Acoustic Hall', format: 'Unplugged', language: 'Hindi', hrs: 34, mult: 1.0, occ: 0.52 },
    { id: 'st_str_2', event_id: 'evt_strings', venue_id: 'ven_ncpa', screen: 'Tata Main Hall', format: 'Unplugged', language: 'Hindi', hrs: 82, mult: 1.08, occ: 0.33 },

    // Iron Horizon Rock Fest
    { id: 'st_iro_1', event_id: 'evt_iron', venue_id: 'ven_jio_arena', screen: 'Outdoor Amphitheatre', format: 'Live Arena', language: 'English', hrs: 76, mult: 1.0, occ: 0.61 },
    { id: 'st_iro_2', event_id: 'evt_iron', venue_id: 'ven_jio_arena', screen: 'Outdoor Amphitheatre', format: 'Live Arena', language: 'English', hrs: 100, mult: 1.0, occ: 0.45 },

    // Late Night Roast
    { id: 'st_com_1', event_id: 'evt_comedy', venue_id: 'ven_indiranagar_club', screen: 'Main Room', format: 'Club Live', language: 'Hindi', hrs: 26, mult: 1.0, occ: 0.68 },
    { id: 'st_com_2', event_id: 'evt_comedy', venue_id: 'ven_indiranagar_club', screen: 'Main Room', format: 'Club Live', language: 'Hindi', hrs: 74, mult: 1.0, occ: 0.41 },

    // Dynasty of Light Musical
    { id: 'st_mus_1', event_id: 'evt_musical', venue_id: 'ven_ncpa', screen: 'Grand Stage', format: 'Grand Stage', language: 'Hindi', hrs: 55, mult: 1.05, occ: 0.57 },
    { id: 'st_mus_2', event_id: 'evt_musical', venue_id: 'ven_ncpa', screen: 'Grand Stage', format: 'Grand Stage', language: 'Hindi', hrs: 104, mult: 1.0, occ: 0.35 },

    // Apex Arena Esports
    { id: 'st_esp_1', event_id: 'evt_esports', venue_id: 'ven_jio_arena', screen: 'Championship Stage', format: 'Live Arena', language: 'English', hrs: 98, mult: 1.0, occ: 0.66 },
    { id: 'st_esp_2', event_id: 'evt_esports', venue_id: 'ven_jio_arena', screen: 'Championship Stage', format: 'Live Arena', language: 'English', hrs: 122, mult: 0.95, occ: 0.48 },
  ];

  const eventMap = new Map(events.map((e) => [e.id, e]));
  const venueMap = new Map(venues.map((v) => [v.id, v]));

  const insertShowtime = db.prepare(
    `INSERT INTO showtimes (id, event_id, venue_id, screen_name, format, language, start_time, end_time, price_multiplier, total_seats, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'on_sale')`
  );
  const insertSeat = db.prepare(
    `INSERT INTO seats (id, showtime_id, seat_label, row_label, row_index, col_index, zone, price, seat_type, is_aisle, is_accessible, status, locked_by, lock_session_id, lock_expires_at, booking_id, version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, 1)`
  );
  const insertVelocity = db.prepare(
    `INSERT INTO booking_velocity_snapshots (showtime_id, hours_before_show, cumulative_booked, total_seats, recorded_at)
     VALUES (?, ?, ?, ?, ?)`
  );

  for (const spec of showtimeSpecs) {
    const evt = eventMap.get(spec.event_id);
    const ven = venueMap.get(spec.venue_id);
    const totalSeats = ven.rows * ven.cols;
    const startTime = alignToHour(futureMs(spec.hrs), spec.hrs < 3 ? 30 : 0);
    const endTime = startTime + evt.duration_mins * 60 * 1000;

    insertShowtime.run(
      spec.id,
      spec.event_id,
      spec.venue_id,
      spec.screen,
      spec.format,
      spec.language,
      startTime,
      endTime,
      spec.mult,
      totalSeats
    );

    const aisles = new Set(ven.aisle_after_cols);
    const accessibleSet = new Set(ven.layout_config.accessibleSeats || []);

    // Weight occupancy slightly toward center-middle rows (realistic booking pattern)
    const seatCandidates = [];
    for (let r = 0; r < ven.rows; r++) {
      const rLabel = rowLetter(r);
      const zoneDef =
        ven.layout_config.zones.find((z) => z.rows.includes(r)) || ven.layout_config.zones[0];
      const basePrice = Math.round((evt.base_price * zoneDef.priceFactor * spec.mult) / 10) * 10;

      for (let c = 1; c <= ven.cols; c++) {
        const seatLabel = `${rLabel}${c}`;
        const isAisle = c === 1 || c === ven.cols || aisles.has(c) || aisles.has(c - 1);
        const isAccessible = accessibleSet.has(seatLabel);
        const centerDist = Math.abs(c - (ven.cols + 1) / 2) / (ven.cols / 2);
        const rowPref = 1 - Math.abs(r / (ven.rows - 1) - 0.58);
        const bookingLikelihood = rowPref * 0.55 + (1 - centerDist) * 0.45 + rand() * 0.65;
        seatCandidates.push({
          seatLabel,
          rLabel,
          r,
          c,
          zone: zoneDef.name,
          seatType: zoneDef.seatType,
          price: basePrice,
          isAisle: isAisle ? 1 : 0,
          isAccessible: isAccessible ? 1 : 0,
          bookingLikelihood,
        });
      }
    }

    // Reserve target occupancy, BUT intentionally keep at least one sweet-spot cluster open for AI Seat Advisor demo!
    const targetBooked = Math.min(totalSeats - 10, Math.round(totalSeats * spec.occ));
    const sweetRow = Math.round((ven.rows - 1) * 0.58);
    const midCol = Math.ceil(ven.cols / 2);
    const protectedLabels = new Set([
      `${rowLetter(sweetRow)}${midCol}`,
      `${rowLetter(sweetRow)}${midCol + 1}`,
      `${rowLetter(Math.max(0, sweetRow - 1))}${midCol}`,
      `${rowLetter(Math.max(0, sweetRow - 1))}${midCol + 1}`,
      `${rowLetter(sweetRow)}${midCol - 1}`,
    ]);

    const sorted = [...seatCandidates].sort((a, b) => b.bookingLikelihood - a.bookingLikelihood);
    const bookedLabels = new Set();
    for (const s of sorted) {
      if (bookedLabels.size >= targetBooked) break;
      if (protectedLabels.has(s.seatLabel)) continue;
      bookedLabels.add(s.seatLabel);
    }

    for (const s of seatCandidates) {
      const status = bookedLabels.has(s.seatLabel) ? 'booked' : 'available';
      insertSeat.run(
        `seat_${spec.id}_${s.seatLabel}`,
        spec.id,
        s.seatLabel,
        s.rLabel,
        s.r,
        s.c,
        s.zone,
        s.price,
        s.seatType,
        s.isAisle,
        s.isAccessible,
        status
      );
    }

    // Seed realistic cumulative velocity history up to "current" hours before show
    const currentHrsBefore = Math.max(0.5, spec.hrs);
    const currentBooked = bookedLabels.size;
    const points = [144, 120, 96, 72, 48, 36, 24, 16, 10, 6, 3, 1].filter((h) => h > currentHrsBefore);
    const milestones = [...points.sort((a, b) => b - a), currentHrsBefore];
    const startHorizon = Math.max(144, currentHrsBefore + 24);
    milestones.forEach((h, idx) => {
      const progress = (startHorizon - h) / (startHorizon - currentHrsBefore || 1);
      // S-curve style acceleration as curtain approaches
      const eased = idx === milestones.length - 1 ? 1 : Math.min(0.95, Math.pow(Math.max(0.05, progress), 1.45) * (0.9 + rand() * 0.16));
      const cum = idx === milestones.length - 1 ? currentBooked : Math.max(1, Math.round(currentBooked * eased));
      insertVelocity.run(spec.id, Number(h.toFixed(1)), cum, totalSeats, now - Math.round((h - currentHrsBefore) * 3600000));
    });
  }

  // 6. Historical User Bookings (fuels Collaborative Filtering & populates "My Bookings" demo immediately!)
  const seedBookings = [
    {
      user_id: 'usr_scifi',
      showtime_id: 'st_kag_1',
      event_id: 'evt_kaguya',
      seats: ['D5', 'D6'],
      ref: 'BMS-DEMO01',
      method: 'upi',
      instrument: 'UPI (aarav@okhdfcbank)',
      hoursAgo: 26,
    },
    {
      user_id: 'usr_scifi',
      showtime_id: 'st_mon_1',
      event_id: 'evt_monsoon',
      seats: ['E6'],
      ref: 'BMS-DEMO02',
      method: 'card',
      instrument: 'Visa •••• 4242',
      hoursAgo: 52,
    },
    {
      user_id: 'usr_music',
      showtime_id: 'st_aur_1',
      event_id: 'evt_aurora',
      seats: ['C6', 'C7'],
      ref: 'BMS-DEMO03',
      method: 'card',
      instrument: 'Mastercard •••• 5511',
      hoursAgo: 18,
    },
    {
      user_id: 'usr_music',
      showtime_id: 'st_str_1',
      event_id: 'evt_strings',
      seats: ['B5', 'B6'],
      ref: 'BMS-DEMO04',
      method: 'upi',
      instrument: 'UPI (priya@okaxis)',
      hoursAgo: 40,
    },
    {
      user_id: 'usr_comedy',
      showtime_id: 'st_com_1',
      event_id: 'evt_comedy',
      seats: ['C4', 'C5'],
      ref: 'BMS-DEMO05',
      method: 'wallet',
      instrument: 'Wallet · BookMySeat Wallet',
      hoursAgo: 14,
    },
    {
      user_id: 'usr_comedy',
      showtime_id: 'st_vel_1',
      event_id: 'evt_velvet',
      seats: ['D5', 'D6'],
      ref: 'BMS-DEMO06',
      method: 'netbanking',
      instrument: 'NetBanking · ICICI Bank',
      hoursAgo: 48,
    },
    {
      user_id: 'usr_admin',
      showtime_id: 'st_sol_1',
      event_id: 'evt_solaris',
      seats: ['E4', 'E5'],
      ref: 'BMS-DEMO07',
      method: 'card',
      instrument: 'Visa •••• 4242',
      hoursAgo: 12,
    },
  ];

  const insertBooking = db.prepare(
    `INSERT INTO bookings (id, booking_ref, user_id, showtime_id, event_id, status, subtotal, discount, convenience_fee, gst_amount, total_amount, refunded_amount, promo_code, payment_id, idempotency_key, attendee_name, attendee_email, attendee_phone, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'confirmed', ?, 0, ?, ?, ?, 0, NULL, ?, ?, ?, ?, '+91 98201 00112', ?, ?)`
  );
  const insertPayment = db.prepare(
    `INSERT INTO payments (id, booking_id, user_id, amount, subtotal, discount, fees, tax_gst, refunded_amount, currency, method, masked_instrument, status, failure_reason, gateway_ref, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, 0, 'INR', ?, ?, 'succeeded', NULL, ?, NULL, ?, ?)`
  );
  const insertTicket = db.prepare(
    `INSERT INTO booking_tickets (id, booking_id, showtime_id, seat_id, seat_label, zone, seat_price, ticket_code, qr_token, status, checked_in_at, cancelled_at, refund_amount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, NULL, 0)`
  );

  for (const sb of seedBookings) {
    const user = users.find((u) => u.id === sb.user_id);
    const createdAt = now - sb.hoursAgo * 3600000;
    const bookingId = `bk_${sb.ref.toLowerCase().replace('-', '_')}`;
    const paymentId = `pay_${sb.ref.toLowerCase().replace('-', '_')}`;

    const seatRows = sb.seats.map((lbl) =>
      db.prepare('SELECT * FROM seats WHERE showtime_id = ? AND seat_label = ?').get(sb.showtime_id, lbl)
    ).filter(Boolean);

    if (seatRows.length === 0) continue;

    const subtotal = seatRows.reduce((s, r) => s + r.price, 0);
    const fee = Math.min(180, Math.max(25, Math.round(subtotal * 0.06)));
    const gst = Math.round(fee * 0.18);
    const total = subtotal + fee + gst;

    insertBooking.run(
      bookingId,
      sb.ref,
      sb.user_id,
      sb.showtime_id,
      sb.event_id,
      subtotal,
      fee,
      gst,
      total,
      paymentId,
      `seed_idem_${sb.ref}`,
      user.name,
      user.email,
      createdAt,
      createdAt
    );

    insertPayment.run(
      paymentId,
      bookingId,
      sb.user_id,
      total,
      subtotal,
      fee,
      gst,
      sb.method,
      sb.instrument,
      `PAY_${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      createdAt,
      createdAt
    );

    for (const sr of seatRows) {
      db.prepare(`UPDATE seats SET status = 'booked', booking_id = ? WHERE id = ?`).run(bookingId, sr.id);
      const tktCode = `${sb.ref}-${sr.seat_label}`;
      const qrToken = signQrToken({
        bookingRef: sb.ref,
        ticketCode: tktCode,
        showtimeId: sb.showtime_id,
        seatLabel: sr.seat_label,
        issuedAt: createdAt,
      });
      insertTicket.run(
        `tkt_${sb.ref}_${sr.seat_label}`,
        bookingId,
        sb.showtime_id,
        sr.id,
        sr.seat_label,
        sr.zone,
        sr.price,
        tktCode,
        qrToken
      );
    }
  }

  // 7. Saved events
  const savedPairs = [
    ['usr_scifi', 'evt_solaris'],
    ['usr_scifi', 'evt_kaguya'],
    ['usr_music', 'evt_aurora'],
    ['usr_comedy', 'evt_comedy'],
  ];
  for (const [uid, eid] of savedPairs) {
    db.prepare(`INSERT OR IGNORE INTO user_saved_events (user_id, event_id, created_at) VALUES (?, ?, ?)`).run(
      uid,
      eid,
      now - 86400000
    );
  }

  // 8. Rich Authentic Reviews (powers AI Review Summarization aspect analysis!)
  const reviewBank = {
    evt_solaris: [
      ['Siddharth M.', 5, 'IMAX benchmark of the decade', 'Jaw-dropping visuals and breathtaking cinematography on the IMAX screen. The Dolby Atmos sound design rattled my seat during the orbital descent. Pacing slows slightly in the middle act, yet the emotional story and phenomenal acting completely hooked me.', 1],
      ['Elena R.', 5, 'Mind-bending sci-fi with a huge heart', 'Brilliant screenplay that balances hard science with deeply moving human performances. Rhea Deshmukh delivers a career-best acting performance. One of the greatest theatre experiences of the year.', 1],
      ['Karan T.', 4, 'Spectacular sound and scale, minor slow patches', 'Gorgeous production visuals and haunting music score. Act two feels a bit long and slow-paced for casual viewers, but the finale twist makes every minute worthwhile.', 1],
      ['Nisha P.', 5, 'Unforgettable cosmic drama', 'Stunned speechless by the final ten minutes. Incredible direction, crisp VFX, and stellar cast chemistry. Definitely worth watching in center IMAX seats.', 0],
      ['Arjun S.', 4, 'Great spectacle, slightly dense plot', 'Ambitious story and extraordinary visuals. A couple of dialogue scenes felt overly technical, though the visual direction and sound mixing are flawless.', 1],
      ['Tanvi K.', 5, 'Pure cinema magic', 'Saw it twice already! Every frame looks like art, the performances feel raw and authentic, and the orchestral soundtrack lingers for days.', 1],
    ],
    evt_monsoon: [
      ['Ritesh D.', 5, 'Atmospheric perfection', 'Gripping neo-noir thriller with razor-sharp suspense and rain-soaked cinematography. The sound engineering clue device is genius writing.', 1],
      ['Meghna B.', 4, 'Tense mystery with one predictable turn', 'Fantastic acting from Arjun Bedi and immersive moody lighting. The pacing slows briefly before the climax, yet the ending hits hard.', 1],
      ['Saurabh N.', 5, 'Best Indian thriller this year', 'Edge-of-the-seat screenplay, rich Mumbai atmosphere, and haunting score. Every supporting character leaves an impression.', 1],
      ['Pooja L.', 4, 'Dark, stylish, brilliantly shot', 'Stunning visuals and taut direction throughout. A bit bleak and violent in parts, so best suited for mature thriller fans.', 0],
      ['Dev A.', 3, 'Good mood, muddled middle', 'Loved the aesthetic and sound design, though the third-act plot twist felt slightly convenient and convoluted.', 1],
    ],
    evt_kaguya: [
      ['Harsh V.', 5, 'Visual overload in the best way!', 'Insane hand-drawn animation, electrifying cyberpunk soundtrack, and breakneck action choreography. Watching it in IMAX 3D was transcendent.', 1],
      ['Shruti G.', 5, 'Heart-pounding anime masterpiece', 'The neon megacity visuals and synth score are unreal. Surprisingly touching story beneath all the slick futuristic action.', 1],
      ['Nikhil K.', 5, 'Worth every rupee in 4DX', 'Incredible direction, vibrant colors, crisp pacing with zero filler. Best anime theatrical release in years.', 1],
      ['Riya S.', 4, 'Stunning art, fast dialogue', 'Breathtaking cinematography and amazing world-building. The plot moves very fast, so reading subtitles in action scenes gets intense.', 0],
      ['Aman J.', 5, 'Pure adrenaline rush', 'Spectacular sound mixing, jaw-dropping fight sequences, and an unforgettable ending. Crowd literally cheered when the credits rolled.', 1],
    ],
    evt_raga: [
      ['Kavita R.', 5, 'Soulful and deeply moving', 'Gorgeous performances and authentic classical music that gave me goosebumps. Slow, gentle pacing that rewards patient viewers.', 1],
      ['Manoj P.', 4, 'Beautiful tribute to heritage', 'Warm golden cinematography and heartfelt acting. The climax recital scene is pure magic, though younger crowds might find the story slow.', 1],
      ['Ankita S.', 5, 'A poetic masterpiece', 'Every song blends effortlessly into the emotional script. Truly heartwarming family cinema.', 0],
      ['Deepak C.', 3, 'Admirable music, overly familiar plot', 'Superb sitar compositions and lovely lighting, but the script follows a predictable mentorship formula.', 1],
    ],
    evt_velvet: [
      ['Tanya W.', 5, 'Breezy hilarious weekend fun!', 'Non-stop laughs, charming cast chemistry, and slick heist twists. Perfect lighthearted movie to watch with friends.', 1],
      ['Varun M.', 4, 'Stylish caper with great energy', 'Sharp comedic dialogue, fun costume production, and brisk pacing. Nothing groundbreaking in the plot, just pure crowd-pleasing fun.', 1],
      ['Gaurav S.', 4, 'Entertaining date-night pick', 'Loved the witty banter and vibrant casino set pieces. Ending wraps up a little too neatly, still had a blast.', 0],
      ['Neha D.', 3, 'Cute comedy, predictable twists', 'Decent jokes and likable performances, though the heist mechanics feel far-fetched if you overthink them.', 1],
    ],
    evt_pines: [
      ['Rohan B.', 4, 'Eerie sound design gave me chills', 'Creepy forest atmosphere and brilliant low-frequency sound work that builds genuine dread without relying only on cheap jump scares.', 1],
      ['Shalini T.', 4, 'Solid cabin mystery thriller', 'Unsettling cinematography and tense performances. Final fifteen minutes get a bit messy, yet the eerie mood works wonderfully.', 1],
      ['Kunal P.', 3, 'Slow burn horror', 'Great spooky setting and good acting, but pacing drags heavily during the first hour before scares arrive.', 0],
      ['Aditi N.', 5, 'Terrifying in a dark theatre', 'Genuinely freaked me out! The audio mimicry concept is super original and the cast feels believable.', 1],
    ],
    evt_aurora: [
      ['Zara K.', 5, 'Unreal laser show & sound!', 'Best live concert of my life! The 360-degree LED stage production, booming crystal-clear bass sound quality, and electric crowd energy blew the roof off Jio World Arena.', 1],
      ['Prateek S.', 5, 'Pure euphoria from start to finish', 'Flawless setlist, insane holographic visuals, and seamless transitions. Entry queues moved smoothly, though drinks were slightly pricey.', 1],
      ['Ishaan V.', 5, 'World-class production quality', 'Sound mixing was crisp even in the upper deck and the crowd vibe was unbeatable. Every drop hit like magic.', 1],
      ['Simran G.', 4, 'Incredible night, slow exit traffic', 'Amazing lighting production and non-stop dancing energy. Only minor con was exiting the venue parking afterward took 40 minutes.', 0],
      ['Aakash M.', 5, 'Goosebumps all evening', 'When the strings joined mid-set the whole arena screamed. Worth every rupee of the Fan Pit ticket!', 1],
    ],
    evt_strings: [
      ['Bhavna J.', 5, 'Intimate and magical', 'Warm acoustic sound quality and soulful setlist in a cozy venue. You could feel every guitar note up close.', 1],
      ['Chetan H.', 4, 'Relaxing unplugged vibe', 'Lovely crowd vibe and heartfelt vocal performances. Seating was super comfortable with great sightlines.', 1],
      ['Mansi R.', 5, 'Perfect date night concert', 'Candlelit ambiance, soothing arrangements, and genuine banter between songs. Left feeling completely refreshed.', 0],
      ['Yash P.', 4, 'Great music, short encore', 'Wonderful acoustic harmonies and clean mixing. Wished the set lasted 20 minutes longer!', 1],
    ],
    evt_iron: [
      ['Vikrant S.', 5, 'Face-melting guitars and energy!', 'Thunderous sound system, blazing pyrotechnics, and wild crowd energy. Iron Horizon shredded every classic anthem live.', 1],
      ['Akshay R.', 4, 'Awesome rock fest lineup', 'Killer stage production and passionate performances from all three bands. Earplugs recommended near the front!', 1],
      ['Rhea K.', 5, 'High octane live rock', 'Pure adrenaline setlist with zero dull moments. Huge sound clarity and killer lighting.', 0],
      ['Soham D.', 4, 'Fun loud night, long bar line', 'Bands sounded phenomenal live. Concessions line was a little congested between sets.', 1],
    ],
    evt_comedy: [
      ['Pallavi G.', 5, 'Laughed till my jaw hurt!', 'Sharp unscripted crowd work and brilliant timing. Kunal and Shreya crushed the stage with hilarious startup jokes.', 1],
      ['Mayank S.', 4, 'Super fun night out', 'Great intimate club vibe and punchy setlists from every comic. One opener dragged slightly, headliner was 10/10.', 1],
      ['Kritika M.', 5, 'Zero dull minutes', 'Refreshingly bold comedy with wild improv rounds. Amazing value for the ticket price!', 0],
      ['Ankit P.', 4, 'Great laughs, tight seating', 'Really funny jokes and lively audience energy. Venue chairs are a little snug for tall folks.', 1],
    ],
    evt_musical: [
      ['Sunita A.', 5, 'Broadway-level spectacle in Mumbai', 'Breathtaking costumes, powerful live orchestra sound, and dazzling stage lighting. A grand triumph for Indian theatre.', 1],
      ['Rajesh V.', 5, 'Captivating for the entire family', 'Emotional performances and jaw-dropping rotating sets. Front orchestra view felt completely immersive.', 1],
      ['Ira B.', 4, 'Opulent staging and music', 'Gorgeous visual production and soaring vocals. Second half runs slightly long, still unforgettable.', 0],
      ['Nitin G.', 5, 'Pure theatrical grandeur', 'Every musical number felt huge and heartfelt. Tata Theatre acoustics made the orchestra shine.', 1],
    ],
    evt_esports: [
      ['Aryan C.', 5, 'Wild arena hype!', 'Insane live crowd energy, crystal-clear giant LED screens, and electric casting. Watching the overtime clutch live gave chills.', 1],
      ['Taran K.', 4, 'Awesome esports production', 'Fun stage lights, smooth event pacing, and cool team booths. Slightly warm inside the hall during peak matches.', 1],
      ['Kabir R.', 5, 'Unbelievable finals atmosphere', 'Best live gaming event in the country. Roaring chants and huge replay clarity from every floor seat.', 0],
    ],
  };

  const insertReview = db.prepare(
    `INSERT INTO reviews (id, event_id, user_id, author_name, rating, title, body, verified_booking, helpful_count, created_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
  );
  let revIdx = 1;
  for (const [eventId, list] of Object.entries(reviewBank)) {
    for (const [author, rating, title, body, verified] of list) {
      insertReview.run(
        `rev_${revIdx++}`,
        eventId,
        author,
        rating,
        title,
        body,
        verified,
        Math.floor(4 + rand() * 38),
        now - Math.floor(rand() * 14 * 86400000)
      );
    }
  }

  return true;
}

// Allow direct CLI run: `node seed.js --force`
const isMain = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isMain) {
  const force = process.argv.includes('--force');
  const didSeed = seedDatabase({ force });
  console.log(didSeed ? 'Database seeded successfully.' : 'Database already seeded (use --force to reset).');
  closeDb();
}
