import { useLocalized } from '@/app/i18n/localized';
import { L } from '../common';

/** In place of a 3D picture on a computer that cannot make a WebGL context. */
export function NoWebgl() {
  const Lz = useLocalized();
  return (
    <div className="mol-viewer mol-viewer--none">
      <p className="chem-note" role="note">
        {Lz(
          L(
            'Máy này chưa vẽ được hình 3D; công thức và các bảng vẫn dùng được.',
            'This computer cannot draw the 3D picture; the formulas and tables still work.',
          ),
        )}
      </p>
    </div>
  );
}
