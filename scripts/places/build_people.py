"""Bake two posed Rocketbox adults for the reaction-time ruler scene.

    python -P -X utf8 scripts/places/build_people.py [--preview .agent-logs/people.png]

The source avatars already ship with SimLab 3D under the Microsoft Rocketbox MIT licence. This
script bakes their full skinned bodies into metre-space GLBs and writes the hand contact points the
scene uses to align them to the ruler. No skeleton or runtime skinning is shipped: the working hand's
second state (let go / caught) is one morph target.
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
# Half the ruler's width and thickness (`addRuler` in src/physics/view3d/props.ts).
RULER_HALF = (0.0225, 0.0015)

# Both stand a little behind the ruler and half face the viewer, so the working arm is the near one.
# `yaw`: the way the person faces (degrees from the viewer, + to the viewer's right); `reach`: how far
# the shoulder is behind the ruler that way (m); `tilt`: the fingers' rise (degrees); `rest`: the
# hand while the ruler hangs, the other state is the morph target; `look`: the height looked at.
# `thumb`: how far the holding thumb stands off towards the open hand's, `aside`: how far the hand is
# moved through the ruler's faces (m): with both, thumb and fingers lie on the two faces.
AVATARS = (
    {
        "name": "rocketbox-male-adult-04",
        "side": "R",
        "rest": "held",
        "contact": "pinch",
        "yaw": 72.0,
        "reach": 0.54,
        "tilt": 14.0,
        "look": 1.35,
        "thumb": 0.6,
        "aside": -0.0057,
        "target_y": CATCH_HEIGHT + RULER_LENGTH,
    },
    {
        "name": "rocketbox-female-adult-08",
        "side": "L",
        "rest": "open",
        "contact": "catch",
        "yaw": -68.0,
        "reach": 0.46,
        "tilt": 0.0,
        "look": 1.3,
        "thumb": 0.43,
        "aside": -0.0041,
        "target_y": CATCH_HEIGHT,
    },
)
# The free arm, from the shoulder and from the elbow: outwards, forwards, up.
FREE_UPPER = (0.22, -0.04, -1.0)
FREE_FOREARM = (0.1, 0.22, -1.0)

KINDS = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
IDENTITY = np.eye(4)
# Rocketbox is z-up; the scene uses y-up and looks towards +z.
Z_UP_TO_Y_UP = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]])

# Same held/open finger bends as build_hand.py: they are a RIGHT hand's, a left hand is posed as its
# mirror image. HAND_YAW is that script's YAW: the turn about the vertical that lays the pads on the
# ruler's faces, here half a turn further (the person stands behind the ruler, not before it) less 20
# degrees, so that the wrist bends less.
HAND_YAW = 43.4 + 180.0 - 20.0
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
        # The library counts v from the bottom of the picture, glTF from the top. (Turning the pictures
        # over instead would light their relief from the wrong side.)
        "uv": accessor(attributes["TEXCOORD_0"]).astype(float) * [1, -1] + [0, 1],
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


def rotation(axis, degrees: float) -> np.ndarray:
    return turn(np.asarray(axis, float), degrees, np.zeros(3))[:3, :3]


def frame(along: np.ndarray, side: np.ndarray) -> np.ndarray:
    x = unit(along)
    z = unit(np.cross(x, side))
    return np.array([x, np.cross(z, x), z]).T


def about(matrix: np.ndarray, joint: np.ndarray, to: np.ndarray) -> np.ndarray:
    """The turn `matrix` of a bone whose joint moves from `joint` to `to`."""
    result = np.eye(4)
    result[:3, :3] = matrix
    result[:3, 3] = to - matrix @ joint
    return result


MIRROR = np.diag([-1.0, 1.0, 1.0, 1.0])


def arm_matrices(joints, upper_to, forearm_to, hand=None):
    """The right arm's bones for the two directions; the elbow stays the hinge it is at rest."""
    s, e, w = (joints[f"Bip01_R_{part}"] for part in ("UpperArm", "Forearm", "Hand"))
    upper_to, forearm_to = unit(np.asarray(upper_to, float)), unit(np.asarray(forearm_to, float))
    hinge, hinge_to = np.cross(e - s, w - e), np.cross(upper_to, forearm_to)
    upper = frame(upper_to, hinge_to) @ frame(e - s, hinge).T
    forearm = frame(forearm_to, hinge_to) @ frame(w - e, hinge).T
    elbow = s + upper @ (e - s)
    wrist = elbow + forearm @ (w - e)
    if hand is not None:
        # Half of the wrist's turn about the forearm belongs to the forearm (its two bones cross).
        rest = hand @ forearm.T
        spin = np.degrees(
            2 * np.arctan2(
                np.array([rest[2, 1] - rest[1, 2], rest[0, 2] - rest[2, 0], rest[1, 0] - rest[0, 1]])
                @ forearm_to,
                1 + np.trace(rest),
            )
        )
        forearm = rotation(forearm_to, spin / 2) @ forearm
    return {
        "Bip01_R_UpperArm": about(upper, s, s),
        "Bip01_R_Forearm": about(forearm, e, elbow),
        "Bip01_R_Hand": about(forearm if hand is None else hand, w, wrist),
    }


def pinch_bones(joints, axes, bends):
    """The hand and its fingers in the rest frame, before the arm carries them."""
    prefix = "Bip01_R_"
    wrist = turn(axes[prefix + "Hand"][:, 2], bends["Hand"], joints[prefix + "Hand"])
    posed = {prefix + "Hand": wrist}
    for finger, turns in bends.items():
        if finger == "Hand":
            continue
        matrix = wrist
        for segment, joint_turn in enumerate(turns):
            name = prefix + finger + ("" if segment == 0 else str(segment))
            degrees = joint_turn if len(joint_turn) == 3 else (0.0, 0.0, *joint_turn)
            for axis, angle in zip((0, 1, 2), degrees):
                if angle:
                    matrix = matrix @ turn(axes[name][:, axis], angle, joints[name])
            posed[name] = matrix
    return posed


def hand_poses(config):
    held, opened = HAND_POSES["held"], HAND_POSES["open"]
    thumb = tuple(
        tuple(a + (b - a) * config["thumb"] for a, b in zip(*turns))
        for turns in zip(held["Finger0"], opened["Finger0"])
    )
    return {"held": {**held, "Finger0": thumb}, "open": opened}


def pinch_point(joints, axes, mesh, names, held):
    """Between the pads of thumb and forefinger while they hold, in the rest frame."""
    posed = pinch_bones(joints, axes, held)
    matrices = np.array([posed.get(name, IDENTITY) for name in names])
    positions, _ = skin(mesh, matrices)
    pads = [
        positions[fingertip_vertices(mesh, names, joints, matrices, positions, "R", tip, before)].mean(0)
        for tip, before in (("Finger02", "Finger01"), ("Finger12", "Finger11"))
    ]
    return (pads[0] + pads[1]) / 2


def mirrored(mesh, joints, axes):
    """The person seen in a mirror: its right arm is the left one (the skeleton is symmetric)."""
    swap = {n: n.replace("_L_", "_X_").replace("_R_", "_L_").replace("_X_", "_R_") for n in joints}
    flip = MIRROR[:3, :3]
    # The bones' own axes keep their meaning in a mirror when the bending axis turns round.
    return (
        {**mesh, "p": mesh["p"] @ flip, "n": mesh["n"] @ flip},
        {swap[n]: flip @ point for n, point in joints.items()},
        {swap[n]: flip @ axis @ np.diag([1.0, 1.0, -1.0]) for n, axis in axes.items()},
        swap,
    )


def pose_person(names, joints, axes, mesh, config):
    """One matrix a bone for the ruler hanging and for it let go / caught, and the way to the scene.

    Always posed as a person whose RIGHT hand holds; a left-handed one is posed in the mirror.
    """
    left = config["side"] == "L"
    if left:
        mesh, joints, axes, swap = mirrored(mesh, joints, axes)
        names = [swap[name] for name in names]
    yaw = -config["yaw"] if left else config["yaw"]
    to_scene = rotation((0, 1, 0), yaw) @ Z_UP_TO_Y_UP

    prefix = "Bip01_R_"
    shoulder, elbow, wrist = (joints[prefix + part] for part in ("UpperArm", "Forearm", "Hand"))
    along = unit(joints[prefix + "Finger2"] - wrist)
    across = joints[prefix + "Finger1"] - joints[prefix + "Finger4"]
    thumb = unit(across - along * (across @ along))
    grasp = (
        rotation((0, 0, 1), config["tilt"])
        @ rotation((0, 1, 0), -HAND_YAW)
        @ np.array([-along, thumb, np.cross(thumb, along)])
    )
    # The feet stay on the floor; the shoulder stands `reach` behind the ruler.
    floor = float(mesh["p"][:, 2].min())
    facing = rotation((0, 1, 0), yaw) @ np.array([0.0, 0.0, 1.0])
    offset = -config["reach"] * facing - to_scene @ shoulder
    offset[1] = -floor
    ruler = to_scene.T @ (np.array([0.0, config["target_y"], config["aside"]]) - offset)

    hand_states = hand_poses(config)
    pinch = pinch_point(joints, axes, mesh, names, hand_states["held"])
    hand = to_scene.T @ grasp
    target = ruler - hand @ (pinch - wrist)
    a, b = np.linalg.norm(elbow - shoulder), np.linalg.norm(wrist - elbow)
    way = target - shoulder
    d = float(np.linalg.norm(way))
    if d > 0.98 * (a + b):
        raise ValueError(f"{config['name']} cannot reach the ruler: {d:.3f} m of {a + b:.3f} m.")
    # The elbow hangs: down, and a little outwards.
    pole = np.array([-0.25, 0.0, -1.0])
    pole = unit(pole - unit(way) * (pole @ unit(way)))
    x = (a * a - b * b + d * d) / (2 * d)
    bend = unit(way) * x + pole * np.sqrt(a * a - x * x)
    fingers = {state: pinch_bones(joints, axes, bends) for state, bends in hand_states.items()}
    turned = hand @ fingers["held"][prefix + "Hand"][:3, :3]
    posed = arm_matrices(joints, bend, way - bend, turned)

    # The free arm hangs beside the body: posed as a right arm, then mirrored.
    _, free_joints, _, free_swap = mirrored(mesh, joints, axes)
    out, forward, up = (np.array(v) for v in ((-1.0, 0, 0), (0, -1.0, 0), (0, 0, 1.0)))
    free = arm_matrices(
        free_joints, *(v[0] * out + v[1] * forward + v[2] * up for v in (FREE_UPPER, FREE_FOREARM))
    )
    posed.update({free_swap[name]: MIRROR @ matrix @ MIRROR for name, matrix in free.items()})
    for name in names:
        if name.startswith("Bip01_L_Finger"):
            posed[name] = posed["Bip01_L_Hand"]

    # The neck takes a third of the turn towards the ruler, the head the rest.
    neck, head = joints["Bip01_Neck"], joints["Bip01_Head"]
    eyes = (joints["Bip01_LEye"] + joints["Bip01_REye"]) / 2
    seen = to_scene.T @ (np.array([0.0, config["look"], 0.0]) - offset) - eyes
    side = np.degrees(np.arctan2(seen[0], -seen[1]))
    down = np.degrees(np.arctan2(-seen[2], np.hypot(seen[0], seen[1])))
    print(config["name"], f"elbow {np.degrees(np.arccos(np.clip(unit(-bend) @ unit(way - bend), -1, 1))):.0f} deg,", f"head {side:.0f} deg aside, {down:.0f} deg down")
    down = min(down, 28.0)
    gaze = [rotation((0, 0, 1), side * k) @ rotation((1, 0, 0), down * k) for k in (1 / 3, 1)]
    head_to = neck + gaze[0] @ (head - neck)
    posed["Bip01_Neck"] = about(gaze[0], neck, neck)
    body = ("Spine", "Pelvis", "Clavicle", "UpperArm", "Forearm", "Hand", "Finger", "Thigh", "Calf", "Foot", "Toe", "Neck")
    for name in names:
        if not any(part in name for part in body):
            posed[name] = about(gaze[1], head, head_to)

    results = {}
    for state, bones in fingers.items():
        carried = posed[prefix + "Hand"] @ np.linalg.inv(fingers["held"][prefix + "Hand"])
        whole = {**posed, **{name: carried @ matrix for name, matrix in bones.items()}}
        matrices = np.array([whole.get(name, IDENTITY) for name in names])
        results[state] = MIRROR @ matrices @ MIRROR if left else matrices
    if left:
        flip = MIRROR[:3, :3]
        to_scene, offset = flip @ to_scene @ flip, flip @ offset
    return results, to_scene, offset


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


def ruler_faces(person, joint_names):
    """How near the holding thumb and fingers come to the ruler's middle plane, over its face (m):
    the thumb's highest z and the fingers' lowest, on the triangles cut to the ruler's outline."""
    top = person["target_y"] if person["contact"] == "pinch" else np.inf
    positions = person["baked"]["held"][0].astype(float)
    thumb, fingers = -np.inf, np.inf
    for triangle in np.concatenate(list(person["triangles"].values())):
        part = joint_names[triangle[0]]
        if "Finger" not in part or f"_{person['side']}_" not in part:
            continue
        shape = list(positions[triangle])
        for axis, limit, sign in ((0, RULER_HALF[0], 1), (0, -RULER_HALF[0], -1), (1, top, 1)):
            cut = []
            for p, q in zip(shape, shape[1:] + shape[:1]):
                a, b = sign * (limit - p[axis]), sign * (limit - q[axis])
                if a >= 0:
                    cut.append(p)
                if (a >= 0) != (b >= 0):
                    cut.append(p + (q - p) * a / (a - b))
            shape = cut
        depths = [point[2] for point in shape]
        if depths and "Finger0" in part:
            thumb = max(thumb, *depths)
        elif depths:
            fingers = min(fingers, *depths)
    return float(thumb), float(fingers)


def build_person(config):
    folder, _, names, joints, axes, mesh, triangles = avatar_data(config["name"])
    poses, to_scene, offset = pose_person(names, joints, axes, mesh, config)
    baked, pads = {}, {}
    for state, matrices in poses.items():
        source, normals = skin(mesh, matrices)
        baked[state] = (
            (source @ to_scene.T + offset).astype(np.float32),
            (normals @ to_scene.T).astype(np.float32),
        )
        pads[state] = [
            baked[state][0][
                fingertip_vertices(mesh, names, joints, matrices, source, config["side"], tip, before)
            ].astype(float)
            for tip, before in (("Finger02", "Finger01"), ("Finger12", "Finger11"))
        ]
    share = lambda part: (
        np.array([part in name for name in names])[mesh["j"]] * mesh["w"]
    ).sum(1) / np.maximum(mesh["w"].sum(1), 1e-12)
    free = "L" if config["side"] == "R" else "R"
    person = {
        **config,
        "folder": folder,
        "baked": baked,
        "pads": pads,
        "uv": mesh["uv"].astype(np.float32),
        "triangles": triangles,
        "to_scene": to_scene,
        "free_hand": share(f"_{free}_Hand") + share(f"_{free}_Finger") > 0.9,
        "trunk": share("Spine") + share("Pelvis") + share("Thigh") > 0.9,
        "vertices": len(mesh["p"]),
        "triangle_count": sum(len(indices) for indices in triangles.values()),
    }
    main_joint = np.array(names)[mesh["j"][np.arange(len(mesh["p"])), mesh["w"].argmax(1)]]
    person["faces"] = ruler_faces(person, main_joint)
    return person


def contact_point(person):
    """The point of the ruler they hold: between the pads, and between the faces of the ruler."""
    thumb, index = person["pads"]["held"]
    x, y, _ = (thumb.mean(0) + index.mean(0)) / 2
    return np.array([x, y, sum(person["faces"]) / 2])


def assert_person_pose(person):
    positions = person["baked"][person["rest"]][0].astype(float)
    target = np.array([0.0, person["target_y"], 0.0])
    contact_error = float(np.linalg.norm(contact_point(person) - target))
    # In the person's own axes: x sideways, z up.
    own = positions @ person["to_scene"]
    outward = 1.0 if person["side"] == "R" else -1.0
    hand, trunk = own[person["free_hand"]], own[person["trunk"]]
    beside = trunk[(trunk[:, 2] > hand[:, 2].min()) & (trunk[:, 2] < hand[:, 2].max())]
    clear = float((hand[:, 0] * outward).min() - (beside[:, 0] * outward).max())
    # Thumb and forefinger lie on the ruler's two faces while they hold and stand clear when open.
    held, open_gap = (
        float(abs(person["pads"][state][0][:, 2].mean() - person["pads"][state][1][:, 2].mean()))
        for state in ("held", "open")
    )
    thumb, fingers = person["faces"]
    checks = (
        ("feet on floor", abs(positions[:, 1].min()) <= 0.005, f"{positions[:, 1].min():.4f} m"),
        ("hand at contact", contact_error <= 0.002, f"{contact_error:.4f} m"),
        # The free hand once went through the belly: it must hang outside the hips and thighs.
        ("free hand beside the body", clear > 0, f"{clear:.3f} m"),
        # On the ruler's two faces: not into it, and no gap to be seen.
        ("thumb on its face", -0.001 <= thumb + RULER_HALF[1] <= 0, f"{thumb:.4f} m"),
        ("fingers on theirs", 0 <= fingers - RULER_HALF[1] <= 0.001, f"{fingers:.4f} m"),
        ("open hand is wider", open_gap > held + 0.01, f"{open_gap:.4f} m"),
    )
    for label, passed, measurement in checks:
        print(f"assert {person['name']} {label}: {'PASS' if passed else 'FAIL'} ({measurement})")
    return all(passed for _, passed, _ in checks)


def resized_webp(source: Path, target: Path, quality=84, lossless=False):
    image = Image.open(source)
    if image.width > 1024 or image.height > 1024:
        image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    image.save(target, "WEBP", quality=quality, method=6, lossless=lossless)
    if max(image.size) > 1024:
        raise ValueError(f"Texture exceeds 1024 pixels: {target}")


def glb_document(person, primitives, assets, views, binary):
    doc = {
        "asset": {"version": "2.0", "generator": "scripts/places/build_people.py"},
        "scene": 0,
        "scenes": [{"nodes": [0, 1]}],
        "nodes": [{"mesh": 0, "name": "body"}, {"mesh": 1, "name": "head"}],
        # A mesh's primitives must all have the same morph targets, so the head is a mesh of its own.
        "meshes": [{"name": "body", "primitives": primitives[:1]}, {"name": "head", "primitives": primitives[1:]}],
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

    pos, nor = person["baked"][person["rest"]]
    other = person["baked"]["open" if person["rest"] == "held" else "held"]
    # The library repeats every corner: equal ones are stored once.
    corners, corner = np.unique(
        np.round(np.hstack([pos, nor, person["uv"], other[0], other[1]]), 5), axis=0, return_inverse=True
    )
    corner = corner.reshape(-1)
    pos, nor, uv, *other = (part.astype(np.float32) for part in np.split(corners, [3, 6, 8, 11], axis=1))
    position_accessor = add(pos, 5126, "VEC3", 34962)
    accessors[position_accessor].update({"min": pos.min(0).tolist(), "max": pos.max(0).tolist()})
    normal_accessor = add(nor, 5126, "VEC3", 34962)
    # The hand's other state, as glTF stores it: differences from the first.
    morph = [add(np.where(np.abs(b - a) < 1e-6, 0, b - a).astype(np.float32), 5126, "VEC3", 34962) for a, b in zip((pos, nor), other)]
    delta = other[0] - pos
    accessors[morph[0]].update({"min": delta.min(0).tolist(), "max": delta.max(0).tolist()})
    uv_accessor = add(uv, 5126, "VEC2", 34962)

    material_names = ["body", "head", "opacity"]
    primitives = []
    for material_index, name in enumerate(material_names):
        indices = corner[person["triangles"][name].reshape(-1)]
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
                # Only the body has the hand that changes.
                **({"targets": [{"POSITION": morph[0], "NORMAL": morph[1]}]} if name == "body" else {}),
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
        world = person["baked"][person["rest"]][0].astype(float)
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
            y = int(np.clip(uv_at[1] * (texture.shape[0] - 1), 0, texture.shape[0] - 1))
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="Write a PNG of the full-body ruler poses.")
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    people = []

    for config in AVATARS:
        person = build_person(config)
        if not assert_person_pose(person):
            raise SystemExit(1)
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
            "contactPoint": np.round(contact_point(person), 6).tolist(),
            "triangles": person["triangle_count"],
            "primitives": 3,
        }
        metadata_path = OUTPUT / f"{name}.json"
        metadata_path.write_text(json.dumps(metadata, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
        people.append(person)
        print(
            name,
            f"{person['vertices']:,} vertices",
            f"{person['triangle_count']:,} triangles",
            f"{model_path.stat().st_size:,} B GLB",
            f"{metadata_path.stat().st_size:,} B JSON",
            "contact m =",
            np.round(contact_point(person), 4).tolist(),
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
