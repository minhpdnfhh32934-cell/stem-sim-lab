"""Bake two posed Rocketbox adults for the reaction-time ruler scene.

    python -P -X utf8 scripts/places/build_people.py [--preview .agent-logs/people.png]

The source avatars already ship with SimLab 3D under the Microsoft Rocketbox MIT licence. This
script bakes their full skinned bodies into metre-space GLBs and writes the hand contact points the
scene uses to align them to the ruler. No skeleton or runtime skinning is shipped.
"""

from __future__ import annotations

import argparse
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "game/public/max/people"
OUTPUT = ROOT / "public/places/people"
LICENSE = SOURCE / "LICENSE-Rocketbox.md"

# These are the points already used by reactionRuler's scene: the pinched top and the zero mark.
CATCH_HEIGHT = 1.2
RULER_LENGTH = 0.5

AVATARS = (
    {
        "name": "rocketbox-male-adult-04",
        "side": "R",
        "pose": "held",
        "contact": "pinch",
        "shoulder": 78.0,
        "elbow": -20.0,
        "free_shoulder": -77.0,
        "free_elbow": 10.0,
        "yaw": -45.0,
        "target_y": CATCH_HEIGHT + RULER_LENGTH,
    },
    {
        "name": "rocketbox-female-adult-08",
        "side": "L",
        "pose": "open",
        "contact": "catch",
        "shoulder": -65.0,
        "elbow": 90.0,
        "free_shoulder": -77.0,
        "free_elbow": 10.0,
        "yaw": 45.0,
        "target_y": CATCH_HEIGHT,
    },
)

KINDS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
IDENTITY = np.eye(4)
# Rocketbox is z-up; the scene uses y-up and looks towards +z.
Z_UP_TO_Y_UP = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]])

# Same held/open finger bends as build_hand.py, now applied to the chosen full-body hand.
HAND_POSES = {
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


def read_glb(path: Path):
    raw = path.read_bytes()
    if raw[:4] != b"glTF":
        raise ValueError(f"Not a GLB file: {path}")
    json_size = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20 : 20 + json_size])
    blob = memoryview(raw)[20 + json_size + 8 :]

    def accessor(index: int) -> np.ndarray:
        item = doc["accessors"][index]
        view = doc["bufferViews"][item["bufferView"]]
        kind = np.dtype(KINDS[item["componentType"]])
        width = WIDTH[item["type"]]
        start = view.get("byteOffset", 0) + item.get("byteOffset", 0)
        stride = view.get("byteStride", width * kind.itemsize)
        result = np.ndarray(
            (item["count"], width),
            dtype=kind,
            buffer=blob,
            offset=start,
            strides=(stride, kind.itemsize),
        ).copy()
        if item.get("normalized"):
            result = result.astype(float) / np.iinfo(kind).max
        return result

    return doc, accessor


def unit(vector: np.ndarray) -> np.ndarray:
    length = float(np.linalg.norm(vector))
    if length < 1e-12:
        raise ValueError("A Rocketbox bone has zero length.")
    return vector / length


def turn(axis: np.ndarray, degrees: float, at: np.ndarray) -> np.ndarray:
    x, y, z = unit(axis)
    skew = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    angle = np.radians(degrees)
    matrix = np.eye(4)
    matrix[:3, :3] = np.eye(3) + np.sin(angle) * skew + (1 - np.cos(angle)) * (skew @ skew)
    matrix[:3, 3] = at - matrix[:3, :3] @ at
    return matrix


def transform_point(matrix: np.ndarray, point: np.ndarray) -> np.ndarray:
    return matrix[:3, :3] @ point + matrix[:3, 3]


def avatar_data(name: str):
    folder = SOURCE / name
    doc, accessor = read_glb(folder / "body.glb")
    skin = doc["skins"][0]
    names = [doc["nodes"][node].get("name", "") for node in skin["joints"]]
    inverse = accessor(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    rest = {joint: np.linalg.inv(inverse[index]) for index, joint in enumerate(names)}
    joints = {joint: matrix[:3, 3] / 100 for joint, matrix in rest.items()}
    axes = {
        joint: matrix[:3, :3] / np.maximum(np.linalg.norm(matrix[:3, :3], axis=0), 1e-12)
        for joint, matrix in rest.items()
    }
    primitives = doc["meshes"][0]["primitives"]
    attributes = primitives[0]["attributes"]
    mesh = {
        "p": accessor(attributes["POSITION"]).astype(float) / 100,
        "n": accessor(attributes["NORMAL"]).astype(float),
        "uv": accessor(attributes["TEXCOORD_0"]).astype(float),
        "j": accessor(attributes["JOINTS_0"]).astype(int),
        "w": accessor(attributes["WEIGHTS_0"]).astype(float),
    }
    by_material: dict[str, list[np.ndarray]] = {}
    for primitive in primitives:
        if primitive.get("mode", 4) != 4:
            raise ValueError(f"{name} has a non-triangle primitive.")
        material = doc["materials"][primitive["material"]]["name"]
        by_material.setdefault(material, []).append(accessor(primitive["indices"]).reshape(-1, 3))
    triangles = {
        material: np.concatenate(indices).astype(np.uint32)
        for material, indices in by_material.items()
    }
    if set(triangles) != {"body", "head", "opacity"}:
        raise ValueError(f"Unexpected Rocketbox material groups for {name}: {sorted(triangles)}")
    return folder, doc, names, joints, axes, mesh, triangles


def pose_bones(names, joints, axes, config):
    posed = {}

    def pose_arm(side, shoulder_angle, elbow_angle, hand_pose):
        prefix = f"Bip01_{side}_"
        upper_name, forearm_name, hand_name = (
            prefix + part for part in ("UpperArm", "Forearm", "Hand")
        )
        required = {upper_name, forearm_name, hand_name}
        if not required.issubset(names):
            raise ValueError(f"Missing arm joints in {config['name']}: {sorted(required - set(names))}")

        # Positive shoulder angles raise the arm from the T-pose; negative angles lower it.
        # Rocketbox's right arm extends along -x and its left arm along +x.
        outward = -1 if side == "R" else 1
        shoulder = turn(
            np.array([0.0, 1.0, 0.0]), -outward * shoulder_angle, joints[upper_name]
        )
        elbow = shoulder @ turn(
            np.array([0.0, 1.0, 0.0]), -outward * elbow_angle, joints[forearm_name]
        )
        bends = HAND_POSES[hand_pose]
        wrist = elbow @ turn(axes[hand_name][:, 2], bends["Hand"], joints[hand_name])
        posed.update({upper_name: shoulder, forearm_name: elbow, hand_name: wrist})

        for finger, turns in bends.items():
            if finger == "Hand":
                continue
            matrix = wrist
            for segment, joint_turn in enumerate(turns):
                name = prefix + finger + ("" if segment == 0 else str(segment))
                if name not in names:
                    raise ValueError(f"Missing finger joint {name} in {config['name']}.")
                degrees = joint_turn if len(joint_turn) == 3 else (0.0, 0.0, *joint_turn)
                for axis, angle in zip((0, 1, 2), degrees):
                    if angle:
                        matrix = matrix @ turn(axes[name][:, axis], angle, joints[name])
                posed[name] = matrix

    working_side = config["side"]
    free_side = "L" if working_side == "R" else "R"
    pose_arm(working_side, config["shoulder"], config["elbow"], config["pose"])
    pose_arm(free_side, config["free_shoulder"], config["free_elbow"], "open")
    return np.array([posed.get(name, IDENTITY) for name in names])


def skin(mesh, matrices):
    weights = mesh["w"] / np.maximum(mesh["w"].sum(1, keepdims=True), 1e-12)
    blend = (matrices[mesh["j"]] * weights[:, :, None, None]).sum(1)
    positions = np.einsum("nij,nj->ni", blend[:, :3, :3], mesh["p"]) + blend[:, :3, 3]
    normals = np.einsum("nij,nj->ni", blend[:, :3, :3], mesh["n"])
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    return positions, normals


def fingertip_vertices(mesh, names, joints, matrices, positions, side: str, finger: str, parent: str):
    prefix = f"Bip01_{side}_"
    end_name = prefix + finger
    parent_name = prefix + parent
    end_index = names.index(end_name)
    parent_index = names.index(parent_name)
    start = transform_point(matrices[parent_index], joints[parent_name])
    end = transform_point(matrices[end_index], joints[end_name])
    direction = unit(end - start)
    influenced = mesh["j"] == end_index
    ids = np.flatnonzero(influenced.any(1) & ((mesh["w"] * influenced).sum(1) > 0.2))
    if len(ids) == 0:
        raise ValueError(f"No weighted fingertip vertices for {end_name}.")
    reach = positions[ids] @ direction
    threshold = reach.max() - max(float(np.ptp(reach)) * 0.08, 0.001)
    return ids[reach >= threshold]


def baked_positions(person):
    target = np.array([0.0, person["target_y"], 0.0])
    offset = target - person["contact_point"]
    return (person["positions"].astype(float) + offset).astype(np.float32)


def baked_contact_point(person):
    positions = baked_positions(person).astype(float)
    thumb_vertices, index_vertices = person["contact_vertices"]
    thumb = positions[thumb_vertices].mean(0)
    index = positions[index_vertices].mean(0)
    return (thumb + index) / 2


def build_person(config):
    folder, doc, names, joints, axes, mesh, triangles = avatar_data(config["name"])
    matrices = pose_bones(names, joints, axes, config)
    source_positions, source_normals = skin(mesh, matrices)
    positions = source_positions @ Z_UP_TO_Y_UP.T
    normals = source_normals @ Z_UP_TO_Y_UP.T
    floor = float(positions[:, 1].min())
    positions[:, 1] -= floor

    # Both the thumb and index pad frame the contact point. The hand pose is shared with build_hand.py.
    thumb_vertices = fingertip_vertices(
        mesh, names, joints, matrices, source_positions, config["side"], "Finger02", "Finger01"
    )
    index_vertices = fingertip_vertices(
        mesh, names, joints, matrices, source_positions, config["side"], "Finger12", "Finger11"
    )
    thumb = source_positions[thumb_vertices].mean(0)
    index = source_positions[index_vertices].mean(0)
    contact = ((thumb + index) / 2) @ Z_UP_TO_Y_UP.T
    contact[1] -= floor

    # Face each person toward the ruler and the viewer while preserving the exact hand anchor.
    angle = np.radians(config["yaw"])
    yaw = np.array(
        [
            [np.cos(angle), 0.0, np.sin(angle)],
            [0.0, 1.0, 0.0],
            [-np.sin(angle), 0.0, np.cos(angle)],
        ]
    )
    positions = (positions - contact) @ yaw.T + contact
    normals = normals @ yaw.T

    free_side = "L" if config["side"] == "R" else "R"
    free_hand_name = f"Bip01_{free_side}_Hand"
    hip_names = ("Bip01_L_Thigh", "Bip01_R_Thigh")
    if free_hand_name not in names or not set(hip_names).issubset(names):
        raise ValueError(f"Missing wrist or hip joints in {config['name']}.")
    free_wrist = transform_point(
        matrices[names.index(free_hand_name)], joints[free_hand_name]
    ) @ Z_UP_TO_Y_UP.T
    hip_points = np.array(
        [transform_point(matrices[names.index(name)], joints[name]) for name in hip_names]
    ) @ Z_UP_TO_Y_UP.T
    free_wrist[1] -= floor
    hip_y = float(hip_points[:, 1].mean() - floor)
    uv = mesh["uv"].astype(np.float32)
    return {
        **config,
        "folder": folder,
        "positions": positions.astype(np.float32),
        "normals": normals.astype(np.float32),
        "uv": uv,
        "triangles": triangles,
        "contact_point": contact,
        "contact_vertices": (thumb_vertices, index_vertices),
        "free_wrist_y": float(free_wrist[1]),
        "hip_y": hip_y,
        "vertices": len(positions),
        "triangle_count": sum(len(indices) for indices in triangles.values()),
    }


def assert_person_pose(person):
    target = np.array([0.0, person["target_y"], 0.0])
    offset = target - person["contact_point"]
    world_positions = baked_positions(person).astype(float)
    floor_y = float(world_positions[:, 1].min())
    thumb_vertices, index_vertices = person["contact_vertices"]
    thumb = world_positions[thumb_vertices].mean(0)
    index = world_positions[index_vertices].mean(0)
    world_contact = (thumb + index) / 2
    contact_error = float(np.linalg.norm(world_contact - target))
    wrist_y = person["free_wrist_y"] + offset[1]
    hip_y = person["hip_y"] + offset[1]
    checks = (
        ("feet on floor", abs(floor_y) <= 0.02, f"{floor_y:.4f} m"),
        ("hand at contact", contact_error <= 0.01, f"{contact_error:.4f} m"),
        # A relaxed arm hangs with the wrist about level with the hip joint; a T-pose wrist is ~0.45 m above it.
        ("free wrist hangs", wrist_y < hip_y + 0.15, f"{wrist_y:.3f} m < {hip_y + 0.15:.3f} m"),
    )
    failed = False
    for label, passed, measurement in checks:
        print(f"assert {person['name']} {label}: {'PASS' if passed else 'FAIL'} ({measurement})")
        failed |= not passed
    if failed:
        raise SystemExit(1)


def resized_webp(source: Path, target: Path, quality=84, lossless=False):
    # The library's UVs count rows from the bottom (the game loads these maps with imageOrientation
    # 'flipY'); glTF counts them from the top, so the maps are stored upside down.
    image = Image.open(source).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    if image.width > 1024 or image.height > 1024:
        image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    image.save(target, "WEBP", quality=quality, method=6, lossless=lossless)
    if max(image.size) > 1024:
        raise ValueError(f"Texture exceeds 1024 pixels: {target}")


def glb_document(person, primitives, assets, views, binary):
    doc = {
        "asset": {"version": "2.0", "generator": "scripts/places/build_people.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": person["name"]}],
        "meshes": [{"name": person["name"], "primitives": primitives}],
        "materials": assets["materials"],
        "textures": assets["textures"],
        "extensionsUsed": ["EXT_texture_webp"],
        "extensionsRequired": ["EXT_texture_webp"],
        "images": assets["images"],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": views,
        "accessors": assets["accessors"],
    }
    encoded = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    encoded += b" " * ((-len(encoded)) % 4)
    binary += b"\0" * ((-len(binary)) % 4)
    total = 12 + 8 + len(encoded) + 8 + len(binary)
    return b"glTF" + struct.pack("<II", 2, total) + struct.pack("<I", len(encoded)) + b"JSON" + encoded + struct.pack("<I", len(binary)) + b"BIN\0" + binary


def write_glb(person, images):
    chunks: list[bytes] = []
    views: list[dict] = []
    accessors: list[dict] = []
    offset = 0

    def add(data: np.ndarray, component: int, kind: str, target: int):
        nonlocal offset
        raw = np.ascontiguousarray(data).tobytes()
        padding = (-offset) % 4
        if padding:
            chunks.append(b"\0" * padding)
            offset += padding
        view_index = len(views)
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(raw), "target": target})
        chunks.append(raw)
        offset += len(raw)
        count = data.shape[0]
        accessors.append({"bufferView": view_index, "componentType": component, "count": count, "type": kind})
        return len(accessors) - 1

    pos = baked_positions(person)
    nor = person["normals"]
    uv = person["uv"]
    position_accessor = add(pos, 5126, "VEC3", 34962)
    accessors[position_accessor].update({"min": pos.min(0).tolist(), "max": pos.max(0).tolist()})
    normal_accessor = add(nor, 5126, "VEC3", 34962)
    uv_accessor = add(uv, 5126, "VEC2", 34962)

    material_names = ["body", "head", "opacity"]
    primitives = []
    for material_index, name in enumerate(material_names):
        indices = person["triangles"][name].reshape(-1)
        if len(pos) <= 65535:
            indices = indices.astype(np.uint16)
            component = 5123
        else:
            indices = indices.astype(np.uint32)
            component = 5125
        index_accessor = add(indices, component, "SCALAR", 34963)
        primitives.append(
            {
                "attributes": {
                    "POSITION": position_accessor,
                    "NORMAL": normal_accessor,
                    "TEXCOORD_0": uv_accessor,
                },
                "indices": index_accessor,
                "material": material_index,
            }
        )

    gltf_materials = []
    texture_rows = []
    image_rows = []
    for material in material_names:
        color_path, normal_path = images[material]
        texture_rows.extend((color_path.name, normal_path.name) if material != "opacity" else (color_path.name,))
    for uri in texture_rows:
        image_rows.append({"uri": uri})
    texture_rows_data = [
        {"extensions": {"EXT_texture_webp": {"source": index}}, "sampler": 0}
        for index in range(len(texture_rows))
    ]
    texture_by_name = {uri: index for index, uri in enumerate(texture_rows)}
    for material in material_names:
        color_path, normal_path = images[material]
        gltf = {
            "name": material,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": texture_by_name[color_path.name]},
                "metallicFactor": 0,
                "roughnessFactor": 0.72,
            },
        }
        if material != "opacity":
            gltf["normalTexture"] = {"index": texture_by_name[normal_path.name]}
        else:
            gltf["alphaMode"] = "MASK"
            gltf["alphaCutoff"] = 0.5
            gltf["doubleSided"] = True
        gltf_materials.append(gltf)
    binary = b"".join(chunks)
    return glb_document(
        person,
        primitives,
        {
            "materials": gltf_materials,
            "textures": texture_rows_data,
            "images": image_rows,
            "accessors": accessors,
        },
        views,
        binary,
    )


def preview(path: Path, people):
    width, height = 1400, 1000
    image = Image.new("RGB", (width, height), (232, 231, 226))
    draw = ImageDraw.Draw(image)
    scale = 455.0
    base_x, base_y = width / 2, height - 105
    at = lambda point: (base_x + point[0] * scale, base_y - point[1] * scale)
    draw.line([at((-0.95, 0)), at((0.95, 0))], fill=(75, 74, 70), width=4)
    top = CATCH_HEIGHT + RULER_LENGTH
    draw.rectangle([at((-0.018, top)), at((0.018, CATCH_HEIGHT))], fill=(239, 230, 202), outline=(48, 48, 44), width=2)
    draw.line([at((-0.014, CATCH_HEIGHT)), at((0.014, CATCH_HEIGHT))], fill=(36, 36, 34), width=2)
    draw.line([at((-0.014, top)), at((0.014, top))], fill=(36, 36, 34), width=2)

    for person in people:
        target = np.array([0.0, person["target_y"], 0.0])
        world = baked_positions(person).astype(float)
        color_maps = {
            "body": np.asarray(Image.open(person["folder"] / "body-color.webp").convert("RGB")),
            "head": np.asarray(Image.open(person["folder"] / "head-color.webp").convert("RGB")),
            "opacity": np.asarray(Image.open(person["folder"] / "opacity-color.webp").convert("RGBA")),
        }
        material_names = ("body", "head", "opacity")
        tris = np.concatenate([person["triangles"][name] for name in material_names])
        material_for_face = np.concatenate(
            [np.full(len(person["triangles"][name]), index, dtype=int) for index, name in enumerate(material_names)]
        )
        names = material_names
        q = world[tris]
        face_normals = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        lengths = np.linalg.norm(face_normals, axis=1, keepdims=True)
        face_normals /= np.maximum(lengths, 1e-12)
        visible = np.flatnonzero(face_normals[:, 2] > 0.02)
        visible = visible[np.argsort(q[visible, :, 2].mean(1))]
        for face in visible:
            material = names[int(material_for_face[face])]
            uv_at = person["uv"][tris[face]].mean(0)
            texture = color_maps[material]
            x = int(np.clip(uv_at[0] * (texture.shape[1] - 1), 0, texture.shape[1] - 1))
            y = int(np.clip((1 - uv_at[1]) * (texture.shape[0] - 1), 0, texture.shape[0] - 1))
            pixel = texture[y, x]
            if material == "opacity" and len(pixel) > 3 and pixel[3] < 128:
                continue
            light = 0.45 + 0.55 * max(float(face_normals[face] @ unit(np.array([0.35, 0.6, 1.0]))), 0.0)
            tint = tuple(int(value) for value in np.clip(pixel[:3] * light, 0, 255))
            draw.polygon([at(point) for point in q[face, :2]], fill=tint)
        anchor = at(target[:2])
        draw.ellipse([anchor[0] - 6, anchor[1] - 6, anchor[0] + 6, anchor[1] + 6], fill=(194, 38, 32))
        draw.text((22 if person["contact"] == "catch" else width - 155, 30), person["contact"].title(), fill=(32, 32, 32))
    image.save(path)


def fit_to_floor(config, low=-85.0, high=85.0):
    """Turns the working shoulder until the hand is at the ruler while the feet stand on the floor.

    The hand's height above the feet grows with the shoulder angle, so a bisection finds it.
    """
    for _ in range(18):
        config = {**config, "shoulder": (low + high) / 2}
        person = build_person(config)
        if person["contact_point"][1] < person["target_y"]:
            low = config["shoulder"]
        else:
            high = config["shoulder"]
    print(config["name"], f"shoulder {config['shoulder']:.1f} deg")
    return person


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="Write a PNG of the full-body ruler poses.")
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    people = []

    for config in AVATARS:
        person = fit_to_floor(config)
        assert_person_pose(person)
        name = config["name"]
        maps = {
            "body": (OUTPUT / f"{name}-body-color.webp", OUTPUT / f"{name}-body-normal.webp"),
            "head": (OUTPUT / f"{name}-head-color.webp", OUTPUT / f"{name}-head-normal.webp"),
            "opacity": (OUTPUT / f"{name}-opacity.webp", OUTPUT / f"{name}-opacity.webp"),
        }
        resized_webp(person["folder"] / "body-color.webp", maps["body"][0])
        resized_webp(person["folder"] / "body-normal.webp", maps["body"][1], quality=90)
        resized_webp(person["folder"] / "head-color.webp", maps["head"][0])
        resized_webp(person["folder"] / "head-normal.webp", maps["head"][1], quality=90)
        resized_webp(person["folder"] / "opacity-color.webp", maps["opacity"][0], quality=90)
        glb = write_glb(person, maps)
        model_path = OUTPUT / f"{name}.glb"
        model_path.write_bytes(glb)
        metadata = {
            "source": "Microsoft Rocketbox Avatar Library; scripts/places/build_people.py",
            "contact": person["contact"],
            "contactPoint": np.round(baked_contact_point(person), 6).tolist(),
            "triangles": person["triangle_count"],
            "primitives": 3,
        }
        metadata_path = OUTPUT / f"{name}.json"
        metadata_path.write_text(json.dumps(metadata, separators=(",", ":")) + "\n", encoding="utf-8")
        people.append(person)
        print(
            name,
            f"{person['vertices']:,} vertices",
            f"{person['triangle_count']:,} triangles",
            f"{model_path.stat().st_size:,} B GLB",
            f"{metadata_path.stat().st_size:,} B JSON",
            "contact m =",
            np.round(baked_contact_point(person), 4).tolist(),
        )
        for image in set(path for pair in maps.values() for path in pair):
            print(" ", image.name, f"{image.stat().st_size:,} B", Image.open(image).size)

    if LICENSE.exists():
        (OUTPUT / "LICENSE-Rocketbox.md").write_bytes(LICENSE.read_bytes())
    else:
        raise FileNotFoundError(f"Keep the Rocketbox MIT notice with derived assets: {LICENSE}")
    if args.preview:
        args.preview.parent.mkdir(parents=True, exist_ok=True)
        preview(args.preview, people)
        print("preview", args.preview, f"{args.preview.stat().st_size:,} B")


if __name__ == "__main__":
    main()
