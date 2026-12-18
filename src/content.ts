// Every fact here comes from Manish's résumé. The story around the facts is the film.

export const PROFILE = {
  name: 'N Manish Dharshan',
  first: 'Manish',
  last: 'Dharshan',
  role: 'AI engineer & full-stack developer',
  location: 'Chennai, India',
  // Set VITE_CONTACT_EMAIL in Vercel → Settings → Environment Variables to show the email link.
  email: (import.meta.env.VITE_CONTACT_EMAIL as string | undefined) ?? '',
  github: 'https://github.com/Manish18n12',
  linkedin: 'https://www.linkedin.com/in/n-manish-dharshan-20b3b3293/',
  calendly: 'https://calendly.com/manish18n12/30min',
  resume: '/Manish_Dharshan_Resume.pdf',
  status: 'Open to January – June 2027 internships',
};

export interface Chapter {
  numeral: string;
  short: string; // HUD name
  title: string;
  world: string; // what the viewer is looking at
  line: string; // the narration: why this world stands for this part of the journey
}

export const CHAPTERS_TEXT: Chapter[] = [
  {
    numeral: 'Prologue',
    short: 'Home galaxy',
    title: 'Home galaxy',
    world: 'A barred spiral galaxy',
    line: 'Every journey begins in a home galaxy. Mine is Chennai, where I am finishing a B.Tech in Artificial Intelligence at SRM.',
  },
  {
    numeral: 'I',
    short: 'First light',
    title: 'First light',
    world: 'A stellar nursery',
    line: 'Nebulae are clouds of gas where stars are born. This is where I learned to build, one small star at a time.',
  },
  {
    numeral: 'II',
    short: 'The craft',
    title: 'The craft',
    world: 'A globular cluster',
    line: 'A cluster is only a crowd of stars until someone draws the lines. Skills are the same. They start to mean something once they connect.',
  },
  {
    numeral: 'III',
    short: 'Apprenticeship',
    title: 'Apprenticeship',
    world: 'An accreting binary star',
    line: 'Binary stars orbit a shared centre, and each one shapes the other. My internships worked like that: I grew by building beside people who had done it before.',
  },
  {
    numeral: 'IV',
    short: 'Worlds I built',
    title: 'Worlds I built',
    world: 'A young planetary system',
    line: 'Every planet here is something I made from nothing. Pick one and the camera will find it.',
  },
  {
    numeral: 'V',
    short: 'Signals',
    title: 'Signals',
    world: 'A pulsar inside its supernova remnant',
    line: 'A pulsar flashes so steadily that ships could navigate by it. These are the signals I have sent out so far.',
  },
  {
    numeral: 'VI',
    short: 'Event horizon',
    title: 'Event horizon',
    world: 'A black hole and its accretion disk',
    line: 'Some ideas pull you in so completely there is no way back. For me, that idea is artificial intelligence.',
  },
  {
    numeral: 'Epilogue',
    short: 'The other side',
    title: 'The other side',
    world: 'A galaxy past the horizon',
    line: 'Past every horizon there is another galaxy. I would like to build the next one with you.',
  },
];

// The learning path, in the order the stars were born.
export const TIMELINE = [
  { when: '2023', what: 'Began B.Tech in Artificial Intelligence', where: 'SRM Institute of Science and Technology' },
  { when: 'Oct 2024', what: 'Programming in Java, Elite', where: 'NPTEL · IIT Kharagpur' },
  { when: 'May 2025', what: 'Full-stack development with React and Node.js', where: 'GeeksforGeeks' },
  { when: 'Sep 2025', what: 'First production code, as an intern', where: 'Amdox' },
  { when: 'Oct 2025', what: 'OCI 2025 AI Foundations Associate', where: 'Oracle' },
  { when: '2027', what: 'Graduating · CGPA 7.95 / 10', where: 'SRM IST, Kattankulathur' },
];

export const SKILL_GROUPS: { name: string; items: string[] }[] = [
  {
    name: 'AI',
    items: ['LLMs', 'RAG', 'Hybrid search (BM25 + embeddings)', 'Sentence Transformers', 'AI agents', 'Tool calling', 'MCP',
      'Prompt engineering', 'Gemini API', 'OpenAI API', 'Claude Code', 'n8n'],
  },
  { name: 'Languages', items: ['Python', 'JavaScript', 'TypeScript', 'Java', 'SQL', 'HTML', 'CSS'] },
  { name: 'Backend', items: ['Node.js', 'Express', 'FastAPI', 'Django REST Framework', 'REST APIs', 'Authentication'] },
  { name: 'Frontend', items: ['React', 'Next.js', 'React Native', 'Expo', 'Vite', 'Tailwind CSS', 'PWA'] },
  {
    name: 'Data',
    items: ['Firebase', 'Firestore', 'PostgreSQL', 'pgvector', 'MySQL', 'MongoDB', 'ChromaDB'],
  },
  {
    name: 'Cloud',
    items: ['Docker', 'Git', 'GitHub Actions', 'CI/CD', 'Unit and end-to-end testing', 'pytest', 'Code reviews', 'Linux'],
  },
];

export const PROJECTS = [
  {
    title: 'Resume Matcher',
    world: 'An ocean world',
    line: 'Ranks candidates for a job by blending BM25 keyword scores with semantic search, then Gemini writes a JSON match report from the retrieved evidence only.',
    stack: ['Python', 'BM25', 'Sentence Transformers', 'ChromaDB', 'Gemini'],
    link: 'https://github.com/Manish18n12/rag-resume-job-matcher',
    label: 'View code',
  },
  {
    title: 'AI Biomechanics',
    world: 'A desert world',
    line: 'Tracks 33 body landmarks from a webcam in real time, measures joint angles and uses Gemini to coach your posture.',
    stack: ['Python', 'MediaPipe', 'Gemini API', 'Streamlit'],
    link: 'https://github.com/Manish18n12',
  },
  {
    title: 'EventHub',
    world: 'A ringed giant',
    line: 'An event-ticketing API that reserves seats inside a database transaction, so a seat can never be sold twice.',
    stack: ['Django REST Framework', 'SQLite'],
    link: 'https://github.com/Manish18n12/EventHub',
  },
  {
    title: 'AI Command Line',
    world: 'An ice world',
    line: 'Type what you want in plain English and get the system command for it.',
    stack: ['Python', 'Generative AI APIs'],
    link: 'https://github.com/Manish18n12',
  },
  {
    title: 'SR Stores',
    world: 'A world still forming',
    line: 'Live stock, billing and credit platform for a family grocery store, built solo: a bilingual ordering app, Firestore security rules and 1,000+ automated tests.',
    stack: ['React Native', 'Expo', 'TypeScript', 'React', 'Vite', 'Firebase'],
    link: 'https://sr-stores-150a5.web.app',
    label: 'View live',
  },
];

export const EXPERIENCE = [
  {
    org: 'Amdox',
    role: 'Full Stack Developer Intern',
    when: 'Sep – Nov 2025 · Remote',
    points: [
      'Built React and TypeScript interfaces and Node.js and Python REST APIs for a web app that became a reference for later projects.',
      'Designed MySQL schemas, tuned SQL queries, and built authentication and authorisation.',
      'Shipped to production with Docker and cloud services; wrote unit tests and joined code reviews.',
    ],
  },
  {
    org: '1Stop.ai',
    role: 'Full Stack Developer Intern',
    when: 'Remote',
    points: [
      'Built database-driven web apps in HTML, CSS, JavaScript, PHP and MySQL, with CRUD and user authentication.',
      'Integrated third-party APIs for real-time data and fixed issues to cut latency.',
    ],
  },
];

export const AWARDS = [
  { title: '1st Position, Internal Hackathon', by: 'CINTEL Next Gen AI, SRM' },
  { title: 'OCI 2025 AI Foundations Associate', by: 'Oracle · Oct 2025' },
  { title: 'Full Stack Development with React & Node.js', by: 'GeeksforGeeks · May 2025' },
  { title: 'Programming in Java (Elite)', by: 'NPTEL, IIT Kharagpur · Oct 2024' },
];
