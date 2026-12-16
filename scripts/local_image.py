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
            return (224, 384), (720, 1280)
        if ratio == "1:1":
            return (320, 320), (1024, 1024)
        return (384, 224), (1280, 720)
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


def _generate_staged_cpu(
    prompt: str,
    repo_id: str,
    gen_w: int,
    gen_h: int,
    use_steps: int,
    guidance: float,
    seed: int,
    negative_prompt: str,
    allow_download: bool,
):
    """
    Low-RAM 3-stage CPU inference for 12 GB Windows PCs:
    loads CLIPTextModel -> unloads, UNet2DConditionModel -> unloads, AutoencoderKL -> unloads
    so peak RAM never overflows into HDD swap.
    """
    import diffusers
    import numpy as np
    import torch
    from huggingface_hub import snapshot_download
    from PIL import Image
    from transformers import CLIPTextModel, CLIPTokenizer

    threads = max(1, min(4, (os.cpu_count() or 2)))
    try:
        torch.set_num_threads(threads)
    except Exception:
        pass

    model_path = None
    for local_only in ([True, False] if allow_download else [True]):
        try:
            model_path = snapshot_download(repo_id=repo_id, local_files_only=local_only)
            break
        except Exception:
            model_path = None
    if not model_path:
        raise RuntimeError(f"Offline model '{repo_id}' local cache me nahi mila.")

    has_safe = lambda sub: any(Path(model_path, sub).glob("*.safetensors"))
    sched_cls_name = "EulerDiscreteScheduler"
    try:
        idx_data = json.loads(Path(model_path, "model_index.json").read_text(encoding="utf-8"))
        if isinstance(idx_data.get("scheduler"), list) and len(idx_data["scheduler"]) >= 2:
            sched_cls_name = idx_data["scheduler"][1]
    except Exception:
        pass
    SchedulerCls = getattr(diffusers, sched_cls_name, diffusers.EulerDiscreteScheduler)

    with torch.inference_mode():
        # Stage 1: Text Encoder
        tokenizer = CLIPTokenizer.from_pretrained(model_path, subfolder="tokenizer", local_files_only=True)
        text_encoder = CLIPTextModel.from_pretrained(
            model_path,
            subfolder="text_encoder",
            torch_dtype=torch.float32,
            use_safetensors=has_safe("text_encoder"),
            local_files_only=True,
        )
        tok_in = tokenizer(
            [prompt],
            padding="max_length",
            max_length=tokenizer.model_max_length,
            truncation=True,
            return_tensors="pt",
        )
        prompt_embeds = text_encoder(tok_in.input_ids)[0].clone()
        uncond_embeds = None
        if guidance > 1.0:
            uncond_in = tokenizer(
                [negative_prompt or ""],
                padding="max_length",
                max_length=tokenizer.model_max_length,
                truncation=True,
                return_tensors="pt",
            )
            uncond_embeds = text_encoder(uncond_in.input_ids)[0].clone()
        del text_encoder, tokenizer, tok_in
        gc.collect()

        # Stage 2: UNet + Scheduler
        scheduler = SchedulerCls.from_pretrained(model_path, subfolder="scheduler", local_files_only=True)
        scheduler.set_timesteps(use_steps, device="cpu")
        unet = diffusers.UNet2DConditionModel.from_pretrained(
            model_path,
            subfolder="unet",
            torch_dtype=torch.float32,
            use_safetensors=has_safe("unet"),
            local_files_only=True,
        )
        gen = torch.Generator(device="cpu").manual_seed(int(seed) & 0xFFFFFFFF) if seed else None
        latents = torch.randn(
            (1, unet.config.in_channels, gen_h // 8, gen_w // 8),
            generator=gen,
            dtype=torch.float32,
        )
        latents = latents * scheduler.init_noise_sigma

        for t in scheduler.timesteps:
            latent_in = scheduler.scale_model_input(latents, t)
            if uncond_embeds is not None and guidance > 1.0:
                noise_uncond = unet(latent_in, t, encoder_hidden_states=uncond_embeds).sample
                noise_text = unet(latent_in, t, encoder_hidden_states=prompt_embeds).sample
                noise_pred = noise_uncond + guidance * (noise_text - noise_uncond)
            else:
                noise_pred = unet(latent_in, t, encoder_hidden_states=prompt_embeds).sample
            latents = scheduler.step(noise_pred, t, latents).prev_sample

        del unet, scheduler, prompt_embeds, uncond_embeds
        gc.collect()

        # Stage 3: VAE Decode
        vae = diffusers.AutoencoderKL.from_pretrained(
            model_path,
            subfolder="vae",
            torch_dtype=torch.float32,
            use_safetensors=has_safe("vae"),
            local_files_only=True,
        )
        scaling = float(getattr(vae.config, "scaling_factor", 0.18215) or 0.18215)
        decoded = vae.decode(latents / scaling).sample
        del vae, latents
        gc.collect()

        arr = (decoded / 2 + 0.5).clamp(0, 1).squeeze(0).permute(1, 2, 0).numpy()
        arr = (arr * 255).round().astype(np.uint8)
        return Image.fromarray(arr)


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

    cpu_only = not torch.cuda.is_available()
    (gen_w, gen_h), (out_w, out_h) = _target_dims(ratio, cpu_only=cpu_only)
    is_turbo = "turbo" in repo_id.lower()
    use_steps = steps if steps > 0 else (1 if (is_turbo and cpu_only) else (2 if is_turbo else (3 if cpu_only else 10)))
    guidance = 0.0 if is_turbo else (3.5 if cpu_only else 5.5)

    if cpu_only:
        _unload_pipeline()
        img = _generate_staged_cpu(
            prompt=prompt,
            repo_id=repo_id,
            gen_w=gen_w,
            gen_h=gen_h,
            use_steps=use_steps,
            guidance=guidance,
            seed=seed,
            negative_prompt=negative_prompt,
            allow_download=allow_download,
        )
    else:
        pipe = _load_pipeline(repo_id, allow_download=allow_download)
        gen = torch.Generator(device=pipe.device.type).manual_seed(int(seed) & 0xFFFFFFFF) if seed else None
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
