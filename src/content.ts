// Every fact here comes from Manish's résumé. The story around the facts is the film.

export const PROFILE = {
  name: 'N Manish Dharshan',
  first: 'Manish',
  last: 'Dharshan',
  role: 'AI engineer & full-stack developer',
  location: 'Chennai, India',
  // Set VITE_CONTACT_EMAIL in Vercel → Settings → Environment Variables to show the email link.
  email: (import.meta.env.VITE_CONTACT_EMAIL as string | undefined) || 'manish18n12@gmail.com',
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
    short: 'The rift',
    title: 'The rift',
    world: 'A fissure in space',
    line: '',
  },
  {
    numeral: 'I',
    short: 'Who I am',
    title: 'Who I am',
    world: 'Floating islands',
    line: 'Final-year B.Tech in Artificial Intelligence at SRM, Chennai. I build products end to end, from the database to the screen, and my focus is AI.',
  },
  {
    numeral: 'II',
    short: 'The craft',
    title: 'The craft',
    world: 'Six circles of skill',
    line: 'Six circles, one craft. Pick a circle to see what I work with.',
  },
  {
    numeral: 'III',
    short: 'Experience',
    title: 'Experience',
    world: 'Two ancient gates',
    line: 'Two internships, two gates I walked through. Each one taught me how real teams build and ship.',
  },
  {
    numeral: 'IV',
    short: 'Worlds I built',
    title: 'Worlds I built',
    world: 'A young planetary system',
    line: 'Every planet here is something I built. Pick one and the camera flies to it.',
  },
  {
    numeral: 'Epilogue',
    short: 'Contact',
    title: 'Build with me',
    world: 'The event horizon',
    line: 'Some ideas pull you in completely. Mine is AI. If yours is too, let\'s talk.',
  },
];

export const TIMELINE = [
  { when: '2023', what: 'Began B.Tech in Artificial Intelligence', where: 'SRM Institute of Science and Technology' },
  { when: 'Sep 2025', what: 'First production code, as an intern', where: 'Amdox' },
  { when: 'Oct 2025', what: 'OCI 2025 AI Foundations Associate', where: 'Oracle' },
  { when: 'Award', what: '1st place, internal AI hackathon', where: 'CINTEL Next Gen AI, SRM' },
  { when: '2027', what: 'Graduating · CGPA 7.95 / 10', where: 'SRM IST, Kattankulathur' },
];

export const SKILL_GROUPS: { name: string; items: string[] }[] = [
  {
    name: 'AI',
    items: ['LLMs', 'RAG', 'AI agents', 'Agentic workflows', 'Tool calling', 'MCP', 'LangChain', 'Ollama', 'LLM evaluation',
      'Hybrid search (BM25 + embeddings)', 'ChromaDB', 'Prompt engineering', 'Gemini API', 'OpenAI API', 'Claude Code'],
  },
  { name: 'Languages', items: ['Python', 'JavaScript', 'TypeScript', 'Java', 'SQL', 'HTML', 'CSS'] },
  { name: 'Backend', items: ['Node.js', 'Express', 'FastAPI', 'Django REST Framework', 'REST APIs', 'Authentication'] },
  { name: 'Frontend', items: ['React', 'Next.js', 'React Native', 'Expo', 'Vite', 'Tailwind CSS', 'PWA'] },
  {
    name: 'Data',
    items: ['PostgreSQL', 'MySQL', 'MongoDB', 'SQLite', 'Cloud Firestore', 'Firebase', 'Vector databases'],
  },
  {
    name: 'Cloud',
    items: ['Docker', 'Git', 'GitHub Actions', 'CI/CD', 'Unit and end-to-end testing', 'pytest', 'Code reviews', 'Linux'],
  },
];

export const PROJECTS = [
  {
    title: 'SR Stores',
    world: 'A world still forming',
    line: 'Retail platform for a family grocery store, built solo: Android admin app, bilingual ordering site, role-based security and 1,000+ automated tests.',
    stack: ['React Native', 'Expo', 'TypeScript', 'React', 'Vite', 'Firebase'],
    link: 'https://sr-stores-150a5.web.app',
    label: 'View live',
  },
  {
    title: 'Resume Matcher',
    world: 'An ocean world',
    line: 'RAG pipeline that ranks resumes for a job: BM25 plus MiniLM embeddings in ChromaDB, fused with RRF, evaluated with Hit@k and MRR, served by FastAPI.',
    stack: ['Python', 'FastAPI', 'ChromaDB', 'Gemini API'],
    link: 'https://github.com/Manish18n12/rag-resume-job-matcher',
  },
  {
    title: 'ForgeAI',
    world: 'A forge world',
    line: 'An agent that builds AI agents: it writes 20+ test cases from your documents, scores answers with an LLM judge and fixes the agent in up to 3 rounds.',
    stack: ['Python', 'Ollama', 'Streamlit', 'pytest'],
    link: 'https://github.com/Manish18n12/forgeAI',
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
