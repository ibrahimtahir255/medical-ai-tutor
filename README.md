# Medical Education AI Tutor

A tutor-style chatbot for healthcare learners to practice growth-mindset language and patient-centered communication. It does **not** provide medical advice.

### User Manual
https://drive.google.com/file/d/1TTR0zd3i91VQwcKKJWBeFZ_Ikehnkpzw/view?usp=sharing

### Tech Manual
https://docs.google.com/document/d/1V_8biMuytVgCJL7LNF4ZN4Yre1t0FVON_Tiwx_Rulus/edit?tab=t.0#heading=h.xeajb7k7teh4

## Structure
- `backend/` FastAPI service with SQLite, ChromaDB retrieval, and Gemini LLM calls
- `frontend/` Next.js UI
- `scripts/ingest.py` Ingests `prompt-data/*.md` into ChromaDB
- `prompt-data/` Source documents for retrieval

## Quick Start
### First-time setup (detailed)
0. (Optional) Install a coding assistant (choose as many as you'd use):
   - Codex CLI (OpenAI)
   - Claude Code (Anthropic)
   - GitHub Copilot
   Install them from the Extensions tab in VS Code and sign in to use.
1. Install prerequisites:
   - Python 3.9+ and Node.js LTS are required.
   - If you don't have `npm`, install Node.js from the official site and follow the installer:
     - macOS/Windows: download the LTS installer from `https://nodejs.org`
     - Linux (Ubuntu/Debian):
       - `curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -`
       - `sudo apt-get install -y nodejs`
2. Create a virtual environment (recommended):

macOS / Linux (bash / zsh):
```bash
python3 -m venv .venv
source .venv/bin/activate
```

Windows PowerShell:
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Windows Command Prompt (cmd.exe):
```cmd
python -m venv .venv
.\.venv\Scripts\activate.bat
```

If your system uses `python` instead of `python3`, substitute `python` for `python3` above.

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
#### Option A — start backend and frontend separately

1. Start the backend API:
   ```bash
   uvicorn backend.main:app --reload
   ```

2. In a second terminal, start the frontend dev server:
   ```bash
   npm run dev --prefix frontend
   ```

3. Open the app at:
   ```text
   http://localhost:3000
   ```

#### Option B — one-command start (recommended for development)

This repository includes a small launcher script `start.sh` that:
- activates a local virtualenv if present (`.venv` or `venv`),
- starts the backend (`uvicorn backend.main:app --reload`) in the background, and
- runs the Next.js dev server in the foreground.

1. Make the script executable (one-time):
   ```bash
   chmod +x ./start.sh
   ```

2. Start the full stack with one command:
   ```bash
   ./start.sh
   ```

Notes:
- If you haven't installed Python packages, activate your venv and run `pip install -r backend/requirements.txt` before using `./start.sh`.
- Stop the app with Ctrl+C; the `start.sh` script will terminate the backend process it started.

### Contributors
- Donovan Coleman
- Mikey Myro
- Ellyn Ngo
- Caroline Sheffet
- Ibrahim Tahir
- Kathryn Wrynn

### Acknowledgements
This project was developed in partnership with Geisinger Health System as part of a senior design collaboration with Computer Science students at Bucknell University. While Geisinger provided guidance and context for the project, all implementation and development were completed by the student team.

This project also utilizes the following technologies:
- FastAPI
- Next.js
- ChromaDB
- Gemini

### License
All rights reserved. This code may not be used, copied, modified, or distributed without permission from the authors.

---

If you want a single `npm` script to do this (so you can run `npm run dev` from the repo root), tell me and I can add a lightweight wrapper in `package.json` that calls `./start.sh`.
