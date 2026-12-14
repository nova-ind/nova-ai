#!/usr/bin/env python3
"""
Nova AI Offline 16:9 Local Image Worker (CPU / 12 GB RAM tuned).
Supports persistent JSON-line daemon mode (for fast multi-scene generation)
as well as single-shot CLI and cache-only weight downloads.
"""
import argparse
import base64
import gc
import io
import json
import os
import sys
import traceback
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "60")
os.environ.setdefault("HF_HUB_ETAG_TIMEOUT", "30")

_PIPE_CACHE = {"repo": None, "pipe": None}


def _target_dims(ratio: str, cpu_only: bool = False):
    if cpu_only:
        if ratio == "9:16":
            return (288, 512), (720, 1280)
        if ratio == "1:1":
            return (384, 384), (1024, 1024)
        return (512, 288), (1280, 720)
    if ratio == "9:16":
        return (432, 768), (720, 1280)
    if ratio == "1:1":
        return (512, 512), (1024, 1024)
    return (768, 432), (1280, 720)


def _check_cached(repo_id: str) -> bool:
    try:
        from huggingface_hub import snapshot_download
        snapshot_download(repo_id=repo_id, local_files_only=True)
        return True
    except Exception:
        return False


def download_model(repo_id: str) -> str:
    from huggingface_hub import HfApi, snapshot_download

    api = HfApi()
    try:
        files = api.list_repo_files(repo_id)
    except Exception:
        files = []

    has_non_fp16_safetensors = any(f.endswith(".safetensors") and "fp16" not in f for f in files)
    ignore = [
        "*.ckpt",
        "*.msgpack",
        "*.h5",
        "*.onnx",
        "*.onnx_data",
        "*.pb",
        "*.tflite",
        "sd_xl*",
        "v1-5*",
        "sd_turbo.safetensors",
    ]
    if has_non_fp16_safetensors:
        ignore.extend(["*.bin", "*.fp16.safetensors"])
    elif any(f.endswith(".safetensors") for f in files):
        ignore.append("*.bin")
    local_dir = snapshot_download(
        repo_id=repo_id,
        ignore_patterns=ignore,
        max_workers=1,
    )
    return str(local_dir)


def _load_pipeline(repo_id: str, allow_download: bool = False):
    global _PIPE_CACHE
    if _PIPE_CACHE["pipe"] is not None and _PIPE_CACHE["repo"] == repo_id:
        return _PIPE_CACHE["pipe"]

    # Unload previous model first so 12 GB RAM never spikes.
    _unload_pipeline()

    import torch
    from diffusers import AutoPipelineForText2Image, DiffusionPipeline

    threads = max(1, min(6, (os.cpu_count() or 4)))
    try:
        torch.set_num_threads(threads)
    except Exception:
        pass

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32

    kwargs = {
        "torch_dtype": dtype,
        "safety_checker": None,
        "requires_safety_checker": False,
        "local_files_only": not allow_download,
    }

    pipe = None
    last_err = None
    # Try local cache first even if allow_download=True so offline mode works seamlessly.
    for local_only in ([True, False] if allow_download else [True]):
        kwargs["local_files_only"] = local_only
        try:
            pipe = AutoPipelineForText2Image.from_pretrained(repo_id, **kwargs)
            break
        except Exception as exc:
            last_err = exc
            try:
                pipe = DiffusionPipeline.from_pretrained(repo_id, **kwargs)
                break
            except Exception as exc2:
                last_err = exc2
                pipe = None
    if pipe is None:
        raise RuntimeError(
            f"Offline model '{repo_id}' local cache me nahi mila ({last_err}). "
            "Settings me 'Download Offline Model' par click karein ya internet on karke ek baar download karein."
        )

    pipe = pipe.to(device)
    try:
        pipe.enable_attention_slicing("max")
    except Exception:
        pass
    try:
        pipe.enable_vae_slicing()
    except Exception:
        pass
    try:
        pipe.enable_vae_tiling()
    except Exception:
        pass
    try:
        pipe.set_progress_bar_config(disable=True)
    except Exception:
        pass

    _PIPE_CACHE = {"repo": repo_id, "pipe": pipe}
    return pipe


def _unload_pipeline():
    global _PIPE_CACHE
    if _PIPE_CACHE["pipe"] is not None:
        _PIPE_CACHE["pipe"] = None
        _PIPE_CACHE["repo"] = None
        gc.collect()
        try:
            import torch
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass


def generate_image(
    prompt: str,
    repo_id: str = "stabilityai/sd-turbo",
    ratio: str = "16:9",
    steps: int = 0,
    seed: int = 0,
    negative_prompt: str = "blurry, deformed, bad anatomy, extra limbs, low quality, text, watermark, signature",
    allow_download: bool = False,
) -> bytes:
    import torch
    from PIL import Image, ImageFilter

    pipe = _load_pipeline(repo_id, allow_download=allow_download)
    cpu_only = pipe.device.type != "cuda"
    (gen_w, gen_h), (out_w, out_h) = _target_dims(ratio, cpu_only=cpu_only)

    is_turbo = "turbo" in repo_id.lower()
    use_steps = steps if steps > 0 else (2 if is_turbo else (4 if cpu_only else 10))
    guidance = 0.0 if is_turbo else (4.5 if cpu_only else 5.5)

    gen = None
    if seed:
        gen = torch.Generator(device=pipe.device.type).manual_seed(int(seed) & 0xFFFFFFFF)

    call_args = {
        "prompt": prompt,
        "width": gen_w,
        "height": gen_h,
        "num_inference_steps": use_steps,
        "guidance_scale": guidance,
    }
    if not is_turbo and negative_prompt:
        call_args["negative_prompt"] = negative_prompt
    if gen is not None:
        call_args["generator"] = gen

    with torch.inference_mode():
        result = pipe(**call_args)
    img = result.images[0]
    if img.size != (out_w, out_h):
        img = img.resize((out_w, out_h), Image.Resampling.LANCZOS)
        img = img.filter(ImageFilter.UnsharpMask(radius=1.1, percent=95, threshold=2))

    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=93, optimize=True)
    return buf.getvalue()


def serve_loop():
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            action = req.get("action", "generate")
            if action == "ping":
                resp = {"id": req_id, "ok": True, "loadedRepo": _PIPE_CACHE["repo"]}
            elif action == "unload":
                _unload_pipeline()
                resp = {"id": req_id, "ok": True}
            elif action == "status":
                repo = req.get("repo", "stabilityai/sd-turbo")
                resp = {"id": req_id, "ok": True, "cached": _check_cached(repo)}
            elif action == "download":
                repo = req.get("repo", "stabilityai/sd-turbo")
                path = download_model(repo)
                resp = {"id": req_id, "ok": True, "path": path}
            else:
                img_bytes = generate_image(
                    prompt=str(req.get("prompt") or ""),
                    repo_id=str(req.get("repo") or "stabilityai/sd-turbo"),
                    ratio=str(req.get("ratio") or "16:9"),
                    steps=int(req.get("steps") or 0),
                    seed=int(req.get("seed") or 0),
                    negative_prompt=str(req.get("negativePrompt") or ""),
                    allow_download=bool(req.get("allowDownload", False)),
                )
                resp = {
                    "id": req_id,
                    "ok": True,
                    "b64": base64.b64encode(img_bytes).decode("ascii"),
                    "mime": "image/jpeg",
                }
        except Exception as exc:
            resp = {
                "id": req_id,
                "ok": False,
                "error": str(exc),
                "trace": traceback.format_exc(limit=4),
            }
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--serve", action="store_true")
    parser.add_argument("--download-only", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--model", default="stabilityai/sd-turbo")
    parser.add_argument("--prompt", default="")
    parser.add_argument("--ratio", default="16:9")
    parser.add_argument("--steps", type=int, default=0)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--allow-download", action="store_true")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    if args.serve:
        serve_loop()
        return
    if args.check:
        print(json.dumps({"ok": True, "cached": _check_cached(args.model), "model": args.model}))
        return
    if args.download_only:
        path = download_model(args.model)
        print(json.dumps({"ok": True, "path": path, "model": args.model}))
        return
    if not args.prompt:
        print(json.dumps({"ok": False, "error": "Missing --prompt"}), file=sys.stderr)
        sys.exit(2)
    data = generate_image(
        prompt=args.prompt,
        repo_id=args.model,
        ratio=args.ratio,
        steps=args.steps,
        seed=args.seed,
        allow_download=args.allow_download,
    )
    if args.out:
        Path(args.out).write_bytes(data)
        print(json.dumps({"ok": True, "out": args.out, "bytes": len(data)}))
    else:
        print(json.dumps({"ok": True, "b64": base64.b64encode(data).decode("ascii"), "bytes": len(data)}))


if __name__ == "__main__":
    main()
