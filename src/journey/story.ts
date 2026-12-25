// The journey film: one rendered set per scene (pc = 16:9, ph = 9:16), each with a depth map.
// Every fact here comes from Manish's own words or his résumé.

export type Fx = 'stars' | 'rain' | 'dust' | 'holo';
export type Cut = 'depth' | 'light' | 'fade';

export interface Beat { at: number; text: string }
export interface Scene {
  id: string; // file stem in /journey
  chapter: string; // small chapter card
  place: string;
  len: number; // scroll length of the hold, in screens
  beats: Beat[];
  fx?: Fx[];
  cut?: Cut; // how this scene arrives
  light?: [number, number]; // for 'light' cuts: where the light comes from (image uv)
  dolly?: [number, number]; // push from → to (0 = still)
  focus?: { pc: [number, number]; ph: [number, number] }; // point the camera pushes toward
  truck?: number; // sideways drift across the hold
  rail: string; // short name for the chapter rail
  rainBox?: { pc: [number, number, number, number]; ph: [number, number, number, number] }; // window glass, image uv
}

export const SCENES: Scene[] = [
  {
    id: 's1_school', rail: 'School', chapter: '2021 – 2023', place: 'Nenmeli, Chengalpattu', len: 1.2,
    beats: [
      { at: 0.0, text: 'Sree Gokulam Public School. Biology and Maths, cricket, gymnastics, yoga.' },
      { at: 0.45, text: 'Class 12 in 2023, and a head full of Interstellar.' },
    ],
    dolly: [0.0, 0.22], truck: 0.012, focus: { pc: [0.49, 0.45], ph: [0.5, 0.48] },
  },
  {
    id: 's2_spark', rail: 'Choosing AI', chapter: '2023', place: 'Home, the night I chose', len: 1.3, fx: ['stars'],
    beats: [
      { at: 0.0, text: 'Dyson spheres, Interstellar, Ready Player One: I kept imagining that future.' },
      { at: 0.4, text: 'AI was the closest thing to it. So I chose B.Tech in Artificial Intelligence.' },
    ],
    dolly: [0.04, 0.3], truck: -0.01, focus: { pc: [0.6, 0.62], ph: [0.55, 0.62] },
  },
  {
    id: 's3_srm', rail: 'SRM', chapter: '2023', place: 'SRM IST, Kattankulathur', len: 1.1,
    beats: [
      { at: 0.0, text: 'SRM, 2023. A scooter, a hostel bag, a new city.' },
      { at: 0.45, text: 'Year one: a big group of friends. Over time, smaller and closer.' },
    ],
    dolly: [0.02, 0.3], truck: 0.01, focus: { pc: [0.5, 0.5], ph: [0.5, 0.5] },
  },
  {
    id: 's4_techpark', rail: 'Tech Park', chapter: 'Year two', place: 'SRM Tech Park', len: 1.6, fx: ['dust'],
    beats: [
      { at: 0.0, text: 'Classes in Tech Park.' },
      { at: 0.3, text: 'Year two: 1st place at the CINTEL Next Gen AI hackathon.' },
      { at: 0.64, text: 'That is when I started building for real.' },
    ],
    dolly: [0.02, 0.26], truck: -0.012, focus: { pc: [0.52, 0.66], ph: [0.5, 0.7] },
  },
  {
    id: 's5_library', rail: 'Library', chapter: 'Nights', place: 'SRM central library', len: 1.7, fx: ['dust'],
    beats: [
      { at: 0.0, text: 'Evenings went to the central library.' },
      { at: 0.3, text: 'Python and SQL. Then RAG, LangChain, FastAPI, React.' },
      { at: 0.62, text: 'My resume matcher: BM25 plus embeddings in ChromaDB, fused and ranked. Tap the laptop.' },
    ],
    dolly: [0.0, 0.2], truck: 0.008, focus: { pc: [0.62, 0.55], ph: [0.6, 0.58] },
  },
  {
    id: 's6_room_dark', rainBox: { pc: [0.31, 0.04, 0.615, 0.5], ph: [0.21, 0.28, 0.74, 0.5] }, rail: 'Year three', chapter: 'Year three', place: 'Hostel room, monsoon', len: 1.4, fx: ['rain'],
    beats: [
      { at: 0.0, text: 'Year three was full of doubt.' },
      { at: 0.34, text: 'Layoffs everywhere. AI moving faster than anyone could follow.' },
      { at: 0.68, text: 'A little scared of how fast AI was moving. Still happy.' },
    ],
    dolly: [0.0, 0.16], truck: 0.006, focus: { pc: [0.5, 0.5], ph: [0.5, 0.5] },
  },
  {
    id: 's6_room_bright', rainBox: { pc: [0.31, 0.04, 0.615, 0.5], ph: [0.21, 0.28, 0.74, 0.5] }, rail: 'Internships', chapter: '2025', place: 'Remote internships', len: 1.5, fx: ['rain', 'dust'],
    cut: 'light', light: [0.5, 0.56],
    beats: [
      { at: 0.0, text: 'So I started learning more.' },
      { at: 0.3, text: 'Amdox, Sep to Nov 2025: my first production code, remote.' },
      { at: 0.64, text: 'Then 1Stop.ai: database-driven web apps, APIs and auth.' },
    ],
    dolly: [0.16, 0.34], truck: 0.006, focus: { pc: [0.5, 0.5], ph: [0.5, 0.5] },
  },
  {
    id: 's7_shop', rail: 'SR Stores', chapter: 'Now', place: 'Sri S.R. Store, Chengalpattu', len: 1.6,
    beats: [
      { at: 0.0, text: 'My uncle\u2019s shop, Sri S.R. Store.' },
      { at: 0.3, text: 'I built SR Stores for it: a live ordering site and an admin app for stock, orders and credit.' },
      { at: 0.66, text: 'In Tamil and English, because that is who shops here.' },
    ],
    dolly: [0.02, 0.26], truck: -0.01, focus: { pc: [0.52, 0.56], ph: [0.55, 0.6] },
  },
  {
    id: 's8_future', rail: 'The AI moment', chapter: 'The AI moment', place: 'Chennai, tomorrow', len: 1.8, fx: ['holo'],
    beats: [
      { at: 0.0, text: 'Looking back: ChatGPT made the first impression.' },
      { at: 0.28, text: 'Claude Opus is when it clicked for me.' },
      { at: 0.56, text: 'I believe AI can move the world forward a thousand times faster.' },
      { at: 0.8, text: 'I want to build the products that make that real.' },
    ],
    dolly: [0.04, 0.36], truck: 0.008, focus: { pc: [0.5, 0.5], ph: [0.5, 0.52] },
  },
  {
    id: 's9_office', rail: 'Your team?', chapter: '2027', place: 'What comes next', len: 2.0,
    beats: [
      { at: 0.0, text: 'Final year at SRM. Graduating in 2027.' },
      { at: 0.24, text: 'Next: an AI engineer role at an AI startup, a product company, or any team building real AI.' },
      { at: 0.52, text: 'Open to internships from January 2027.' },
      { at: 0.74, text: 'Your team? Say hello.' },
    ],
    dolly: [0.0, 0.3], truck: 0.0, focus: { pc: [0.3, 0.5], ph: [0.3, 0.55] },
  },
];

export const CONTACT = {
  email: 'manish18n12@gmail.com',
  linkedin: 'https://www.linkedin.com/in/n-manish-dharshan-20b3b3293/',
  github: 'https://github.com/Manish18n12',
  resume: '/Manish_Dharshan_Resume.pdf',
};
