"""Real places for the physics lessons: turns CC0 360° photos (.hdr, Poly Haven) and surface
photos (ambientCG) into the files the app ships (`public/places/`) plus the light measured in each
4K photo (`src/physics/view3d/places.json`). Never edit the results by hand.

    PYTHONPATH=scripts/places python -P -X utf8 scripts/places/build_places.py <folder with the downloads>

The folder holds `<asset>/<asset>_4k.hdr`, `<asset>/<asset>_8k.hdr` and
`Grass004/Grass004_1K-JPG.zip` (names, sizes and SHA-256 below; docs/THIRD_PARTY.md). The 8K sky
uses the 4K photo's ground exposure; lighting and `places.json` still come only from 4K. Needs
numpy and Pillow.
"""
import hashlib
import io
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

from hdr import neutral, read_hdr, srgb, write_hdr

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "places"
ULTRA = ROOT / "game" / "public" / "ultra" / "textures"
LUMA = np.array([0.2126, 0.7152, 0.0722], np.float32)

# `front`: the photo's column (0 to 1) the camera looks at first. `ground`: rows below the horizon
# (degrees) whose median brightness becomes `level` in the app. `sun`: radiance above which light
# comes from the sun (taken out of the light map and given to one lamp that casts the shadows).
PLACES = {
    "field": dict(asset="air_museum_playground", front=0.93, ground=(4, 20), level=0.2, sun=20,
                  sha="28b10fcd91b38ed838c3cce956cd6aeedcbf500667d9a5a2551e7538f06d20bb",
                  sha8k="8ced666e441a5c9b755c38253e0f15ed6030d51e272fdf41649a0488df2acb80"),
    "workshop": dict(asset="university_workshop", front=0.2, ground=(20, 60), level=0.3, sun=20,
                     sha="f3c5838d0e3f656c08af3e00cf32982e6cbecf7d398913eedd6d410906ae4b4d",
                     sha8k="2e487c7441a49193060d850207bf418c8a03cf2e044ca3b63e6850b6f808ef5d"),
    "court": dict(asset="netball_court", front=0.63, ground=(4, 20), level=0.18, sun=20,
                  sha="c432998b4b80803507310762f2803f3e04984720d56727211bf3dc6bf4a118e8",
                  sha8k="daa3479455615e72ec9b70c7a34068bc028bfcbc105adf1f05147ede3822802e"),
}
GRASS_SHA = "4b63495f459db8481f4d5144e4e9069345c81cf898cc71f2216f5dd3bb344469"


def checked(path: Path, sha: str) -> Path:
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        raise SystemExit(f"{path}: not the file this script was written for (SHA-256)")
    return path


def light_of(rgb: np.ndarray, sun_above: float):
    """(light map without the sun, the sun's direction, the sun's irradiance per channel)."""
    h, w, _ = rgb.shape
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
    lon = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi
    area = (np.pi / h) * (2 * np.pi / w) * np.cos(lat)[:, None]
    lum = rgb @ LUMA
    keep = np.minimum(1, sun_above / np.maximum(lum, 1e-6))[..., None]
    taken = rgb * (1 - keep) * area[..., None]
    weight = taken @ LUMA
    # three.js: column u looks along (cos, _, sin) of (u - 0.5) * 2 pi.
    d = np.array([
        (weight * np.cos(lat)[:, None] * np.cos(lon)).sum(),
        (weight * np.sin(lat)[:, None]).sum(),
        (weight * np.cos(lat)[:, None] * np.sin(lon)).sum(),
    ])
    n = np.linalg.norm(d)
    # A photo with no pixel above `sun_above` has no sun: point the (dark) lamp straight down.
    return rgb * keep, (d / n if n > 0 else np.array([0.0, 1.0, 0.0])), taken.sum(axis=(0, 1))


def irradiance_up(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
    weight = (np.pi / h) * (2 * np.pi / w) * np.cos(lat) * np.maximum(0, np.sin(lat))
    return (rgb * weight[:, None, None]).sum(axis=(0, 1))


def shrink(rgb: np.ndarray, w: int, h: int) -> np.ndarray:
    H, W, _ = rgb.shape
    return rgb.reshape(h, H // h, w, W // w, 3).mean(axis=(1, 3))


def webp(img: Image.Image, path: Path, size: int | None, quality: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if size:
        img = img.resize((size, size), Image.Resampling.LANCZOS)
    img.convert("RGB").save(path, "WEBP", quality=quality, method=6)


def main(src: Path) -> None:
    grass = zipfile.ZipFile(checked(src / "Grass004" / "Grass004_1K-JPG.zip", GRASS_SHA))
    for name, img in (
        ("grass", Image.open(io.BytesIO(grass.read("Grass004_1K-JPG_Color.jpg")))),
        ("concrete", Image.open(ULTRA / "Concrete048" / "color.jpg")),
        ("wood", Image.open(ULTRA / "Wood092" / "color.jpg")),
    ):
        webp(img, OUT / "surfaces" / f"{name}.webp", 1024, 78)

    facts = {}
    for place, p in PLACES.items():
        rgb = read_hdr(str(checked(src / p["asset"] / f"{p['asset']}_4k.hdr", p["sha"])))
        h, w, _ = rgb.shape
        # The front column goes where a camera looking along -z finds it (a quarter of the width).
        rgb = np.roll(rgb, round((0.25 - p["front"]) * w), axis=1)
        a, b = (round(h * (0.5 + deg / 180)) for deg in p["ground"])
        ground = np.median(rgb[a:b].reshape(-1, 3), axis=0)
        k = p["level"] / float(ground @ LUMA)
        rgb, ground = rgb * k, ground * k
        rgb8k = read_hdr(str(checked(src / p["asset"] / f'{p["asset"]}_8k.hdr', p["sha8k"])))
        _, w8k, _ = rgb8k.shape
        rgb8k = np.roll(rgb8k, round((0.25 - p["front"]) * w8k), axis=1)
        light, direction, sun = light_of(rgb, p["sun"] * k)
        sky = float(irradiance_up(light) @ LUMA)
        shade = sky / (sky + float(sun @ LUMA) * max(0.0, float(direction[1])))
        (OUT / place).mkdir(parents=True, exist_ok=True)
        webp(Image.fromarray((srgb(neutral(rgb)) * 255 + 0.5).astype(np.uint8)),
             OUT / place / "sky.webp", None, 80)
        webp(Image.fromarray((srgb(neutral(rgb8k * k)) * 255 + 0.5).astype(np.uint8)),
             OUT / place / "sky-8k.webp", None, 80)
        write_hdr(str(OUT / place / "light.hdr"), shrink(light, 256, 128))
        facts[place] = {
            "asset": p["asset"],
            "sun": {"direction": [round(float(x), 4) for x in direction],
                    "irradiance": [round(float(x), 4) for x in sun]},
            "ground": [round(float(x), 4) for x in ground],
            # Share of the ground's light left where the sun is hidden.
            "shade": round(shade, 4),
        }
    (ROOT / "src" / "physics" / "view3d" / "places.json").write_text(
        json.dumps(facts, indent=2) + "\n", encoding="utf-8", newline="\n")
    for f in sorted(OUT.rglob("*.*")):
        print(f"{f.stat().st_size / 1e3:8.0f} kB  {f.relative_to(ROOT).as_posix()}")
    print(json.dumps(facts))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
