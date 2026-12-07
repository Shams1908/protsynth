.PHONY: dev dev-web dev-api test test-api test-web lint format migrate db-reset export-openapi

# Start full local stack via Docker Compose
dev:
	docker compose up --build

# Start Next.js frontend dev server locally
dev-web:
	cd apps/web && npm run dev

# Start FastAPI backend dev server locally
dev-api:
	cd services/api && python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8001

# Run all backend and frontend tests
test: test-api test-web

test-api:
	cd services/api && python -m pytest

test-web:
	cd apps/web && npm run test

# Run linters and type checks across backend and frontend
lint:
	cd services/api && python -m ruff check .
	cd apps/web && npm run lint && npm run typecheck

# Format code across backend and frontend
format:
	cd services/api && python -m ruff format .
	cd apps/web && npm run format

# Run Alembic database migrations
migrate:
	cd services/api && python -m alembic upgrade head

# Reset database migrations (downgrade to base and re-apply)
db-reset:
	cd services/api && python -m alembic downgrade base && python -m alembic upgrade head

# Export OpenAPI schema from FastAPI to packages/contracts/openapi/openapi.json
export-openapi:
	cd services/api && python -m app.utils.export_openapi
