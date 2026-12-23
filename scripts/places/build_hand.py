"""A person's right hand and forearm for the physics lessons' real places (#454).

    python -P -X utf8 scripts/places/build_hand.py [--preview out.png]

Cut out of the Microsoft Rocketbox avatar Female_Adult_08 that SimLab 3D already ships
(`game/public/max/people/rocketbox-female-adult-08`, MIT): the triangles of the right arm and
hand, posed twice with the avatar's own skeleton and skin weights: fingers and thumb closed on a
thin ruler, and opened. Writes

    src/physics/view3d/hand.json        the mesh (both poses), metres
    public/places/surfaces/arm.webp     its part of the avatar's colour map
    public/places/surfaces/arm-normal.webp

The hand comes from +x with its palm to the viewer (+z) and the thumb up, the pinch at the origin:
the thumb in front of the ruler, the fingers behind it. A left hand is its mirror image.
"""

import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
PERSON = ROOT / "game/public/max/people/rocketbox-female-adult-08"
MESH = ROOT / "src/physics/view3d/hand.json"
SURFACES = ROOT / "public/places/surfaces"

KINDS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
R = "Bip01_R_"

# Turns of each joint about its bone's own axes, degrees (x along the bone, y out of the pad, z bends);
# one number is a bend. Found by least squares: the pads lie on the two faces of a 3 mm ruler (held)
# or stand clear of it (open) and no fingertip passes through it. `main` measures it again.
POSES = {
    "held": {
        "Hand": -40.0,
        "Finger0": ((-78.0, -36.1, -14.4), (-12.0,), (-25.4,)),
        "Finger1": ((64.8,), (10.7,), (5.9,)),
        "Finger2": ((61.2,), (9.2,), (5.1,)),
        "Finger3": ((52.0,), (19.8,), (10.9,)),
        "Finger4": ((32.0,), (30.0,), (16.5,)),
    },
    "open": {
        "Hand": -40.0,
        "Finger0": ((-83.2, -34.6, -25.4), (-17.5,), (-23.2,)),
        "Finger1": ((58.5,), (6.6,), (3.6,)),
        "Finger2": ((55.6,), (5.8,), (3.2,)),
        "Finger3": ((45.7,), (15.4,), (8.4,)),
        "Finger4": ((22.7,), (26.0,), (14.3,)),
    },
}
# The arm's turn about the vertical (degrees) and the shift (m) that brings the pinch to the origin.
YAW = 43.4
SHIFT = (-0.9888, -0.2791, 0.5214)
# The arm fades out between these distances from the wrist (m): the rest of the person is not drawn.
FADE = (0.31, 0.43)


def read_glb(path: Path):
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    doc = json.loads(raw[20 : 20 + size])
    blob = raw[20 + size + 8 :]

    def accessor(i: int) -> np.ndarray:
        a = doc["accessors"][i]
        view = doc["bufferViews"][a["bufferView"]]
        kind = np.dtype(KINDS[a["componentType"]])
        wide = WIDTH[a["type"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = view.get("byteStride", 0)
        if stride and stride != wide * kind.itemsize:
            rows = np.frombuffer(blob, "u1", stride * a["count"], start).reshape(a["count"], stride)
            out = rows[:, : wide * kind.itemsize].copy().view(kind)
        else:
            out = np.frombuffer(blob, kind, a["count"] * wide, start)
        out = out.reshape(a["count"], wide)
        if a.get("normalized"):
            out = out / np.iinfo(kind).max
        return out

    return doc, accessor


def unit(v: np.ndarray) -> np.ndarray:
    return v / np.linalg.norm(v)


def turn(axis: np.ndarray, degrees: float, at: np.ndarray) -> np.ndarray:
    """Rotation by `degrees` about the line through `at` along `axis` (4 × 4)."""
    x, y, z = unit(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    a = np.radians(degrees)
    m = np.eye(4)
    m[:3, :3] = np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * (k @ k)
    m[:3, 3] = at - m[:3, :3] @ at
    return m


def load():
    doc, accessor = read_glb(PERSON / "body.glb")
    skin = doc["skins"][0]
    names = [doc["nodes"][j]["name"] for j in skin["joints"]]
    inverse = accessor(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    # The avatar is in centimetres.
    rest = {n: np.linalg.inv(inverse[i]) for i, n in enumerate(names)}
    joint = {n: m[:3, 3] / 100 for n, m in rest.items()}
    axes = {n: m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0) for n, m in rest.items()}
    prim = doc["meshes"][0]["primitives"]
    at = prim[0]["attributes"]
    mesh = {
        "p": accessor(at["POSITION"]).astype(float) / 100,
        "n": accessor(at["NORMAL"]).astype(float),
        # v counted from the top of the picture.
        "uv": accessor(at["TEXCOORD_0"]).astype(float) * [1, -1] + [0, 1],
        "j": accessor(at["JOINTS_0"]).astype(int),
        "w": accessor(at["WEIGHTS_0"]).astype(float),
    }
    body = [i for i, m in enumerate(doc["materials"]) if m["name"] == "body"][0]
    tris = np.concatenate(
        [accessor(q["indices"]).reshape(-1, 3) for q in prim if q["material"] == body]
    ).astype(int)
    return names, joint, axes, mesh, tris


def cut(names, mesh, tris):
    """The triangles that follow the right forearm, hand or fingers."""
    ours = np.array([n in (R + "UpperArm", R + "Forearm", R + "Hand") or n.startswith(R + "Finger") for n in names])
    share = (ours[mesh["j"]] * mesh["w"]).sum(1) / np.maximum(mesh["w"].sum(1), 1e-9)
    keep = tris[(share[tris] > 0.5).all(1)]
    used, flat = np.unique(keep, return_inverse=True)
    return {k: v[used] for k, v in mesh.items()}, flat.reshape(-1, 3)


def ours(joint):
    """The avatar's axes to ours: fingers to −x, the palm to +z, the thumb up."""
    along = unit(joint[R + "Finger2"] - joint[R + "Hand"])
    across = joint[R + "Finger1"] - joint[R + "Finger4"]
    thumb = unit(across - along * (across @ along))
    return np.array([-along, thumb, np.cross(thumb, along)])


def pose(names, joint, axes, bends):
    """One matrix a bone (in the avatar's rest frame) for the joints' `bends`."""
    wrist = turn(axes[R + "Hand"][:, 2], bends["Hand"], joint[R + "Hand"])
    bone = {R + "Hand": wrist}
    for finger, turns in bends.items():
        if finger == "Hand":
            continue
        m = wrist
        for k, joint_turn in enumerate(turns):
            name = R + finger + ("" if k == 0 else str(k))
            for axis, degrees in zip((0, 1, 2), joint_turn if len(joint_turn) == 3 else (0, 0, *joint_turn)):
                if degrees:
                    m = m @ turn(axes[name][:, axis], degrees, joint[name])
            bone[name] = m
    return np.array([bone.get(n, np.eye(4)) for n in names])


def skinned(mesh, matrices):
    w = mesh["w"] / mesh["w"].sum(1, keepdims=True)
    m = (matrices[mesh["j"]] * w[:, :, None, None]).sum(1)
    p = np.einsum("nij,nj->ni", m[:, :3, :3], mesh["p"]) + m[:, :3, 3]
    n = np.einsum("nij,nj->ni", m[:, :3, :3], mesh["n"])
    return p, n / np.linalg.norm(n, axis=1, keepdims=True)


def preview(path, shots, tris, uv, colour):
    """Flat-shaded pictures of the poses, to judge them without the app."""
    size = 620
    tint = np.asarray(colour.convert("RGB"), float)
    h, w, _ = tint.shape
    mid = uv[tris].mean(1)
    base = tint[np.clip((mid[:, 1] * h).astype(int), 0, h - 1), np.clip((mid[:, 0] * w).astype(int), 0, w - 1)]
    sheet = Image.new("RGB", (size * 3, size * len(shots)), (190, 190, 190))
    for row, p in enumerate(shots):
        for col, (right, up) in enumerate((((1, 0, 0), (0, 1, 0)), ((0, 0, -1), (0, 1, 0)), ((1, 0, 0), (0, 0, -1)))):
            right, up = np.array(right, float), np.array(up, float)
            view = np.cross(right, up)
            q = p[tris]
            normal = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
            normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
            light = 0.35 + 0.65 * np.clip(normal @ unit(view + 0.5 * up + 0.4 * right), 0, 1)
            tile = Image.new("RGB", (size, size), (190, 190, 190))
            d = ImageDraw.Draw(tile)
            scale = size / 0.26
            x = size * 0.32 + (q @ right) * scale
            y = size * 0.5 - (q @ up) * scale
            ruler = [size * 0.32 + s * 0.0225 * scale for s in (-1, 1)]
            drawn = [(float((q[k] @ view).mean()), k) for k in range(len(tris)) if normal[k] @ view > 0]
            if col == 0:
                drawn.append((0.0, -1))
            for _, k in sorted(drawn):
                if k < 0:
                    d.rectangle([ruler[0], 0, ruler[1], size], fill=(243, 234, 208), outline=(60, 60, 60))
                    continue
                d.polygon([(float(a), float(b)) for a, b in zip(x[k], y[k])], fill=tuple(int(v) for v in np.clip(base[k] * light[k] * 1.2, 0, 255)))
            if col == 1:
                c = size * 0.32
                d.line([(c, 0), (c, size)], fill=(200, 30, 30), width=2)
            if col == 2:
                d.line([(ruler[0], size / 2), (ruler[1], size / 2)], fill=(200, 30, 30), width=3)
            sheet.paste(tile, (col * size, row * size))
    sheet.save(path)


def placed(joint) -> np.ndarray:
    c, s = np.cos(np.radians(YAW)), np.sin(np.radians(YAW))
    return np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]]) @ ours(joint)


def crop(name: str, uv: np.ndarray, size: int):
    """The part of one of the avatar's pictures that `uv` uses, and `uv` inside it."""
    image = Image.open(PERSON / name).convert("RGB")
    scale = np.array(image.size)
    lo = np.floor(uv.min(0) * scale / 8) * 8
    hi = np.minimum(np.ceil(uv.max(0) * scale / 8) * 8, scale)
    part = image.crop((int(lo[0]), int(lo[1]), int(hi[0]), int(hi[1])))
    part.thumbnail((size, size), Image.LANCZOS)
    return part, (uv * scale - lo) / (hi - lo)


def main() -> None:
    names, joint, axes, whole, tris = load()
    mesh, tris = cut(names, whole, tris)
    to = placed(joint)
    poses = {}
    for key, bends in POSES.items():
        p, n = skinned(mesh, pose(names, joint, axes, bends))
        poses[key] = (p @ to.T + SHIFT, n @ to.T)
    for key, gap in (("held", 0.0015), ("open", 0.012)):
        for finger in ("Finger0", "Finger1", "Finger2"):
            ends = (mesh["w"] * (mesh["j"] == names.index(R + finger + "2"))).sum(1) > 0.5
            z = poses[key][0][ends][:, 2]
            clear = float(z.min() if finger == "Finger0" else -z.max())
            print(key, finger, "stands", round(clear * 1000, 1), "mm from the middle of the ruler")
            assert clear > gap - 0.0005, "a fingertip passes through the ruler"

    arm = unit(joint[R + "Hand"] - joint[R + "Forearm"])
    back = (joint[R + "Hand"] - mesh["p"]) @ arm
    # Not held between 0 and 1: the app cuts the arm where this passes a value, and a held one bent
    # that cut into a ragged edge.
    alpha = (FADE[1] - back) / (FADE[1] - FADE[0])
    keep = (alpha[tris] > 0).any(1)
    tris = tris[keep]
    colour, uv = crop("body-color.webp", mesh["uv"][np.unique(tris)], 1024)
    full = np.zeros_like(mesh["uv"])
    full[np.unique(tris)] = uv
    colour.save(SURFACES / "arm.webp", quality=82, method=6)
    crop("body-normal.webp", mesh["uv"][np.unique(tris)], 768)[0].save(SURFACES / "arm-normal.webp", quality=80, method=6)

    # Whole numbers (0.1 mm, hundredths, 1/4096 of the picture), each different corner once.
    rows = np.concatenate(
        [
            np.round(poses["held"][0] * 1e4),
            np.round(poses["open"][0] * 1e4),
            np.round(poses["held"][1] * 100),
            np.round(poses["open"][1] * 100),
            np.round((full * [1, -1] + [0, 1]) * 4096),
            np.round(alpha[:, None] * 100),
        ],
        axis=1,
    ).astype(int)
    corner, flat = np.unique(rows[tris.reshape(-1)], axis=0, return_inverse=True)
    parts = np.split(corner, np.cumsum([3, 3, 3, 3, 2]), axis=1)
    keys = ("held", "open", "heldNormal", "openNormal", "uv", "alpha")
    MESH.write_text(
        json.dumps(
            {
                "source": "Microsoft Rocketbox Avatar Library, Female_Adult_08, MIT; scripts/places/build_hand.py",
                **{k: part.reshape(-1).tolist() for k, part in zip(keys, parts)},
                "index": flat.reshape(-1).tolist(),
            },
            separators=(",", ":"),
        )
        + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(len(corner), "corners,", len(tris), "triangles,", MESH.stat().st_size // 1024, "kB;", colour.size, "longest reach", round(float(back[np.unique(tris)].max()), 3), "m")
    if "--preview" in sys.argv:
        preview(sys.argv[sys.argv.index("--preview") + 1], [p for p, _ in poses.values()], tris, mesh["uv"], Image.open(PERSON / "body-color.webp"))


if __name__ == "__main__":
    main()
