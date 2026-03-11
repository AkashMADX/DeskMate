from pathlib import Path
from typing import Optional

# Project root: .../deskmate
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_HANDBOOK_REL_PATH = Path("data") / "IT_Handbook.txt"
DEFAULT_HANDBOOK_PATH = PROJECT_ROOT / DEFAULT_HANDBOOK_REL_PATH


def resolve_ingest_path(file_path: Optional[str]) -> Path:
    """
    Resolve ingestion path against project root so `data/IT_Handbook.txt`
    always points to `<deskmate>/data/IT_Handbook.txt`.
    """
    if not file_path:
        return DEFAULT_HANDBOOK_PATH

    candidate = Path(file_path)
    if candidate.is_absolute():
        return candidate

    return PROJECT_ROOT / candidate
