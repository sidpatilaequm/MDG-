"""Runtime settings, read once from the environment (or a local .env file)."""
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, default))


@dataclass(frozen=True)
class Settings:
    api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    model: str = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-6")
    model_complex: str = os.getenv("ANTHROPIC_MODEL_COMPLEX", "claude-opus-5-6")
    max_output_tokens: int = _int("MAX_OUTPUT_TOKENS", 32000)

    max_pages: int = _int("MAX_PAGES", 20)
    max_upload_mb: int = _int("MAX_UPLOAD_MB", 30)
    overview_px: int = _int("OVERVIEW_PX", 1568)
    detail_dpi: int = _int("DETAIL_DPI", 200)
    tile_px: int = _int("TILE_PX", 1400)
    complex_drawing_count: int = _int("COMPLEX_DRAWING_COUNT", 800)

    # Rows scoring below this are flagged for review and picked up by a recheck
    review_threshold: int = _int("REVIEW_THRESHOLD", 80)

    data_dir: Path = Path(os.getenv("BOM_DATA_DIR", "/opt/workflow/uploads/bom_data"))


settings = Settings()
