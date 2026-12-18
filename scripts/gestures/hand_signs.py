"""Trains the hand signs of SimLab 3D on HaGRIDv2 and IPN Hand and writes data/hand_sign_model.json.

    python scripts/gestures/hand_signs.py <HaGRIDv2 annotations.zip> <folder of IPN Hand>   (venv: py.mjs)

The zip (annotations with MediaPipe's hand joints, no pictures) is fetched by hand: its address, size,
checksum and licence are in docs/HAND_SIGNS.md. The files it unpacks also hold guesses of age, gender
and race: they are neither used nor kept. IPN Hand gives what the app's own hand reader saw in webcam
videos (ipn_hands.py): joints only. People of either set's test part have no say in the training.
"""
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

import ipn_hands
from torch_train import check_device, configure_determinism

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / 'data' / 'hand_sign_model.json'
GOLDEN = ROOT / 'tests' / 'fixtures' / 'gestures' / 'hand-signs-golden.json'
SPLITS = ('train', 'val', 'test')
POSES = ('pinch', 'grab', 'point', 'open', 'none')
ASKS = ('grab', 'point', 'open', 'nothing')
# HaGRID's signs as the app's poses. Left out: signs made by two hands, where one hand alone shows
# nothing certain. thumb_index2 stays: each of its hands is an index finger and a thumb held up.
SIGNS = {
    'pinch': ('ok',),
    'grab': ('fist',),
    'point': ('one', 'mute', 'thumb_index', 'thumb_index2', 'point'),
    'open': ('palm', 'stop', 'stop_inverted', 'four', 'grabbing'),
    'none': (
        'no_gesture', 'peace', 'peace_inverted', 'two_up', 'two_up_inverted', 'three', 'three2',
        'three3', 'rock', 'like', 'dislike', 'call', 'little_finger', 'middle_finger', 'three_gun',
        'grip',
    ),
}
NAMES = tuple(name for names in SIGNS.values() for name in names)
# IPN Hand's gestures (its classIdx.txt) as the app's poses, read from webcam videos: pointing with one
# finger; opening the hand, its readings with four straight fingers only; no gesture, but for hands the
# rules take for a fist (a fist at rest there would teach that a fist asks for nothing); pointing with two
# fingers, as HaGRID's 'peace'.
IPN = {'B0A': 'point', 'G07': 'open', 'D0X': 'none', 'B0B': 'none'}
LEARNT = NAMES + tuple(IPN)
POSE_OF = np.array([k for k, names in enumerate(SIGNS.values()) for _ in names]
                   + [POSES.index(pose) for pose in IPN.values()])
DOES = np.array([ASKS.index('nothing' if pose in ('pinch', 'none') else pose) for pose in POSES])
# How much a sign counts inside its pose (others 1), and those whose direction is part of the sign.
# IPN Hand's shares were chosen among 1, 2 and 3 for pointing on people of its train list (three times
# two thirds of them learnt from, the other third scored) and HaGRID's val people, never its test people.
SHARE = {'no_gesture': 6, 'one': 3, 'B0A': 2, 'G07': 1, 'D0X': 2, 'B0B': 1}
UPRIGHT = ('no_gesture', 'like', 'dislike', 'call', 'three_gun')
HIDDEN = (48, 32)
EPOCHS = 60
BATCH = 8192
SURE = 0.8
ASPECTS = np.array([9 / 16, 3 / 4, 1, 4 / 3, 16 / 9])
PALM = (0, 5, 9, 13, 17)


def read(path):
    """Joints (0..1 of the picture), sign, person and split of every hand of the signs above."""
    joints, signs, people, splits, ids = [], [], [], [], {}
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if not name.endswith('.json') or 'checkpoint' in name:
                continue
            split = next(i for i, part in enumerate(SPLITS) if f'/{part}/' in f'/{name}')
            for picture in json.loads(archive.read(name)).values():
                for sign, hand in zip(picture['labels'], picture['hand_landmarks'] or []):
                    if len(hand) == 21 and sign in NAMES:
                        joints.append(np.asarray(hand, np.float32)[:, :2])
                        signs.append(NAMES.index(sign))
                        people.append(ids.setdefault(picture['user_id'], len(ids)))
                        splits.append(split)
    return np.stack(joints), np.array(signs), np.array(people), np.array(splits)


def guess_aspects(palm, people, shape):
    """Each person's picture width / height, which the data leaves out: where their palms, whatever the
    sign, come nearest to `shape`. Also how far each palm then is from it."""
    unit = shape / np.sqrt((abs(shape) ** 2).sum())
    misfit = np.empty((len(palm), len(ASPECTS)))
    for k, aspect in enumerate(ASPECTS):
        z = palm[..., 0] * aspect + 1j * palm[..., 1]
        fit = np.maximum(abs((z * unit.conj()).sum(1)), abs((z * unit).sum(1)))
        misfit[:, k] = 1 - fit**2 / (abs(z) ** 2).sum(1)
    best = np.stack([np.bincount(people, np.log(m + 3e-3)) for m in misfit.T], 1).argmin(1)
    return ASPECTS[best], misfit[np.arange(len(palm)), best[people]]


def ipn(folder):
    """IPN Hand samples with the whole hand in frame (the trainer uses only these; the game also reads hands cut
    off only at the bottom) at the gestures above: joints (0..1 of the picture,
    x widened to the picture's shape), sign (in LEARNT, -1: not learnt from), gesture, person and whether
    the person is held back."""
    joints, labels, people, held = [], [], [], []
    for video, read, gestures, back in ipn_hands.videos(folder):
        hands = ipn_hands.gesturing(read)
        picture = np.arange(len(hands)) * read['every'] + 1  # as the list counts them
        label = np.full(len(hands), '', object)
        for name, first, last in gestures:
            label[(picture >= first) & (picture <= last)] = name
        keep = ((hands > 0) & (hands < 1)).all((1, 2)) & np.isin(label, list(IPN))
        joints.append(hands[keep])
        labels.append(label[keep])
        people.append(np.full(keep.sum(), ipn_hands.person(video)))
        held.append(np.full(keep.sum(), back))
    joints = (np.concatenate(joints) * [ipn_hands.ASPECT, 1]).astype(np.float32)
    labels, people, held = (np.concatenate(v) for v in (labels, people, held))
    said = rules(joints)
    taught = np.where(labels == 'G07', said == POSES.index('open'),
                      np.where(labels == 'D0X', said != POSES.index('grab'), True))
    signs = np.where(taught, [LEARNT.index(label) for label in labels], -1)
    return joints, signs, labels, people, held


def palms(joints):
    palm = joints[:, PALM].astype(np.float64)
    return palm - palm.mean(1, keepdims=True)


def palm_shape(joints, signs, people):
    """The shape of a palm held flat to the camera, from the people to learn from."""
    flat = np.isin(signs, [NAMES.index(s) for s in (
        'palm', 'stop', 'stop_inverted', 'four', 'one', 'peace', 'peace_inverted', 'two_up',
        'two_up_inverted', 'three', 'three3', 'rock')])
    palm, people = palms(joints[flat]), people[flat]
    shape = np.array([0, -0.32 - 0.93j, -1j, 0.2 - 0.93j, 0.4 - 0.8j])
    for _ in range(12):
        shape = shape - shape.mean()
        unit = shape / np.sqrt((abs(shape) ** 2).sum())
        aspect, own = guess_aspects(palm, people, shape)
        z = palm[..., 0] * aspect[people][:, None] + 1j * palm[..., 1]
        z /= np.sqrt((abs(z) ** 2).sum(1))[:, None]
        as_is, mirrored = (z * unit.conj()).sum(1), (z.conj() * unit.conj()).sum(1)
        turn = np.where(abs(as_is) >= abs(mirrored), as_is, mirrored)
        z = np.where((abs(as_is) >= abs(mirrored))[:, None], z, z.conj())
        z = (z * np.exp(-1j * np.angle(turn))[:, None])[own < np.median(own)]
        shape = np.median(z.real, 0) + 1j * np.median(z.imag, 0)
    return shape - shape.mean()


def features(hands):
    """`signFeatures` of src/input/hand/signs.ts: the joints from the wrist, over their own size."""
    joints = hands[:, 1:] - hands[:, :1]
    size = joints.square().sum(-1).mean(1).sqrt().clamp_min(1e-9)
    return (joints / size[:, None, None]).flatten(1)


def augment(hands, tilt, rng):
    """Either hand, turned about the line of sight (up to 57°) and the upright, misread a little."""
    def between(low, high):
        return torch.rand(len(hands), 1, device=hands.device, generator=rng) * (high - low) + low

    hands = hands - hands[:, :1]
    size = hands.square().sum(-1).mean(1).sqrt()
    side = (between(0, 1) < 0.5).float() * 2 - 1
    x, y = hands[..., 0] * side * between(-0.25, 0.25).exp(), hands[..., 1]
    angle = between(-1, 1) * tilt[:, None]
    hands = torch.stack([x * angle.cos() - y * angle.sin(), x * angle.sin() + y * angle.cos()], -1)
    noise = torch.randn(hands.shape, device=hands.device, generator=rng)
    return hands + noise * (size[:, None] * between(0, 0.06))[..., None]


def network():
    sizes = (40, *HIDDEN, len(POSES))
    layers = []
    for a, b in zip(sizes, sizes[1:]):
        layers += [nn.Linear(a, b), nn.ReLU()]
    return nn.Sequential(*layers[:-1])


def train(hands, signs, pose_of):
    device = hands.device
    rng = torch.Generator(device).manual_seed(1)
    share = torch.tensor([SHARE.get(name, 1) for name in LEARNT], device=device, dtype=torch.float)
    share /= torch.zeros(len(POSES), device=device).index_add_(0, pose_of, share)[pose_of]
    weight = share / torch.bincount(signs, minlength=len(LEARNT)) * len(signs) / len(POSES)
    tilt = torch.tensor([0.5 if name in UPRIGHT else 1.0 for name in LEARNT], device=device)
    net = network().to(device)
    batches = len(signs) // BATCH
    optimiser = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-4)
    rate = torch.optim.lr_scheduler.OneCycleLR(optimiser, 6e-3, total_steps=EPOCHS * batches)
    for _ in range(EPOCHS):
        order = torch.randperm(len(signs), device=device, generator=rng)
        for batch in order.split(BATCH)[:batches]:
            sign = signs[batch]
            said = net(features(augment(hands[batch], tilt[sign], rng)))
            loss = F.cross_entropy(said, pose_of[sign], reduction='none', label_smoothing=0.02)
            optimiser.zero_grad(set_to_none=True)
            (loss * weight[sign]).mean().backward()
            optimiser.step()
            rate.step()
    return net.eval()


def rules(hands):
    """`classifyHand` as the game called it before (no pinch), on the two dimensions there are."""
    def apart(i, j):
        return np.hypot(*(hands[:, i] - hands[:, j]).T)

    index, middle, ring, little = (apart(0, tip) > apart(0, pip)
                                   for tip, pip in ((8, 6), (12, 10), (16, 14), (20, 18)))
    said = np.full(len(hands), POSES.index('none'))
    said[index & middle & ring & little] = POSES.index('open')
    said[~index & ~middle & ~ring & ~little] = POSES.index('grab')
    said[index & ~middle & ~ring & ~little] = POSES.index('point')
    return said


def score(signs, said):
    """By what the game does: a pinch asks for nothing. `said` -1: not sure, which counts as wrong."""
    said = np.where(said < 0, -1, DOES[said])
    due = DOES[POSE_OF]
    table = np.zeros((len(ASKS), len(ASKS) + 1))
    np.add.at(table, (due[signs], said), 1)
    right, unsure = table.diagonal(), table[:, -1].sum() / table.sum()
    recall, precision = right / table.sum(1), right / np.maximum(table[:, :-1].sum(0), 1)
    f1 = 2 * recall * precision / np.maximum(recall + precision, 1e-9)
    return {
        'accuracy': round(right.sum() / table.sum(), 4),
        'unsure': round(unsure, 4),
        'macroF1': round(f1.mean(), 4),
        'recall': dict(zip(ASKS, recall.round(4))),
        'precision': dict(zip(ASKS, precision.round(4))),
        'rightBySign': {name: round(float((said[signs == k] == due[k]).mean()), 4)
                        for k, name in enumerate(NAMES)},
    }


def asked(labels, said):
    """What the game is asked at the readings of each IPN Hand gesture; `said` -1: not sure."""
    said = np.where(said < 0, len(ASKS), DOES[said])
    return {label: dict(zip((*ASKS, 'unsure'), (np.bincount(said[labels == label], minlength=len(ASKS) + 1)
                                                 / (labels == label).sum()).round(4)))
            for label in IPN}


def rounded(values):
    return [rounded(v) if isinstance(v, list) else float(f'{v:.5g}') for v in values]


def main(path, folder):
    check_device()
    configure_determinism(1)
    joints, signs, people, splits = read(path)
    shared = np.intersect1d(people[splits == 0], people[splits == 2])
    learn = (splits == 0) & ~np.isin(people, shared)
    shape = palm_shape(joints[learn], signs[learn], people[learn])
    joints[..., 0] *= guess_aspects(palms(joints), people, shape)[0][people][:, None]
    test = splits == 2
    real, real_signs, labels, real_people, held = ipn(folder)
    taught = ~held & (real_signs >= 0)
    net = train(torch.tensor(np.concatenate([joints[learn], real[taught]]), device='cuda'),
                torch.tensor(np.concatenate([signs[learn], real_signs[taught]]), device='cuda'),
                torch.tensor(POSE_OF, device='cuda')).cpu()
    layers = [{'w': rounded(layer.weight.tolist()), 'b': rounded(layer.bias.tolist())}
              for layer in net if isinstance(layer, nn.Linear)]
    with torch.no_grad():
        # What ships is what is scored: the weights as they are written.
        net.double()
        for layer, kept in zip((m for m in net if isinstance(m, nn.Linear)), layers):
            layer.weight.copy_(torch.tensor(kept['w'], dtype=torch.double))
            layer.bias.copy_(torch.tensor(kept['b'], dtype=torch.double))

        def said(hands):
            chance = net(features(torch.tensor(hands).double())).softmax(1).numpy()
            return np.where(chance.max(1) < SURE, -1, chance.argmax(1))

        made = torch.rand(8, 21, 2, generator=torch.Generator().manual_seed(1)).double()
        wide = made * torch.tensor([4 / 3, 1], dtype=torch.double)
        golden = {'aspect': 4 / 3, 'hands': made.tolist(),
                  'chances': net(features(wide)).softmax(1).tolist()}
        said_test, said_real = said(joints[test]), said(real[held])
    result = {
        'format': 'simlab-hand-signs',
        'version': 1,
        'poses': POSES,
        'sure': SURE,
        'source': {
            'HaGRIDv2': 'HaGRIDv2 hand landmarks, https://github.com/hukenovs/hagrid (Kapitanov et al.)',
            'IPN Hand': 'IPN Hand by G. Benitez-Garcia, J. Olivares-Mercado, G. Sanchez-Perez and K. Yanai '
                        '(ICPR 2020), https://github.com/GibranBenitez/IPN-hand',
        },
        'licence': {
            'HaGRIDv2': 'Adapted from HaGRID: same licence, '
                        'https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf',
            'IPN Hand': 'CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); changed: the hands in its '
                        'videos were read by MediaPipe, only the joints of one hand are used, and these '
                        'weights trained on them',
        },
        'trainedOn': {
            'people': len(np.unique(people[learn])),
            'hands': int(learn.sum()),
            'ipnHand': {'people': len(np.unique(real_people[taught])), 'readings': {
                label: int((taught & (labels == label)).sum()) for label in IPN}},
        },
        'test': {
            'people': len(np.unique(people[test])),
            'hands': int(test.sum()),
            'model': score(signs[test], said_test),
            'rulesIn2d': score(signs[test], rules(joints[test])),
            'ipnHand': {
                'people': len(np.unique(real_people[held])),
                'readings': {label: int((held & (labels == label)).sum()) for label in IPN},
                'model': asked(labels[held], said_real),
                'rulesIn2d': asked(labels[held], rules(real[held])),
            },
        },
        'layers': layers,
    }
    MODEL.write_text(json.dumps(result, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    GOLDEN.write_text(json.dumps(golden) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps({k: result[k] for k in ('trainedOn', 'test')}, indent=1))


if __name__ == '__main__':
    main(*sys.argv[1:3])
