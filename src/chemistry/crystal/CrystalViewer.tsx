import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useTierConfig } from '@/perf/perfStore';
import { fitSphereDistance, viewWindow, type Insets } from '@/ui/three/frame';
import type { SiteKind, UnitCell, Vec3 } from './lattice';
import { siteColor } from './look';

/** Drawn sphere radius (units of a): sized to read the picture, not to scale. */
const DRAWN_RADIUS: Record<SiteKind, number> = { M: 0.16, Na: 0.12, Cl: 0.19 };

const FOV = 35;
/** Seen from the front, a little from the right and above: no corner hides the cell's centre. */
const VIEW = new THREE.Vector3(1, 0.62, 2.2).normalize();
/** The chips over the top of the stage (name, legend, "not to scale"). */
const INSETS: Insets = { top: 56, right: 0, bottom: 0, left: 0 };

/**
 * One unit cell in 3D: a sphere per site, the cell's edges, orbit with the mouse or the arrow keys
 * (OrbitControls). Rendered on demand; everything is freed when the cell changes or on unmount.
 */
export function CrystalViewer({
  cell,
  label,
  onFail,
}: {
  cell: UnitCell;
  label: string;
  onFail: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tier = useTierConfig();
  const theme = useResolvedTheme();
  const failRef = useRef(onFail);
  useEffect(() => {
    failRef.current = onFail;
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const css = getComputedStyle(document.documentElement);
    const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: tier.antialias,
        alpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      failRef.current();
      return;
    }
    // The 3D kit's colour pipeline, as in every other 3D view.
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
    // The molecule viewer's lights: the 3D kit's rig counts on an environment map, and without one
    // the undersides of the atoms were black.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 6, 8);
    camera.add(sun);
    scene.add(camera);

    // The c axis of the hexagonal prism (z) is drawn upwards (three.js y).
    const v = (p: Vec3) => new THREE.Vector3(p[0], p[2], p[1]);
    const box = new THREE.Box3();
    for (const s of cell.sites) box.expandByPoint(v(s.p));
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    // The cell's bounding sphere, with the largest drawn atom on its surface.
    const radius =
      Math.max(...cell.sites.map((s) => v(s.p).distanceTo(centre))) +
      Math.max(...cell.sites.map((s) => DRAWN_RADIUS[s.kind]));

    const seg = Math.max(12, tier.sphereSegments);
    const sphere = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
    // One material per colour: metal atoms by their share of the cell, ions by element.
    const materials = new Map<string, THREE.MeshStandardMaterial>();
    const group = new THREE.Group();
    group.position.copy(centre).negate();
    scene.add(group);
    for (const s of cell.sites) {
      const color = siteColor(s, (name) => token(name, '#888888'));
      let m = materials.get(color);
      if (!m) {
        m = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 });
        materials.set(color, m);
      }
      const mesh = new THREE.Mesh(sphere, m);
      mesh.scale.setScalar(DRAWN_RADIUS[s.kind]);
      mesh.position.copy(v(s.p));
      group.add(mesh);
    }
    // Cell edges 2 px wide (a 1 px WebGL line is hard to see).
    const edgeGeo = new LineSegmentsGeometry().setPositions(
      cell.edges.flatMap(([a, b]) => [...v(a).toArray(), ...v(b).toArray()]),
    );
    const edgeMat = new LineMaterial({ color: token('--text-muted', '#5b6470'), linewidth: 2 });
    group.add(new LineSegments2(edgeGeo, edgeMat));

    // The whole cell fits below the chips; the view window centres it in the space left.
    const fit = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const win = viewWindow(w, h, INSETS);
      camera.aspect = win.fullWidth / win.fullHeight;
      camera.setViewOffset(win.fullWidth, win.fullHeight, win.x, win.y, win.width, win.height);
      camera.updateProjectionMatrix();
      return fitSphereDistance(radius, FOV, w, h, INSETS);
    };
    const dist = fit();
    camera.position.copy(VIEW).multiplyScalar(dist);
    camera.lookAt(0, 0, 0);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.minDistance = Math.min(size * 0.6, dist * 0.5);
    controls.maxDistance = dist * 3;
    controls.listenToKeyEvents(host);
    controls.update();

    let frame = 0;
    const render = () => {
      frame = 0;
      renderer.render(scene, camera);
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    controls.addEventListener('change', request);
    request();
    const ro = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      fit();
      request();
    });
    ro.observe(host);
    const lost = (e: Event) => {
      e.preventDefault();
      failRef.current();
    };
    renderer.domElement.addEventListener('webglcontextlost', lost);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      controls.dispose();
      sphere.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      for (const m of materials.values()) m.dispose();
      renderer.dispose();
      // Hand the WebGL context back now (browsers cap live contexts; a phone has few to spare).
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [cell, tier, theme]);

  // Keyboard users turn the cell with the arrow keys (OrbitControls listens on this element).
  return (
    <div ref={hostRef} className="crystal-viewer" role="img" aria-label={label} tabIndex={0} />
  );
}
