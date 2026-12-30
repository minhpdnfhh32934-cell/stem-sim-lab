import { L } from '../../common';
import { Segmented } from '../../ui';
import { useDogmaStore } from '../state';

/**
 * "3D / 2D" switch of "DNA → mRNA → Protein" (no three.js here: the 2D page imports it). Both show
 * the moment of the time bar.
 */
export function Dogma3DSwitch() {
  const on = useDogmaStore((s) => s.view3d);
  return (
    <div className="view-switch">
      <Segmented<'3d' | '2d'>
        label={L('Kiểu hiển thị', 'Display')}
        value={on ? '3d' : '2d'}
        options={[
          { id: '3d', label: L('3D', '3D') },
          { id: '2d', label: L('2D', '2D') },
        ]}
        onChange={(v) => {
          useDogmaStore.setState({ view3d: v === '3d' });
        }}
      />
    </div>
  );
}
