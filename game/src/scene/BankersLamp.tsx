import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ANCHOR_POSITIONS } from './spatialAnchors';

const halfPi = Math.PI / 2;
const noPicking = () => {};
type Point = [number, number, number];
type Profile = [number, number][];

function turned(profile: Profile, segments = 40) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

function pipe(points: Point[], radius: number, segments: number, closed = false) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
  return new THREE.TubeGeometry(path, segments, radius, 12, closed);
}

function shadeProfile(): Profile {
  const side: Profile = [[0.584, 0], [0.584, 0.52], [0.584, 0.78]];
  for (let i = 1; i <= 8; i++) {
    const a = halfPi * i / 8;
    side.push([0.518 + 0.066 * Math.cos(a), 0.78 + 0.22 * Math.sin(a)]);
  }
  return [
    ...side.map(([x, r]): [number, number] => [-x, r]),
    [-0.39, 1.004], [0, 1.008], [0.39, 1.004], ...side.reverse(),
  ];
}

// The end cheeks curve into the crown. The white lining has its own inward-facing surface.
function casedGlass(inner: boolean) {
  const rows = shadeProfile();
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const count = 40;
  const edge = new THREE.Color('#0c512f');
  const body = new THREE.Color('#13874e');
  for (let i = 0; i < rows.length; i++) {
    const [x, r] = rows[i];
    for (let j = 0; j <= count; j++) {
      const angle = Math.PI * j / count;
      const y = Math.sin(angle) * r;
      positions.push(x * (inner ? 0.965 : 1), -0.108 + y * (inner ? 0.294 : 0.315),
        Math.cos(angle) * r * (inner ? 0.284 : 0.305));
      if (!inner) {
        const tint = edge.clone().lerp(body, Math.min(1, y * 3) * (1 - 0.36 * y) * r);
        colors.push(tint.r, tint.g, tint.b);
      }
      if (i && j) {
        const d = i * (count + 1) + j, a = d - count - 2, b = d - 1, c = a + 1;
        if (inner) indices.push(a, c, b, c, d, b);
        else indices.push(a, b, c, c, b, d);
      }
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (!inner) shell.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shell.setIndex(indices);
  shell.computeVertexNormals();
  return shell;
}

function buildLamp() {
  const brass: THREE.BufferGeometry[] = [];
  const bright: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const beads: THREE.BufferGeometry[] = [];
  const ring = (r: number, y: number, tube: number, z = 0) =>
    new THREE.TorusGeometry(r, tube, 8, 48).rotateX(halfPi).translate(0, y, z);

  // The widest part of this spun foot is 0.43 units, clear of the inkwell.
  dark.push(turned([[0, 0], [0.383, 0], [0.401, 0.006], [0.404, 0.027], [0, 0.027]]));
  brass.push(turned([
    [0.393, 0.016], [0.416, 0.019], [0.426, 0.026], [0.43, 0.036],
    [0.429, 0.048], [0.423, 0.055], [0.411, 0.062], [0.398, 0.062],
    [0.397, 0.084], [0.385, 0.101], [0.38, 0.113], [0.361, 0.124],
    [0.329, 0.13], [0.283, 0.148], [0.224, 0.183], [0.199, 0.198],
    [0.173, 0.206], [0.15, 0.209], [0.136, 0.216], [0.13, 0.227],
    [0.131, 0.244], [0.141, 0.251], [0.142, 0.26], [0.132, 0.269],
    [0.114, 0.275], [0.106, 0.288], [0.094, 0.389], [0.102, 0.4],
    [0.1, 0.414], [0.071, 0.433], [0.069, 0.447], [0, 0.447],
  ], 72));
  dark.push(ring(0.396, 0.076, 0.01), ring(0.138, 0.22, 0.006));
  bright.push(ring(0.404, 0.061, 0.005), ring(0.384, 0.102, 0.006),
    ring(0.335, 0.13, 0.004), ring(0.104, 0.393, 0.008));
  for (let i = 0; i < 18; i++) {
    const a = i * 2 * Math.PI / 18;
    bright.push(new THREE.SphereGeometry(1, 8, 6).scale(0.006, 0.051, 0.008)
      .rotateX(-0.1).translate(0, 0.337, 0.10).rotateY(a));
  }

  // A blackened, ribbed dimmer seated on the slope of the base.
  const dimmer = (g: THREE.BufferGeometry) => g.rotateX(0.51).translate(0, 0.159, 0.257);
  bright.push(dimmer(turned([[0.059, -0.012], [0.065, 0.001], [0.06, 0.011],
    [0.035, 0.014], [0.035, 0.033], [0, 0.033]], 32)));
  dark.push(dimmer(turned([[0, 0.025], [0.046, 0.025], [0.05, 0.031],
    [0.05, 0.063], [0.045, 0.07], [0, 0.071]], 32)));
  for (let i = 0; i < 20; i++) {
    dark.push(dimmer(new THREE.CylinderGeometry(0.004, 0.004, 0.032, 6)
      .translate(0.05, 0.047, 0).rotateY(i * Math.PI / 10)));
  }
  bright.push(dimmer(new THREE.BoxGeometry(0.009, 0.004, 0.027).translate(0, 0.071, 0.024)));

  // Curved neck and a horseshoe yoke around the back of the shade.
  brass.push(pipe([[0, 0.426, 0], [0, 0.64, -0.033], [0, 0.98, -0.071],
    [0, 1.26, -0.062], [0, 1.431, -0.015], [0, 1.525, 0.039], [0, 1.56, 0.088]], 0.046, 38));
  const ferrule = turned([[0.045, -0.046], [0.057, -0.04], [0.058, -0.031],
    [0.052, -0.022], [0.052, 0.022], [0.058, 0.031], [0.057, 0.04], [0.045, 0.046]], 28);
  bright.push(ferrule.clone().rotateX(-0.14).translate(0, 0.593, -0.026),
    ferrule.clone().translate(0, 1.04, -0.075), ferrule.rotateX(0.31).translate(0, 1.411, -0.023));
  brass.push(new THREE.SphereGeometry(0.078, 24, 16).translate(0, 1.56, 0.083));
  const hinge = turned([
    [0, 0.553], [0.056, 0.565], [0.062, 0.581], [0.068, 0.589],
    [0.068, 0.615], [0.053, 0.626], [0.051, 0.649], [0.042, 0.658],
    [0.041, 0.682], [0.033, 0.695], [0.015, 0.701], [0, 0.702],
  ], 32);
  for (const side of [-1, 1]) {
    brass.push(pipe([[0, 1.56, 0.08], [side * 0.337, 1.56, 0.08], [side * 0.518, 1.56, 0.092],
      [side * 0.594, 1.56, 0.151], [side * 0.613, 1.56, 0.276], [side * 0.613, 1.56, 0.48]], 0.026, 26));
    const pivot = (g: THREE.BufferGeometry) => g.rotateZ(-side * halfPi).translate(0, 1.56, 0.48);
    bright.push(pivot(hinge.clone()));
    dark.push(pivot(ring(0.054, 0.629, 0.006)), pivot(ring(0.042, 0.663, 0.004)));
  }
  brass.push(turned([[0, 0.25], [0.054, 0.25], [0.071, 0.266], [0.071, 0.291],
    [0.065, 0.31], [0.065, 0.54], [0.052, 0.566], [0, 0.57]], 28)
    .rotateZ(-halfPi).translate(0, 1.54, 0.48));
  const bulb = turned([[0, -0.374], [0.053, -0.36], [0.083, -0.321], [0.092, -0.26],
    [0.092, 0.109], [0.08, 0.167], [0.05, 0.209], [0.048, 0.263], [0, 0.27]], 28)
    .rotateZ(-halfPi).translate(0, 1.54, 0.48);

  beads.push(new THREE.CylinderGeometry(0.0045, 0.0045, 0.50, 8).translate(0, -0.25, 0));
  for (let i = 0; i < 14; i++) {
    beads.push(new THREE.SphereGeometry(0.0125, 10, 8).translate(0, -i * 0.035, 0));
  }
  beads.push(turned([[0, -0.606], [0.015, -0.596], [0.03, -0.56],
    [0.034, -0.53], [0.029, -0.51], [0.036, -0.503], [0.036, -0.496],
    [0.024, -0.488], [0.011, -0.468], [0, -0.468]], 24));

  const front = shadeProfile().map(([x, r]): Point => [x * 0.9825, -0.108, r * 0.2945]);
  const back = front.slice(1, -1).reverse().map(([x, y, z]): Point => [x, y, -z]);
  const rim = [...front, ...back];
  return {
    brass: mergeGeometries(brass), bright: mergeGeometries(bright), dark: mergeGeometries(dark),
    chain: mergeGeometries(beads), bulb, shade: casedGlass(false), lining: casedGlass(true),
    lip: pipe(rim, 0.0135, rim.length * 3, true),
  };
}

const PULL_DECAY_DURATION = 2.5;
const PULL_STRETCH_DURATION = 0.24;

export function BankersLamp({on, onPull}: {on:boolean; onPull?:()=>void}) {
  const pullAgeRef = useRef<number | null>(null);
  const swayPhaseRef = useRef(0);
  const brass = useRef<THREE.MeshStandardMaterial>(null);
  const parts = useMemo(buildLamp, []);
  const chain = useRef<THREE.Mesh>(null);
  useEffect(() => () => Object.values(parts).forEach(geometry => geometry.dispose()), [parts]);
  useFrame((_, delta) => {
    if (!chain.current) return;
    if (document.documentElement.dataset.reducedMotion === 'true') {
      pullAgeRef.current = null;
      chain.current.rotation.z = 0;
      chain.current.scale.y = 1;
      return;
    }

    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    swayPhaseRef.current = (swayPhaseRef.current + dt * 1.15) % (Math.PI * 2);

    let pullOsc = 0;
    let pullStretch = 0;
    if (pullAgeRef.current !== null) {
      const t = Math.max(0, pullAgeRef.current + dt);
      if (t >= PULL_DECAY_DURATION) {
        pullAgeRef.current = null;
      } else {
        pullAgeRef.current = t;
        pullOsc = 0.21 * Math.sin(t * 16) * Math.exp(-4 * t);
        pullStretch = t < PULL_STRETCH_DURATION
          ? 0.23 * Math.sin((t / PULL_STRETCH_DURATION) * Math.PI)
          : 0;
      }
    }

    chain.current.rotation.z = Math.sin(swayPhaseRef.current) * 0.018 + pullOsc;
    chain.current.scale.y = 1 + pullStretch;
  });

  return (
    <group name="banker_lamp_scene" position={ANCHOR_POSITIONS.bankerLamp} rotation={[0, -0.78, 0]} scale={1.08}>
      <mesh name="lamp_brass_stand" geometry={parts.brass} castShadow receiveShadow raycast={noPicking}>
        <meshStandardMaterial color="#b18348" metalness={0.78} roughness={0.31} envMapIntensity={1.12} />
      </mesh>
      <mesh geometry={parts.bright} receiveShadow raycast={noPicking}>
        <meshStandardMaterial color="#e1b977" metalness={0.84} roughness={0.225} envMapIntensity={1.18} />
      </mesh>
      <mesh geometry={parts.dark} receiveShadow raycast={noPicking}>
        <meshStandardMaterial color="#442e20" metalness={0.55} roughness={0.39} />
      </mesh>
      <group position={[0, 1.56, 0.48]} rotation={[0.28, 0, 0]}>
        <mesh name="lamp_shade" geometry={parts.shade} castShadow receiveShadow raycast={noPicking}>
          <meshPhysicalMaterial vertexColors roughness={0.22} clearcoat={0.75} clearcoatRoughness={0.14}
            emissive="#0c4328" emissiveIntensity={on ? .48 : 0} color={on?"#ffffff":"#61736a"} envMapIntensity={1.16} />
        </mesh>
        <mesh geometry={parts.lining} raycast={noPicking}>
          <meshStandardMaterial color="#f2dfb2" roughness={0.36} emissive="#ffc777" emissiveIntensity={on ? .54 : 0} />
        </mesh>
        <mesh geometry={parts.lip} raycast={noPicking}>
          <meshStandardMaterial color="#105837" roughness={0.17} envMapIntensity={1.35} />
        </mesh>
      </group>
      <mesh name="lamp_inner_bulb" geometry={parts.bulb} raycast={noPicking}>
        <meshStandardMaterial color="#ffefd0" emissive="#ffcb80" emissiveIntensity={on?1.45:0} roughness={0.32} />
      </mesh>
      <mesh ref={chain} name="pull_chain" geometry={parts.chain} position={[0.346, 1.48, 0.48]} raycast={noPicking}>
        <meshStandardMaterial ref={brass} color="#e3b471" emissive="#ffb34f" emissiveIntensity={.25} metalness={0.81} roughness={0.24} envMapIntensity={1.19} />
      </mesh>
      {onPull && <mesh name="chain_handle" position={[.346,1.07,.48]}
        onPointerOver={e=>{ e.stopPropagation(); document.body.style.cursor='pointer'; if(brass.current) brass.current.emissiveIntensity=1.3; }}
        onPointerOut={()=>{ document.body.style.cursor='auto'; if(brass.current) brass.current.emissiveIntensity=.25; }}
        onClick={e => {
          e.stopPropagation();
          if (document.documentElement.dataset.reducedMotion !== 'true') {
            pullAgeRef.current = 0;
          }
          onPull();
        }}>
        <boxGeometry args={[.29,.73,.29]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>}
    </group>
  );
}
