#!/usr/bin/env python3
"""Print the Alembic revision graph as JSON for release manifests.

The deploy workflow uses the revision list to refuse an app rollback whose
release predates a migration already applied to the database.  Parsing the
version files with the standard library keeps this independent of the
backend virtualenv and its dependencies.
"""

from __future__ import annotations

import ast
import json
from pathlib import Path


def read_value(node: ast.Assign | ast.AnnAssign) -> tuple[str, object] | None:
    targets = node.targets if isinstance(node, ast.Assign) else [node.target]
    target = next(
        (
            target
            for target in targets
            if isinstance(target, ast.Name) and target.id in {"revision", "down_revision"}
        ),
        None,
    )
    if target is None or node.value is None:
        return None
    try:
        return target.id, ast.literal_eval(node.value)
    except (ValueError, TypeError):
        return None


def main() -> None:
    versions = Path("backend/migrations/versions")
    revisions: set[str] = set()
    down_revisions: set[str] = set()
    for path in sorted(versions.glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in tree.body:
            if not isinstance(node, (ast.Assign, ast.AnnAssign)):
                continue
            parsed = read_value(node)
            if parsed is None:
                continue
            name, value = parsed
            if name == "revision":
                revisions.add(str(value))
            elif isinstance(value, (tuple, list)):
                down_revisions.update(str(item) for item in value)
            else:
                down_revisions.add(str(value))
    heads = sorted(revisions - down_revisions)
    print(json.dumps({"heads": heads, "revisions": sorted(revisions)}))


if __name__ == "__main__":
    main()
