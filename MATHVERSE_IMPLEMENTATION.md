# MathVerse — Complete Implementation Reference

This document provides a comprehensive technical overview of everything implemented in **MathVerse** (`d:\Mathverse.app`), covering its architecture, UI screens, AI solver pipeline, image cropping, KaTeX rendering, Answer Key PDF export engine, learning curriculum, persistence, and deployment configuration.

---

## 1. Tech Stack & Dependencies

From `package.json`:

| Category | Technology / Package | Version |
| :--- | :--- | :--- |
| **Frontend Framework** | `react`, `react-dom` | `18.2.0` |
| **Language** | `typescript` | `~5.8.2` |
| **Build Tool** | `vite`, `@vitejs/plugin-react`, `esbuild` | `6.4.2` / `5.0.4` / `0.25.0` |
| **Styling** | `tailwindcss`, `@tailwindcss/vite`, `autoprefixer` | `4.1.14` / `10.4.21` |
| **Math Rendering** | `katex` (`@types/katex`) | `0.17.0` |
| **Symbolic / Numeric Math** | `mathjs`, `nerdamer` | `15.2.0` / `1.1.13` |
| **PDF Export** | `jspdf`, `html2canvas` | `4.2.1` / `1.4.1` |
| **Offline Storage** | `localforage`, `localStorage` | `1.10.0` |
| **Backend / Server** | `express`, `dotenv`, `tsx` | `4.21.2` / `17.2.3` / `4.21.0` |
| **Charts & Icons** | `recharts`, `lucide-react` | `3.8.1` / `0.546.0` |
| **Animations** | `motion` (Framer Motion) | `12.23.24` |
| **Optional Cloud** | `@supabase/supabase-js` | `2.106.1` |

### Available Scripts
- `npm run dev` — Starts the Vite development server.
- `npm run build` — Runs `vite build` for the frontend (`dist/`) and bundles `server.ts` with `esbuild` to `dist/server.cjs`.
- `npm run lint` — Runs TypeScript type checking (`tsc --noEmit`).
- `npm run clean` — Removes `dist` and `server.js`.

---

## 2. Project Structure

```text
MathVerse/
├── server.ts                          # Express backend server + API health & proxy routes
├── netlify.toml                       # Netlify build, SPA redirect, security headers & asset caching
├── vite.config.ts                     # Vite build configuration
├── tsconfig.json                      # TypeScript configuration
├── .env.example                       # Environment variable template
├── README.md                          # Project documentation
└── src/
    ├── App.tsx                        # Root application state machine & screen routing
    ├── main.tsx                       # React entry point
    ├── types.ts                       # Shared TypeScript interfaces & types
    ├── index.css                      # Global styles & Tailwind imports
    ├── lib/
    │   └── supabase.ts                # Supabase client initialization
    ├── components/
    │   ├── OnboardingScreen.tsx       # Initial user onboarding flow
    │   ├── AuthScreen.tsx             # Authentication screen
    │   ├── LevelSelectionScreen.tsx   # Engineering mathematics level calibration
    │   ├── DashboardScreen.tsx        # Main hub & navigation dashboard
    │   ├── AISolverScreen.tsx         # AI Math Solver (text, image upload, camera, crop, PDF export)
    │   ├── ImageCropper.tsx           # Interactive canvas-based image cropper
    │   ├── CameraCapture.tsx          # Live camera capture for math problems
    │   ├── VoiceInputButton.tsx       # Voice-to-text problem input
    │   ├── MathRenderer.tsx           # KaTeX-powered mathematical expression renderer
    │   ├── AILessonScreen.tsx         # Interactive AI Learning Curriculum lessons
    │   ├── PracticeScreen.tsx         # Topic-specific practice & AI-verified checking
    │   ├── AnalyticsDashboard.tsx     # Progress charts, streaks & accuracy metrics
    │   ├── StudyPlannerScreen.tsx     # AI-generated personalized study planner
    │   ├── ProfileScreen.tsx          # User profile & settings
    │   ├── AvatarDropdown.tsx         # Header avatar & quick account menu
    │   └── SyncStatus.tsx             # Storage/sync status indicator
    └── services/
        ├── aiService.ts               # AI service façade
        ├── pdfService.ts              # DOM-native Answer Key PDF export engine
        ├── ocrService.ts              # Image OCR pre-processing
        ├── lessonService.ts           # Lesson progress & curriculum state
        ├── analyticsService.ts        # Learning analytics & streak tracking
        ├── plannerService.ts          # Study plan persistence & scheduling
        ├── profileService.ts          # User profile & level calibration persistence
        ├── accessibilityService.ts    # Accessibility preferences
        ├── cloudSyncService.ts        # Optional cloud sync utilities
        ├── communityService.ts        # Community/shared features
        ├── supabaseClient.ts          # Supabase service wrapper
        └── ai/
            ├── AIManager.ts           # Orchestrates AI requests, prompts & fallback chains
            ├── AIProvider.ts          # Provider interface
            ├── GroqProvider.ts        # Groq API integration (text & vision)
            ├── models.config.ts       # Model chain configuration
            ├── PromptBuilder.ts       # Structured solver prompt engineering
            ├── LessonPromptBuilder.ts # Curriculum lesson prompt engineering
            ├── LessonSectionLoader.ts # Incremental lesson section loading
            ├── LessonCache.ts         # Lesson response caching
            ├── ImageSolver.ts         # Vision-based math problem solving
            ├── OCRService.ts          # AI-layer OCR helper
            ├── ResponseFormatter.ts   # Normalizes & formats AI math output
            ├── StreamingService.ts    # Token-by-token streaming handler
            ├── RetryManager.ts        # Exponential backoff retry logic
            ├── ErrorHandler.ts        # Error classification & user-friendly messages
            ├── HealthChecker.ts       # API/provider health checks
            └── AILogger.ts            # Structured AI logging
```

---

## 3. Core Implemented Features

### A. AI Math Solver (`AISolverScreen.tsx` + `src/services/ai/`)
- **Multi-Modal Input:** Supports typed math problems, voice input (`VoiceInputButton.tsx`), file image upload, and live camera capture (`CameraCapture.tsx`).
- **Resilient AI Pipeline:** `AIManager.ts` coordinates `GroqProvider.ts` with `RetryManager.ts`, `ErrorHandler.ts`, and `models.config.ts` to handle text and vision models with automatic fallback.
- **Streaming & Formatting:** `StreamingService.ts` streams responses token-by-token, while `ResponseFormatter.ts` and `MathRenderer.tsx` ensure clean KaTeX rendering for fractions, matrices, integrals, eigenvectors, and step-by-step explanations.

### B. Image Crop Functionality (`ImageCropper.tsx`)
- **Pre-Submission Cropping:** After uploading an image or capturing one via camera, users can crop the exact mathematical region before sending it to the AI solver.
- **User-Controlled:** Users can move and resize the crop region, preview the selection, **Confirm Crop**, or **Cancel Crop** (preserving the original image).
- **High-Quality Output:** Canvas-based cropping preserves clarity for handwritten and printed mathematics (fractions, matrices, subscripts, superscripts, Greek symbols).

### C. Answer Key PDF Export (`pdfService.ts`)
- **DOM-Native, Content-First Pipeline:** Uses `katex.render()` directly into DOM nodes, `html2canvas` for high-resolution capture, and `jsPDF` for A4 PDF assembly.
- **Compact Engineering Layout:** Designed for exam preparation and printing with A4 portrait formatting, compact vertical spacing, and intelligent pagination with orphan prevention.
- **Zero Content Clipping:** Avoids fixed-height containers and bundles KaTeX fonts locally to prevent missing symbols, clipped equations, or CORS canvas issues.

### D. Learning Curriculum, Practice & Analytics
- **AI Learning Curriculum (`AILessonScreen.tsx`, `lessonService.ts`):** Structured engineering mathematics lessons with interactive AI delivery, section loading (`LessonSectionLoader.ts`), and caching (`LessonCache.ts`).
- **Practice System (`PracticeScreen.tsx`):** Topic-specific practice problems with difficulty calibration, AI-verified answer checking, and scoring.
- **Analytics Dashboard (`AnalyticsDashboard.tsx`, `analyticsService.ts`):** Visualizes learning progress with `recharts`, tracking solved problem history, accuracy, and study streaks.
- **Study Planner (`StudyPlannerScreen.tsx`, `plannerService.ts`):** Personalized study scheduling and topic priority management.
- **Level Calibration & Profile (`LevelSelectionScreen.tsx`, `ProfileScreen.tsx`, `profileService.ts`):** Supports engineering mathematics calibration levels, avatar customization, and offline-first persistence via `localStorage` / `localforage`.

---

## 4. Deployment & Environment Configuration

- **Netlify (`netlify.toml`):**
  - Build command: `npm install && npm run build`
  - Publish directory: `dist`
  - Node version: `20`
  - SPA fallback redirect (`/*` → `/index.html` with status `200`)
  - Security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`)
  - Immutable caching for `/assets/*` and font files (`.woff2`, `.woff`, `.ttf`).
- **Environment Variables (`.env.example`):**
  - `VITE_GROQ_API_KEY` — Required for client-side Groq AI API calls.
  - `GROQ_API_KEY` — Required for server-side Groq AI calls in `server.ts`.
  - `APP_URL` — Optional base URL (e.g., `http://localhost:3000`).
