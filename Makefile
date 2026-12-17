# Wraps the commands of both apps: Django + DRF in backend/, Vite + React in frontend/.
.DEFAULT_GOAL := help

PYTHON ?= python3
VENV := backend/.venv
BIN := $(CURDIR)/$(VENV)/bin
VERCEL := npx --yes vercel@69

.PHONY: help setup e2e-deps dev dev-backend dev-frontend test e2e lint format build smoke \
	prod-local prod-backend prod-frontend deploy

help: ## List every target with its description
	@grep -hE '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*## "} {printf "  %-14s %s\n", $$1, $$2}'

setup: ## Install backend (venv + pip) and frontend (npm ci, Playwright's Chromium) dependencies
	test -d $(VENV) || $(PYTHON) -m venv $(VENV)
	$(BIN)/pip install -r backend/requirements-dev.txt
	cd frontend && npm ci && npx playwright install chromium

e2e-deps: ## Install the system libraries Playwright's Chromium needs (CI; runs apt with sudo)
	cd frontend && npx playwright install-deps chromium

dev: ## Run Django and Vite together (open http://localhost:5173); Ctrl-C stops both
	$(MAKE) -j2 dev-backend dev-frontend

dev-backend: ## Run only the Django dev server on 127.0.0.1:8000
	cd backend && $(BIN)/python manage.py runserver 127.0.0.1:8000

dev-frontend: ## Run only the Vite dev server, proxying /api to Django
	cd frontend && npm run dev

test: ## Run backend (pytest) and frontend (Vitest) tests
	cd backend && $(BIN)/pytest
	cd frontend && npm test

e2e: ## Run the Playwright end-to-end tests on the built frontend, with the API and Open-Meteo mocked
	cd frontend && npm run e2e

lint: ## Lint, format-check and type-check both apps
	cd backend && $(BIN)/ruff check . && $(BIN)/ruff format --check .
	cd frontend && npm run lint && npm run format:check && npm run typecheck

format: ## Auto-fix lint issues and format both apps
	cd backend && $(BIN)/ruff check --fix . && $(BIN)/ruff format .
	cd frontend && npm run format

build: ## Run Django's system checks and build the frontend into frontend/dist
	cd backend && $(BIN)/python manage.py check
	cd frontend && npm run build

smoke: ## Plan a live Chicago, IL → Denver, CO trip with TomTom and Open-Meteo (needs TOMTOM_API_KEY)
	cd backend && $(BIN)/python manage.py smoke_trip

prod-local: build ## Serve frontend/dist and Django with deployed settings (http://localhost:4173); Ctrl-C stops both
	$(MAKE) -j2 prod-backend prod-frontend

prod-backend: ## Run only Django with the deployed settings (VERCEL_ENV=production) on 127.0.0.1:8000
	cd backend && VERCEL_ENV=production DJANGO_SECRET_KEY=local-production-check \
		$(BIN)/python manage.py runserver --noreload 127.0.0.1:8000

prod-frontend: ## Serve only frontend/dist like the CDN on :4173, proxying /api to Django like Vercel's rewrite
	cd frontend && npm run preview -- --port 4173 --strictPort

deploy: ## Deploy a clean `release` checkout to Vercel production with the Vercel CLI (needs `vercel login`)
	@test "$$(git rev-parse --abbrev-ref HEAD)" = release || { echo "Deploy from the release branch."; exit 1; }
	@test -z "$$(git status --porcelain)" || { echo "Commit or stash local changes first."; exit 1; }
	$(VERCEL) deploy --prod
