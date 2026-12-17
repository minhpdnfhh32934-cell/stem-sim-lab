"""Real people throwing to the left, to the right and upwards before a webcam: IPN HandS.

Read by hand_swings.py from the folder given to it, or a folder inside (where the files come from,
their licence and checksum: docs/HAND_SIGNS.md): `IPN_HandS_landmarks_MPHolistic.zip`,
`Annot_List.txt`, `Video_TestList.txt`. Only the joints of the hand that gestures are used; there are no pictures. The
people of the set's own test list have no say in the training.
"""
import csv
import json
import math
import re
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch

DEVICE = 'cuda'
ASPECT = 4 / 3  # 640 x 480
FPS = 30
PALM = [0, 5, 9, 13, 17]
# Throws as numbers of KINDS in hand_swings.py, and their way in the picture, which is not mirrored.
THROWS = {'G03': (4, (0, -1)), 'G05': (2, (1, 0)), 'G06': (3, (-1, 0))}
MIRRORED = (0, 1, 3, 2, 4)
LATE = 0.45


def person(video):
    return video.rsplit('_', 2)[0]


def load(folder):
    """Each video as {x, y, s, p: the hand's place and sizes; seen; gestures: [(label, first, last)]}."""
    listed, held, landmarks = (next(Path(folder).rglob(name)) for name in (
        'Annot_List.txt', 'Video_TestList.txt', 'IPN_HandS_landmarks_MPHolistic.zip'))
    gestures = defaultdict(list)
    with open(listed, encoding='utf-8') as file:
        for row in csv.DictReader(file):
            gestures[row['video']].append((row['label'], int(row['t_start']), int(row['t_end'])))
    held_back = {line.split()[0] for line in held.read_text(encoding='utf-8').splitlines()}
    fit, test = {}, {}
    with zipfile.ZipFile(landmarks) as archive:
        for name in archive.namelist():
            video = Path(name).stem
            if name.endswith('.json') and video in gestures:
                read = reading(json.loads(archive.read(name)))
                (test if video in held_back else fit)[video] = {**read, 'gestures': gestures[video]}
    if not fit or not test or {person(v) for v in fit} & {person(v) for v in test}:
        raise SystemExit('IPN HandS: videos missing, or a person on both sides')
    return fit, test


def reading(pictures):
    number = {int(re.search(r'_(\d+)\.jpg$', name)[1]): found for name, found in pictures.items()}
    joints = np.full((max(number) + 1, 2, 21, 2), np.nan)
    for at, found in number.items():
        for hand in (found.get('hand_landmarks') or [])[:2]:
            joints[at, int(hand['handedness'] != 'Right')] = [
                hand['landmarks'][str(i)][:2] for i in range(21)]
    seen = ~np.isnan(joints[:, :, 0, 0])
    gesturing = seen.sum(0).argmax()
    joints, seen = joints[:, gesturing] * [ASPECT, 1], seen[:, gesturing]
    palm = joints[:, PALM]

    def spread(points):
        return np.sqrt(((points - points.mean(1, keepdims=True))**2).sum(2).mean(1))

    read = {'x': palm[..., 0].mean(1), 'y': palm[..., 1].mean(1), 's': spread(joints), 'p': spread(palm)}
    return {**{q: np.nan_to_num(v, nan=1.0) for q, v in read.items()}, 'seen': seen}


def strokes(video):
    """What each picture should be told as, the ones nobody is blamed for, and where each throw begins.

    The list marks a throw from the hand's setting out to its coming home: the throw itself is the
    stretch that goes fastest its own way. One that goes nowhere is left out."""
    seen = video['seen']
    count = len(seen)
    at = np.arange(count)
    x, y, s = (np.interp(at, at[seen], video[q][seen]) for q in 'xys')
    due, skip, begins = np.zeros(count, np.int64), ~seen, []
    for label, first, last in video['gestures']:
        if label not in THROWS:
            continue
        kind, (right, down) = THROWS[label]
        skip[max(0, first - 3):last + 13] = True
        size = np.exp(np.log(s[first:last + 1]).mean())
        along, beside = (x * right + y * down) / size, (x * down + y * right) / size
        best, stretch = 0, None
        for length in (5, 7, 9, 12, 15):
            for end in range(first + length, min(last + 6, count)):
                far, off = along[end] - along[end - length], abs(beside[end] - beside[end - length])
                if (far - 0.7 * off) / length**0.5 > best:
                    best, stretch = (far - 0.7 * off) / length**0.5, (end - length, end, far, off)
        if stretch and stretch[2] > 1.5 and stretch[2] > 1.5 * stretch[3]:
            begin, end, *_ = stretch
            told = slice(begin + math.ceil(0.6 * (end - begin)), end + 4)
            due[told], skip[told] = kind, ~seen[told]
            begins.append(begin)
    return due, skip, begins


class Crops:
    """Stretches of the videos of `people`, read as another computer and camera might have."""

    def __init__(self, videos):
        marked = [strokes(video) for video in videos.values()]
        self.length = torch.tensor([len(due) for due, _, _ in marked], device=DEVICE)
        longest = int(self.length.max())

        def stack(rows, fill):
            return torch.tensor(np.stack([np.pad(row, (0, longest - len(row)), constant_values=fill)
                                          for row in rows]), device=DEVICE)

        self.read = {q: stack([video[q] for video in videos.values()], 1).float() for q in 'xysp'}
        self.seen = stack([video['seen'] for video in videos.values()], False)
        self.due, self.skip = stack([m[0] for m in marked], 0), stack([m[1] for m in marked], True)
        self.begins = torch.tensor([(i, b) for i, m in enumerate(marked) for b in m[2]], device=DEVICE)

    def draw(self, n, rng, count=100, span=3.4, at_throws=0.6):
        def between(low, high, *shape):
            return torch.rand(n, *shape, device=DEVICE, generator=rng) * (high - low) + low

        def one_of(many):
            return torch.randint(many, (n,), device=DEVICE, generator=rng)

        def shaken(value):
            noise = torch.randn(n, count, device=DEVICE, generator=rng)
            return value * (1 + noise * between(0, 0.03)[:, None])

        video = one_of(len(self.length))
        start = between(0, 1) * (self.length[video] - 140).clamp_min(1)
        throw = self.begins[one_of(len(self.begins))]
        near = between(0, 1) < at_throws
        video = torch.where(near, throw[:, 0], video)
        start = torch.where(near, (throw[:, 1] - between(25, 75)).clamp_min(0), start)
        hz, pace = between(8, 30), between(0.75, 1.3)
        late = torch.randn(n, count, device=DEVICE, generator=rng) * 0.1
        t = ((torch.arange(count, device=DEVICE) + late) / hz[:, None]).sort(1).values
        picture = (start[:, None] + t * pace[:, None] * FPS).round().long()
        inside = (picture >= 0) & (picture < self.length[video][:, None]) & (t < span)
        at = video[:, None], picture.clamp(0, self.seen.shape[1] - 1)
        x, y, s, p = (self.read[q][at] for q in 'xysp')
        due = self.due[at]
        mirrored = between(0, 1)[:, None] < 0.5
        read = {
            't': t, 'x': torch.where(mirrored, -x, x), 'y': y, 's': shaken(s), 'p': shaken(p),
            'seen': self.seen[at] & inside & (between(0, 1, count) > between(0, 0.1)[:, None]),
        }
        other_way = torch.tensor(MIRRORED, device=DEVICE)
        return read, torch.where(mirrored, other_way[due], due), self.skip[at]


def score(told_of, videos, hz):
    """The throws told of whole videos read `hz` times a second, and what was told of the rest."""
    picked = [np.unique(np.round(np.arange(0, len(video['seen']) - 1, FPS / hz)).astype(int))
              for video in videos.values()]
    longest = max(map(len, picked))

    def stack(of, fill):
        return torch.tensor(np.stack([
            np.pad(of(video, at), (0, longest - len(at)), constant_values=fill)
            for video, at in zip(videos.values(), picked)]), device=DEVICE)

    read = {q: stack(lambda video, at, q=q: video[q][at], 1.0) for q in 'xysp'}
    read['seen'] = stack(lambda video, at: video['seen'][at], False)
    # After its end a video goes on unseen.
    read['t'] = stack(lambda video, at: at / FPS, 0.0)
    read['t'] = torch.where(read['t'].cummax(1).values > read['t'],
                            1e4 + torch.arange(longest, device=DEVICE), read['t'])
    all_told = told_of(read).cpu().numpy()

    told, throws = ({label: 0 for label in THROWS} for _ in range(2))
    another, minutes, false = 0, 0.0, 0
    for video, at, kinds in zip(videos.values(), picked, all_told):
        kinds = kinds[:len(at)]
        when, kinds = at[kinds > 0], kinds[kinds > 0]
        free = np.ones(len(kinds), bool)
        for label, first, last in video['gestures']:
            if label not in THROWS:
                minutes += (last - first + 1) / FPS / 60
                continue
            its = (when >= first) & (when <= last + LATE * FPS)
            free &= ~its
            right = kinds[its] == THROWS[label][0]
            throws[label] += 1
            told[label] += bool(right.any())
            another += bool((~right).any())
        false += int(free.sum())
    count = sum(throws.values())
    return {
        'throws': count,
        'told': round(sum(told.values()) / count, 3),
        'toldByThrow': {name: round(told[label] / throws[label], 3)
                        for name, label in (('left', 'G05'), ('right', 'G06'), ('raise', 'G03'))},
        'toldAsAnother': round(another / count, 3),
        'falseAMinuteOfOtherGestures': round(false / minutes, 2),
    }
