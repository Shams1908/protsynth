# Development Workflow

1. **Branching:** Create short-lived feature branches off `main` (`feat/<module>-<short-desc>`).
2. **Database Changes:** Modify SQLAlchemy models in `services/api/app/models/`, generate an Alembic migration, and test both `alembic upgrade head` and `alembic downgrade -1`.
3. **Contract Sync:** Run `make export-openapi` after API schema changes and update `apps/web/src/types/api.ts`.
4. **Verification:** Run `make test` and `make lint` before opening a PR.
