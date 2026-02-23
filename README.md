# Medical Growth Mindset Language Tutor

A tutor-style chatbot for healthcare learners to practice growth-mindset language and patient-centered communication. It does **not** provide medical advice.

## Structure
- `backend/` FastAPI service with SQLite, ChromaDB retrieval, and Gemini LLM calls
- `frontend/` Next.js UI
- `scripts/ingest.py` Ingests `prompt-data/*.md` into ChromaDB
- `prompt-data/` Source documents for retrieval

## Quick Start
### First-time setup (detailed)
0. (Optional) Install a coding assistant (choose as many as you'd use):
   - Codex CLI (OpenAI):
   - Claude Code (Anthropic):
   - GitHub Copilot:
   Install them from the Extensions tab in VS Code and sign in to use.
1. Install prerequisites:
   - Python 3.9+ and Node.js LTS are required.
   - If you don't have `npm`, install Node.js from the official site and follow the installer:
     - macOS/Windows: download the LTS installer from `https://nodejs.org`
     - Linux (Ubuntu/Debian):
       - `curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -`
       - `sudo apt-get install -y nodejs`
2. Create a virtual environment (recommended):
   - `python3 -m venv .venv`
   - `source .venv/bin/activate`
3. Configure environment variables:
   - Create `.env` in the project root by copying `.env.example`:
     - `cp .env.example .env`
   - Set a valid `GEMINI_API_KEY` in `.env` before running ingest/backend.
   - If ingest fails due API key/quota/network, set `EMBEDDING_BACKEND=local` in `.env` to run with local embeddings.
   - (Optional) Create `frontend/.env.local` with `NEXT_PUBLIC_BACKEND_URL` (defaults to `http://localhost:8000`).
4. Install backend dependencies:
   - `python3 -m pip install -r backend/requirements.txt`
5. Ingest retrieval documents into ChromaDB:
   - `python3 scripts/ingest.py`
6. Install frontend dependencies:
   - `npm install --prefix frontend`

### Run the app
1. Start the backend API in your terminal:
   - `uvicorn backend.main:app --reload`
2. Open a new terminal. Start the frontend dev server:
   - `npm run dev --prefix frontend`
3. From the local host link in the output after you run command 2, you can open the app:
   - `http://localhost:3000` (just click this link is fine too, as long as you ran both backend and frontend)
