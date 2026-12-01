{
  "name": "oirkhon-ajil-mongolia",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "Safety-first small jobs marketplace for Mongolia (UB 9 districts & 21 aimags)",
  "scripts": {
    "dev:frontend": "vite",
    "build:frontend": "vite build",
    "start:backend": "node backend/server.js",
    "dev:backend": "node --watch backend/server.js"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "helmet": "^7.1.0",
    "lucide-react": "^0.454.0",
    "pg": "^8.13.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.3",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.47",
    "tailwindcss": "^3.4.14",
    "vite": "^5.4.10"
  }
}