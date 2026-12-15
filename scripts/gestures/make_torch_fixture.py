"""Writes tests/fixtures/gestures/torch-golden.json: npm run gestures:fixture."""

import json
from pathlib import Path

import torch
from torch import nn


def main():
    torch.manual_seed(6806)

    mlp = nn.Sequential(nn.Linear(65, 4), nn.Tanh(), nn.Linear(4, 5)).double().eval()
    mlp_x = torch.randn((5, 65), dtype=torch.float64)

    gru = nn.GRU(8, 4, batch_first=True, dtype=torch.float64).eval()
    head = nn.Linear(4, 6, dtype=torch.float64).eval()
    gru_x = torch.randn((5, 11, 8), dtype=torch.float64)

    with torch.no_grad():
        mlp_probs = torch.softmax(mlp(mlp_x), dim=1)
        gru_output, _hidden = gru(gru_x)
        gru_probs = torch.softmax(head(gru_output[:, -1, :]), dim=1)

    fixture = {
        'mlp': {
            'weights': {
                'W1': mlp[0].weight.tolist(), 'b1': mlp[0].bias.tolist(),
                'W2': mlp[2].weight.tolist(), 'b2': mlp[2].bias.tolist(),
            },
            'x': mlp_x.tolist(),
            'probs': mlp_probs.tolist(),
        },
        'gru': {
            'weights': {
                'Wih': gru.weight_ih_l0.tolist(), 'Whh': gru.weight_hh_l0.tolist(),
                'bih': gru.bias_ih_l0.tolist(), 'bhh': gru.bias_hh_l0.tolist(),
                'Wo': head.weight.tolist(), 'bo': head.bias.tolist(),
            },
            'x': gru_x.reshape(5, 88).tolist(),
            'probs': gru_probs.tolist(),
        },
    }
    root = Path(__file__).resolve().parents[2]
    output = root / 'tests' / 'fixtures' / 'gestures' / 'torch-golden.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open('w', encoding='utf8', newline='\n') as stream:
        json.dump(fixture, stream, allow_nan=False)
        stream.write('\n')


if __name__ == '__main__':
    main()
