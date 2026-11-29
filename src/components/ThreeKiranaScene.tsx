import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Eye, Sun, Moon, Layers } from 'lucide-react';
import type { ProductRecord } from '../types';

interface ThreeKiranaSceneProps {
  mode?: 'hero' | 'studio';
  voiceActive?: boolean;
  shopName?: string;
  products?: ProductRecord[];
  todaySales?: number;
  className?: string;
}

type CameraPreset = 'overview' | 'counter' | 'shelves';
type LightingPreset = 'morning' | 'evening';

const PRESET_VIEWS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [4.6, 2.9, 5.2], target: [0.1, 0.9, -0.3] },
  counter: { pos: [1.65, 1.85, 2.65], target: [-0.7, 1.05, 0.4] },
  shelves: { pos: [-1.4, 2.2, 3.2], target: [1.2, 1.25, -1.2] },
};

// Pre-allocated scratch math helpers (Zero GC in frame loop)
const _targetCam = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function createLabelCanvasTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 38);
  ctx.fillRect(0, 218, 512, 38);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, 480, 224);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 126);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(subtitle, 256, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e7edf5';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  grad.addColorStop(0, 'rgba(11, 31, 58, 0.42)');
  grad.addColorStop(0.55, 'rgba(11, 31, 58, 0.16)');
  grad.addColorStop(1, 'rgba(11, 31, 58, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function createPosScreenTexture(
  shopName: string,
  salesTotal: number,
  voiceActive: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(0, 0, 512, 320);

  ctx.fillStyle = '#132E53';
  ctx.fillRect(16, 16, 480, 62);

  ctx.fillStyle = '#38BDF8';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('KSAI VOICE POS', 32, 54);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '18px sans-serif';
  ctx.fillText(shopName.slice(0, 24), 260, 54);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px sans-serif';
  ctx.fillText("TODAY'S LIVE REVENUE", 32, 126);

  ctx.fillStyle = '#4ADE80';
  ctx.font = 'bold 52px monospace';
  ctx.fillText(`INR ${Math.round(salesTotal).toLocaleString('en-IN')}`, 32, 188);

  ctx.fillStyle = voiceActive ? '#7C3AED' : '#1E3A5F';
  ctx.fillRect(32, 224, 448, 60);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(
    voiceActive ? 'LISTENING · SPEAK IN TELUGU / HINDI / EN' : 'VOICE READY · TAP MIC TO TRANSACT',
    52,
    262
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createShopSignboardTexture(shopName: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(0, 0, 768, 192);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 0, 768, 22);
  ctx.fillRect(0, 170, 768, 22);
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 740, 164);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((shopName || 'KSAI SMART KIRANA').slice(0, 26).toUpperCase(), 384, 102);

  ctx.fillStyle = '#38BDF8';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('VOICE AI KIRANA · GROCERY & DAILY NEEDS', 384, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export const ThreeKiranaScene: React.FC<ThreeKiranaSceneProps> = ({
  mode = 'hero',
  voiceActive = false,
  shopName = 'Sri Krishna Kirana',
  products = [],
  todaySales = 18450,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('morning');
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef({
    cameraPreset: 'overview' as CameraPreset,
    lightingPreset: 'morning' as LightingPreset,
    explodeFactor: 0,
    voiceActive,
    userControlling: false,
    transitionActive: false,
  });

  useEffect(() => {
    stateRef.current.cameraPreset = cameraPreset;
    stateRef.current.transitionActive = true;
  }, [cameraPreset]);

  useEffect(() => {
    stateRef.current.lightingPreset = lightingPreset;
  }, [lightingPreset]);

  useEffect(() => {
    stateRef.current.explodeFactor = explodeFactor;
  }, [explodeFactor]);

  useEffect(() => {
    stateRef.current.voiceActive = voiceActive;
  }, [voiceActive]);

  const screenMeshRef = useRef<THREE.Mesh | null>(null);
  const maxAnisoRef = useRef<number>(4);

  useEffect(() => {
    if (!screenMeshRef.current) return;
    const mat = screenMeshRef.current.material as THREE.MeshStandardMaterial;
    const oldTex = mat.map;
    const newTex = createPosScreenTexture(shopName, todaySales, voiceActive, maxAnisoRef.current);
    mat.map = newTex;
    mat.emissiveMap = newTex;
    mat.needsUpdate = true;
    oldTex?.dispose();
  }, [shopName, todaySales, voiceActive]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    maxAnisoRef.current = renderer.capabilities.getMaxAnisotropy();

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const morningBg = new THREE.Color('#dbeafe');
    const eveningBg = new THREE.Color('#0b1628');
    scene.background = morningBg.clone();
    scene.fog = new THREE.FogExp2('#dbeafe', 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    camera.position.set(...PRESET_VIEWS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...PRESET_VIEWS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.2;
    controls.maxDistance = 11.5;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.addEventListener('start', () => {
      stateRef.current.transitionActive = false;
      stateRef.current.userControlling = true;
    });
    controls.addEventListener('end', () => {
      stateRef.current.userControlling = false;
    });

    // Studio 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1db, 2.2);
    keyLight.position.set(5.5, 7.5, 4.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -5.5;
    keyLight.shadow.camera.right = 5.5;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-5, 4, -5);
    scene.add(rimLight);

    // Shop Floor & Contact Shadows
    const floorTex = createFloorTexture(maxAnisoRef.current);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    });
    const counterShadow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.4), shadowMat);
    counterShadow.rotation.x = -Math.PI / 2;
    counterShadow.position.set(-0.75, 0.02, 0.4);
    scene.add(counterShadow);

    const shelfShadow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.1), shadowMat);
    shelfShadow.rotation.x = -Math.PI / 2;
    shelfShadow.position.set(1.35, 0.02, -1.35);
    scene.add(shelfShadow);

    // =========================================================================
    // SUBJECT 1: Composite Kirana Counter & Voice AI Terminal (8+ part Group)
    // =========================================================================
    const counterGroup = new THREE.Group();
    counterGroup.position.set(-0.75, 0, 0.4);
    scene.add(counterGroup);

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x7c4a2d,
      roughness: 0.68,
      metalness: 0.04,
    });
    const graniteMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.22,
      metalness: 0.18,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.24,
      metalness: 0.92,
    });
    const navyAccentMat = new THREE.MeshStandardMaterial({
      color: 0x0b1f3a,
      roughness: 0.35,
      metalness: 0.65,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.25,
      metalness: 0.88,
    });

    // Part 1: Main beveled wood counter base
    const counterShape = new THREE.Shape();
    counterShape.moveTo(-1.35, -0.45);
    counterShape.lineTo(1.35, -0.45);
    counterShape.lineTo(1.35, 0.45);
    counterShape.lineTo(-1.35, 0.45);
    counterShape.closePath();
    const counterBodyGeo = new THREE.ExtrudeGeometry(counterShape, {
      depth: 0.86,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    counterBodyGeo.rotateX(-Math.PI / 2);
    const counterBody = new THREE.Mesh(counterBodyGeo, woodMat);
    counterBody.position.y = 0.02;
    counterBody.castShadow = true;
    counterBody.receiveShadow = true;
    counterGroup.add(counterBody);

    // Part 2: Granite countertop slab (explodable layer 1)
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.07, 1.02), graniteMat);
    counterTop.position.set(0, 0.92, 0);
    counterTop.castShadow = true;
    counterTop.receiveShadow = true;
    counterTop.userData.baseY = 0.92;
    counterTop.userData.explodeOffset = 0.24;
    counterGroup.add(counterTop);

    // Part 3: Brushed-steel cash drawer + handle
    const drawerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.68), steelMat);
    drawerMesh.position.set(-0.68, 0.72, 0.24);
    drawerMesh.castShadow = true;
    drawerMesh.userData.baseZ = 0.24;
    drawerMesh.userData.explodeZ = 0.38;
    counterGroup.add(drawerMesh);

    const drawerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 16), navyAccentMat);
    drawerHandle.rotation.z = Math.PI / 2;
    drawerHandle.position.set(-0.68, 0.72, 0.6);
    drawerHandle.userData.baseZ = 0.6;
    drawerHandle.userData.explodeZ = 0.38;
    counterGroup.add(drawerHandle);

    // Part 4 & 5: Voice AI Smart Speaker Pedestal (LatheGeometry) + Acoustic Ring
    const pedestalPoints = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.19, 0),
      new THREE.Vector2(0.17, 0.06),
      new THREE.Vector2(0.11, 0.12),
      new THREE.Vector2(0.14, 0.34),
      new THREE.Vector2(0.09, 0.38),
      new THREE.Vector2(0, 0.38),
    ];
    const pedestalGeo = new THREE.LatheGeometry(pedestalPoints, 32);
    const pedestal = new THREE.Mesh(pedestalGeo, navyAccentMat);
    pedestal.position.set(0.15, 0.955, 0.05);
    pedestal.castShadow = true;
    pedestal.userData.baseY = 0.955;
    pedestal.userData.explodeOffset = 0.45;
    counterGroup.add(pedestal);

    const voiceRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.4,
    });
    const voiceRing = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.016, 16, 48), voiceRingMat);
    voiceRing.rotation.x = Math.PI / 2;
    voiceRing.position.set(0.15, 1.32, 0.05);
    voiceRing.userData.baseY = 1.32;
    voiceRing.userData.explodeOffset = 0.62;
    counterGroup.add(voiceRing);

    // Part 6: Angled Digital POS Terminal + Live Canvas Screen
    const posStand = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.22, 20), steelMat);
    posStand.position.set(-0.68, 1.06, -0.05);
    posStand.userData.baseY = 1.06;
    posStand.userData.explodeOffset = 0.4;
    counterGroup.add(posStand);

    const posHousing = new THREE.Group();
    posHousing.position.set(-0.68, 1.24, -0.02);
    posHousing.rotation.x = -0.35;
    posHousing.userData.baseY = 1.24;
    posHousing.userData.explodeOffset = 0.56;

    const tabletFrame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.035), navyAccentMat);
    tabletFrame.castShadow = true;
    posHousing.add(tabletFrame);

    const posTex = createPosScreenTexture(shopName, todaySales, voiceActive, maxAnisoRef.current);
    const screenMat = new THREE.MeshStandardMaterial({
      map: posTex,
      emissiveMap: posTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.1,
    });
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38), screenMat);
    screenMesh.position.z = 0.019;
    screenMeshRef.current = screenMesh;
    posHousing.add(screenMesh);
    counterGroup.add(posHousing);

    // Part 7 & 8: Traditional Brass Kirana Balance Scale on Counter Right
    const scaleGroup = new THREE.Group();
    scaleGroup.position.set(0.88, 0.955, 0.04);
    scaleGroup.userData.baseY = 0.955;
    scaleGroup.userData.explodeOffset = 0.42;

    const scaleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.05, 24), brassMat);
    scaleBase.position.y = 0.025;
    scaleGroup.add(scaleBase);

    const scalePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.36, 16), brassMat);
    scalePillar.position.y = 0.22;
    scaleGroup.add(scalePillar);

    const scaleBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 12), brassMat);
    scaleBeam.rotation.z = Math.PI / 2;
    scaleBeam.position.y = 0.39;
    scaleGroup.add(scaleBeam);

    const panGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.085, 0.012),
        new THREE.Vector2(0.1, 0.04),
      ],
      24
    );
    const panLeft = new THREE.Mesh(panGeo, brassMat);
    panLeft.position.set(-0.2, 0.22, 0);
    const panRight = new THREE.Mesh(panGeo, brassMat);
    panRight.position.set(0.2, 0.22, 0);
    scaleGroup.add(panLeft, panRight);
    counterGroup.add(scaleGroup);

    // =========================================================================
    // SUBJECT 2: Composite Kirana Inventory Shelf Rack (9+ parts)
    // =========================================================================
    const shelfGroup = new THREE.Group();
    shelfGroup.position.set(1.35, 0, -1.35);
    scene.add(shelfGroup);

    const rackPostGeo = new THREE.BoxGeometry(0.07, 2.25, 0.07);
    const postPositions: Array<[number, number]> = [
      [-1.35, -0.34],
      [1.35, -0.34],
      [-1.35, 0.34],
      [1.35, 0.34],
    ];
    for (const [px, pz] of postPositions) {
      const post = new THREE.Mesh(rackPostGeo, navyAccentMat);
      post.position.set(px, 1.125, pz);
      post.castShadow = true;
      shelfGroup.add(post);
    }

    const shelfHeights = [0.22, 0.85, 1.48, 2.1];
    const shelfPlankGeo = new THREE.BoxGeometry(2.76, 0.045, 0.74);
    for (const sy of shelfHeights) {
      const plank = new THREE.Mesh(shelfPlankGeo, woodMat);
      plank.position.set(0, sy, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      shelfGroup.add(plank);
    }

    // Procedural Rice Sack (LatheGeometry) on bottom shelf
    const sackTex = createLabelCanvasTexture('SONA MASOORI', '25 KG RICE', '#f8fafc', '#0b1f3a', maxAnisoRef.current);
    const sackMat = new THREE.MeshStandardMaterial({
      map: sackTex,
      roughness: 0.85,
      metalness: 0.02,
    });
    const sackGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.26, 0.04),
        new THREE.Vector2(0.28, 0.25),
        new THREE.Vector2(0.22, 0.45),
        new THREE.Vector2(0.08, 0.52),
        new THREE.Vector2(0, 0.52),
      ],
      24
    );
    for (let i = 0; i < 3; i++) {
      const sack = new THREE.Mesh(sackGeo, sackMat);
      sack.position.set(-0.92 + i * 0.58, 0.245, 0);
      sack.scale.set(1, 1, 0.75);
      sack.castShadow = true;
      shelfGroup.add(sack);
    }

    // Oil Tins + Biscuit Cartons on middle shelf
    const oilTex = createLabelCanvasTexture('SUNFLOWER OIL', '15L TIN', '#fef3c7', '#d97706', maxAnisoRef.current);
    const oilMat = new THREE.MeshStandardMaterial({
      map: oilTex,
      roughness: 0.35,
      metalness: 0.65,
    });
    for (let i = 0; i < 3; i++) {
      const tin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.28), oilMat);
      tin.position.set(-0.95 + i * 0.36, 1.08, 0);
      tin.castShadow = true;
      shelfGroup.add(tin);
    }

    const biscuitTex = createLabelCanvasTexture('PARLE-G GOLD', 'BISCUITS', '#fef08a', '#dc2626', maxAnisoRef.current);
    const biscuitMat = new THREE.MeshStandardMaterial({
      map: biscuitTex,
      roughness: 0.55,
      metalness: 0.05,
    });
    for (let i = 0; i < 4; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.34), biscuitMat);
      box.position.set(0.22 + i * 0.29, 0.985, 0);
      box.castShadow = true;
      shelfGroup.add(box);
    }

    // Glass Spice Jars with Brass Lids on upper shelf
    const jarGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xfef9c3,
      roughness: 0.12,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.85,
    });
    const jarGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.3, 20);
    const lidGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.045, 20);
    for (let i = 0; i < 6; i++) {
      const jar = new THREE.Mesh(jarGeo, jarGlassMat);
      jar.position.set(-1.0 + i * 0.4, 1.655, 0);
      const lid = new THREE.Mesh(lidGeo, brassMat);
      lid.position.set(-1.0 + i * 0.4, 1.82, 0);
      shelfGroup.add(jar, lid);
    }

    // Low-stock indicator beacon on shelf top based on real inventory
    const lowStockCount = products.filter(
      (p) => Number(p.quantity) <= Number(p.minStockLevel)
    ).length;
    const beaconMat = new THREE.MeshStandardMaterial({
      color: lowStockCount > 0 ? 0xf59e0b : 0x16a34a,
      emissive: lowStockCount > 0 ? 0xf59e0b : 0x16a34a,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    const shelfBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.08), beaconMat);
    shelfBeacon.position.set(0, 2.16, 0.32);
    shelfGroup.add(shelfBeacon);

    // =========================================================================
    // SUBJECT 3: Animated 3D Kirana Shopkeeper Character & Storefront Signboard
    // =========================================================================
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd99b66,
      roughness: 0.6,
      metalness: 0.05,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.65,
      metalness: 0.05,
    });
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.75,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.8,
      metalness: 0.05,
    });

    const shopkeeperGroup = new THREE.Group();
    shopkeeperGroup.position.set(-0.65, 0, -0.45);
    scene.add(shopkeeperGroup);

    const legsMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.72, 16), navyAccentMat);
    legsMesh.position.y = 0.36;
    legsMesh.castShadow = true;
    shopkeeperGroup.add(legsMesh);

    const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.56, 20), shirtMat);
    torsoMesh.position.y = 1.0;
    torsoMesh.castShadow = true;
    shopkeeperGroup.add(torsoMesh);

    const apronMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.05), apronMat);
    apronMesh.position.set(0, 0.96, 0.2);
    shopkeeperGroup.add(apronMesh);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), skinMat);
    headMesh.position.y = 1.44;
    headMesh.castShadow = true;
    shopkeeperGroup.add(headMesh);

    const hairMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
      hairMat
    );
    hairMesh.position.y = 1.46;
    shopkeeperGroup.add(hairMesh);

    const leftArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 12), shirtMat);
    leftArmMesh.position.set(-0.26, 1.02, 0.08);
    leftArmMesh.rotation.z = 0.35;
    leftArmMesh.rotation.x = -0.3;
    shopkeeperGroup.add(leftArmMesh);

    const waveArmPivot = new THREE.Group();
    waveArmPivot.position.set(0.24, 1.2, 0.04);
    const rightArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 12), shirtMat);
    rightArmMesh.position.set(0.12, 0.14, 0.05);
    rightArmMesh.rotation.z = -0.75;
    const rightHandMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 14), skinMat);
    rightHandMesh.position.set(0.26, 0.28, 0.08);
    waveArmPivot.add(rightArmMesh, rightHandMesh);
    shopkeeperGroup.add(waveArmPivot);

    // Overhead Storefront Signboard
    const signTex = createShopSignboardTexture(shopName, maxAnisoRef.current);
    const signBoardGroup = new THREE.Group();
    signBoardGroup.position.set(0.2, 2.75, -1.65);
    const signBacking = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 0.1), navyAccentMat);
    signBacking.castShadow = true;
    const signFrontMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const signFace = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.78), signFrontMat);
    signFace.position.z = 0.055;
    signBoardGroup.add(signBacking, signFace);
    scene.add(signBoardGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const explodableMeshes: Array<THREE.Object3D> = [
      counterTop,
      pedestal,
      voiceRing,
      posStand,
      posHousing,
      scaleGroup,
    ];

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let currentExplode = 0;
    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // Smooth damped camera preset transitions
      if (stateRef.current.transitionActive && !stateRef.current.userControlling) {
        const view = PRESET_VIEWS[stateRef.current.cameraPreset];
        _targetCam.set(...view.pos);
        _targetLook.set(...view.target);
        const alpha = 1 - Math.exp(-5.5 * dt);
        camera.position.lerp(_targetCam, alpha);
        controls.target.lerp(_targetLook, alpha);
        if (camera.position.distanceTo(_targetCam) < 0.02) {
          stateRef.current.transitionActive = false;
        }
      }

      // Smooth exploded-view layer separation
      currentExplode = THREE.MathUtils.damp(currentExplode, stateRef.current.explodeFactor, 6, dt);
      for (const obj of explodableMeshes) {
        const baseY = obj.userData.baseY as number;
        const offset = obj.userData.explodeOffset as number;
        obj.position.y = baseY + currentExplode * offset;
      }
      drawerMesh.position.z = (drawerMesh.userData.baseZ as number) + currentExplode * 0.35;
      drawerHandle.position.z = (drawerHandle.userData.baseZ as number) + currentExplode * 0.35;

      // Voice ring acoustic reaction
      const isVoice = stateRef.current.voiceActive;
      const ringScale = isVoice ? 1 + Math.sin(elapsed * 7) * 0.08 : 1 + Math.sin(elapsed * 2) * 0.015;
      voiceRing.scale.set(ringScale, ringScale, 1);
      voiceRingMat.emissiveIntensity = isVoice ? 2.6 + Math.sin(elapsed * 8) * 0.8 : 1.1;
      voiceRingMat.color.setHex(isVoice ? 0xa855f7 : 0x38bdf8);
      voiceRingMat.emissive.setHex(isVoice ? 0x7c3aed : 0x0ea5e9);

      // Gentle balance scale oscillation + friendly waving shopkeeper
      scaleBeam.rotation.y = Math.sin(elapsed * 1.1) * 0.06;
      waveArmPivot.rotation.z = Math.sin(elapsed * 2.8) * 0.28;
      shopkeeperGroup.position.y = Math.sin(elapsed * 1.6) * 0.015;

      // Smooth lighting preset interpolation
      const isEvening = stateRef.current.lightingPreset === 'evening';
      const targetBg = isEvening ? eveningBg : morningBg;
      (scene.background as THREE.Color).lerp(targetBg, 1 - Math.exp(-4 * dt));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
      }
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, isEvening ? 1.35 : 2.25, 4, dt);
      keyLight.color.setHex(isEvening ? 0xffedd5 : 0xfff1db);
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, isEvening ? 0.5 : 0.85, 4, dt);

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      floorTex.dispose();
      shadowTex.dispose();
      sackTex.dispose();
      oilTex.dispose();
      biscuitTex.dispose();
      posTex.dispose();
      signTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className={`relative overflow-hidden select-none ${
        mode === 'hero' ? 'w-full h-screen min-h-[600px]' : 'w-full h-[460px] rounded-xl border border-slate-200 dark:border-slate-800'
      } ${className}`}
    >
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B1F3A] text-white p-6 text-center">
          <p className="text-sm">3D Storefront paused while restoring WebGL context...</p>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock (solid rgba, zero backdrop-filter over WebGL) */}
      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200"
        style={{
          maxWidth: 'min(880px, 94vw)',
          transform: dockCollapsed ? 'translate(-50%, calc(100% - 34px))' : 'translate(-50%, 0)',
        }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="px-3 py-1 rounded-t-lg text-xs font-medium bg-[#0B1F3A] text-slate-100 border border-b-0 border-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {dockCollapsed ? 'Show 3D Controls' : 'Hide Controls'}
        </button>

        <div className="w-full bg-[#0B1F3A]/95 text-white border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-4 shadow-lg">
          <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg">
            <Eye className="w-3.5 h-3.5 text-sky-400 ml-1.5 mr-1" />
            {(['overview', 'counter', 'shelves'] as CameraPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCameraPreset(preset)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cameraPreset === preset
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setLightingPreset('morning')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                lightingPreset === 'morning'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Morning
            </button>
            <button
              type="button"
              onClick={() => setLightingPreset('evening')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                lightingPreset === 'evening'
                  ? 'bg-purple-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Evening
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-200 whitespace-nowrap shrink-0">
            <Layers className="w-3.5 h-3.5 text-sky-400" />
            <span>Explode</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={explodeFactor}
              onChange={(e) => setExplodeFactor(Number(e.target.value))}
              className="w-20 accent-sky-400 cursor-pointer"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
