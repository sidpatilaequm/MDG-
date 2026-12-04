#!/usr/bin/env bash
cd "$(dirname "$0")"
source venv/bin/activate
exec uvicorn main:app --host 0.0.0.0 --port "${WORKFLOW_PORT:-8000}"
