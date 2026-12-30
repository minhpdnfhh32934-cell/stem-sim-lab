import { L } from '../../common';
import { Segmented } from '../../ui';
import { useDivisionStore } from '../state';

/** "3D / 2D" switch of the meiosis view: both show the moment of the time bar. */
export function Meiosis3DSwitch() {
  const on = useDivisionStore((s) => s.meiosisView3d);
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
          useDivisionStore.setState({ meiosisView3d: v === '3d' });
        }}
      />
    </div>
  );
}
