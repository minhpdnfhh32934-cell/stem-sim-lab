"""Radiance .hdr (RGBE) read and write, and the Khronos Neutral tone curve three.js uses."""
import numpy as np


def read_hdr(path: str) -> np.ndarray:
    """The picture as float32 (height, width, 3), top row first, linear."""
    data = open(path, "rb").read()
    end = data.index(b"\n\n") + 2
    line_end = data.index(b"\n", end)
    _, h, _, w = data[end:line_end].split()
    h, w = int(h), int(w)
    buf = np.frombuffer(data, np.uint8)
    at = line_end + 1
    out = np.empty((h, w, 4), np.uint8)
    for y in range(h):
        if not (buf[at] == 2 and buf[at + 1] == 2 and (int(buf[at + 2]) << 8 | int(buf[at + 3])) == w):
            raise ValueError(f"row {y} is not new-style RLE")
        at += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[at]
                if n > 128:
                    n -= 128
                    out[y, x : x + n, c] = data[at + 1]
                    at += 2
                else:
                    out[y, x : x + n, c] = buf[at + 1 : at + 1 + n]
                    at += 1 + n
                x += n
            if x != w:
                raise ValueError(f"row {y}: a run passes its end")
    rgb = out[..., :3].astype(np.float32)
    scale = np.ldexp(np.float32(1), out[..., 3].astype(np.int32) - 136)
    return np.where(out[..., 3:] > 0, rgb * scale[..., None], 0).astype(np.float32)


def write_hdr(path: str, rgb: np.ndarray) -> None:
    """Writes the picture without run lengths (a small light map)."""
    peak = rgb.max(axis=2)
    _, e = np.frexp(np.maximum(peak, 1e-32))
    rgbe = np.zeros((*rgb.shape[:2], 4), np.uint8)
    rgbe[..., :3] = np.clip(rgb * np.ldexp(1.0, 8 - e)[..., None], 0, 255).astype(np.uint8)
    rgbe[..., 3] = np.where(peak > 1e-32, e + 128, 0).astype(np.uint8)
    h, w = peak.shape
    with open(path, "wb") as f:
        f.write(f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n".encode())
        f.write(rgbe.tobytes())


def neutral(rgb: np.ndarray) -> np.ndarray:
    """Khronos PBR Neutral, as three.js applies it to lit surfaces: the photo then matches them."""
    start, desaturation = 0.8 - 0.04, 0.15
    x = rgb.min(axis=2, keepdims=True)
    c = rgb - np.where(x < 0.08, x - 6.25 * x * x, 0.04)
    peak = np.maximum(c.max(axis=2, keepdims=True), 1e-6)
    d = 1 - start
    new = 1 - d * d / (peak + d - start)
    g = 1 - 1 / (desaturation * (peak - new) + 1)
    squeezed = c * new / peak
    return np.where(peak < start, c, squeezed * (1 - g) + new * g)


def srgb(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)
