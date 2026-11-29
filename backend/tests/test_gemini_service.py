import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from app.services import gemini_service


def _client(response=None, error=None):
    generate = AsyncMock(return_value=response)
    if error:
        generate.side_effect = error
    aio = SimpleNamespace(
        models=SimpleNamespace(generate_content=generate),
        aclose=AsyncMock(),
    )
    return SimpleNamespace(aio=aio), generate


def test_extract_bill_uses_configured_gemini_model_and_schema():
    client, generate = _client(SimpleNamespace(text='{"line_items": [], "deductions": []}'))
    with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}), patch.object(
        gemini_service.genai, "Client", return_value=client
    ) as create_client:
        result = asyncio.run(gemini_service.extract_bill("redacted bill"))

    assert result == {"line_items": [], "deductions": []}
    create_client.assert_called_once()
    assert create_client.call_args.kwargs["api_key"] == "test-key"
    assert generate.call_args.kwargs["model"] == gemini_service.settings.GEMINI_MODEL
    assert generate.call_args.kwargs["contents"] == "redacted bill"
    assert generate.call_args.kwargs["config"].response_mime_type == "application/json"
    assert generate.call_args.kwargs["config"].response_schema["properties"]["patient_name"]["nullable"]
    client.aio.aclose.assert_awaited_once()


def test_text_reply_uses_gemini_and_returns_text():
    client, generate = _client(SimpleNamespace(text="Next, review the bill."))
    with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}), patch.object(
        gemini_service.genai, "Client", return_value=client
    ):
        result = asyncio.run(gemini_service.saathi_reply("What next?", {"gap": 5000}))

    assert result == "Next, review the bill."
    assert generate.call_args.kwargs["model"] == gemini_service.settings.GEMINI_MODEL
    assert "What next?" in generate.call_args.kwargs["contents"]


def test_gemini_errors_and_missing_key_fall_back_without_raising():
    with patch.dict("os.environ", {"GEMINI_API_KEY": ""}), patch.object(
        gemini_service.genai, "Client"
    ) as create_client:
        assert asyncio.run(gemini_service.extract_policy("text")) is None
        assert asyncio.run(gemini_service.draft_appeal({"facts": []})) is None
        assert not gemini_service.gateway_available()
    create_client.assert_not_called()

    client, _ = _client(error=RuntimeError("upstream unavailable"))
    with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}), patch.object(
        gemini_service.genai, "Client", return_value=client
    ):
        assert asyncio.run(gemini_service.saathi_reply("question", {})) is None
    client.aio.aclose.assert_awaited_once()

    client, _ = _client(SimpleNamespace(text="not json"))
    with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}), patch.object(
        gemini_service.genai, "Client", return_value=client
    ):
        assert asyncio.run(gemini_service.extract_policy("text")) is None
