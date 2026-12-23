import { useMemo, useRef, useState, useEffect } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { OrbitControls as Controls } from 'three-stdlib';
import type { SeatInfo } from '../types';
import { SeatLegend, seatState, seatStates } from './SeatLegend';
import { auditoriumLayout, type AuditoriumSeat } from './auditoriumLayout';

interface Props {
  seats: SeatInfo[]; selectedSeatIds: string[]; onToggleSeat: (id: string) => void;
  maxSelectable?: number; movieTitle?: string; moviePosterUrl?: string | null; seatPrice?: string;
  externalPreviewSeatId?: string | null; onResetExternalPreview?: () => void;
  onFallback?: () => void;
}

function ContextLoss({ onFallback }: { onFallback?: () => void }) {
  const gl = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  const fallback = useRef(onFallback);
  fallback.current = onFallback;
  useEffect(() => {
    const listener = (event: Event) => { event.preventDefault(); fallback.current?.(); };
    gl.domElement.addEventListener('webglcontextlost', listener);
    const visible = () => { if (!document.hidden) invalidate(); };
    document.addEventListener('visibilitychange', visible);
    return () => { gl.domElement.removeEventListener('webglcontextlost', listener); document.removeEventListener('visibilitychange', visible); };
  }, [gl, invalidate]);
  return null;
}

function Chairs({ layout, selected, onSelect, onHover, hideLabels }: {
  layout: AuditoriumSeat[]; selected: string[]; hideLabels: boolean;
  onSelect: (seat: SeatInfo) => void; onHover: (seat: SeatInfo | null) => void;
}) {
  const geometry = useMemo(() => ({
    back: new RoundedBoxGeometry(.54, .72, .2, 2, .055),
    base: new RoundedBoxGeometry(.54, .16, .6, 2, .04),
    arm: new RoundedBoxGeometry(.07, .12, .62, 2, .025),
  }), []);
  useEffect(() => () => { geometry.back.dispose(); geometry.base.dispose(); geometry.arm.dispose(); }, [geometry]);
  const back = useRef<THREE.InstancedMesh>(null);
  const base = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const hitboxes = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  const colors = useRef<THREE.Color[]>([]);
  const targets = useRef<THREE.Color[]>([]);
  const animating = useRef(false);
  useFrame((_, delta) => {
    if (!animating.current || document.hidden) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let pending = false;
    colors.current.forEach((color, i) => {
      color.lerp(targets.current[i], reduced ? 1 : 1 - Math.exp(-Math.min(delta, .05) * 24));
      const target = targets.current[i];
      if (Math.abs(color.r - target.r) + Math.abs(color.g - target.g) + Math.abs(color.b - target.b) > .001) pending = true;
      back.current?.setColorAt(i, color); base.current?.setColorAt(i, color);
    });
    for (const mesh of [back.current, base.current]) if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true;
    animating.current = pending;
    if (pending) invalidate();
  });
  useEffect(() => {
    const transform = new THREE.Object3D();
    const color = new THREE.Color();
    layout.forEach((seat, i) => {
      const state = seatState(seat, selected);
      color.set(seatStates.find(item => item.state === state)!.color);
      targets.current[i] = color.clone();
      colors.current[i] ??= color.clone();
      for (const [mesh, y, z] of [[back.current, .78, .2], [base.current, .43, -.05]] as const) {
        transform.position.set(seat.x, seat.y + y, seat.z + z);
        transform.updateMatrix();
        mesh!.setMatrixAt(i, transform.matrix);
        mesh!.setColorAt(i, colors.current[i]);
      }
      for (const side of [-1, 1]) {
        transform.position.set(seat.x + side * .3, seat.y + .56, seat.z);
        transform.updateMatrix();
        arms.current!.setMatrixAt(i * 2 + (side === 1 ? 1 : 0), transform.matrix);
      }
      transform.position.set(seat.x, seat.y + .6, seat.z);
      transform.updateMatrix();
      hitboxes.current!.setMatrixAt(i, transform.matrix);
    });
    for (const mesh of [back.current, base.current, arms.current, hitboxes.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    colors.current.length = layout.length;
    targets.current.length = layout.length;
    animating.current = true;
    invalidate();
  }, [layout, selected, invalidate]);
  const click = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > 5 || event.instanceId === undefined) return;
    onSelect(layout[event.instanceId]);
  };
  return <group>
    <instancedMesh ref={hitboxes} args={[undefined, undefined, layout.length]} onClick={click}
      onPointerMove={event => { event.stopPropagation(); if (event.instanceId !== undefined) onHover(layout[event.instanceId]); }}
      onPointerOut={() => onHover(null)}>
      <boxGeometry args={[.72, 1.18, .72]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </instancedMesh>
    <instancedMesh ref={back} args={[geometry.back, undefined, layout.length]} onClick={click}
      onPointerMove={event => { event.stopPropagation(); if (event.instanceId !== undefined) onHover(layout[event.instanceId]); }}
      onPointerOut={() => onHover(null)}>
      <meshStandardMaterial roughness={.93} />
    </instancedMesh>
    <instancedMesh ref={base} args={[geometry.base, undefined, layout.length]} onClick={click}>
      <meshStandardMaterial roughness={.93} />
    </instancedMesh>
    <instancedMesh ref={arms} args={[geometry.arm, undefined, layout.length * 2]}>
      <meshStandardMaterial color="#302820" roughness={.9} />
    </instancedMesh>
    {!hideLabels && <SeatLabels layout={layout} selected={selected} />}
  </group>;
}

function SeatLabels({ layout, selected }: { layout: AuditoriumSeat[]; selected: string[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const resources = useMemo(() => {
    const canvas = document.createElement('canvas');
    const columns = 8, rows = Math.max(1, Math.ceil(layout.length / columns));
    canvas.width = columns * 128; canvas.height = rows * 32;
    const context = canvas.getContext('2d')!;
    const offsets = new Float32Array(layout.length * 2);
    layout.forEach((seat, index) => {
      const x = index % columns * 128, y = Math.floor(index / columns) * 32;
      context.fillStyle = '#201b18'; context.fillRect(x, y, 128, 32);
      context.strokeStyle = selected.includes(seat.seatId) ? '#f0c088' : '#807263';
      context.strokeRect(x + 1, y + 1, 126, 30);
      context.fillStyle = '#fff4e6'; context.font = 'bold 21px sans-serif'; context.textAlign = 'center';
      context.fillText(seat.row + seat.number + ' ' + seatStates.find(item => item.state === seatState(seat, selected))!.symbol, x + 64, y + 24);
      offsets[index * 2] = (index % columns) / columns;
      offsets[index * 2 + 1] = 1 - (Math.floor(index / columns) + 1) / rows;
    });
    const texture = new THREE.CanvasTexture(canvas);
    const geometry = new THREE.PlaneGeometry(.55, .14);
    geometry.setAttribute('labelOffset', new THREE.InstancedBufferAttribute(offsets, 2));
    const material = new THREE.ShaderMaterial({
      uniforms: { atlas: { value: texture }, cell: { value: new THREE.Vector2(1 / columns, 1 / rows) } },
      vertexShader: 'attribute vec2 labelOffset; uniform vec2 cell; varying vec2 atlasUV; void main(){ atlasUV=uv*cell+labelOffset; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D atlas; varying vec2 atlasUV; void main(){ gl_FragColor=texture2D(atlas,atlasUV); }',
      side: THREE.DoubleSide,
    });
    return { texture, geometry, material };
  }, [layout, selected]);
  useEffect(() => {
    const matrix = new THREE.Matrix4();
    layout.forEach((seat,index) => {
      matrix.makeTranslation(seat.x, seat.y + 1.25, seat.z + .25);
      mesh.current!.setMatrixAt(index, matrix);
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
    mesh.current!.computeBoundingSphere();
  }, [layout, resources]);
  useEffect(() => () => { resources.texture.dispose(); resources.geometry.dispose(); resources.material.dispose(); }, [resources]);
  return <instancedMesh ref={mesh} args={[resources.geometry, resources.material, layout.length]} raycast={() => null} dispose={null} />;
}

function Camera({ preview, reset, skip, bounds, onReady }: {
  preview: AuditoriumSeat | null; reset: number; skip: boolean;
  bounds: { width: number; depth: number; height: number }; onReady: () => void;
}) {
  const invalidate = useThree(state => state.invalidate);
  const controls = useRef<Controls>(null);
  const [transitioning, setTransitioning] = useState(true);
  const move = useRef(true);
  const start = useRef(0);
  const origin = useRef(new THREE.Vector3());
  const originTarget = useRef(new THREE.Vector3());
  const destination = useMemo(() => preview ? new THREE.Vector3(preview.x, preview.y + 1.05, preview.z - .02)
    : new THREE.Vector3(0, bounds.height + 7, bounds.depth + 3), [preview?.seatId, preview?.x, preview?.y, preview?.z, reset, bounds.height, bounds.depth]);
  const target = useMemo(() => preview ? new THREE.Vector3(0, 3, -8)
    : new THREE.Vector3(0, bounds.height / 2, (bounds.depth - 8) / 2), [!!preview, reset, bounds.height, bounds.depth]);
  const first = useRef(true);
  useEffect(() => { move.current = true; setTransitioning(true); start.current = 0; invalidate(); }, [destination, target, skip, invalidate]);
  useFrame(({ camera }, delta) => {
    if (!controls.current || document.hidden) return;
    if (move.current) {
      if (!start.current) { origin.current.copy(camera.position); originTarget.current.copy(controls.current.target); }
      invalidate();
      start.current += Math.min(delta, .05);
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const t = first.current || skip || reduced ? 1 : Math.min(1, start.current / .8);
      const eased = t * t * (3 - 2 * t);
      camera.position.lerpVectors(origin.current, destination, eased);
      controls.current.target.lerpVectors(originTarget.current, target, eased);
      controls.current.update();
      if (t === 1) { move.current = false; first.current = false; setTransitioning(false); onReady(); }
    } else if (!preview) {
      // The overview envelope stays above the tallest row and inside the room.
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, -bounds.width - 2, bounds.width + 2);
      camera.position.y = THREE.MathUtils.clamp(camera.position.y, bounds.height + 2, bounds.height + 13);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z, -5, bounds.depth + 5);
      controls.current.update();
    }
  });
  return <OrbitControls ref={controls} enabled={!preview && !transitioning} enablePan={false}
    enableDamping={false} minDistance={preview ? .05 : 7} maxDistance={preview ? 150 : Math.max(16, bounds.depth + 8)}
    minPolarAngle={preview ? 0 : .2} maxPolarAngle={preview ? Math.PI : .95} minAzimuthAngle={preview ? -Infinity : -.7} maxAzimuthAngle={preview ? Infinity : .7} />;
}

function Screen() {
  const image = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 384;
    const context = canvas.getContext('2d')!;
    // A single static landscape gives the curved screen a clear horizon.
    const sky = context.createLinearGradient(0, 0, 0, 340);
    sky.addColorStop(0, '#394965');
    sky.addColorStop(.54, '#db8871');
    sky.addColorStop(.82, '#ffda90');
    sky.addColorStop(1, '#a5675a');
    context.fillStyle = sky;
    context.fillRect(0, 0, 1024, 384);
    context.fillStyle = '#ffedbf';
    context.beginPath();
    context.arc(635, 207, 66, 0, Math.PI * 2);
    context.fill();
    ['#a05b54', '#653f48', '#352839', '#1b1929'].forEach((shade, layer) => {
      context.fillStyle = shade;
      context.beginPath();
      context.moveTo(0, 384);
      for (let x = 0; x <= 1024; x += 4) {
        const t = x + 147 * layer;
        const ridge = 23 * Math.sin(t / 68) + 7 * Math.sin(t / 17) + 3 * Math.cos(t / 5);
        context.lineTo(x, 239 + layer * 38 - Math.abs(x - 560) * .18 + ridge);
      }
      context.lineTo(1024, 384);
      context.fill();
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => image.dispose(), [image]);
  const geometry = useMemo(() => {
    const plane = new THREE.PlaneGeometry(14.2, 5.2, 32, 1);
    const positions = plane.attributes.position;
    for (let i = 0; i < positions.count; i++) positions.setZ(i, positions.getX(i) ** 2 * .014);
    plane.computeVertexNormals();
    return plane;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh position={[0, 3, -8]} geometry={geometry}><meshBasicMaterial map={image} side={THREE.DoubleSide} /></mesh>;
}

function Room({ layout, bounds }: { layout: AuditoriumSeat[]; bounds: { width: number; depth: number; height: number } }) {
  const rows = [...new Map(layout.map(seat => [seat.row, seat])).values()];
  return <>
    <hemisphereLight args={['#fff1e0', '#775041', 1.25]} />
    <pointLight position={[0, 3, -6.8]} color="#ffd7aa" intensity={44} distance={15} />
    <directionalLight position={[0, 9, -4]} intensity={2.2} color="#ffe4c0" />
    <mesh position={[0, -.15, (bounds.depth - 8) / 2]}>
      <boxGeometry args={[bounds.width * 2 + 6, .2, bounds.depth + 16]} /><meshStandardMaterial color="#171411" />
    </mesh>
    {rows.map(row => <group key={row.row}>
      <mesh position={[0, row.y / 2 - .05, row.z]}>
        <boxGeometry args={[bounds.width * 2 + 2, row.y + .1, 1.34]} /><meshStandardMaterial color="#29221d" roughness={1} />
      </mesh>
      {[-.46, .46].map(x => <mesh key={x} position={[x, row.y + .065, row.z]}>
        <boxGeometry args={[.025, .018, 1.2]} /><meshBasicMaterial color="#efb56c" />
      </mesh>)}
    </group>)}
    {[-1, 1].map(side => <mesh key={side} position={[side * (bounds.width + 3), 5, 0]}>
      <boxGeometry args={[.2, 10, (bounds.depth + 16) * 2]} /><meshStandardMaterial color="#211c18" roughness={1} />
    </mesh>)}
    <mesh position={[0, 4.5, bounds.depth + 7]}>
      <boxGeometry args={[bounds.width * 2 + 6, 9, .2]} /><meshStandardMaterial color="#211c18" roughness={1} />
    </mesh>
    {[-1, 1].flatMap(side => rows.map(row => <mesh key={side + row.row} position={[side * (bounds.width + 2.85), 3.2, row.z]}>
      <boxGeometry args={[.12, 4.4, .7]} /><meshStandardMaterial color="#352a23" roughness={1} />
    </mesh>))}
    <Screen />
  </>;
}

export function CinemaAuditorium3D({ seats, selectedSeatIds, onToggleSeat, maxSelectable = 6,
  seatPrice = '0.00', onFallback, externalPreviewSeatId }: Props) {
  const layout = useMemo(() => auditoriumLayout(seats), [seats]);
  const [focused, setFocused] = useState<string | null>(externalPreviewSeatId ?? null);
  const [hovered, setHovered] = useState<SeatInfo | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [reset, setReset] = useState(0);
  const [skip, setSkip] = useState(false);
  const [moving, setMoving] = useState(false);
  const [message, setMessage] = useState('');
  const bounds = useMemo(() => ({ width: Math.max(4, ...layout.map(s => Math.abs(s.x))),
    depth: Math.max(5, ...layout.map(s => s.z)), height: Math.max(0, ...layout.map(s => s.y)) }), [layout]);
  const preview = layout.find(seat => seat.seatId === previewId) ?? null;
  const current = layout.find(seat => seat.seatId === focused) ?? layout.find(seat => selectedSeatIds.includes(seat.seatId));
  useEffect(() => { if (externalPreviewSeatId) setFocused(externalPreviewSeatId); }, [externalPreviewSeatId]);
  const select = (seat: SeatInfo) => {
    if (preview) return;
    setFocused(seat.seatId);
    if (seat.status === 'HELD' || seat.status === 'BOOKED') { setMessage('This seat is unavailable.'); return; }
    if (!selectedSeatIds.includes(seat.seatId) && selectedSeatIds.length >= maxSelectable) {
      setMessage('You can select up to ' + maxSelectable + ' seats.'); return;
    }
    onToggleSeat(seat.seatId);
    setMessage('Seat ' + seat.row + seat.number + (selectedSeatIds.includes(seat.seatId) ? ' deselected.' : ' selected.'));
  };
  return <section className="auditorium" aria-label="3D auditorium">
    <div className="auditorium-toolbar">
      <p>{preview ? 'View from ' + preview.row + preview.number : 'Drag to orbit · Pinch or scroll to zoom'}</p>
      {preview ? <button className="btn btn-outline" onClick={() => { setPreviewId(null); setMoving(true); setSkip(false); }}>Back to overview</button>
        : <button className="btn btn-outline" onClick={() => { setReset(value => value + 1); setMoving(true); }}>Overview</button>}
      {moving && <button className="btn btn-outline" onClick={() => setSkip(true)}>Skip transition</button>}
    </div>
    <div className="auditorium-canvas">
      <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: [0, 10, 12], fov: 50, near: .05, far: 150 }}
        gl={{ antialias: true, powerPreference: 'default' }}>
        <ContextLoss onFallback={onFallback} />
        <color attach="background" args={['#161310']} />
        <Room layout={layout} bounds={bounds} />
        <Chairs hideLabels={!!preview} layout={layout} selected={selectedSeatIds} onSelect={select} onHover={setHovered} />
        <Camera preview={preview} bounds={bounds} reset={reset} skip={skip} onReady={() => setMoving(false)} />
      </Canvas>
      {hovered && !preview && <p className="seat-tooltip" role="status">Seat {hovered.row}{hovered.number} · ₹{seatPrice} · {seatStates.find(s => s.state === seatState(hovered, selectedSeatIds))?.label}</p>}
    </div>
    <SeatLegend />
    <div className="auditorium-toolbar">
      <label>Seat <select aria-label="Choose a seat in 3D" value={current?.seatId ?? ''} onChange={event => setFocused(event.target.value)}>
        <option value="" disabled>Choose a seat</option>
        {layout.map(seat => <option key={seat.seatId} value={seat.seatId}>{seat.row}{seat.number} · {seatStates.find(s => s.state === seatState(seat, selectedSeatIds))?.label}</option>)}
      </select></label>
      <button className="btn btn-outline" disabled={!current || !!preview || current.status === 'HELD' || current.status === 'BOOKED'} onClick={() => current && select(current)}>
        {current && selectedSeatIds.includes(current.seatId) ? 'Deselect seat' : 'Select seat'}
      </button>
      <button className="btn btn-primary" disabled={!current || !!preview || !selectedSeatIds.includes(current.seatId)} onClick={() => { setPreviewId(current!.seatId); setSkip(false); setMoving(true); }}>View from this seat</button>
    </div>
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
