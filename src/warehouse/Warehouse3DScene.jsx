import React, { useEffect, useRef, useState } from 'react';
import { loadThree } from '../three/loadThree.js';
import { useTheme } from '../hooks/useTheme';

/**
 * Warehouse3DScene — scene Three.js ringan untuk kartu pemilihan gudang.
 * Optimasi: dynamic CDN load, HD DPR cap 2, tone mapping matte, cleanup, WebGL fallback.
 */


function createWallSignTexture(THREE, text, accentColor, bgColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 176;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 10;
  ctx.strokeStyle = accentColor;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = accentColor;
  ctx.fillRect(26, 34, 14, canvas.height - 68);
  ctx.fillRect(canvas.width - 40, 34, 14, canvas.height - 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 52px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.anisotropy = 4;
  return texture;
}

function createGableRoof(THREE, width, height, depth, color) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(0, height);
  shape.lineTo(width / 2, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    steps: 1, depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1,
  });
  geometry.center();
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02 });
  return new THREE.Mesh(geometry, material);
}

function disposeObject(obj) {
  if (!obj) return;
  if (obj.geometry) obj.geometry.dispose();
  if (obj.material) {
    if (Array.isArray(obj.material)) {
      obj.material.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    } else {
      if (obj.material.map) obj.material.map.dispose();
      obj.material.dispose();
    }
  }
  if (obj.children) obj.children.forEach(disposeObject);
}


function createOperator(THREE, type, activity, x, z, phase, palette) {
  const worker = new THREE.Group();
  const cold = type === 'back';
  const uniform = new THREE.MeshStandardMaterial({ color: palette.uniform, roughness: 0.58, metalness: 0.08 });
  const vest = new THREE.MeshStandardMaterial({ color: palette.vest, roughness: 0.56, metalness: 0.04 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd7a27d, roughness: 0.82 });
  const dark = new THREE.MeshStandardMaterial({ color: palette.dark, roughness: 0.72, metalness: 0.04 });
  const helmet = new THREE.MeshStandardMaterial({ color: cold ? palette.coldLight : palette.floor, roughness: 0.52, metalness: 0.12 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.43, 0.22), uniform);
  torso.position.y = 0.69; torso.castShadow = true; worker.add(torso);
  const safetyVest = new THREE.Mesh(new THREE.BoxGeometry(0.355, 0.25, 0.232), vest);
  safetyVest.position.set(0, 0.69, 0.012); worker.add(safetyVest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skin);
  head.position.y = 1.02; head.castShadow = true; worker.add(head);
  const hardHat = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), helmet);
  hardHat.position.y = 1.08; worker.add(hardHat);
  const arms = [];
  [-1, 1].forEach((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.22, 0.84, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.29, 7), uniform);
    upper.position.y = -0.15; upper.rotation.z = side * -0.12; arm.add(upper);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.25, 7), vest);
    forearm.position.set(side * -0.025, -0.38, 0.035); arm.add(forearm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), skin);
    hand.position.set(side * -0.025, -0.52, 0.045); arm.add(hand);
    worker.add(arm); arms.push(arm);
  });
  const legs = [];
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.095, 0.49, 0);
    const trouser = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.34, 7), dark);
    trouser.position.y = -0.17; leg.add(trouser);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.2), dark);
    boot.position.set(0, -0.36, 0.045); leg.add(boot);
    worker.add(leg); legs.push(leg);
  });
  worker.position.set(x, 0.02, z);
  worker.scale.setScalar(0.52);
  worker.userData = { activity, phase, arms, legs, baseY: 0.02 };
  return worker;
}

function addOperators(THREE, root, type, palette) {
  const operators = new THREE.Group();
  const jobs = type === 'front'
    ? [
      { activity: 'walk', x: -1.55, z: 2.12, phase: 0 },
      { activity: 'scan', x: -0.48, z: 2.2, phase: 2.1 },
      { activity: 'lift', x: 0.58, z: 2.12, phase: 4.2 },
    ]
    : [
      { activity: 'stock', x: -1.55, z: 2.12, phase: 0.8 },
      { activity: 'check', x: -0.48, z: 2.2, phase: 2.8 },
      { activity: 'move', x: 0.58, z: 2.12, phase: 4.8 },
    ];
  jobs.forEach((job) => operators.add(createOperator(THREE, type, job.activity, job.x, job.z, job.phase, palette)));
  root.add(operators);
  return operators;
}

function animateOperators(operators, time) {
  if (!operators) return;
  operators.children.forEach((worker) => {
    const { activity, phase, arms, legs } = worker.userData;
    const t = time + phase;
    const wave = Math.sin(t * 2.2);
    worker.position.y = worker.userData.baseY + Math.abs(Math.sin(t * 2.2)) * (activity === 'walk' || activity === 'move' ? 0.035 : 0.012);
    worker.rotation.y = activity === 'scan' || activity === 'check' ? Math.sin(t * 0.65) * 0.12 : Math.sin(t * 0.45) * 0.08;
    if (activity === 'walk' || activity === 'move') {
      legs[0].rotation.x = wave * 0.48; legs[1].rotation.x = -wave * 0.48;
      arms[0].rotation.x = -wave * 0.32; arms[1].rotation.x = wave * 0.32;
    } else if (activity === 'scan' || activity === 'check') {
      arms[0].rotation.x = -0.72 + Math.sin(t * 1.8) * 0.08;
      arms[1].rotation.x = -0.42 + Math.sin(t * 1.5) * 0.1;
      arms[1].rotation.z = -0.22;
      legs.forEach((leg) => { leg.rotation.x = Math.sin(t * 1.1) * 0.035; });
    } else if (activity === 'stock') {
      arms[0].rotation.x = -1.05 + Math.sin(t * 1.25) * 0.12;
      arms[1].rotation.x = -0.35 + Math.sin(t * 1.7) * 0.1;
      arms[0].rotation.z = 0.18;
      legs.forEach((leg) => { leg.rotation.x = Math.sin(t * 1.1) * 0.035; });
    } else {
      arms[0].rotation.x = -0.95 + Math.sin(t * 1.5) * 0.2;
      arms[1].rotation.x = -0.95 - Math.sin(t * 1.5) * 0.2;
      legs.forEach((leg) => { leg.rotation.x = Math.sin(t * 1.4) * 0.07; });
    }
  });
}

function getWarehouseScenePalette(type, theme) {
  const themes = {
    soft_light: { page: 0xfff7f0, wall: 0xfff5ec, roof: 0x0f8a7c, frontTrim: 0x08796f, backTrim: 0x2476b8, frontVest: 0xff9b42, backVest: 0x4aa8ef, frontGlow: 0x16b99f, backGlow: 0x4ba9f5, platform: 0xc8d5d4, floor: 0xf3e6d8, line: '#19bba6', frontBg: '#073f3b', backBg: '#103b68', dark: 0x29434a, frame: 0x90aeb1, cargo: 0xd86b37, cargoLight: 0xf28b42, coldBox: 0x2b83d8, coldLight: 0x77c6ff, mist: 0x8edbff },
    deep_ocean: { page: 0x0a2542, wall: 0x16466d, roof: 0x2b8ed1, frontTrim: 0x12a99a, backTrim: 0x279ce2, frontVest: 0xffb34d, backVest: 0x64d4ff, frontGlow: 0x4be0c5, backGlow: 0x7ad9ff, platform: 0x315a7a, floor: 0x1b4c70, line: '#6de7ff', frontBg: '#073b48', backBg: '#082f58', dark: 0x102c49, frame: 0x4b9bd1, cargo: 0xf0783d, cargoLight: 0xffa24f, coldBox: 0x258bd8, coldLight: 0x8adfff, mist: 0x8de7ff },
    graphite_titanium: { page: 0x20252e, wall: 0x424b58, roof: 0xc9953e, frontTrim: 0xd5a33f, backTrim: 0x8ba5b7, frontVest: 0xf2bd5c, backVest: 0x8eb6cf, frontGlow: 0xf0c15c, backGlow: 0x9ac5dd, platform: 0x626e7b, floor: 0x323b47, line: '#f3cb72', frontBg: '#493313', backBg: '#263c4c', dark: 0x202b37, frame: 0x9aa8b7, cargo: 0xb96a3d, cargoLight: 0xd88b4e, coldBox: 0x668da9, coldLight: 0xa9c7d9, mist: 0xb5d9eb },
  };
  const palette = themes[theme] || themes.soft_light;
  const cold = type === 'back';
  return { ...palette, uniform: cold ? palette.backTrim : palette.frontTrim, vest: cold ? palette.backVest : palette.frontVest, accent: cold ? palette.backGlow : palette.frontGlow, trim: cold ? palette.backTrim : palette.frontTrim, signAccent: palette.line, signBg: cold ? palette.backBg : palette.frontBg };
}

function buildScene(type, container, THREE, reducedMotion = false, onFallback = null, theme = 'soft_light') {
  const palette = getWarehouseScenePalette(type, theme);
  const width = container.clientWidth || 320;
  const height = container.clientHeight || 200;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, width / height, 0.1, 100);
  camera.position.set(0, 2.72, 8.1);
  camera.lookAt(0, 1.48, 0);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // graphite_titanium needs higher exposure so walls stay readable
  const isDarkTheme = theme === 'graphite_titanium';
  renderer.toneMappingExposure = isDarkTheme ? 1.42 : 1.22;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // Avoid using the dark floor color as ambient in graphite (was too dim)
  const ambientColor = isDarkTheme ? 0x6b7585 : palette.floor;
  const ambientIntensity = isDarkTheme ? 1.18 : 0.9;
  const ambient = new THREE.AmbientLight(ambientColor, ambientIntensity);
  scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0xffffff, palette.dark, isDarkTheme ? 1.22 : 1.05);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(isDarkTheme ? 0xc8d0dc : palette.floor, isDarkTheme ? 1.72 : 1.55);
  dir.position.set(type === 'front' ? 5 : -5, 8.5, 6.5);
  dir.castShadow = true;
  dir.shadow.mapSize.width = 512;
  dir.shadow.mapSize.height = 512;
  scene.add(dir);
  const rim = new THREE.DirectionalLight(palette.accent, isDarkTheme ? 0.95 : 0.82);
  rim.position.set(type === 'front' ? -5 : 5, 4, -4);
  scene.add(rim);
  // Soft front fill so wall faces stay visible in dark theme
  if (isDarkTheme) {
    const fill = new THREE.DirectionalLight(0xb0bac8, 0.55);
    fill.position.set(0, 3.2, 7.5);
    scene.add(fill);
  }

  const root = new THREE.Group();
  scene.add(root);
  const operators = addOperators(THREE, root, type, palette);

  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.55, 0.2, 32),
    new THREE.MeshStandardMaterial({ color: palette.platform, roughness: 0.72, metalness: 0.12 })
  );
  platform.position.y = -0.1;
  platform.receiveShadow = true;
  root.add(platform);

  const innerFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(3.32, 3.32, 0.04, 32),
    new THREE.MeshStandardMaterial({ color: palette.floor, roughness: 0.7 })
  );
  innerFloor.position.y = 0.01;
  innerFloor.receiveShadow = true;
  root.add(innerFloor);

  const wallColor = palette.wall;
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 2.05, 2.7),
    new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82, metalness: 0.01 })
  );
  wall.position.set(0, 1.025, 0);
  wall.castShadow = true;
  wall.receiveShadow = true;
  root.add(wall);

  const trimColor = palette.trim;
  const baseTrim = new THREE.Mesh(
    new THREE.BoxGeometry(4.48, 0.18, 2.78),
    new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.45 })
  );
  baseTrim.position.set(0, 0.09, 0);
  root.add(baseTrim);

  const roofColor = palette.roof;
  const roof = createGableRoof(THREE, 4.36, 0.95, 2.68, roofColor);
  roof.position.set(0, 2.52, 0);
  root.add(roof);

  const signText = type === 'front' ? 'GUDANG PUSAT 69 DEPAN' : 'GUDANG PUSAT 69 BELAKANG';
  const accent = palette.signAccent;
  const bg = palette.signBg;
  const signTex = createWallSignTexture(THREE, signText, accent, bg);
  const signMat = [
    new THREE.MeshStandardMaterial({ color: trimColor }),
    new THREE.MeshStandardMaterial({ color: trimColor }),
    new THREE.MeshStandardMaterial({ color: trimColor }),
    new THREE.MeshStandardMaterial({ color: trimColor }),
    signTex ? new THREE.MeshBasicMaterial({ map: signTex }) : new THREE.MeshStandardMaterial({ color: trimColor }),
    new THREE.MeshStandardMaterial({ color: palette.signBg }),
  ];
  const sign = new THREE.Mesh(new THREE.BoxGeometry(type === 'front' ? 3.85 : 3.95, 0.62, 0.14), signMat);
  sign.position.set(0, 1.98, 1.46);
  root.add(sign);

  let trolleyGroup = null, shutterGroup = null, beacon = null;

  if (type === 'front') {
    const doorFrameMat = new THREE.MeshStandardMaterial({ color: palette.frame, roughness: 0.72, metalness: 0.12 });
    // Z pushed forward past wall front face (z≈1.35) to eliminate z-fighting
    const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.48, 0.1), doorFrameMat);
    leftFrame.position.set(-1.05, 0.78, 1.40);
    root.add(leftFrame);
    shutterGroup = new THREE.Group();
    shutterGroup.position.set(-1.05, 0.78, 1.43);
    const shutterMat = new THREE.MeshStandardMaterial({ color: palette.frontTrim, roughness: 0.62, metalness: 0.08 });
    for (let i = 0; i < 6; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.18, 0.05), shutterMat);
      slat.position.y = -0.52 + i * 0.21;
      shutterGroup.add(slat);
    }
    root.add(shutterGroup);
    const rightFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.48, 0.1), doorFrameMat);
    rightFrame.position.set(1.05, 0.78, 1.40);
    root.add(rightFrame);
    const rightDoorInnerMat = new THREE.MeshStandardMaterial({ color: palette.floor, roughness: 0.58 });
    rightDoorInnerMat.polygonOffset = true;
    rightDoorInnerMat.polygonOffsetFactor = -1;
    rightDoorInnerMat.polygonOffsetUnits = -1;
    const rightDoorInner = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.34, 0.08), rightDoorInnerMat);
    rightDoorInner.position.set(1.05, 0.74, 1.44);
    root.add(rightDoorInner);
    const boxMat1 = new THREE.MeshStandardMaterial({ color: palette.cargo, roughness: 0.58 });
    const boxMat2 = new THREE.MeshStandardMaterial({ color: palette.cargoLight, roughness: 0.58 });
    const cargo1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.48), boxMat1);
    cargo1.position.set(-1.18, 0.26, 1.72); cargo1.castShadow = true; root.add(cargo1);
    const cargo2 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.42, 0.46), boxMat2);
    cargo2.position.set(-0.62, 0.24, 1.74); cargo2.castShadow = true; root.add(cargo2);
    trolleyGroup = new THREE.Group();
    const trolleyBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.42), new THREE.MeshStandardMaterial({ color: palette.frontGlow, metalness: 0.16, roughness: 0.62 }));
    trolleyBase.position.y = 0.12; trolleyGroup.add(trolleyBase);
    const trolleyHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 0.36), new THREE.MeshStandardMaterial({ color: palette.frontTrim, metalness: 0.5 }));
    trolleyHandle.position.set(0.22, 0.44, 0); trolleyGroup.add(trolleyHandle);
    const trolleyBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.34), boxMat2);
    trolleyBox.position.set(-0.04, 0.32, 0); trolleyBox.castShadow = true; trolleyGroup.add(trolleyBox);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
    [[-0.18, 0.16], [0.18, 0.16], [-0.18, -0.16], [0.18, -0.16]].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), wheelMat);
      wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.06, wz); trolleyGroup.add(wheel);
    });
    trolleyGroup.position.set(0.75, 0, 1.82); root.add(trolleyGroup);
    beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), new THREE.MeshBasicMaterial({ color: 0x10b981 }));
    beacon.position.set(-1.95, 1.75, 1.38); root.add(beacon);
  } else {
    const frameMat = new THREE.MeshStandardMaterial({ color: palette.frame, roughness: 0.62, metalness: 0.1 });
    // Z pushed forward past wall front face to avoid z-fighting
    const leftChamber = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.48, 0.12), frameMat);
    leftChamber.position.set(-1.05, 0.78, 1.40); root.add(leftChamber);
    const coldGlass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.32, 0.08), new THREE.MeshStandardMaterial({ color: palette.coldLight, emissive: palette.backGlow, emissiveIntensity: 0.16, roughness: 0.62 }));
    coldGlass.position.set(-1.05, 0.78, 1.43); root.add(coldGlass);
    const coldBoxMat = new THREE.MeshStandardMaterial({ color: palette.coldBox, roughness: 0.42, metalness: 0.08 });
    [[-1.28, 0.55], [-0.82, 0.55], [-1.28, 0.98], [-0.82, 0.98]].forEach(([bx, by]) => {
      const pkg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.12), coldBoxMat);
      pkg.position.set(bx, by, 1.38); root.add(pkg);
    });
    const rackGroup = new THREE.Group(); rackGroup.position.set(1.05, 0.76, 1.42);
    const rackBarMat = new THREE.MeshStandardMaterial({ color: palette.backTrim, metalness: 0.18, roughness: 0.62 });
    [-0.58, 0, 0.58].forEach((rx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.42, 0.24), rackBarMat);
      post.position.set(rx, 0, 0); rackGroup.add(post);
    });
    const chillPackMat = new THREE.MeshStandardMaterial({ color: palette.coldLight, roughness: 0.42, metalness: 0.06 });
    [-0.42, 0.04, 0.48].forEach((ry, idx) => {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.05, 0.28), rackBarMat);
      shelf.position.set(0, ry, 0); rackGroup.add(shelf);
      if (idx < 2) {
        [-0.28, 0.28].forEach((px) => {
          const chillBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.24), chillPackMat);
          chillBox.position.set(px, ry + 0.17, 0.02); rackGroup.add(chillBox);
        });
      }
    });
    root.add(rackGroup);
    const snowflakeGroup = new THREE.Group(); snowflakeGroup.position.set(1.62, 3.05, 1.45);
    const snowMat = new THREE.MeshStandardMaterial({ color: palette.backGlow, emissive: palette.backGlow, emissiveIntensity: 0.2, roughness: 0.58 });
    for (let a = 0; a < 3; a++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), snowMat);
      blade.rotation.z = (a * Math.PI) / 3; snowflakeGroup.add(blade);
    }
    root.add(snowflakeGroup); root.userData.snowflakeGroup = snowflakeGroup;
    const mistParticles = [];
    const mistGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const mistMat = new THREE.MeshBasicMaterial({ color: palette.mist, transparent: true, opacity: 0.28, depthWrite: false });
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(mistGeo, mistMat);
      p.position.set((Math.random() - 0.5) * 3.4, 0.3 + Math.random() * 1.3, 1.45 + Math.random() * 0.4);
      p.userData = { speed: 0.25 + Math.random() * 0.35, offset: Math.random() * Math.PI * 2 };
      root.add(p); mistParticles.push(p);
    }
    root.userData.mistParticles = mistParticles;
  }

  let isDragging = false, hasDragged = false, startX = 0, prevX = 0, targetRotY = -0.22, autoDir = 1;
  const canvas = renderer.domElement;
  canvas.classList.add('warehouse-3d-renderer');
  canvas.style.touchAction = 'pan-y';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('tabindex', '0');
  canvas.setAttribute('aria-label', type === 'front' ? 'Ilustrasi 3D Gudang Depan. Geser atau gunakan tombol panah untuk memutar.' : 'Ilustrasi 3D cold storage Gudang Belakang. Geser atau gunakan tombol panah untuk memutar.');
  const onPointerDown = (event) => {
    isDragging = true;
    hasDragged = false;
    startX = prevX = event.clientX;
    canvas.dataset.dragged = 'false';
    try { canvas.setPointerCapture?.(event.pointerId); } catch (_) {}
  };
  const onPointerMove = (event) => {
    if (!isDragging) return;
    if (Math.abs(event.clientX - startX) > 6) {
      hasDragged = true;
      canvas.dataset.dragged = 'true';
    }
    targetRotY += (event.clientX - prevX) * 0.012;
    prevX = event.clientX;
    if (reducedMotion) renderFrame();
  };
  const onPointerUp = () => {
    isDragging = false;
    if (hasDragged) {
      canvas.dataset.dragged = 'true';
      window.setTimeout(() => { canvas.dataset.dragged = 'false'; }, 350);
      renderFrame();
    }
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onPointerUp);

  const resizeRenderer = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (w > 0 && h > 0) { camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); }
  };
  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resizeRenderer);
    resizeObserver.observe(container);
  } else {
    window.addEventListener('resize', resizeRenderer);
  }
  resizeRenderer();

  let animId = 0;
  let disposed = false;
  const clock = new THREE.Clock();
  const renderFrame = () => {
    if (disposed) return;
    const t = reducedMotion ? 0 : clock.getElapsedTime();
    if (!isDragging && !reducedMotion) {
      targetRotY += 0.0018 * autoDir;
      if (targetRotY > 0.32) autoDir = -1;
      if (targetRotY < -0.32) autoDir = 1;
    }
    root.rotation.y += (targetRotY - root.rotation.y) * (reducedMotion ? 1 : 0.1);
    if (!reducedMotion) {
      animateOperators(operators, t);
      if (type === 'front') {
        if (trolleyGroup) trolleyGroup.position.x = 0.75 + Math.sin(t * 1.3) * 0.55;
        if (shutterGroup) shutterGroup.position.y = 0.78 + Math.sin(t * 1.1) * 0.03;
        if (beacon) beacon.scale.setScalar(0.9 + Math.sin(t * 4.5) * 0.18);
      } else {
        if (root.userData.snowflakeGroup) root.userData.snowflakeGroup.rotation.z = t * 1.4;
        if (root.userData.mistParticles) {
          root.userData.mistParticles.forEach((p) => {
            p.position.y += 0.0035 * p.userData.speed;
            p.position.x += Math.sin(t * 1.3 + p.userData.offset) * 0.0015;
            if (p.position.y > 1.8) p.position.y = 0.25;
          });
        }
      }
    }
    renderer.render(scene, camera);
  };
  function animate() {
    animId = 0;
    if (disposed || document.hidden || reducedMotion) return;
    renderFrame();
    animId = requestAnimationFrame(animate);
  }
  const startLoop = () => {
    if (!reducedMotion && !document.hidden && !animId && !disposed) {
      animId = requestAnimationFrame(animate);
    }
  };
  const stopLoop = () => {
    if (animId) cancelAnimationFrame(animId);
    animId = 0;
  };
  const onVisibilityChange = () => {
    if (document.hidden) stopLoop();
    else startLoop();
  };
  const onPointerEnter = () => {
    if (!reducedMotion) targetRotY += 0.12;
    startLoop();
    renderFrame();
  };
  const onPointerLeave = () => {
    if (!reducedMotion) targetRotY = 0;
    renderFrame();
  };
  const onKeyDown = (event) => {
    const step = event.shiftKey ? 0.3 : 0.16;
    if (event.key === 'ArrowLeft') targetRotY -= step;
    else if (event.key === 'ArrowRight') targetRotY += step;
    else return;
    event.preventDefault();
    renderFrame();
  };
  const onContextLost = (event) => {
    event.preventDefault();
    stopLoop();
    disposed = true;
    onFallback?.();
  };
  canvas.addEventListener('pointerenter', onPointerEnter);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('focus', onPointerEnter);
  canvas.addEventListener('blur', onPointerLeave);
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  document.addEventListener('visibilitychange', onVisibilityChange);
  renderFrame();
  startLoop();

  return () => {
    disposed = true;
    stopLoop();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    canvas.removeEventListener('pointerenter', onPointerEnter);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('focus', onPointerEnter);
    canvas.removeEventListener('blur', onPointerLeave);
    canvas.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('webglcontextlost', onContextLost, false);
    if (resizeObserver) resizeObserver.disconnect();
    else window.removeEventListener('resize', resizeRenderer);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('lostpointercapture', onPointerUp);
    disposeObject(root);
    renderer.dispose();
    renderer.forceContextLoss?.();
    if (renderer.domElement?.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  };
}

export default function Warehouse3DScene({ type = 'front', className = '', onFallback }) {
  const containerRef = useRef(null);
  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;
  const [failed, setFailed] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let cleanup = null;
    let cancelled = false;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) { setFailed(true); onFallbackRef.current?.(); return undefined; }
    } catch (_) { setFailed(true); onFallbackRef.current?.(); return undefined; }

    loadThree()
      .then((THREE) => {
        if (cancelled || !containerRef.current) return;
        cleanup = buildScene(type, containerRef.current, THREE, reducedMotion, () => {
          cleanup?.();
          cleanup = null;
          if (!cancelled) { setFailed(true); onFallbackRef.current?.(); }
        }, theme);
      })
      .catch(() => { if (!cancelled) { setFailed(true); onFallbackRef.current?.(); } });

    return () => { cancelled = true; if (cleanup) cleanup(); };
  }, [type, theme]);

  if (failed) {
    return (
      <div className={`warehouse-3d-fallback ${className}`} data-type={type} data-testid="warehouse-3d-fallback" role="img" aria-label={type === 'back' ? 'Ilustrasi cold storage' : 'Ilustrasi gudang depan'}>
        <svg viewBox="0 0 180 100" aria-hidden="true" focusable="false"><path d="M16 40 90 10l74 30v49H16z" fill="none" stroke="currentColor" strokeWidth="3"/><path d="m10 41 80-34 80 34" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round"/><path d="M34 52h43v37H34zM100 52h47v37h-47z" fill="currentColor" opacity=".18" stroke="currentColor" strokeWidth="2"/><path d="M42 61h27M42 70h27M42 79h27M108 62h30M108 72h30M108 82h30" stroke="currentColor" strokeWidth="2"/></svg>
        <span>{type === 'back' ? 'Ilustrasi cold storage' : 'Ilustrasi gudang depan'}</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`warehouse-3d-canvas ${className}`}
      data-type={type}
      style={{ width: '100%', height: '100%', touchAction: 'none', cursor: 'grab' }}
      role="group"
      aria-label={type === 'back' ? 'Tampilan 3D Gudang Belakang' : 'Tampilan 3D Gudang Depan'}
    />
  );
}
