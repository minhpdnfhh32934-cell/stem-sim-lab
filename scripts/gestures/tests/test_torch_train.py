import _winapi
import contextlib
import hashlib
import io
import json
import math
import os
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import numpy as np
import torch
from torch import nn

import torch_train as trainer


def write_values(path, values, fmt):
    cast = int if fmt.endswith('i') else float
    path.write_bytes(b''.join(struct.pack(fmt, cast(value)) for value in values))


def make_checkout(root, fold=0, rows=12):
    (root / '.git').mkdir(parents=True, exist_ok=True)
    folder = root / 'scripts' / 'data' / 'gesture_training'
    features = folder / 'derived' / 'features' / f'fold-{fold}'
    features.mkdir(parents=True, exist_ok=True)
    pose_x = np.arange(rows * trainer.POSE_WIDTH, dtype=np.float64).reshape(rows, trainer.POSE_WIDTH) / 100
    pose_y = np.arange(rows, dtype=np.int32) % trainer.POSE_CLASSES
    motion17_x = np.arange(rows * trainer.MOTION_WIDTH, dtype=np.float64).reshape(rows, trainer.MOTION_WIDTH) / 100
    seq_x = np.arange(rows * 88, dtype=np.float64).reshape(rows, 88) / 100
    motion_y = np.arange(rows, dtype=np.int32) % trainer.MOTION_CLASSES
    files = {
        'pose.x.f64': (pose_x.ravel(), '<d'),
        'pose.y.i32': (pose_y, '<i'),
        'motion17.x.f64': (motion17_x.ravel(), '<d'),
        'motionSeq.x.f64': (seq_x.ravel(), '<d'),
        'motion.y.i32': (motion_y, '<i'),
    }
    contents = {}
    for name, (values, fmt) in files.items():
        path = features / name
        write_values(path, values, fmt)
        contents[name] = path.read_bytes()
    digest = hashlib.sha256()
    for name in trainer.FILE_ORDER:
        digest.update(contents[name])
    weights_pose = [1.5, 1.25, 1.0, 0.75, 0.5]
    weights_motion = [1.5, 1.5, 1.0, 1.0, 0.5, 0.5]
    meta = {
        'format': 'simlab-gesture-features', 'featureVersion': 1, 'fold': fold,
        'featuresHash': digest.hexdigest(), 'dataHash': 'synthetic-data-hash',
        'planCommit': 'synthetic-plan',
        'pose': {'n': rows, 'd': 65, 'classes': 5, 'classWeights': weights_pose},
        'motion17': {'n': rows, 'd': 17, 'classes': 6, 'classWeights': weights_motion},
        'motionSeq': {'n': rows, 'steps': 11, 'd': 8, 'classes': 6, 'classWeights': weights_motion},
    }
    (features / 'meta.json').write_text(json.dumps(meta), encoding='utf8')
    return folder, features, meta


CLASSES = {'pose-mlp': 5, 'motion-gru': 6}


def separable(candidate, classes):
    generator = np.random.default_rng(441)
    rows, labels = [], []
    for label in range(classes):
        for _ in range(6):
            row = generator.normal(0, 0.03, 65 if candidate == 'pose-mlp' else (11, 8))
            if candidate == 'pose-mlp':
                row[label] += 3
            else:
                row[:, label % 8] += 3
            rows.append(row)
            labels.append(label)
    return np.asarray(rows, dtype=np.float32), np.asarray(labels), [1.0] * classes


class DeviceCheckTests(unittest.TestCase):
    def test_main_exits_two_without_cuda(self):
        with tempfile.TemporaryDirectory() as directory, mock.patch.object(trainer.torch.cuda, 'is_available', return_value=False):
            output = io.StringIO()
            with contextlib.redirect_stderr(output):
                result = trainer.main(['--fold', '0'], directory)
        self.assertEqual(result, 2)
        self.assertIn(trainer.DEVICE_ERROR, output.getvalue())

    def test_main_exits_two_for_a_non_nvidia_device(self):
        with tempfile.TemporaryDirectory() as directory, \
                mock.patch.object(trainer.torch.cuda, 'is_available', return_value=True), \
                mock.patch.object(trainer.torch.cuda, 'get_device_name', return_value='AMD Radeon'):
            output = io.StringIO()
            with contextlib.redirect_stderr(output):
                result = trainer.main(['--fold', '0'], directory)
        self.assertEqual(result, 2)
        self.assertIn(trainer.DEVICE_ERROR, output.getvalue())


class TrainingTests(unittest.TestCase):
    def train(self, candidate, seed, epochs):
        x, y, weights = separable(candidate, CLASSES[candidate])
        return trainer.train_candidate(candidate, x, y, weights, seed, 'cuda:0', epochs)

    def test_the_same_seed_gives_the_same_bits_whatever_ran_before(self):
        for candidate, other in (('pose-mlp', 'motion-gru'), ('motion-gru', 'pose-mlp')):
            with self.subTest(candidate):
                epochs = {'pose-mlp': 400, 'motion-gru': 300}
                first, first_loss = self.train(candidate, 1, epochs[candidate])
                self.train(other, 1, 3)
                second, second_loss = self.train(candidate, 1, epochs[candidate])
                different, _ = self.train(candidate, 2, epochs[candidate])
                self.assertEqual(first_loss, second_loss)
                for name, values in first.state_dict().items():
                    self.assertTrue(torch.equal(values, second.state_dict()[name]), name)
                    self.assertFalse(torch.equal(values, different.state_dict()[name]), name)

    def test_training_learns_to_separate_the_classes(self):
        for candidate, epochs in (('pose-mlp', 400), ('motion-gru', 300)):
            with self.subTest(candidate):
                x, y, _ = separable(candidate, CLASSES[candidate])
                losses = [self.train(candidate, 9, count)[1] for count in (1, 25, epochs)]
                self.assertEqual(losses, sorted(losses, reverse=True))
                model, _ = self.train(candidate, 9, epochs)
                guesses = model(torch.tensor(x, device='cuda:0')).argmax(dim=1).cpu().numpy()
                self.assertTrue((guesses == y).all())

    def test_loss_is_the_weighted_sum_over_the_rows(self):
        logits = torch.tensor([[0.0, math.log(3)], [math.log(2), 0.0]], dtype=torch.float64)
        labels = torch.tensor([0, 1])
        matrix = torch.tensor([[1.0, 2.0]], dtype=torch.float64)
        actual = trainer.weighted_loss(logits, labels, [2.0, 0.5], [matrix], l2=0.2)
        expected = (2 * math.log(4) + 0.5 * math.log(3)) / 2 + 0.1 * 5
        self.assertAlmostEqual(float(actual), expected, places=12)

    def test_the_reported_loss_is_the_one_of_the_final_weights_without_the_biases(self):
        x, y, _ = separable('pose-mlp', 5)
        class_weights = np.array([1.4, 1.2, 1.0, 0.8, 0.6])
        model, loss = trainer.train_candidate('pose-mlp', x, y, class_weights, 1, 'cuda:0', 40)
        w1, b1, w2, b2 = (p.detach().cpu().double().numpy() for p in model.parameters())
        logits = np.tanh(x @ w1.T + b1) @ w2.T + b2
        log_p = logits - np.log(np.exp(logits).sum(axis=1, keepdims=True))
        cross_entropy = -(class_weights[y] * log_p[np.arange(len(y)), y]).sum() / len(y)
        penalty = 0.0005 * ((w1 ** 2).sum() + (w2 ** 2).sum())
        self.assertGreater(0.0005 * (b1 ** 2).sum(), 1e-5)
        self.assertAlmostEqual(loss, cross_entropy + penalty, delta=1e-6)

    def test_written_weights_are_the_trained_ones_to_the_last_bit(self):
        values = torch.randn((40, 50), generator=torch.Generator().manual_seed(3))
        self.assertTrue(torch.equal(torch.tensor(trainer.rounded(values.tolist())), values))

    def test_the_first_step_moves_every_weight_by_the_learning_rate(self):
        """Adam's first step is lr in the direction of the gradient, the L2 part included."""
        for candidate in CLASSES:
            start = trainer.create_model(candidate, 1).state_dict()
            moved, _ = self.train(candidate, 1, 1)
            for name, values in moved.state_dict().items():
                step = (values.cpu() - start[name]).abs()
                self.assertLessEqual(float(step.max()), 0.01 + 1e-6, name)
                self.assertGreater(float(step.median()), 0.0099, name)

    def test_weights_start_inside_their_own_xavier_bound_and_biases_at_zero(self):
        fans = {
            '0.weight': 65 + 32, '2.weight': 32 + 5,
            'gru.weight_ih_l0': 8 + 16, 'gru.weight_hh_l0': 16 + 16, 'head.weight': 16 + 6,
        }
        for candidate in CLASSES:
            for name, values in trainer.create_model(candidate, 1).state_dict().items():
                if name in fans:
                    bound = math.sqrt(6 / fans[name])
                    for gate in values.chunk(3 if 'gru' in name else 1):
                        self.assertLessEqual(float(gate.abs().max()), bound, name)
                        self.assertGreater(float(gate.abs().max()), 0.9 * bound, name)
                else:
                    self.assertEqual(int(values.count_nonzero()), 0, name)


class ValidationTests(unittest.TestCase):
    def test_hand_written_float64_gru_step_matches_torch_module(self):
        torch.manual_seed(18)
        gru = nn.GRU(3, 4, batch_first=True, dtype=torch.float64)
        with torch.no_grad():
            for parameter in gru.parameters():
                parameter.copy_(torch.randn(parameter.shape, dtype=torch.float64) * 0.2)
        x = torch.tensor([[[0.2, -0.4, 0.7]]], dtype=torch.float64)
        h = torch.tensor([[[0.3, -0.1, 0.5, 0.2]]], dtype=torch.float64)
        state = gru.state_dict()
        i = state['weight_ih_l0'] @ x[0, 0] + state['bias_ih_l0']
        q = state['weight_hh_l0'] @ h[0, 0] + state['bias_hh_l0']
        r = torch.sigmoid(i[:4] + q[:4])
        z = torch.sigmoid(i[4:8] + q[4:8])
        n = torch.tanh(i[8:12] + r * q[8:12])
        expected = (1 - z) * n + z * h[0, 0]
        output, final = gru(x, h)
        self.assertTrue(torch.allclose(output[0, 0], expected, atol=1e-12, rtol=0))
        self.assertTrue(torch.allclose(final[0, 0], expected, atol=1e-12, rtol=0))

    def test_fold_refusals_for_hash_size_fold_and_label(self):
        with tempfile.TemporaryDirectory() as directory:
            _folder, features, meta = make_checkout(Path(directory))
            with self.assertRaisesRegex(trainer.Refusal, 'hash'):
                wrong = dict(meta, featuresHash='0' * 64)
                (features / 'meta.json').write_text(json.dumps(wrong), encoding='utf8')
                trainer.read_fold(features, 0)
            (features / 'meta.json').write_text(json.dumps(meta), encoding='utf8')
            with (features / 'pose.x.f64').open('ab') as stream:
                stream.write(b'\0')
            with self.assertRaisesRegex(trainer.Refusal, 'sizes'):
                trainer.read_fold(features, 0)
            (features / 'pose.x.f64').write_bytes((features / 'pose.x.f64').read_bytes()[:-1])
            make_checkout(Path(directory))
            changed = dict(meta, fold=1)
            (features / 'meta.json').write_text(json.dumps(changed), encoding='utf8')
            with self.assertRaisesRegex(trainer.Refusal, 'metadata'):
                trainer.read_fold(features, 0)
            (features / 'meta.json').write_text(json.dumps(meta), encoding='utf8')
            labels = np.fromfile(features / 'motion.y.i32', dtype='<i4')
            labels[-1] = 6
            labels.tofile(features / 'motion.y.i32')
            digest = hashlib.sha256()
            for name in trainer.FILE_ORDER:
                digest.update((features / name).read_bytes())
            meta['featuresHash'] = digest.hexdigest()
            (features / 'meta.json').write_text(json.dumps(meta), encoding='utf8')
            with self.assertRaisesRegex(trainer.Refusal, 'labels'):
                trainer.read_fold(features, 0)

    def test_folder_refusals_for_linked_worktree_junction_and_hard_link(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / '.git').write_text('gitdir: elsewhere', encoding='utf8')
            with self.assertRaisesRegex(trainer.Refusal, 'main checkout'):
                trainer.check_folders(root)

        for linked in ('scripts/data/gesture_training/raw', 'scripts/data'):
            with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryDirectory() as outside:
                root = Path(directory)
                if linked.endswith('raw'):
                    make_checkout(root)
                else:
                    make_checkout(Path(outside) / 'other')
                    (root / '.git').mkdir()
                    (root / 'scripts').mkdir()
                target = outside if linked.endswith('raw') else str(Path(outside) / 'other/scripts/data')
                _winapi.CreateJunction(str(Path(target)), str(root / linked))
                with self.assertRaisesRegex(trainer.Refusal, 'junction'):
                    trainer.check_folders(root)

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            folder, _features, _meta = make_checkout(root)
            os.link(folder / 'derived' / 'features' / 'fold-0' / 'meta.json', folder / 'linked-meta')
            with self.assertRaisesRegex(trainer.Refusal, 'hard-linked'):
                trainer.check_folders(root)

    def run_main(self, arguments, root):
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            result = trainer.main(arguments, root)
        return result, output.getvalue()

    def test_a_refused_argument_is_not_repeated(self):
        for arguments in (['--fold', 'P3'], ['--seeds', 'P3'], ['--seeds', '1,1'], ['--seeds', '0'],
                          ['--seeds', '1,4294967296'], ['P3']):
            with tempfile.TemporaryDirectory() as directory:
                result, text = self.run_main(arguments, directory)
            self.assertEqual(result, 1)
            self.assertRegex(text, r'^Use --fold [^P]+$')

    def test_main_refuses_a_linked_worktree(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            make_checkout(root)
            (root / '.git').rmdir()
            (root / '.git').write_text('gitdir: elsewhere', encoding='utf8')
            result, text = self.run_main([], root)
        self.assertEqual(result, 1)
        self.assertIn('main checkout', text)

    def test_the_lock_is_held_while_training_and_released_after_a_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            folder, _features, _meta = make_checkout(Path(directory))
            lock = folder / 'running.lock'

            def fail(*_arguments):
                with self.assertRaises(PermissionError):
                    lock.unlink()
                raise KeyboardInterrupt

            with mock.patch.object(trainer, 'run', fail), self.assertRaises(KeyboardInterrupt):
                self.run_main([], directory)
            self.assertFalse(lock.exists())

    def test_a_failed_write_keeps_the_old_export_and_no_temporary_file(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            export = folder / 'pose-mlp.seed1.json'
            export.write_text('old', encoding='utf8')
            model = trainer.create_model('pose-mlp', 1)
            meta = {'fold': 0, 'featuresHash': 'x'}
            with mock.patch('torch_train.os.replace', side_effect=OSError), self.assertRaises(OSError):
                trainer.write_export(folder, meta, 'pose-mlp', 1, 'NVIDIA', model, 1.0, np.zeros((8, 65)), 1)
            self.assertEqual([path.name for path in folder.iterdir()], [export.name])
            self.assertEqual(export.read_text(encoding='utf8'), 'old')

    def test_lock_from_another_command_is_left_in_place(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            folder, _features, _meta = make_checkout(root)
            lock = folder / 'running.lock'
            lock.write_text('', encoding='utf8')
            output = io.StringIO()
            with mock.patch.object(trainer, 'check_device', return_value='NVIDIA Synthetic'), \
                    mock.patch.object(trainer.torch.cuda, 'get_device_capability', return_value=(8, 9)), \
                    contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                result = trainer.main(['--fold', '0', '--seeds', '1'], root)
            self.assertEqual(result, 1)
            self.assertEqual(lock.read_text(encoding='utf8'), '')
            self.assertIn(trainer.LOCK_ERROR, output.getvalue())

    def test_main_writes_atomic_exports_and_releases_lock(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            folder, features, _meta = make_checkout(root)
            destination = folder / 'derived' / 'torch' / 'fold-0'
            output = io.StringIO()
            with mock.patch.object(trainer, 'POSE_EPOCHS', 2), mock.patch.object(trainer, 'GRU_EPOCHS', 2), contextlib.redirect_stdout(output):
                result = trainer.main(['--fold', '0', '--seeds', '1'], root)
            self.assertEqual(result, 0)
            self.assertFalse((folder / 'running.lock').exists())
            self.assertEqual(sorted(path.name for path in destination.iterdir()), [
                'motion-gru.seed1.json', 'pose-mlp.seed1.json',
            ])
            for candidate, input_width, classes in (('pose-mlp', 65, 5), ('motion-gru', 88, 6)):
                data = json.loads((destination / f'{candidate}.seed1.json').read_text(encoding='utf8'))
                self.assertEqual(data['format'], 'simlab-gesture-torch')
                self.assertEqual(data['version'], 1)
                self.assertEqual(data['candidate'], candidate)
                self.assertEqual(data['fold'], 0)
                self.assertEqual(data['seed'], 1)
                self.assertEqual(data['featureVersion'], 1)
                self.assertIsInstance(data['torch'], str)
                self.assertRegex(data['device'], r'^NVIDIA ')
                self.assertEqual(data['epochs'], 2)
                self.assertEqual(len(data['featuresHash']), 64)
                self.assertEqual(len(data['golden']['x']), 8)
                self.assertEqual(len(data['golden']['x'][0]), input_width)
                self.assertEqual(len(data['golden']['probs']), 8)
                self.assertEqual(len(data['golden']['probs'][0]), classes)
                self.assertTrue(math.isfinite(data['trainLoss']))
                # As mlpProbs and gruProbs read them: the first rows of the fold, step by step.
                source = {'pose-mlp': 'pose.x.f64', 'motion-gru': 'motionSeq.x.f64'}[candidate]
                rows = np.fromfile(features / source, dtype='<f8').reshape(12, input_width)
                self.assertEqual(data['golden']['x'], rows[:8].tolist())
                _, datasets = trainer.read_fold(features, 0)
                model, loss = trainer.train_candidate(candidate, *datasets[candidate], 1, 'cuda:0', 2)
                self.assertEqual(data['trainLoss'], loss)
                for key, name in trainer.EXPORTED[candidate].items():
                    written = torch.tensor(data['weights'][key], device='cuda:0')
                    self.assertTrue(torch.equal(written, model.state_dict()[name]), key)
                if candidate == 'pose-mlp':
                    self.assertEqual((len(data['weights']['W1']), len(data['weights']['W1'][0])), (32, 65))
                    self.assertEqual((len(data['weights']['W2']), len(data['weights']['W2'][0])), (5, 32))
                else:
                    self.assertEqual((len(data['weights']['Wih']), len(data['weights']['Wih'][0])), (48, 8))
                    self.assertEqual((len(data['weights']['Whh']), len(data['weights']['Whh'][0])), (48, 16))
            self.assertNotIn(directory, output.getvalue())


if __name__ == '__main__':
    unittest.main()
