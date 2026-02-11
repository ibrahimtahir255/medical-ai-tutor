# Medical Growth Mindset Language Tutor

A tutor-style chatbot for healthcare learners to practice growth-mindset language and patient-centered communication. It does **not** provide medical advice.

## Structure
- `backend/` FastAPI service with SQLite, ChromaDB retrieval, and Gemini LLM calls
- `frontend/` Next.js UI
- `scripts/ingest.py` Ingests `prompt-data/*.md` into ChromaDB
- `prompt-data/` Source documents for retrieval

## Quick Start
### First-time setup (detailed)
1. Install prerequisites:
   - If you don't have `npm`, install Node.js from the official site and follow the installer:
     - macOS/Windows: download the LTS installer from `https://nodejs.org`
     - Linux (Ubuntu/Debian):
       - `curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -`
       - `sudo apt-get install -y nodejs`
2. Create a virtual environment (recommended):
   - `python3 -m venv .venv`
   - `source .venv/bin/activate`
3. Configure environment variables:
   - Copy `.env.example` to `.env` and set `GEMINI_API_KEY`.
   - (Optional) Create `frontend/.env.local` with `NEXT_PUBLIC_BACKEND_URL` (defaults to `http://localhost:8000`).
4. Install backend dependencies:
   - `python3 -m pip install -r backend/requirements.txt`
5. Ingest retrieval documents into ChromaDB:
   - `python3 scripts/ingest.py`
6. Install frontend dependencies:
   - `npm install --prefix frontend`

### Run the app
1. Start the backend API:
   - `uvicorn backend.main:app --reload`
2. Start the frontend dev server (in a new terminal):
   - `npm run dev --prefix frontend`
3. Open the app:
   - `http://localhost:3000`

## API
- `POST /chat` → `{ session_id, message }`
- `POST /feedback` → `{ session_id, message_id, rating, notes }`
- `GET /messages?session_id=...`

## Notes
- If retrieval finds no relevant chunks, the assistant responds with general coaching and the note "No source found in library".
- When sources are used, the assistant may cite only the topic (section) name.
