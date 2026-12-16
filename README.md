# Weather-aware truck routing

Recommends the safest truck route between two places by weather, load weight and travel time.
A React (Vite + TypeScript) frontend talks to a Django REST Framework API.

> Work in progress: the app is a scaffold so far.

## Quick start

Requires Python 3.13 (`.python-version`), Node 26 (`.nvmrc`) and `make`.

```sh
cp .env.example .env   # then set TOMTOM_API_KEY
make setup             # backend venv in backend/.venv, frontend node_modules
make dev               # http://localhost:5173, with /api proxied to Django on :8000
```

Run `make help` to list every target (`test`, `lint`, `format`, `build`, …).

## Layout

- `backend/`: Django project (`config/`), the API app (`api/`) and the pure trip rules (`domain/`:
  risk, driving schedule, scoring, ranking), tested with pytest-django.
- `shared/`: test data used by both apps, e.g. the risk golden cases.
- `frontend/`: Vite + React + TypeScript app, tested with Vitest and Testing Library.
