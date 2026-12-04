# MDG server code (nexdmdg)

Snapshot of the source running on the MDG server (nexdmdg.com, 103.17.193.225), taken 2026-12-04.

| Folder | Service on the server | Server path |
|---|---|---|
| `vendor-portal/` | Portal (React build served by nginx) + `vendor-portal-api` proxy | `/opt/vendor-portal` |
| `workflow/` | WorkFlow FastAPI (`workflow.service`, :8000), incl. the customer master (CMR), BOM and SKU studio routers | `/opt/workflow` |
| `formstudio/` | Form Studio FastAPI (`formstudio.service`, :8010) | `/opt/formstudio` |

Not included:
- **backend_java**: the server runs a compiled `app.jar` only; no source exists on the server.
- **Image Describer** (`/opt/imgdesc`): unchanged copy of its own repo.
- Secrets: `.env` files are excluded; `.env.example` passwords are `CHANGE_ME`. The BOM router reads `ANTHROPIC_API_KEY` from the environment.
- `node_modules`, Python venvs, build output, uploads.

The previous contents of `main` (the MDG Spring Boot app) are on branch `backup/mdg-app-2026-12-04`.
