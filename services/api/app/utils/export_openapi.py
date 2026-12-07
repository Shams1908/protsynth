"""Export the FastAPI OpenAPI schema to packages/contracts/openapi/openapi.json."""

import json
from pathlib import Path

from app.main import create_app


def export_openapi() -> Path:
    app = create_app()
    schema = app.openapi()
    repo_root = Path(__file__).resolve().parents[4]
    output_path = repo_root / "packages" / "contracts" / "openapi" / "openapi.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
    return output_path


if __name__ == "__main__":
    path = export_openapi()
    print(f"Exported OpenAPI specification to {path}")
