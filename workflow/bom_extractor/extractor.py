"""Calls to the Anthropic API.

Two requests are sent in parallel over the same document content: one for the
product BOM and one for wiring. Both force a tool call so the result is JSON.
"""
from __future__ import annotations

import asyncio
import base64
import json
from dataclasses import dataclass, field

from anthropic import AsyncAnthropic

from . import prompts
from .config import settings
from .preprocess import Document

MAX_TEXT_CHARS = 60_000  # per page; keeps runaway text layers in check


class ExtractionError(RuntimeError):
    pass


@dataclass
class RawExtraction:
    products: dict
    wiring: dict
    model: str
    warnings: list[str] = field(default_factory=list)
    truncated: bool = False


def choose_model(document: Document, mode: str) -> str:
    if mode == "high":
        return settings.model_complex
    if mode == "standard":
        return settings.model
    return settings.model_complex if document.is_complex else settings.model


def build_content(document: Document) -> list[dict]:
    """Document content shared by both requests: text, overview, then tiles."""
    content: list[dict] = [{"type": "text", "text": f"File: {document.filename}"}]
    for page in document.pages:
        text = page.text[:MAX_TEXT_CHARS] or "(no text layer on this page)"
        content.append({"type": "text", "text": f"--- Page {page.number}: extracted text ---\n{text}"})
        content.append({"type": "text", "text": f"Page {page.number}: full page"})
        content.append(_image(page.overview_png))
        for tile in page.tiles:
            content.append({"type": "text", "text": f"Page {page.number}: enlarged tile, {tile.label}"})
            content.append(_image(tile.png))
    return content


def _image(png: bytes) -> dict:
    return {
        "type": "image",
        "source": {
            "type": "base64",
            "media_type": "image/png",
            "data": base64.standard_b64encode(png).decode("ascii"),
        },
    }


def _client(client: AsyncAnthropic | None) -> AsyncAnthropic:
    if client is not None:
        return client
    if not settings.api_key:
        raise ExtractionError("ANTHROPIC_API_KEY is not set.")
    return AsyncAnthropic(api_key=settings.api_key)


async def recheck(document: Document, entries: dict, client: AsyncAnthropic | None = None) -> dict:
    """Second reading of selected entries. Always uses the stronger model."""
    task = prompts.RECHECK_TASK + json.dumps(entries, indent=1)
    result, _ = await _call(_client(client), settings.model_complex, build_content(document),
                            task, prompts.RECHECK_TOOL)
    return result


async def extract(document: Document, mode: str = "auto", client: AsyncAnthropic | None = None) -> RawExtraction:
    client = _client(client)
    model = choose_model(document, mode)
    content = build_content(document)
    (products, p_cut), (wiring, w_cut) = await asyncio.gather(
        _call(client, model, content, prompts.PRODUCTS_TASK, prompts.PRODUCTS_TOOL),
        _call(client, model, content, prompts.WIRING_TASK, prompts.WIRING_TOOL),
    )

    warnings = []
    if p_cut:
        warnings.append("The product list was cut off at the output limit and may be incomplete.")
    if w_cut:
        warnings.append("The wire list was cut off at the output limit and may be incomplete.")
    if document.truncated:
        warnings.append(
            f"Only the first {len(document.pages)} of {document.total_pages} pages were read."
        )
    return RawExtraction(products, wiring, model, warnings, truncated=p_cut or w_cut)


async def _stream_message(
    client: AsyncAnthropic,
    model: str,
    content: list[dict],
    task: str,
    tool: dict,
    tool_choice: dict,
):
    async with client.messages.stream(
        model=model,
        max_tokens=settings.max_output_tokens,
        system=prompts.SYSTEM,
        tools=[tool],
        tool_choice=tool_choice,
        messages=[{"role": "user", "content": content + [{"type": "text", "text": task}]}],
    ) as stream:
        return await stream.get_final_message()


async def _call(client: AsyncAnthropic, model: str, content: list[dict], task: str, tool: dict) -> tuple[dict, bool]:
    try:
        message = await _stream_message(
            client, model, content, task, tool, {"type": "tool", "name": tool["name"]}
        )
    except Exception as exc:
        msg = str(exc)
        if "tool_choice" in msg and "not supported" in msg:
            try:
                fallback_task = f"{task}\n\nCall the `{tool['name']}` tool with the extracted data."
                message = await _stream_message(
                    client, model, content, fallback_task, tool, {"type": "auto"}
                )
            except Exception as fallback_exc:
                raise ExtractionError(f"Anthropic API request failed: {fallback_exc}") from fallback_exc
        else:
            raise ExtractionError(f"Anthropic API request failed: {exc}") from exc

    for block in message.content:
        if block.type == "tool_use" and isinstance(block.input, dict):
            return block.input, message.stop_reason == "max_tokens"
    raise ExtractionError(f"No structured result returned for {tool['name']}.")
