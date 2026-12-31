import { useEffect } from 'react';
import { MoleculePanel } from './MoleculePanel';
import { MoleculeStage } from './MoleculeStage';
import { startTopic } from './store';

export function Molecule3dStage() {
  useEffect(() => {
    startTopic('molecule3d');
  }, []);
  return <MoleculeStage topic="molecule3d" />;
}
// Their clocks start these two (`clock.ts`): from a mount effect it cut their opening run short.
export const VseprStage = () => <MoleculeStage topic="vsepr" />;
export const PolarityStage = () => <MoleculeStage topic="bondPolarity" />;
export const Molecule3dPanel = () => <MoleculePanel topic="molecule3d" />;
export const VseprPanel = () => <MoleculePanel topic="vsepr" />;
export const PolarityPanel = () => <MoleculePanel topic="bondPolarity" />;
