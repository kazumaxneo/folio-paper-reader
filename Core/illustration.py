"""One explicit, user-initiated GPT Image request; no stored credentials."""

import base64, json, ssl, urllib.request, urllib.error
import certifi


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def generate(body):
    token = body.get("key", "").strip()
    prompt = body.get("prompt", "").strip()
    if (
        not token.startswith("sk-")
        or not token.isascii()
        or any(c.isspace() for c in token)
    ):
        raise ValueError("APIキーを確認してください。")
    if not 1 <= len(prompt) <= 2400:
        raise ValueError("指示文は1〜2400字にしてください。")
    req = urllib.request.Request(
        "https://api.openai.com/v1/images/generations",
        data=json.dumps(
            dict(
                model="gpt-image-2.6-flare",
                prompt=prompt,
                n=1,
                size="1024x1024",
                output_format="png",
            )
        ).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token,
        },
    )
    client = urllib.request.build_opener(
        NoRedirect(),
        urllib.request.HTTPSHandler(
            context=ssl.create_default_context(cafile=certifi.where())
        ),
    )
    try:
        with client.open(req, timeout=240) as reply:
            png = json.load(reply)["data"][0]["b64_json"]
            if not base64.b64decode(png, validate=True).startswith(
                b"\x89PNG\r\n\x1a\n"
            ):
                raise ValueError()
            return {"png": png}
    except urllib.error.HTTPError as e:
        e.close()
        msg = {
            401: "APIキーを確認してください。",
            403: "APIの利用権限を確認してください。",
            429: "利用上限または残高を確認してください。",
            400: "指示文とモデルの利用可否を確認してください。",
        }
        raise ValueError(
            f"画像生成エラー HTTP {e.code}。"
            + msg.get(e.code, "時間をおいてお試しください。")
        ) from None
    except Exception:
        raise ValueError(
            "画像を取得できませんでした。再送信の前にAPIの利用状況を確認してください。"
        ) from None
