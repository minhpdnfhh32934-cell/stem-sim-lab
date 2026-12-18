"""Trains the fist swings of SimLab 3D and writes data/hand_swing_model.json.

    python scripts/gestures/hand_swings.py <folder of IPN Hand>      (venv: py.mjs; about 10 minutes)

Half of what it sees are simulated arms (`raw`): a fist held before the shoulders that is swung, or does
something else, seen by a camera as MediaPipe would read it (joints that shake, pictures missed, 8 to 30
readings a second). The other half are real people (ipn_hands.py), who throw to the left, to the right
and upwards, mostly with an open hand, and make other gestures. Nobody pushes a fist there: that swing
is known from simulated arms only. Many put a finger forward to click, which looks like a push, so the
real people only teach what is no push while they throw. What both are worth: docs/HAND_SIGNS.md.
"""
import json
import math
import sys
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

import ipn_hands
from torch_train import check_device, configure_determinism

ROOT = Path(__file__).resolve().parents[2]
MODEL = ROOT / 'data' / 'hand_swing_model.json'
FIXTURES = ROOT / 'tests' / 'fixtures' / 'gestures'
GOLDEN = FIXTURES / 'hand-swings-golden.json'
DEVICE = 'cuda'
KINDS = ('none', 'push', 'left', 'right', 'raise')
OTHERS = ('slow', 'slanting', 'down', 'pull', 'twist', 'circle', 'still')
# The window the net sees: POINTS places, STEP seconds apart, between readings at most GAP apart.
POINTS, STEP, GAP = 9, 0.075, 0.3
SPAN = 3.4
HIDDEN = (48, 32)
STEPS = 2500
PEOPLE = 1500
# How a swing is told (`createSwings` of src/input/hand/swings.ts): so sure, in so many readings running;
# then for `rest` seconds not the same again. Within `apart` seconds of a swing another one is the same
# slanting move, and a fist that stayed at home for so long has come home.
# One reading at 0.85 tells more of the simulated swings (89 %), but the real MediaPipe errs in ways the
# simulator does not: on its readings of a drawn person it told no more, and three things nobody did.
# A push must also have made the palm itself look larger, by exp(`palm`): fingers that open make the hand
# larger too, and were told as a push by 51 of 56 hands that only let go (sign recordings, MediaPipe).
FIRE = {'sure': 0.7, 'readings': 2, 'rest': 0.6, 'palm': 0.1, 'apart': 0.3}
PALM = (0, 5, 9, 13, 17)


def load_fist():
    """A drawn fist as MediaPipe read it, in metres: 9.2 cm from the wrist to the middle knuckle."""
    drawn = json.loads((FIXTURES / 'drawn-hands.json').read_text(encoding='utf-8'))['grab']
    joints = torch.tensor(drawn['image'], device=DEVICE)
    joints = joints * torch.tensor([drawn['aspect'], -1, -drawn['aspect']], device=DEVICE)
    return (joints - joints.mean(0)) * (0.092 / (joints[9] - joints[0]).norm())


def raw(n, rng, fist, again=0.2):
    """`n` arms of different people before different cameras, and what is read of their fists. A share
    `again` of the swings comes just after one the same way."""
    def between(low, high, *shape):
        return torch.rand(n, *shape, device=DEVICE, generator=rng) * (high - low) + low

    def normal(*shape):
        return torch.randn(n, *shape, device=DEVICE, generator=rng)

    def pick(weights):
        return torch.multinomial(torch.tensor(weights, device=DEVICE, dtype=torch.float), n, True,
                                 generator=rng)

    def ease(t, start, length):
        u = ((t - start) / length).clamp(0, 1)
        return u**3 * (10 - 15 * u + 6 * u * u)

    zero, one = torch.zeros(n, device=DEVICE), torch.ones(n, device=DEVICE)
    side = torch.where(between(0, 1) < 0.7, 1.0, -1.0)  # the person's right hand: +x
    # Where the fist is held first: metres from the middle of the shoulders, z towards the camera.
    held = torch.stack([side * between(-0.02, 0.38), between(-0.32, 0.1), between(0.18, 0.42)], -1)
    kind, other = pick([45, 14, 14, 14, 13]), pick([24, 10, 12, 8, 16, 10, 12])
    swing = kind > 0
    main = torch.tensor([[0, 0, 0], [0, 0, 1], [-1, 0, 0], [1, 0, 0], [0, 1, 0]], device=DEVICE,
                        dtype=torch.float)[kind]
    aside = normal(3)
    aside = aside - (aside * main).sum(-1, keepdim=True) * main
    aside = aside / aside.norm(dim=-1, keepdim=True)
    angle = between(0, 0.42)  # up to 24 degrees beside its direction
    way = main * angle.cos()[:, None] + aside * angle.sin()[:, None]
    size = torch.where(kind == 1, between(0.12, 0.32),
                       torch.where(kind == 4, between(0.16, 0.42), between(0.2, 0.55)))
    length = torch.where(kind == 1, between(0.16, 0.42), between(0.18, 0.48))
    anywhere = normal(3)
    anywhere = anywhere / anywhere.norm(dim=-1, keepdim=True)
    other_way, other_size, other_length = torch.zeros(n, 3, device=DEVICE), zero, one

    def put(mask, w, s, d):
        nonlocal other_way, other_size, other_length
        other_way = torch.where(mask[:, None], w, other_way)
        other_size, other_length = torch.where(mask, s, other_size), torch.where(mask, d, other_length)

    slow = between(0.08, 0.5)
    put(other == 0, anywhere, slow, slow / between(0.06, 0.3))  # carried about, 6 to 30 cm a second
    bend = between(-0.35, 0.35)
    quarter = torch.randint(0, 4, (n,), device=DEVICE, generator=rng)
    diagonal = (quarter * 2 + 1) * math.pi / 4 + bend * 0.5
    slanting = torch.stack([diagonal.cos(), diagonal.sin(), bend * 0.5], -1)
    put(other == 1, slanting / slanting.norm(dim=-1, keepdim=True), between(0.15, 0.45),
        between(0.2, 0.5))
    put(other == 2, torch.stack([normal() * 0.25, -one, normal() * 0.2 - 0.2], -1),
        between(0.15, 0.5), between(0.2, 0.7))
    put(other == 3, torch.stack([normal() * 0.2, normal() * 0.2 - 0.1, -one], -1),
        between(0.1, 0.3), between(0.18, 0.6))
    way = torch.where(swing[:, None], way, other_way)
    size, length = torch.where(swing, size, other_size), torch.where(swing, length, other_length)

    start = between(0.75, 1.5)
    wind = torch.where((between(0, 1) < 0.45) & swing, between(0.02, 0.18), zero)  # drawn back first
    wound = between(0.15, 0.35)
    # Or a swing the same way just before this one: the arm begins as it comes home from as far (relative to
    # its last point, as the net sees it, that is the same as being drawn back). Without these, five swings
    # 0.6 s apart were told as one (that coming home was in the window the net sees). The swing out before it
    # is left out: with it (18/12), real people were told no better and some slanting moves were told twice.
    again = (between(0, 1) < again) & swing
    wind = torch.where(again, size * between(0.6, 1.1), wind)
    wound = torch.where(again, between(0.18, 0.45), wound)
    pause = torch.where(again, between(0, 0.15), zero)
    back = torch.where(between(0, 1) < 0.85, between(0.5, 1.1), zero)
    home, homing = start + length + between(0.02, 0.7), between(0.25, 1.0)
    bow = between(-0.25, 0.25)  # the way is a little round
    hz = between(8, 30)
    count = int(SPAN * 30) + 1
    t = torch.arange(count, device=DEVICE)[None] / hz[:, None] + normal(count) * 0.12 / hz[:, None]
    t = t.sort(1).values

    def along(begin, lasting):
        return ease(t, begin[:, None], lasting[:, None])

    done = along(start, length)
    back_from = start - wound - pause
    # Drawn back, the swing goes on from there; come home, it goes as far as the one before.
    drawn_back = (wind / size.clamp_min(0.05))[:, None] * (
        along(back_from, wound) - torch.where(again, 0.0, 1.0)[:, None] * done)
    path = done - drawn_back - back[:, None] * along(home, homing)
    place = held[:, None] + (way * size[:, None])[:, None] * path[..., None]
    place = place + (aside * (size * bow)[:, None])[:, None] * (math.pi * done).sin()[..., None]
    # Nobody holds still: two slow waves.
    pace, phase, sway = between(0.5, 2.2, 2) * 2 * math.pi, between(0, 6.28, 2, 3), between(0, 0.02, 1)
    waves = (torch.sin(pace[:, 0, None, None] * t[..., None] + phase[:, 0, None])
             + 0.5 * torch.sin(pace[:, 1, None, None] * t[..., None] + phase[:, 1, None]))
    place = place + sway[..., None] * waves * 0.6
    circling = (other == 5) & ~swing
    radius = between(0.04, 0.15)
    turns = between(0.5, 1.4) * 2 * math.pi * torch.sign(between(-1, 1))
    round_ = turns[:, None] * t + phase[:, 0, :1]
    circle = torch.stack([round_.sin(), round_.cos(), torch.zeros_like(t)], -1) * radius[:, None, None]
    place = place + circle * circling[:, None, None]

    # How the fist is turned, and how it turns meanwhile.
    turned = torch.stack([normal() * 0.3, normal() * 0.4, normal() * 0.35], -1)
    turning = torch.where(swing[:, None], normal(3) * 0.25,
                          torch.where((other == 4)[:, None], between(-1.3, 1.3, 3), normal(3) * 0.2))
    lasting = torch.where(swing, length, between(0.2, 0.8))
    angles = turned[:, None] + turning[:, None] * (
        along(start, lasting) - back[:, None] * along(home, homing))[..., None]
    (cx, cy, cz), (sx, sy, sz) = angles.cos()[..., None].unbind(2), angles.sin()[..., None].unbind(2)
    mirror = torch.stack([side, one, one], -1)[:, None]
    hand = (fist * between(0.85, 1.15)[:, None, None] + normal(21, 3) * 0.003) * mirror
    x, y, z = hand[:, None].unbind(-1)
    y, z = y * cx - z * sx, y * sx + z * cx
    x, z = x * cy + z * sy, z * cy - x * sy
    x, y = x * cz - y * sz, x * sz + y * cz

    # The camera: before the shoulders, a little higher or lower, tilted towards them.
    far, height = between(0.5, 1.15), between(-0.1, 0.35)
    tilt = ((height + between(0, 0.18)) / far).atan()
    focal = 0.5 / (between(54, 80) * math.pi / 360).tan()
    aspect = torch.where(between(0, 1) < 0.6, 4 / 3, 16 / 9)
    right = place[..., 0:1] + x + between(-0.12, 0.12)[:, None, None]
    up = place[..., 1:2] + y - height[:, None, None]
    depth = far[:, None, None] - place[..., 2:3] - z
    ct, st = tilt.cos()[:, None, None], tilt.sin()[:, None, None]
    up, depth = up * ct + depth * st, (depth * ct - up * st).clamp_min(0.05)
    zoom = (focal * aspect)[:, None, None]
    # In heights of the picture, which is not mirrored: the person's right is its left.
    u = 0.5 * aspect[:, None, None] - zoom * right / depth
    v = 0.5 - zoom * up / depth
    inside = ((u > 0) & (u < aspect[:, None, None]) & (v > 0) & (v < 1)).float().mean(-1)

    # What reading adds: every joint shakes, and the hand as a whole.
    spread = spread_of(u, v)
    shake = between(0.01, 0.05)[:, None] * spread
    u = u + normal(count, 21) * shake[..., None] + (
        normal(count) * spread * between(0.01, 0.05)[:, None])[..., None]
    v = v + normal(count, 21) * shake[..., None] + (
        normal(count) * spread * between(0.01, 0.05)[:, None])[..., None]
    swell = (normal(count) * between(0.005, 0.035)[:, None]).exp()[..., None]
    mu, mv = u.mean(-1, keepdim=True), v.mean(-1, keepdim=True)
    u, v = mu + (u - mu) * swell, mv + (v - mv) * swell
    palm = list(PALM)
    seen = (inside > 0.85) & (between(0, 1, count) > between(0, 0.12)[:, None]) & (t < SPAN) & (t > 0)
    return {
        't': t, 'x': u[..., palm].mean(-1), 'y': v[..., palm].mean(-1), 's': spread_of(u, v),
        'p': spread_of(u[..., palm], v[..., palm]),
        'seen': seen, 'inside': inside, 'kind': kind, 'other': torch.where(swing, -1, other),
        'start': start, 'length': length, 'home': home, 'homing': homing,
        'homeSpeed': back * size / homing, 'comingBack': torch.where(again, back_from, start),
    }


def spread_of(u, v):
    """How large the hand is in the picture: its joints from their middle, root mean square."""
    du, dv = u - u.mean(-1, keepdim=True), v - v.mean(-1, keepdim=True)
    return (du**2 + dv**2).mean(-1).sqrt()


def simulate(n, rng, fist, careful=0.85, again=0.2):
    """Arms of people who see themselves: the fist is in the picture before it moves, and mostly while
    it swings. One in 1 / (1 - careful) does not mind."""
    made = raw(int(n * 3.2), rng, fist, again)
    t, start = made['t'], made['start'][:, None]
    before = (t < start) & (t > 0)
    during = (t >= start) & (t <= start + made['length'][:, None] * 0.8)
    inside = made['inside'] > 0.85
    good = (inside & before).sum(1) >= 0.9 * before.sum(1)
    good &= (made['kind'] == 0) | ((inside & during).sum(1) >= 0.8 * during.sum(1))
    good |= torch.rand(len(t), device=DEVICE, generator=rng) > careful
    kept = good.nonzero()[:n, 0]
    return {name: value[kept] for name, value in made.items()}


def windows(read):
    """For each reading the POINTS places before it, on straight lines between the readings seen, and
    whether all of them are known."""
    t, seen = read['t'], read['seen']
    n, count = t.shape
    last = torch.where(seen, t, -1.0).cummax(1)
    after = torch.where(seen, t, 1e9).flip(1).cummin(1)
    next_t, next_i = after.values.flip(1), (count - 1 - after.indices).flip(1)
    places, known = [], seen.clone()
    here = torch.arange(count, device=t.device).expand(n, count)
    for k in range(POINTS):
        at = t - (POINTS - 1 - k) * STEP
        if k == POINTS - 1:
            a = b = here
            ta = tb = t
        else:
            i = torch.searchsorted(t.contiguous(), at.contiguous(), right=True) - 1
            known &= i >= 0
            i = i.clamp_min(0)
            j = (i + 1).clamp_max(count - 1)
            a, b = last.indices.gather(1, i), next_i.gather(1, j)
            ta, tb = last.values.gather(1, i), next_t.gather(1, j)
        known &= (ta >= 0) & (tb < 1e8) & (tb - ta < GAP)
        part = ((at - ta) / (tb - ta).clamp_min(1e-6)).clamp(0, 1)
        places.append(torch.stack([read[q].gather(1, a) * (1 - part) + read[q].gather(1, b) * part
                                   for q in 'xysp'], -1))
    return torch.stack(places, 2), known


def features(window):
    """Each place from the last one, over the hand's size, and how the hand and its palm have grown."""
    size = window[..., 2:].log()
    mean = size[..., 0].mean(-1, keepdim=True).exp()
    from_last = [(window[..., :-1, i] - window[..., -1:, i]) / mean / 4 for i in (0, 1)]
    grown = size[..., :-1, :] - size[..., -1:, :]
    return torch.cat([*from_last, grown[..., 0], grown[..., 1]], -1)


def labels(read):
    """What each reading should be told as, and the ones nobody is blamed for."""
    t, start, end = read['t'], read['start'][:, None], (read['start'] + read['length'])[:, None]
    done = (t - start) / read['length'][:, None]
    swing = (read['kind'] > 0)[:, None]
    due = torch.where(swing & (done >= 0.6) & (t <= end + 0.12), read['kind'][:, None], 0)
    skip = swing & ((done > 0.05) & (done < 0.6) | (t > end + 0.12) & (t < end + 0.4))
    home, over = read['home'][:, None], (read['home'] + read['homing'])[:, None] + 0.4
    # Nor is anybody blamed for coming home from a swing before this one.
    skip |= (t > read['comingBack'][:, None]) & (t < start)
    return due, skip | swing & (read['homeSpeed'] > 0.2)[:, None] & (t > home) & (t < over)


def network():
    sizes = ((POINTS - 1) * 4, *HIDDEN, len(KINDS))
    layers = []
    for a, b in zip(sizes, sizes[1:]):
        layers += [nn.Linear(a, b), nn.ReLU()]
    return nn.Sequential(*layers[:-1])


def train(fist, people):
    torch.manual_seed(1)
    rng = torch.Generator(DEVICE).manual_seed(1)
    net = network().to(DEVICE)
    optimiser = torch.optim.AdamW(net.parameters(), 4e-3, weight_decay=1e-3)
    rate = torch.optim.lr_scheduler.OneCycleLR(optimiser, 8e-3, total_steps=STEPS)
    weight = torch.tensor([1.0, 2, 2, 2, 2], device=DEVICE)
    for _ in range(STEPS):
        with torch.no_grad():
            read = simulate(PEOPLE, rng, fist)
            x, y, silent = [], [], []
            for real, (read, due, skip) in enumerate(((read, *labels(read)), people.draw(PEOPLE, rng))):
                window, known = windows(read)
                use = known & ~skip
                x.append(features(window[use]).float())
                y.append(due[use])
                silent.append((due[use] == 0) & bool(real))
            x, y, silent = torch.cat(x), torch.cat(y), torch.cat(silent)
            push = torch.arange(len(KINDS), device=DEVICE) == KINDS.index('push')
        loss = F.cross_entropy(net(x).masked_fill(silent[:, None] & push, -30), y, weight=weight)
        optimiser.zero_grad(set_to_none=True)
        loss.backward()
        optimiser.step()
        rate.step()
    return net.eval()


def fire(chance, read, window, known):
    """`createSwings` of src/input/hand/swings.ts over whole readings: the swing told at each, or 0."""
    n, count, _ = chance.shape
    best = chance[..., 1:].max(-1)
    said, sure = best.indices + 1, (best.values >= FIRE['sure']) & known
    nearer = (window[:, :, -1, 3] / window[:, :, 0, 3]).log() >= FIRE['palm']
    sure &= (said != 1) | nearer
    device = chance.device
    opposite = torch.tensor([0, 0, 3, 2, 0], device=device)
    first, told_at, away = (torch.full((n,), -9.0, device=device) for _ in range(3))
    home, went = torch.zeros(n, device=device), torch.zeros(n, device=device)
    told, running, of, side = (torch.zeros(n, dtype=torch.long, device=device) for _ in range(4))
    going = torch.zeros(n, dtype=torch.bool, device=device)
    out = []
    for j in range(count):
        t, hit, kind, x = read['t'][:, j], sure[:, j], said[:, j], read['x'][:, j]
        seen = read['seen'][:, j]
        running = torch.where(hit, torch.where(kind == of, running + 1, 1),
                              torch.where(seen, 0, running))
        of = torch.where(hit, kind, of)
        going &= ~seen | hit & (kind == told)
        # An arm swung to one side comes home by the other: a swing goes on well past where it set out.
        back = torch.where(side == 3, x - home, home - x)
        went = torch.where(seen, went.maximum(-back), went)
        # Still out there while more than a quarter of the way: an arm may come home in two stages.
        away = torch.where(seen & (hit | (back < -torch.maximum(2 * read['s'][:, j], went / 4))), t, away)
        side = torch.where(seen & (t - away >= FIRE['apart']), 0, side)
        same = hit & (kind == told) & (t - told_at < FIRE['rest'])
        told_at = torch.where(same & going, t, told_at)
        new = hit & ~same & (running >= FIRE['readings'])
        slanting = new & (t - first < FIRE['apart'])
        running = torch.where(slanting, -count, running)
        aside = window[:, j, :, 0]
        far = torch.where(kind == 2, x - aside.amin(1), aside.amax(1) - x)
        new &= ~slanting & ~((side > 0) & (kind == opposite[side])
                             & (back < (2 * read['s'][:, j]).maximum(0.45 * far)))
        first, told_at = torch.where(new, t, first), torch.where(new, t, told_at)
        told, going = torch.where(new, kind, told), going | new
        left, right = new & (kind == 2), new & (kind == 3)
        # Twice to one side: home is where the first one set out.
        low = torch.where(side == 2, aside.amin(1).minimum(home), aside.amin(1))
        high = torch.where(side == 3, aside.amax(1).maximum(home), aside.amax(1))
        home = torch.where(left, low, torch.where(right, high, home))
        went = torch.where(left | right, (x - home).abs(), went)
        away = torch.where(left | right, t, away)
        side = torch.where(left | right, kind, side)
        out.append(torch.where(new, kind, 0))
    return torch.stack(out, 1)


def score(told, read):
    t, kind = read['t'], read['kind']
    swing, start = kind > 0, read['start'][:, None]
    due = (t >= start) & (t <= start + read['length'][:, None] + 0.45)
    right = ((told == kind[:, None]) & due).any(1)
    wrong = ((told > 0) & (told != kind[:, None])).any(1)
    minutes = (~swing).sum().item() * (SPAN - (POINTS - 1) * STEP) / 60
    return {
        'told': round(right[swing].float().mean().item(), 3),
        'toldBySwing': {name: round(right[kind == k].float().mean().item(), 3)
                        for k, name in enumerate(KINDS) if k},
        'toldAsAnother': round(wrong[swing].float().mean().item(), 3),
        'falseAMinuteOfOtherMoves': round((told[~swing] > 0).sum().item() / minutes, 2),
    }


def rule(window):
    """What one would write by hand: far enough in 0.6 s, and mostly along one direction."""
    size = window[..., 2].log()
    mean = size.mean(-1).exp()
    right, up = (-(window[..., -1, i] - window[..., 0, i]) / mean for i in (0, 1))
    chance = torch.zeros(*right.shape, len(KINDS), device=window.device)
    sideways, upwards = right.abs() > 1.5 * up.abs(), up > 1.5 * right.abs()
    chance[..., 2], chance[..., 3] = sideways & (right < -5), sideways & (right > 5)
    chance[..., 4] = upwards & (up > 5)
    nearer = size[..., -1] - size[..., 0] > 0.35
    chance[..., 1] = nearer & (chance[..., 2:].sum(-1) == 0)
    return chance


def rounded(values):
    return [rounded(v) if isinstance(v, list) else float(f'{v:.5g}') for v in values]


def main():
    check_device()
    configure_determinism(1)
    fist = load_fist()
    fit, held_back = ipn_hands.load(sys.argv[1])
    net = train(fist, ipn_hands.Crops(fit))
    linear = [layer for layer in net if isinstance(layer, nn.Linear)]
    layers = [{'w': rounded(l.weight.tolist()), 'b': rounded(l.bias.tolist())} for l in linear]
    rng = torch.Generator(DEVICE).manual_seed(999)
    with torch.no_grad():
        # What ships is what is scored: the weights as they are written.
        net.double()
        for layer, kept in zip(linear, layers):
            layer.weight.copy_(torch.tensor(kept['w'], dtype=torch.double))
            layer.bias.copy_(torch.tensor(kept['b'], dtype=torch.double))
        # Scored on single swings, as before; quick ones in a row are tested in swings.test.ts.
        parts = [simulate(6000, rng, fist, 1.0, again=0) for _ in range(6)]
        test = {name: torch.cat([p[name] for p in parts]) for name in parts[0]}
        window, known = windows(test)
        told = fire(net(features(window.double())).softmax(-1), test, window, known)
        by_rule = fire(rule(window), test, window, known)
        often = 1 / (test['t'][:, 1:] - test['t'][:, :-1]).mean(1)
        by_rate = {}
        for low, high in ((8, 13), (13, 18), (18, 30)):
            these = (often >= low) & (often < high)
            by_rate[f'{low}-{high}'] = score(told[these], {k: v[these] for k, v in test.items()})

        def by_net(read):
            window, known = windows(read)
            return fire(net(features(window)).softmax(-1), read, window, known)

        def by_hand(read):
            window, known = windows(read)
            return fire(rule(window), read, window, known)

        real = {name: {str(hz): ipn_hands.score(of, held_back, hz) for hz in (15, 7.5)}
                for name, of in (('model', by_net), ('rule', by_hand))}
        # Arms for swings.test.ts, two of each kind: the readings as they come, and what is told at each.
        two = torch.cat([(test['kind'] == k).nonzero()[:2, 0] for k in range(len(KINDS))])
        few = {name: value[two].cpu() for name, value in test.items()}
        few = {name: value.double().round(decimals=5) if value.is_floating_point() else value
               for name, value in few.items()}
        window, known = windows(few)
        chance = net.cpu()(features(window)).softmax(-1)
        golden = {
            'arms': [[[t, x, y, s, p] if seen else [t] for t, x, y, s, p, seen in zip(*arm)]
                     for arm in zip(*(few[name].tolist() for name in ('t', 'x', 'y', 's', 'p', 'seen')))],
            'chances': [[[round(v, 11) for v in c] if k else None for c, k in zip(*arm)]
                        for arm in zip(chance.tolist(), known.tolist())],
            'told': [[KINDS[k] if k else None for k in arm]
                     for arm in fire(chance, few, window, known).tolist()],
        }
    result = {
        'format': 'simlab-hand-swings',
        'version': 1,
        'kinds': KINDS,
        'window': {'points': POINTS, 'step': STEP, 'gap': GAP},
        'fire': FIRE,
        'source': {
            'simulated': 'Arms made by scripts/gestures/hand_swings.py',
            'real': 'IPN Hand by G. Benitez-Garcia, J. Olivares-Mercado, G. Sanchez-Perez and K. Yanai '
                    '(ICPR 2020), https://github.com/GibranBenitez/IPN-hand, CC BY 4.0 '
                    '(https://creativecommons.org/licenses/by/4.0/); changed: the hands in its videos '
                    'were read by MediaPipe, only the place and the size of one hand are used, and '
                    'these weights trained on them',
        },
        'test': {'simulatedPeople': len(test['t']), 'model': score(told, test),
                 'rule': score(by_rule, test), 'modelByReadingsASecond': by_rate,
                 'realPeople': {'people': len({ipn_hands.person(v) for v in held_back}),
                                'byReadingsASecond': real}},
        'layers': layers,
    }
    MODEL.write_text(json.dumps(result, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    GOLDEN.write_text(json.dumps(golden) + '\n', encoding='utf-8', newline='\n')
    print(json.dumps(result['test'], indent=1))


if __name__ == '__main__':
    main()
