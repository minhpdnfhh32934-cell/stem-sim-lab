import { MoleculePanel } from './MoleculePanel';
import { MoleculeStage } from './MoleculeStage';

export const Molecule3dStage = () => <MoleculeStage topic="molecule3d" />;
export const VseprStage = () => <MoleculeStage topic="vsepr" />;
export const PolarityStage = () => <MoleculeStage topic="bondPolarity" />;
export const Molecule3dPanel = () => <MoleculePanel topic="molecule3d" />;
export const VseprPanel = () => <MoleculePanel topic="vsepr" />;
export const PolarityPanel = () => <MoleculePanel topic="bondPolarity" />;
