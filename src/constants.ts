import { Project, Skill, Experience } from './types';

export const PROJECTS: Project[] = [
  {
    id: 'sr-stores',
    title: 'SR Stores: Retail Platform (Live)',
    description: 'Built and deployed as sole developer for a family-run grocery store: an admin app for inventory, billing and a digital credit book, plus a bilingual (English/Tamil) customer app for online orders with delivery slots and OpenStreetMap address pins. Server-side security with Firestore Security Rules and 1,000+ automated tests. Built with Claude Code.',
    tags: ['React Native', 'React', 'TypeScript', 'Firebase', 'PWA', 'Claude Code'],
    image: '',
    link: 'https://sr-stores-150a5.web.app',
  },
  {
    id: 'rag-resume-job-matcher',
    title: 'RAG Resume & Job Matcher',
    description: 'Ranks resumes against a job description with hybrid search: BM25 plus all-MiniLM-L6-v2 embeddings in ChromaDB, fused with Reciprocal Rank Fusion. Gemini writes a structured JSON match report from retrieved evidence only. Includes Hit@k/MRR evaluation, a FastAPI service and offline pytest tests.',
    tags: ['Python', 'RAG', 'ChromaDB', 'Sentence Transformers', 'Gemini', 'FastAPI'],
    image: '',
    repo: 'https://github.com/Manish18n12/rag-resume-job-matcher',
  },
  {
    id: 'gym-assistant',
    title: 'AI-Based Gym Assistant',
    description: 'An AI-powered application that detects body movement to count exercise repetitions in real time using computer vision techniques for form correction.',
    tags: ['Python', 'OpenCV', 'MediaPipe', 'NumPy', 'Machine Learning'],
    image: '',
    link: '',
  },
  {
    id: 'ai-cli',
    title: 'AI-Assisted Command-Line Interface',
    description: 'A next-gen CLI that lets users run commands in plain English. The AI interprets natural language, generates valid shell commands, and executes them securely — with role-based access control, risk detection, command preview, and an admin dashboard for monitoring and user management.',
    tags: ['Python', 'AI', 'Shell', 'Auth', 'Agile', 'MS Planner'],
    image: '',
    link: '',
  },
  {
    id: 'cloud-drive',
    title: 'AI-Powered Cloud Drive',
    description: 'A smart cloud storage platform built with Claude AI integration, featuring intelligent file management, natural language file search, auto-tagging, and an intuitive dashboard — deployed on Vercel with persistent storage.',
    tags: ['React', 'TypeScript', 'Claude AI', 'Vercel', 'Node.js'],
    image: '',
    link: '',
  },
];

export const SKILLS: Skill[] = [
  { name: 'Python', category: 'Frontend' },
  { name: 'Java', category: 'Frontend' },
  { name: 'JavaScript', category: 'Frontend' },
  { name: 'C++', category: 'Frontend' },
  { name: 'TypeScript', category: 'Frontend' },
  { name: 'React', category: 'Backend' },
  { name: 'Node.js', category: 'Backend' },
  { name: 'TensorFlow', category: 'Backend' },
  { name: 'OpenCV', category: 'Backend' },
  { name: 'MediaPipe', category: 'Backend' },
  { name: 'Git', category: 'Tools' },
  { name: 'GitHub', category: 'Tools' },
  { name: 'VS Code', category: 'Tools' },
  { name: 'Docker', category: 'Tools' },
  { name: 'AWS Cloud', category: 'Tools' },
  { name: 'DSA', category: 'Design' },
  { name: 'DBMS', category: 'Design' },
  { name: 'Machine Learning', category: 'Design' },
  { name: 'Computer Vision', category: 'Design' },
  { name: 'Gen AI', category: 'Design' },
];

export const EXPERIENCES: Experience[] = [
  {
    company: 'Amdox Technologies',
    role: 'Software Development Intern',
    period: 'Internship',
    description: 'Worked as a software development intern at Amdox Technologies, contributing to real-world development projects, collaborating with the engineering team, and gaining hands-on experience with modern development tools and practices.',
  },
  {
    company: '1Stop.ai',
    role: 'Web Development Intern',
    period: 'Internship — Virtual',
    description: 'Completed a virtual full-stack web development internship. Developed database-driven applications using PHP and MySQL with CRUD operations and authentication. Built responsive user interfaces using HTML, CSS, and JavaScript.',
  },
];

export const CERTIFICATIONS = [
  {
    title: 'Oracle Cloud Infrastructure 2025 – AI Foundations Associate',
    issuer: 'Oracle',
    date: 'Oct 2025',
  },
  {
    title: 'AWS Cloud Practitioner',
    issuer: 'Amazon Web Services',
    date: '2025',
  },
  {
    title: 'Generative AI Practitioner',
    issuer: 'AWS / Google',
    date: '2025',
  },
  {
    title: 'Full Stack Development with React & Node.js',
    issuer: 'GeeksforGeeks',
    date: 'May 2025',
  },
  {
    title: 'NPTEL – Programming in Java (Elite)',
    issuer: 'NPTEL (IIT Kharagpur)',
    date: 'Oct 2024',
  },
];

export const SOCIAL_LINKS = {
  github: 'https://github.com/Manish18n12',
  linkedin: 'https://www.linkedin.com/in/n-manish-dharshan-20b3b3293/',
  email: 'manish18n12@gmail.com',
  calendly: 'https://calendly.com/manish18n12/30min?preview_source=et_card&month=2026-02'
};
