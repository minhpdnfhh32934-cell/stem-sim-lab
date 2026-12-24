import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { REACTIONS } from '../data/reactions';
import { MechanismViewer } from '../reaction/MechanismViewer';
import { MoleculeStage } from './MoleculeStage';

// jsdom has no WebGL: three.js throws "Error creating WebGL context", as on such a computer.
const NOTE = /Máy này chưa vẽ được hình 3D/;

describe('chemistry 3D viewers without WebGL', () => {
  it('the molecule lesson keeps its search box and says why there is no picture', () => {
    render(<MoleculeStage topic="molecule3d" />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
  });

  it('the mechanism viewer says it too', () => {
    const mechanism = REACTIONS.find((r) => r.mechanism)?.mechanism;
    if (!mechanism) throw new Error('the library has mechanisms');
    render(<MechanismViewer mechanism={mechanism} t={0} showArrows labels ariaLabel="r" />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });
});
