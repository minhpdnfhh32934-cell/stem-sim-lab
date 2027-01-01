import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { useResolvedTheme } from '@/app/theme/useApplyTheme';
import { useTierConfig } from '@/perf/perfStore';
import { fitSphereDistance, viewWindow, type Insets } from '@/ui/three/frame';
import { cellFaces, sitesByTerm, type SiteKind, type UnitCell, type Vec3 } from './lattice';
import { siteColor } from './look';

/** Drawn sphere radius (units of a): sized to read the picture, not to scale. */
const DRAWN_RADIUS: Record<SiteKind, number> = { M: 0.16, Na: 0.12, Cl: 0.19 };

const FOV = 35;
/** Seen from the front, a little from the right and above: no corner hides the cell's centre. */
const VIEW = new THREE.Vector3(1, 0.62, 2.2).normalize();
/** The chips over the top of the stage (name, legend, "not to scale") and the count below. */
const INSETS: Insets = { top: 56, right: 0, bottom: 48, left: 0 };

/**
 * One unit cell in 3D: a sphere per site, the cell's edges, orbit with the mouse or the arrow keys
 * (OrbitControls). Rendered on demand; everything is freed when the cell changes or on unmount.
 * The first `shown` sites are there (the next one is growing); `cut` 0…1 shaves off what lies
 * outside the cell.
 */
export function CrystalViewer({
  cell,
  shown,
  cut,
  label,
  onFail,
}: {
  cell: UnitCell;
  shown: number;
  cut: number;
  label: string;
  onFail: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tier = useTierConfig();
  const theme = useResolvedTheme();
  const failRef = useRef(onFail);
  const poseRef = useRef<(shown: number, cut: number) => void>(() => undefined);
  const placeRef = useRef({ shown, cut });
  useEffect(() => {
    failRef.current = onFail;
    placeRef.current = { shown, cut };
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
    renderer.localClippingEnabled = true;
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
    // Its twin paints the far inside of a cut ball in the flat colour: the cut looks solid.
    const materials = new Map<string, [THREE.MeshStandardMaterial, THREE.MeshBasicMaterial]>();
    const faces = cellFaces(cell.id);
    const clippingPlanes = faces.map(({ n }) => new THREE.Plane(v(n).negate()));
    const thickest = Math.max(...cell.sites.map((s) => DRAWN_RADIUS[s.kind]));
    const group = new THREE.Group();
    group.position.copy(centre).negate();
    scene.add(group);
    const balls = sitesByTerm(cell).map((s) => {
      const color = siteColor(s, (name) => token(name, '#888888'));
      let m = materials.get(color);
      if (!m) {
        m = [
          new THREE.MeshStandardMaterial({
            color,
            roughness: 0.45,
            metalness: 0.1,
            clippingPlanes,
          }),
          new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, clippingPlanes }),
        ];
        materials.set(color, m);
      }
      const ball = new THREE.Group().add(...m.map((x) => new THREE.Mesh(sphere, x)));
      ball.position.copy(v(s.p));
      group.add(ball);
      return { ball, r: DRAWN_RADIUS[s.kind] };
    });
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
    poseRef.current = (n, k) => {
      balls.forEach(({ ball, r }, i) => {
        const size = Math.min(1, Math.max(0, n - i));
        ball.visible = size > 0;
        ball.scale.setScalar(Math.max(1e-3, r * size));
      });
      clippingPlanes.forEach((plane, i) => {
        plane.constant = (faces[i]?.d ?? 0) + (1 - k) * thickest;
      });
      request();
    };
    poseRef.current(placeRef.current.shown, placeRef.current.cut);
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
      poseRef.current = () => undefined;
      for (const m of materials.values()) for (const x of m) x.dispose();
      renderer.dispose();
      // Hand the WebGL context back now (browsers cap live contexts; a phone has few to spare).
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [cell, tier, theme]);

  useEffect(() => {
    poseRef.current(shown, cut);
  }, [shown, cut]);

  // Keyboard users turn the cell with the arrow keys (OrbitControls listens on this element).
  return (
    <div ref={hostRef} className="crystal-viewer" role="img" aria-label={label} tabIndex={0} />
  );
}
