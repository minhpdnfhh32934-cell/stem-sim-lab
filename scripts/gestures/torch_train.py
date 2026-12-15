import argparse
import hashlib
import json
import math
import os
import sys
from contextlib import contextmanager
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


POSE_EPOCHS = 400
GRU_EPOCHS = 300
POSE_CLASSES = 5
MOTION_CLASSES = 6
POSE_WIDTH = 65
MOTION_WIDTH = 17
MOTION_STEPS = 11
STEP_WIDTH = 8
FILE_ORDER = (
    'pose.x.f64',
    'pose.y.i32',
    'motion17.x.f64',
    'motionSeq.x.f64',
    'motion.y.i32',
)
DEVICE_ERROR = 'Cần card NVIDIA có CUDA; không chạy trên CPU hay card tích hợp'
LOCK_ERROR = 'Another gesture command is running. If none is, delete scripts/data/gesture_training/running.lock.'


class Refusal(Exception):
    pass


def parse_seeds(value):
    seeds = [int(part) for part in value.split(',')]
    if len(set(seeds)) != len(seeds) or not all(1 <= seed < 2**32 for seed in seeds):
        raise ValueError
    return seeds


class Parser(argparse.ArgumentParser):
    def error(self, message):
        # argparse's own message repeats what was typed, a participant code included.
        raise Refusal('Use --fold 0..4, all or every, and --seeds with different positive integers.')


def parse_args(argv):
    parser = Parser(prog='torch_train.py')
    parser.add_argument('--fold', choices=('0', '1', '2', '3', '4', 'all', 'every'), default='every')
    parser.add_argument('--seeds', type=parse_seeds, default=[1, 2, 3])
    return parser.parse_args(argv)


def check_device():
    if not torch.cuda.is_available():
        raise Refusal(DEVICE_ERROR)
    name = torch.cuda.get_device_name(0)
    if 'NVIDIA' not in name:
        raise Refusal(DEVICE_ERROR)
    return name


def configure_determinism(seed):
    # Read by cuBLAS when it first runs, so before any training.
    os.environ['CUBLAS_WORKSPACE_CONFIG'] = ':4096:8'
    torch.use_deterministic_algorithms(True)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.allow_tf32 = False
    torch.manual_seed(seed)
    np.random.seed(seed)


def _is_link(path):
    return os.path.islink(path) or os.path.isjunction(path)


def check_folders(root):
    root = Path(os.path.abspath(root))
    if _is_link(root) or _is_link(root / '.git') or not (root / '.git').is_dir():
        raise Refusal('Gesture training requires a main checkout.')
    training = root / 'scripts' / 'data' / 'gesture_training'
    current = root
    for part in ('scripts', 'data', 'gesture_training'):
        current = current / part
        if _is_link(current):
            raise Refusal('Gesture training folders cannot contain links or junctions.')
    if not training.is_dir():
        raise Refusal('Gesture training folder is missing.')

    def walk_error(_error):
        raise Refusal('Gesture training folder cannot be inspected safely.')

    for folder, directories, files in os.walk(training, followlinks=False, onerror=walk_error):
        for name in directories:
            if _is_link(os.path.join(folder, name)):
                raise Refusal('Gesture training folder contains a link or junction.')
        for name in files:
            path = os.path.join(folder, name)
            if _is_link(path):
                raise Refusal('Gesture training folder contains a link or junction.')
            try:
                if os.stat(path, follow_symlinks=False).st_nlink > 1:
                    raise Refusal('Gesture training folder contains a hard-linked file.')
            except OSError as error:
                raise Refusal('Gesture training folder cannot be inspected safely.') from error


@contextmanager
def gesture_lock(folder):
    """The lock of scripts/gestures/lock.mjs: one gesture command at a time."""
    path = folder / 'running.lock'
    try:
        handle = path.open('x')
    except FileExistsError as error:
        raise Refusal(LOCK_ERROR) from error
    try:
        # Open until the end: Windows then refuses to delete the lock of a running command.
        with handle:
            yield
    finally:
        path.unlink(missing_ok=True)


def _integer(value):
    return type(value) is int and value >= 0


def _section(meta, name, keys, dimensions, classes):
    value = meta.get(name)
    if not isinstance(value, dict) or set(value) != set(keys):
        raise Refusal('Fold metadata does not match the expected format.')
    if not _integer(value.get('n')) or value['n'] < 8:
        raise Refusal('Fold metadata has an invalid row size.')
    for key, expected in dimensions.items():
        if not _integer(value.get(key)) or value[key] != expected:
            raise Refusal('Fold metadata has an invalid feature shape.')
    weights = value.get('classWeights')
    if (not isinstance(weights, list) or len(weights) != classes or
            any(type(item) not in (int, float) or not math.isfinite(item) or item <= 0 for item in weights)):
        raise Refusal('Fold metadata has invalid class weights.')
    return value


def read_fold(folder, expected_fold):
    folder = Path(folder)
    try:
        meta = json.loads((folder / 'meta.json').read_text(encoding='utf8'))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise Refusal('Fold metadata could not be read.') from error
    if not isinstance(meta, dict) or set(meta) != {
        'format', 'featureVersion', 'fold', 'featuresHash', 'dataHash', 'planCommit',
        'pose', 'motion17', 'motionSeq',
    }:
        raise Refusal('Fold metadata does not match the expected format.')
    if (meta['format'] != 'simlab-gesture-features' or type(meta['featureVersion']) is not int or meta['featureVersion'] != 1 or
            meta['fold'] != expected_fold or (expected_fold != 'all' and not _integer(meta['fold'])) or not isinstance(meta['featuresHash'], str) or
            len(meta['featuresHash']) != 64 or any(c not in '0123456789abcdef' for c in meta['featuresHash']) or
            not isinstance(meta['dataHash'], str) or not meta['dataHash'] or
            not isinstance(meta['planCommit'], str) or not meta['planCommit']):
        raise Refusal('Fold metadata does not match the expected format.')
    pose = _section(meta, 'pose', ('n', 'd', 'classes', 'classWeights'), {'d': POSE_WIDTH, 'classes': POSE_CLASSES}, POSE_CLASSES)
    motion = _section(meta, 'motion17', ('n', 'd', 'classes', 'classWeights'), {'d': MOTION_WIDTH, 'classes': MOTION_CLASSES}, MOTION_CLASSES)
    sequence = _section(meta, 'motionSeq', ('n', 'steps', 'd', 'classes', 'classWeights'), {'steps': MOTION_STEPS, 'd': STEP_WIDTH, 'classes': MOTION_CLASSES}, MOTION_CLASSES)
    if motion['n'] != sequence['n'] or motion['classWeights'] != sequence['classWeights']:
        raise Refusal('Fold motion feature sizes do not match.')

    try:
        contents = {name: (folder / name).read_bytes() for name in FILE_ORDER}
    except OSError as error:
        raise Refusal('Fold feature files could not be read.') from error
    lengths = {
        'pose.x.f64': pose['n'] * POSE_WIDTH * 8,
        'pose.y.i32': pose['n'] * 4,
        'motion17.x.f64': motion['n'] * MOTION_WIDTH * 8,
        'motionSeq.x.f64': sequence['n'] * MOTION_STEPS * STEP_WIDTH * 8,
        'motion.y.i32': motion['n'] * 4,
    }
    if any(len(contents[name]) != length for name, length in lengths.items()):
        raise Refusal('Fold feature files have invalid sizes.')
    digest = hashlib.sha256()
    for name in FILE_ORDER:
        digest.update(contents[name])
    if digest.hexdigest() != meta['featuresHash']:
        raise Refusal('Fold feature hash does not match.')

    def values(name, dtype, width, count):
        array = np.frombuffer(contents[name], dtype=dtype)
        if dtype.kind == 'f' and not np.isfinite(array).all():
            raise Refusal('Fold features contain a non-finite value.')
        return array.reshape(count, width)

    pose_x = values('pose.x.f64', np.dtype('<f8'), POSE_WIDTH, pose['n'])
    pose_y = values('pose.y.i32', np.dtype('<i4'), 1, pose['n']).reshape(-1)
    motion17_x = values('motion17.x.f64', np.dtype('<f8'), MOTION_WIDTH, motion['n'])
    seq_x = values('motionSeq.x.f64', np.dtype('<f8'), MOTION_STEPS * STEP_WIDTH, sequence['n'])
    motion_y = values('motion.y.i32', np.dtype('<i4'), 1, motion['n']).reshape(-1)
    if ((pose_y < 0).any() or (pose_y >= POSE_CLASSES).any() or
            (motion_y < 0).any() or (motion_y >= MOTION_CLASSES).any()):
        raise Refusal('Fold labels are outside their classes.')
    del motion17_x
    return meta, {
        'pose-mlp': (pose_x, pose_y, pose['classWeights']),
        'motion-gru': (seq_x.reshape(sequence['n'], MOTION_STEPS, STEP_WIDTH), motion_y, sequence['classWeights']),
    }


class MotionGru(nn.Module):
    def __init__(self):
        super().__init__()
        self.gru = nn.GRU(STEP_WIDTH, 16, batch_first=True)
        self.head = nn.Linear(16, MOTION_CLASSES)

    def forward(self, x):
        return self.head(self.gru(x)[0][:, -1])


# The name of each exported array, and of the PyTorch parameter it holds (gates in order r, z, n).
EXPORTED = {
    'pose-mlp': {'W1': '0.weight', 'b1': '0.bias', 'W2': '2.weight', 'b2': '2.bias'},
    'motion-gru': {
        'Wih': 'gru.weight_ih_l0', 'Whh': 'gru.weight_hh_l0',
        'bih': 'gru.bias_ih_l0', 'bhh': 'gru.bias_hh_l0',
        'Wo': 'head.weight', 'bo': 'head.bias',
    },
}


def create_model(candidate, seed):
    generator = torch.Generator(device='cpu').manual_seed(seed)
    if candidate == 'pose-mlp':
        model = nn.Sequential(nn.Linear(POSE_WIDTH, 32), nn.Tanh(), nn.Linear(32, POSE_CLASSES))
    else:
        model = MotionGru()
    for name, parameter in model.named_parameters():
        if parameter.ndim == 1:
            nn.init.zeros_(parameter)
        else:
            # PyTorch stacks the three gates of a GRU in one matrix; each is a layer of its own.
            for gate in parameter.detach().chunk(3 if 'gru' in name else 1):
                nn.init.xavier_uniform_(gate, generator=generator)
    return model


def weighted_loss(logits, labels, class_weights, matrices, l2=1e-3):
    """As net.ts: divided by the number of rows, not by the sum of their weights."""
    weights = torch.as_tensor(class_weights, dtype=logits.dtype, device=logits.device)
    data_loss = (F.cross_entropy(logits, labels, reduction='none') * weights[labels]).mean()
    return data_loss + (l2 / 2) * sum(matrix.square().sum() for matrix in matrices)


def train_candidate(candidate, x, y, class_weights, seed, device, epochs, log=None):
    configure_determinism(seed)
    model = create_model(candidate, seed).to(device)
    inputs = torch.tensor(x, dtype=torch.float32, device=device)
    labels = torch.tensor(y, dtype=torch.long, device=device)
    matrices = [parameter for parameter in model.parameters() if parameter.ndim == 2]
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01, betas=(0.9, 0.999), eps=1e-8)
    for epoch in range(1, epochs + 1):
        optimizer.zero_grad()
        weighted_loss(model(inputs), labels, class_weights, matrices).backward()
        optimizer.step()
        if epoch % 100 == 0 or epoch == epochs:
            with torch.no_grad():
                loss = weighted_loss(model(inputs), labels, class_weights, matrices).item()
            if log:
                log(epoch, loss)
    if not math.isfinite(loss) or not all(p.isfinite().all() for p in model.parameters()):
        raise Refusal('Training produced a non-finite value.')
    return model, loss


def rounded(values):
    return [rounded(v) for v in values] if isinstance(values, list) else float(f'{values:.9g}')


def write_export(folder, meta, candidate, seed, device_name, model, loss, x, epochs):
    state = model.state_dict()
    weights = {key: rounded(state[name].tolist()) for key, name in EXPORTED[candidate].items()}
    # The probabilities of the weights as the file holds them, not as the card does.
    exact = create_model(candidate, seed).double().eval()
    exact.load_state_dict({
        name: torch.tensor(weights[key], dtype=torch.float64)
        for key, name in EXPORTED[candidate].items()
    })
    golden_x = torch.tensor(x[:8], dtype=torch.float64)
    with torch.no_grad():
        probabilities = torch.softmax(exact(golden_x), dim=1)
    if not probabilities.isfinite().all():
        raise Refusal('Training produced non-finite golden probabilities.')
    text = json.dumps({
        'format': 'simlab-gesture-torch', 'version': 1, 'candidate': candidate,
        'fold': meta['fold'], 'seed': seed, 'featuresHash': meta['featuresHash'],
        'featureVersion': 1, 'torch': str(torch.__version__), 'device': device_name,
        'epochs': epochs, 'trainLoss': loss, 'weights': weights,
        'golden': {'x': golden_x.flatten(1).tolist(), 'probs': probabilities.tolist()},
    }, allow_nan=False)
    output = folder / f'{candidate}.seed{seed}.json'
    temporary = output.with_suffix('.tmp')
    try:
        temporary.write_text(text, encoding='utf8')
        os.replace(temporary, output)
    finally:
        temporary.unlink(missing_ok=True)


def run(root, args, device_name):
    training = root / 'scripts' / 'data' / 'gesture_training'
    folds = list(range(5)) + ['all'] if args.fold == 'every' else ([int(args.fold)] if args.fold.isdigit() else ['all'])
    for fold in folds:
        label = f'fold-{fold}'
        meta, datasets = read_fold(training / 'derived' / 'features' / label, fold)
        destination = training / 'derived' / 'torch' / label
        destination.mkdir(parents=True, exist_ok=True)
        for candidate in ('pose-mlp', 'motion-gru'):
            x, y, class_weights = datasets[candidate]
            epochs = POSE_EPOCHS if candidate == 'pose-mlp' else GRU_EPOCHS
            for seed in args.seeds:
                def report(epoch, loss):
                    print(f'{label} {candidate} seed {seed}: epoch {epoch} loss {loss:.9g}')
                model, loss = train_candidate(candidate, x, y, class_weights, seed, 'cuda:0', epochs, report)
                write_export(destination, meta, candidate, seed, device_name, model, loss, x, epochs)


def main(argv=None, root=None):
    root = Path(root if root is not None else Path(__file__).absolute().parents[2])
    try:
        args = parse_args(sys.argv[1:] if argv is None else argv)
        device_name = check_device()
        capability = torch.cuda.get_device_capability(0)
        print(f'{device_name}; compute capability {capability[0]}.{capability[1]}; PyTorch {torch.__version__}')
        check_folders(root)
        with gesture_lock(root / 'scripts' / 'data' / 'gesture_training'):
            run(root, args, device_name)
        return 0
    except Refusal as error:
        print(str(error), file=sys.stderr)
        return 2 if str(error) == DEVICE_ERROR else 1
    except OSError:
        print('Gesture trainer could not access its expected files.', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
