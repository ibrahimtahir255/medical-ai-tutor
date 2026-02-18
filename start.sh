#!/usr/bin/env bash
set -euo pipefail

# Activate virtualenv if present
if [ -f ".venv/bin/activate" ]; then
  # shellcheck disable=SC1091
  source .venv/bin/activate
elif [ -f "venv/bin/activate" ]; then
  # shellcheck disable=SC1091
  source venv/bin/activate
fi

echo "Starting backend (uvicorn) on http://localhost:8000..."
python -m uvicorn backend.main:app --reload &
BACKEND_PID=$!

cleanup() {
  echo "Stopping backend (pid $BACKEND_PID)..."
  kill "$BACKEND_PID" 2>/dev/null || true
  wait "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting frontend (Next dev) on http://localhost:3000..."
npm run dev --prefix frontend

# When the frontend process exits the trap will run to stop the backend.
