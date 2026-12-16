#!/usr/bin/env python
"""Генератор музыки и картинок через vibecode.moe.

Ключ берётся из переменной окружения VIBECODE_API_KEY или из файла .env в корне проекта:
    VIBECODE_API_KEY=vk-...

Примеры:
    python tools/vibecode_gen.py --type audio --model suno-v4.5 --instrumental \
        --prompt "calm night lo-fi, koto, soft rain" --title "NoYume" --output public/audio/theme.mp3
    python tools/vibecode_gen.py --type audio --task-id task_XXX --output public/audio/theme.mp3
    python tools/vibecode_gen.py --type image --model gpt-image-2 --prompt "..." --size 1024x1024 --output out.png

Документация API: https://vibecode.moe/setup/music и https://vibecode.moe/setup/images
Скрипт использует только стандартную библиотеку Python.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

# На Windows консоль часто в cp1251 — печатаем в UTF-8, чтобы русский текст читался.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

BASE_URL = "https://vibecode.moe/v1"
PROJECT_ROOT = Path(__file__).resolve().parent.parent


def log(msg: str) -> None:
    print(msg, flush=True)


def load_api_key() -> str | None:
    key = os.environ.get("VIBECODE_API_KEY", "").strip()
    if key:
        return key
    candidates = [PROJECT_ROOT / ".env", Path.cwd() / ".env"]
    seen: set[Path] = set()
    for path in candidates:
        try:
            resolved = path.resolve()
        except OSError:
            continue
        if resolved in seen or not path.is_file():
            continue
        seen.add(resolved)
        try:
            for raw in path.read_text(encoding="utf-8-sig").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                if line.startswith("export "):
                    line = line[len("export "):]
                name, value = line.split("=", 1)
                if name.strip() == "VIBECODE_API_KEY":
                    value = value.strip().strip('"').strip("'")
                    if value:
                        return value
        except OSError:
            continue
    return None


def require_api_key() -> str:
    key = load_api_key()
    if not key:
        env_path = PROJECT_ROOT / ".env"
        log("ОШИБКА: не найден ключ VIBECODE_API_KEY.")
        log(f"Вставьте ключ в файл: {env_path}")
        log("Строка должна выглядеть так: VIBECODE_API_KEY=vk-ваш_ключ")
        log("Ключ можно получить здесь: https://vibecode.moe/register")
        sys.exit(2)
    if not key.startswith("vk-"):
        log("ВНИМАНИЕ: ключ не начинается с «vk-». Если это ошибка, проверьте ключ.")
    return key


def api_request(
    method: str,
    path: str,
    key: str,
    payload: dict | None = None,
    headers: dict | None = None,
    timeout: int = 90,
) -> tuple[int, dict]:
    url = BASE_URL + path
    body = None
    req_headers = {"Authorization": f"Bearer {key}", "Accept": "application/json"}
    if payload is not None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=body, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                data = json.loads(raw) if raw else {}
            except json.JSONDecodeError:
                data = {"raw": raw}
            return resp.status, data
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            data = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            data = {"raw": raw}
        return exc.code, data
    except urllib.error.URLError as exc:
        log(f"ОШИБКА сети: {exc.reason}")
        sys.exit(1)


def describe_error(data: dict) -> str:
    err = data.get("error")
    if isinstance(err, dict):
        code = err.get("code") or err.get("type") or ""
        message = err.get("message") or err.get("detail") or ""
        return f"{code}: {message}".strip(": ") or json.dumps(data, ensure_ascii=False)[:500]
    if isinstance(err, str):
        return err
    if "message" in data:
        return str(data["message"])
    return json.dumps(data, ensure_ascii=False)[:500]


def download_file(url: str, output: Path, timeout: int = 180) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    tmp = output.with_name(output.name + ".part")
    log("Скачиваю файл...")
    req = urllib.request.Request(url, headers={"User-Agent": "noyume-vibecode-gen/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp, open(tmp, "wb") as fh:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                fh.write(chunk)
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError) as exc:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        log(f"ОШИБКА при скачивании: {exc}")
        sys.exit(1)
    size = tmp.stat().st_size
    if size == 0:
        tmp.unlink(missing_ok=True)
        log("ОШИБКА: скачанный файл пустой.")
        sys.exit(1)
    os.replace(tmp, output)
    log(f"Готово: {output} ({size / 1024:.0f} КБ)")


def extract_asset_url(task: dict) -> str | None:
    assets = task.get("assets")
    if isinstance(assets, list):
        for item in assets:
            if isinstance(item, dict) and item.get("url"):
                return str(item["url"])
            if isinstance(item, str) and item.startswith("http"):
                return item
    for container_key in ("result", "output", "data"):
        container = task.get(container_key)
        if isinstance(container, dict):
            url = extract_asset_url(container)
            if url:
                return url
            if isinstance(container.get("url"), str):
                return container["url"]
        elif isinstance(container, list):
            for item in container:
                if isinstance(item, dict) and item.get("url"):
                    return str(item["url"])
    for key in ("url", "audio_url", "output_url"):
        if isinstance(task.get(key), str):
            return task[key]
    return None


def poll_task(task_id: str, key: str, poll_interval: float, timeout: float) -> dict:
    started = time.time()
    last_status = None
    deadline = started + timeout
    while True:
        status_code, task = api_request("GET", f"/media/tasks/{task_id}", key)
        if status_code >= 400:
            log(f"ОШИБКА опроса задачи {task_id} (HTTP {status_code}): {describe_error(task)}")
            sys.exit(1)
        status = str(task.get("status", "")).lower()
        if status != last_status:
            elapsed = int(time.time() - started)
            log(f"[{elapsed} с] статус задачи: {status or 'неизвестен'}")
            last_status = status
        if status in ("succeeded", "completed", "success"):
            return task
        if status in ("failed", "error", "canceled", "cancelled"):
            refunded = task.get("refunded")
            err = describe_error(task) if task.get("error") else "без описания"
            log(f"ОШИБКА генерации: {err}")
            if refunded:
                log("Деньги за задачу возвращены (refunded: true).")
            elif refunded is False:
                log("Внимание: задача не помечена как возвращённая, проверьте баланс.")
            sys.exit(1)
        if time.time() > deadline:
            log(f"Таймаут ожидания ({int(timeout)} с). Задача всё ещё {task_id}.")
            log(f"Продолжить позже: python tools/vibecode_gen.py --type audio --task-id {task_id} --output ...")
            sys.exit(1)
        time.sleep(poll_interval)


def run_audio(args: argparse.Namespace, key: str) -> None:
    output = Path(args.output or "public/audio/theme.mp3")
    model = args.model or "suno-v4.5"

    if args.task_id:
        task_id = args.task_id
        log(f"Продолжаю задачу {task_id}")
    else:
        lyrics = args.lyrics
        if args.lyrics_file:
            lyrics_path = Path(args.lyrics_file)
            if not lyrics_path.is_file():
                log(f"ОШИБКА: файл с текстом не найден: {lyrics_path}")
                sys.exit(2)
            lyrics = lyrics_path.read_text(encoding="utf-8")
        lyrics = (lyrics or "").strip()
        prompt = (args.prompt or "").strip()
        if not prompt and not lyrics:
            log("ОШИБКА: нужен --prompt (стиль и настроение) или --lyrics/--lyrics-file.")
            sys.exit(2)
        if len(prompt) > 12000:
            log("ОШИБКА: --prompt длиннее 12 000 символов.")
            sys.exit(2)
        if len(lyrics) > 10000:
            log("ОШИБКА: текст песни длиннее 10 000 символов.")
            sys.exit(2)

        input_obj: dict = {}
        if prompt:
            input_obj["prompt"] = prompt
        if lyrics:
            input_obj["lyrics"] = lyrics

        params: dict = {}
        if args.title:
            title = args.title.strip()
            if len(title) > 100:
                log("ОШИБКА: --title длиннее 100 символов.")
                sys.exit(2)
            params["title"] = title
        if args.style:
            if len(args.style) > 300:
                log("ОШИБКА: --style длиннее 300 символов.")
                sys.exit(2)
            params["style"] = args.style.strip()
        if args.tags:
            if len(args.tags) > 300:
                log("ОШИБКА: --tags длиннее 300 символов.")
                sys.exit(2)
            params["tags"] = args.tags.strip()
        if args.instrumental:
            params["instrumental"] = True

        payload: dict = {"model": model, "input": input_obj}
        if params:
            payload["parameters"] = params

        idem = args.idempotency_key
        if not idem:
            seed = json.dumps(payload, sort_keys=True, ensure_ascii=False) + f"|{output}|{time.time_ns()}"
            idem = "noyume-" + hashlib.sha256(seed.encode("utf-8")).hexdigest()[:16]
        log(f"Создаю задачу: модель {model}, инструментал: {'да' if args.instrumental else 'нет'}")
        log(f"Idempotency-Key: {idem} (повтор с тем же ключом не спишет деньги второй раз)")
        status_code, data = api_request(
            "POST",
            "/media/tasks",
            key,
            payload=payload,
            headers={"Idempotency-Key": idem},
        )
        if status_code == 402:
            log("ОШИБКА: на балансе недостаточно средств (HTTP 402). Задача не создана.")
            log(f"Ответ: {describe_error(data)}")
            sys.exit(1)
        if status_code not in (200, 201, 202):
            log(f"ОШИБКА создания задачи (HTTP {status_code}): {describe_error(data)}")
            sys.exit(1)
        task_id = str(data.get("id") or data.get("task_id") or (data.get("data") or {}).get("id") or "")
        if not task_id:
            log(f"ОШИБКА: в ответе нет id задачи: {json.dumps(data, ensure_ascii=False)[:500]}")
            sys.exit(1)
        price = data.get("price")
        if price is not None:
            log(f"Задача создана: {task_id}. Цена: {price}")
        else:
            log(f"Задача создана: {task_id}")

    task = poll_task(task_id, key, args.poll_interval, args.timeout)
    if args.save_task:
        task_path = Path(args.save_task)
        task_path.parent.mkdir(parents=True, exist_ok=True)
        task_path.write_text(json.dumps(task, ensure_ascii=False, indent=2), encoding="utf-8")
        log(f"Ответ задачи сохранён: {task_path}")
    url = extract_asset_url(task)
    if not url:
        log("ОШИБКА: задача завершена, но ссылки на файл нет в ответе.")
        log(json.dumps(task, ensure_ascii=False)[:800])
        sys.exit(1)
    log(f"Ссылка на аудио: {url}")
    download_file(url, output)


def run_image(args: argparse.Namespace, key: str) -> None:
    if not args.prompt:
        log("ОШИБКА: для картинки нужен --prompt.")
        sys.exit(2)
    output = Path(args.output or "out.png")
    payload: dict = {"model": args.model or "gpt-image-2", "prompt": args.prompt}
    if args.size:
        payload["size"] = args.size
    if args.n:
        payload["n"] = args.n
    if args.quality:
        payload["quality"] = args.quality
    payload["response_format"] = "b64_json"
    log(f"Генерирую картинку: модель {payload['model']}")
    status_code, data = api_request("POST", "/images/generations", key, payload=payload, timeout=300)
    if status_code == 402:
        log("ОШИБКА: на балансе недостаточно средств (HTTP 402).")
        log(f"Ответ: {describe_error(data)}")
        sys.exit(1)
    if status_code not in (200, 201):
        log(f"ОШИБКА генерации картинки (HTTP {status_code}): {describe_error(data)}")
        sys.exit(1)
    items = data.get("data")
    if not isinstance(items, list) or not items:
        log(f"ОШИБКА: пустой ответ: {json.dumps(data, ensure_ascii=False)[:500]}")
        sys.exit(1)
    first = items[0] if isinstance(items[0], dict) else {}
    if first.get("b64_json"):
        output.parent.mkdir(parents=True, exist_ok=True)
        raw = base64.b64decode(first["b64_json"])
        output.write_bytes(raw)
        log(f"Готово: {output} ({len(raw) / 1024:.0f} КБ)")
    elif first.get("url"):
        log(f"Ссылка на картинку: {first['url']}")
        download_file(str(first["url"]), output)
    else:
        log(f"ОШИБКА: в ответе нет ни b64_json, ни url: {json.dumps(data, ensure_ascii=False)[:500]}")
        sys.exit(1)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Генерация музыки и картинок через vibecode.moe. Ключ: VIBECODE_API_KEY в .env или окружении.",
    )
    p.add_argument("--type", dest="kind", required=True, choices=["audio", "music", "image"], help="что генерируем")
    p.add_argument("--prompt", help="для аудио — стиль и настроение; для картинки — описание")
    p.add_argument("--output", "-o", help="куда сохранить файл (для аудио по умолчанию public/audio/theme.mp3)")
    p.add_argument("--model", help="модель: suno-v4.5 (по умолчанию для аудио), gpt-image-2 (для картинки)")
    p.add_argument("--title", help="название трека (до 100 символов)")
    p.add_argument("--lyrics", help="текст песни (до 10 000 символов)")
    p.add_argument("--lyrics-file", help="файл с текстом песни (UTF-8)")
    p.add_argument("--style", help="стиль, до 300 символов")
    p.add_argument("--tags", help="теги, до 300 символов")
    p.add_argument("--instrumental", action="store_true", help="без вокала")
    p.add_argument("--idempotency-key", help="ключ повтора: тот же ключ не спишет деньги второй раз")
    p.add_argument("--task-id", help="не создавать задачу, а продолжить ожидание уже созданной")
    p.add_argument("--poll-interval", type=float, default=4.0, help="интервал опроса, секунд (по умолчанию 4)")
    p.add_argument("--timeout", type=float, default=900.0, help="сколько ждать задачу, секунд (по умолчанию 900)")
    p.add_argument("--save-task", help="сохранить JSON ответа задачи в файл")
    p.add_argument("--size", help="для картинки: например 1024x1024")
    p.add_argument("--n", type=int, help="для картинки: сколько вариантов")
    p.add_argument("--quality", help="для картинки: качество, если поддерживает модель")
    return p


def main() -> None:
    args = build_parser().parse_args()
    key = require_api_key()
    if args.kind in ("audio", "music"):
        run_audio(args, key)
    else:
        run_image(args, key)


if __name__ == "__main__":
    main()
