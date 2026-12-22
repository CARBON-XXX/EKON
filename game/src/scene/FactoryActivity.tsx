import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const noPick: THREE.Object3D['raycast'] = () => {};

// The four sawtooth bays share meshes with the main hall. Retain the masonry
// below the cornice and all twelve window openings on the original facade.
export function fitEngineDeck(scene: THREE.Group) {
  const changed: Array<() => void> = [];
  scene.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh) || !['factory_brick_walls','factory_roofs','factory_iron_details','factory_skylight_glass'].includes(mesh.name)) return;
    const source = mesh.geometry as THREE.BufferGeometry;
    const pos = source.getAttribute('position');
    const index = source.getIndex();
    const kept: number[] = [];
    for (let i=0; i<(index?.count ?? pos.count); i+=3) {
      const a = index?.getX(i) ?? i;
      const b = index?.getX(i+1) ?? i+1;
      const c = index?.getX(i+2) ?? i+2;
      const x = (pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
      const y = (pos.getY(a)+pos.getY(b)+pos.getY(c))/3;
      const threshold = mesh.name === 'factory_brick_walls' ? .4721 : .433;
      if (x < (mesh.name === 'factory_brick_walls' || mesh.name === 'factory_roofs' ? .10 : .065) || y <= threshold) kept.push(a,b,c);
    }
    const geometry = source.clone();
    geometry.setIndex(kept);
    mesh.geometry = geometry;
    changed.push(() => { mesh.geometry = source; geometry.dispose(); });
  });
  return () => changed.forEach(restore => restore());
}

function flywheelParts() {
  const wheel: THREE.BufferGeometry[] = [
    new THREE.TorusGeometry(.192,.012,10,64).translate(0,0,.024),
    new THREE.TorusGeometry(.16,.006,8,64).translate(0,0,.024),
    new THREE.CylinderGeometry(.045,.045,.082,32).rotateX(Math.PI/2),
    new THREE.CylinderGeometry(.015,.015,.024,20).rotateX(Math.PI/2).translate(.128,0,.033),
    new THREE.RingGeometry(.118,.164,18,1,-.42,.84).translate(0,0,.02),
  ];
  for (let i=0; i<4; i++) {
    wheel.push(new THREE.BoxGeometry(.324,.014,.029).rotateZ(i*Math.PI/4));
  }
  const stand = [
    new THREE.BoxGeometry(.623,.038,.544).translate(-.022,-.23,-.165),
    new THREE.BoxGeometry(.32,.044,.25).translate(0,-.192,-.20),
    new THREE.CylinderGeometry(.021,.021,.4,24).rotateX(Math.PI/2).translate(0,0,-.144),
    new THREE.CylinderGeometry(.062,.062,.19,28).rotateX(Math.PI/2).translate(0,0,-.175),
    ...[-1,1].map(d => new THREE.BoxGeometry(.042,.205,.095).rotateZ(.51*d).translate(.055*d,-.095,-.16)),
  ];
  const rim = new THREE.LatheGeometry([[.156,-.024],[.196,-.024],[.202,-.018],[.202,.018],[.196,.024],[.156,.024],[.156,-.024]]
    .map(([x,y])=>new THREE.Vector2(x,y)),64).rotateX(Math.PI/2);
  const brass = mergeGeometries(wheel);
  const iron = mergeGeometries(stand);
  for (const g of [...stand,...wheel]) g.dispose();
  return { brass, iron, rim };
}

export function Flywheel({ speed, still }: { speed:number; still:boolean }) {
  const rotor = useRef<THREE.Group>(null);
  const parts = useMemo(flywheelParts, []);
  useEffect(() => () => Object.values(parts).forEach(g=>g.dispose()), [parts]);
  useFrame((_, dt) => {
    if (rotor.current && !still && speed > 0) {
      rotor.current.rotation.z -= Math.min(dt,.05) * (.28 + 4.25*speed);
    }
  });
  return <group position={[.402,.724,.175]}>
    <mesh geometry={parts.iron} raycast={noPick} receiveShadow>
      <meshStandardMaterial color="#505153" metalness={.55} roughness={.48}/>
    </mesh>
    <group ref={rotor}>
      <mesh geometry={parts.rim} raycast={noPick} castShadow>
        <meshStandardMaterial color="#704638" metalness={.58} roughness={.39}/>
      </mesh>
      <mesh geometry={parts.brass} raycast={noPick} castShadow>
        <meshStandardMaterial color="#d6ac73" metalness={.67} roughness={.33}/>
      </mesh>
    </group>
  </group>;
}

// Both stacks emit soft, independently drifting particles in one draw call.
export function createSteam() {
  const count = 96;
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1,1);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position',quad.getAttribute('position'));
  geometry.setAttribute('uv',quad.getAttribute('uv'));
  geometry.instanceCount = count;
  const seeds = Float32Array.from({ length:count },(_,i)=>i);
  geometry.setAttribute('seed',new THREE.InstancedBufferAttribute(seeds,1));
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms: { flow:{value:0}, outputLevel:{value:0}, pulse:{value:0} },
    vertexShader:`
      attribute float seed;
      uniform float flow, outputLevel, pulse;
      varying vec2 coord;
      varying float alpha;
      void main() {
        float id = floor(seed*.5);
        float right = mod(seed,2.);
        float age = fract(flow + id/48. + right*.418);
        float strength = clamp(outputLevel + abs(pulse)*.22,0.,1.);
        float width = age*(.038+.096*strength);
        float theta = seed*2.4+age*3.5;
        vec3 source = vec3(-.37+.2*right,1.673,-.24);
        source.x += age*age*.22 + width*(sin(theta)+.52*sin(flow*7.+age*5.));
        source.y += age*(.36+.67*strength);
        source.z += width*cos(theta) - .06*age;
        vec4 center = modelViewMatrix * vec4(source,1.);
        float span = (.114 + age*(.26+.19*strength)) * (.68+.43*strength);
        center.xy += position.xy * span * length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix * center;
        coord = mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*(uv-.5)*2.;
        alpha = smoothstep(0.,.09,age)*(1.-smoothstep(.34,1.,age))
              * (.024+.125*strength) * (1.-right*(1.-smoothstep(.10,.55,outputLevel)));
      }`,
    fragmentShader:`
      varying vec2 coord;
      varying float alpha;
      uniform float pulse;
      void main() {
        vec2 q = coord + .09*sin(coord.yx*6.);
        float coverage = max(0.,1.-dot(q,q));
        vec3 smoke = mix(vec3(.29,.27,.245), vec3(.065,.056,.05), max(0.,-pulse));
        smoke += vec3(.18)*max(0.,pulse);
        gl_FragColor = vec4(smoke, alpha*coverage*coverage);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {geometry,material};
}
