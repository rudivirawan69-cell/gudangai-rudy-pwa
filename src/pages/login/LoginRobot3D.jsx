import React, { useEffect, useRef, useState } from 'react';
import './login-robot.css';
import { loadThree } from '../../three/loadThree.js';


function makeBadgeTexture(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.clearRect(0, 0, 512, 512);
  context.beginPath();
  context.arc(256, 256, 236, 0, Math.PI * 2);
  context.fillStyle = '#073b43';
  context.fill();
  context.lineWidth = 18;
  context.strokeStyle = '#7fffee';
  context.stroke();
  context.beginPath();
  context.arc(256, 256, 205, 0, Math.PI * 2);
  context.lineWidth = 5;
  context.strokeStyle = 'rgba(127,255,238,.65)';
  context.stroke();
  context.fillStyle = '#d8fffa';
  context.shadowColor = '#37f5df';
  context.shadowBlur = 28;
  context.font = '900 190px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('69', 256, 265);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function addRobotPart(THREE, parent, geometry, material, position, scale, rotation) {
  const part = new THREE.Mesh(geometry, material);
  if (position) part.position.set(...position);
  if (scale) part.scale.set(...scale);
  if (rotation) part.rotation.set(...rotation);
  part.castShadow = true;
  part.receiveShadow = true;
  parent.add(part);
  return part;
}

function buildRubee(THREE, scene) {
  const pearl = new THREE.MeshStandardMaterial({ color: 0xf1f7f4, metalness: .55, roughness: .22 });
  const teal = new THREE.MeshStandardMaterial({ color: 0x087d7b, metalness: .72, roughness: .3 });
  const deepTeal = new THREE.MeshStandardMaterial({ color: 0x064b53, metalness: .68, roughness: .3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x071820, metalness: .35, roughness: .22 });
  const cyan = new THREE.MeshStandardMaterial({ color: 0x8ffff1, emissive: 0x26f5dc, emissiveIntensity: 3.2, metalness: .1, roughness: .18 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0x8eaeb0, metalness: .92, roughness: .2 });
  const robot = new THREE.Group();
  robot.position.y = -.18;
  const body = new THREE.Group();
  robot.add(body);

  addRobotPart(THREE, body, new THREE.SphereGeometry(.62, 28, 22), teal, [0, -.28, 0], [.78, .78, .55]);
  addRobotPart(THREE, body, new THREE.SphereGeometry(.34, 24, 18), pearl, [0, -.02, .2], [.72, .48, .18]);
  addRobotPart(THREE, body, new THREE.BoxGeometry(.36, .22, .07), deepTeal, [0, -.23, .48], [1, 1, 1]);
  addRobotPart(THREE, body, new THREE.BoxGeometry(.18, .12, .035), cyan, [0, .02, .4]);
  addRobotPart(THREE, body, new THREE.BoxGeometry(.28, .07, .04), pearl, [0, -.47, .39]);

  const chestRing = new THREE.Mesh(new THREE.TorusGeometry(.13, .025, 8, 32), chrome);
  chestRing.position.set(0, -.28, .51);
  body.add(chestRing);

  const head = new THREE.Group();
  head.position.set(0, .76, .03);
  robot.add(head);
  addRobotPart(THREE, head, new THREE.SphereGeometry(.9, 36, 28), pearl, [0, .1, 0], [1.02, .86, .78]);
  addRobotPart(THREE, head, new THREE.SphereGeometry(.76, 36, 24), dark, [0, -.03, .56], [.98, .64, .31]);

  const eyeMeshes = [];
  [-1, 1].forEach((side) => {
    const eye = addRobotPart(THREE, head, new THREE.SphereGeometry(.17, 24, 18), cyan, [side * .32, -.01, .83], [.8, 1.12, .42]);
    eyeMeshes.push(eye);
    addRobotPart(THREE, head, new THREE.SphereGeometry(.075, 18, 14), pearl, [side * .32, -.01, .885], [.65, .75, .25]);
    const ear = new THREE.Group();
    ear.position.set(side * .87, -.05, -.02);
    head.add(ear);
    addRobotPart(THREE, ear, new THREE.CylinderGeometry(.22, .25, .19, 32), deepTeal, [0, 0, 0], null, [0, 0, Math.PI / 2]);
    addRobotPart(THREE, ear, new THREE.TorusGeometry(.18, .035, 10, 32), chrome, [0, 0, .1], null, [0, 0, Math.PI / 2]);
    addRobotPart(THREE, ear, new THREE.SphereGeometry(.09, 20, 16), cyan, [0, 0, .16]);
  });

  addRobotPart(THREE, head, new THREE.BoxGeometry(.24, .1, .08), deepTeal, [0, -.48, .72]);
  addRobotPart(THREE, head, new THREE.BoxGeometry(.12, .045, .025), chrome, [0, -.48, .77]);
  const jaw = new THREE.Group();
  jaw.position.set(0, -.32, .79);
  head.add(jaw);
  addRobotPart(THREE, jaw, new THREE.BoxGeometry(.2, .055, .035), cyan, [0, -.015, .035]);

  const badge = new THREE.Group();
  badge.position.set(0, .72, .69);
  head.add(badge);
  const badgeBacking = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .11, 48), deepTeal);
  badgeBacking.rotation.x = Math.PI / 2;
  badge.add(badgeBacking);
  const badgeTexture = makeBadgeTexture(THREE);
  const badgeFace = new THREE.Mesh(
    new THREE.CircleGeometry(.29, 48),
    new THREE.MeshBasicMaterial({ map: badgeTexture, transparent: true, toneMapped: false }),
  );
  badgeFace.position.z = .065;
  badge.add(badgeFace);
  const badgeRing = new THREE.Mesh(new THREE.TorusGeometry(.34, .025, 10, 48), cyan);
  badgeRing.position.z = .07;
  badge.add(badgeRing);

  const armPivots = [];
  [-1, 1].forEach((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * .48, -.04, .02);
    body.add(arm);
    addRobotPart(THREE, arm, new THREE.SphereGeometry(.22, 22, 18), deepTeal, [side * .05, -.08, 0], [1, 1, .9]);
    addRobotPart(THREE, arm, new THREE.CylinderGeometry(.15, .18, .42, 18), pearl, [side * .09, -.32, .02], null, [0, 0, side * -.18]);
    addRobotPart(THREE, arm, new THREE.TorusGeometry(.15, .035, 8, 24), chrome, [side * .09, -.51, .04], null, [Math.PI / 2, 0, 0]);
    addRobotPart(THREE, arm, new THREE.SphereGeometry(.15, 18, 14), teal, [side * .1, -.62, .05], [.9, .8, .8]);
    armPivots.push(arm);
  });

  const legPivots = [];
  [-1, 1].forEach((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * .22, -.68, .01);
    body.add(leg);
    addRobotPart(THREE, leg, new THREE.CylinderGeometry(.19, .17, .43, 18), pearl, [0, -.22, 0]);
    addRobotPart(THREE, leg, new THREE.SphereGeometry(.2, 18, 14), deepTeal, [0, -.45, .02], [1, .75, 1]);
    addRobotPart(THREE, leg, new THREE.BoxGeometry(.29, .16, .42), teal, [0, -.57, .12]);
    addRobotPart(THREE, leg, new THREE.SphereGeometry(.07, 16, 12), cyan, [0, -.45, .19], [1, 1, .45]);
    legPivots.push(leg);
  });

  const backpack = new THREE.Group();
  backpack.position.set(0, -.3, -.52);
  robot.add(backpack);
  addRobotPart(THREE, backpack, new THREE.BoxGeometry(.55, .75, .34), deepTeal);
  [-1, 1].forEach((side) => {
    addRobotPart(THREE, backpack, new THREE.CylinderGeometry(.1, .13, .46, 18), chrome, [side * .19, -.48, -.02]);
    addRobotPart(THREE, backpack, new THREE.SphereGeometry(.1, 18, 14), cyan, [side * .19, -.72, -.02]);
  });

  scene.add(robot);
  return { robot, head, body, armPivots, legPivots, badgeTexture, eyeMeshes, jaw, cyanMaterial: cyan };
}

function disposeTree(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const attached = Array.isArray(object.material) ? object.material : [object.material];
    attached.filter(Boolean).forEach((material) => {
      materials.add(material);
      Object.values(material).forEach((value) => {
        if (value?.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
}

function RobotFallback({ state = 'idle', speechAmplitude = 0 }) {
  return (
    <svg data-testid="login-robot-fallback" className="login-robot-fallback" data-state={state} style={{ "--rubee-mouth-level": String(0.7 + speechAmplitude * 1.1) }} viewBox="0 0 360 310" role="img" aria-label="Ilustrasi robot Rubee 69">
      <defs>
        <linearGradient id="rubee-shell" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff"/><stop offset=".55" stopColor="#a9c6c7"/><stop offset="1" stopColor="#315d65"/></linearGradient>
        <radialGradient id="rubee-eye"><stop stopColor="#eaffff"/><stop offset=".5" stopColor="#75fff0"/><stop offset="1" stopColor="#16bcae"/></radialGradient>
        <filter id="rubee-glow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <g className="login-robot-fallback__float" strokeLinejoin="round">
        <path d="M180 22 L180 47" stroke="#9ab9b8" strokeWidth="5"/>
        <path d="M144 176 L105 208 L119 236 L153 213 M216 176 L255 208 L241 236 L207 213" fill="url(#rubee-shell)" stroke="#5f898a" strokeWidth="7"/>
        <path d="M156 222 L145 267 L171 281 L183 244 M204 222 L215 267 L189 281 L177 244" fill="url(#rubee-shell)" stroke="#5f898a" strokeWidth="7"/>
        <rect x="143" y="146" width="74" height="90" rx="25" fill="#0c6468" stroke="#b7d9d6" strokeWidth="7"/>
        <rect x="157" y="164" width="46" height="14" rx="6" fill="#bafff3" filter="url(#rubee-glow)"/>
        <path d="M109 73 Q116 18 180 18 Q244 18 251 73 L247 130 Q236 168 180 169 Q124 168 113 130 Z" fill="url(#rubee-shell)" stroke="#d6f1eb" strokeWidth="7"/>
        <path d="M119 87 Q180 56 241 87 L235 129 Q180 159 125 129 Z" fill="#061b25" stroke="#3d7276" strokeWidth="6"/>
        <ellipse data-testid="rubee-eye" className="login-robot-fallback__eye" cx="153" cy="111" rx="13" ry="17" fill="url(#rubee-eye)" filter="url(#rubee-glow)"/>
        <ellipse data-testid="rubee-eye" className="login-robot-fallback__eye" cx="207" cy="111" rx="13" ry="17" fill="url(#rubee-eye)" filter="url(#rubee-glow)"/>
        <path data-testid="rubee-mouth" className="login-robot-fallback__mouth" d="M170 143 Q180 149 190 143" fill="none" stroke="#8ffff1" strokeWidth="5" strokeLinecap="round"/>
        <circle cx="180" cy="53" r="25" fill="#06444c" stroke="#8ffff0" strokeWidth="5" filter="url(#rubee-glow)"/>
        <text x="180" y="61" textAnchor="middle" fill="#dffffa" fontSize="22" fontWeight="900">69</text>
        <circle cx="107" cy="105" r="16" fill="#0b5159" stroke="#b4e9e2" strokeWidth="6"/>
        <circle cx="253" cy="105" r="16" fill="#0b5159" stroke="#b4e9e2" strokeWidth="6"/>
      </g>
    </svg>
  );
}

export default function LoginRobot3D({ lampOn = true, state = 'idle', speechAmplitude = 0 }) {
  const containerRef = useRef(null);
  const sceneApiRef = useRef(null);
  const lampOnRef = useRef(lampOn);
  const stateRef = useRef(state);
  const speechAmplitudeRef = useRef(speechAmplitude);
  const [sceneStatus, setSceneStatus] = useState('loading');
  lampOnRef.current = lampOn;
  stateRef.current = state;
  speechAmplitudeRef.current = speechAmplitude;

  useEffect(() => {
    let disposed = false;
    let frameId = 0;
    let renderer;
    let scene;
    let robotParts;
    let resizeObserver;
    let visibilityHandler;
    let contextLostHandler;
    let resizeHandler;
    let pointerDown = null;
    const container = containerRef.current;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const hasWebGL = Boolean(window.WebGLRenderingContext || window.WebGL2RenderingContext);
    if (!hasWebGL) {
      setSceneStatus('fallback');
      return () => { disposed = true; };
    }

    const hasVisibleWebGLFrame = () => {
      try {
        const gl = renderer?.getContext?.();
        const width = gl?.drawingBufferWidth || 0;
        const height = gl?.drawingBufferHeight || 0;
        if (!gl || width < 1 || height < 1) return false;
        const pixels = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        for (let index = 3; index < pixels.length; index += 4) {
          if (pixels[index] > 8) return true;
        }
      } catch {
        return false;
      }
      return false;
    };

    const renderFrame = (time = 0) => {
      if (disposed || !renderer || !scene) return;
      const seconds = time * .001;
      if (robotParts) {
        robotParts.robot.rotation.y += (robotParts.targetYaw + (!reducedMotion ? Math.sin(seconds * .42) * .055 : 0) - robotParts.robot.rotation.y) * .075;
        robotParts.robot.rotation.x += (robotParts.targetPitch - robotParts.robot.rotation.x) * .075;
        if (!reducedMotion) {
          const speaking = stateRef.current === 'speaking';
          robotParts.robot.position.y = -.18 + Math.sin(seconds * 1.15) * .075;
          robotParts.head.rotation.x = Math.sin(seconds * .8) * .035;
          robotParts.head.rotation.z = Math.sin(seconds * .55) * .025;
          robotParts.armPivots[0].rotation.z = Math.sin(seconds * 1.4) * .07;
          robotParts.armPivots[1].rotation.z = stateRef.current === 'idle'
            ? .72 + Math.sin(seconds * 3.4) * .2
            : speaking ? .16 + Math.sin(seconds * 2) * .08 : -Math.sin(seconds * 1.4) * .07;
          robotParts.legPivots[0].rotation.x = Math.sin(seconds * 1.15) * .035;
          robotParts.legPivots[1].rotation.x = -Math.sin(seconds * 1.15) * .035;
          const blinkPhase = seconds % 4.7;
          const blink = blinkPhase > 4.48 && blinkPhase < 4.62 ? .08 : 1;
          robotParts.eyeMeshes.forEach((eye) => { eye.scale.y = 1.12 * blink; });
          const mouthLevel = speechAmplitudeRef.current;
          robotParts.jaw.rotation.x = speaking
            ? .06 + mouthLevel * .24 + Math.max(0, Math.sin(seconds * 13)) * (.12 + mouthLevel * .3)
            : 0;
          robotParts.cyanMaterial.emissiveIntensity = speaking ? 2.2 + Math.abs(Math.sin(seconds * 8)) * 1.8 : 3.2;
        }
      }
      renderer.render(scene, camera);
    };

    const startLoop = () => {
      if (disposed || reducedMotion || document.hidden || frameId || !renderer) return;
      const loop = (time) => {
        if (disposed || document.hidden) { frameId = 0; return; }
        renderFrame(time);
        frameId = window.requestAnimationFrame(loop);
      };
      frameId = window.requestAnimationFrame(loop);
    };
    const stopLoop = () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      frameId = 0;
    };

    let camera;
    loadThree().then((THREE) => {
      if (disposed || !container) return;
      try {
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        // Start at a harmless 1×1 buffer. The SVG remains visible until the
        // container reports a real, non-zero layout size.
        renderer.setSize(1, 1);
        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
        else if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.domElement.className = 'login-robot-canvas';
        renderer.domElement.setAttribute('role', 'application');
        renderer.domElement.setAttribute('aria-label', 'Putar Rubee 69. Gunakan tombol panah atau geser untuk melihat robot dari berbagai sisi.');
        renderer.domElement.setAttribute('tabindex', '0');
        renderer.domElement.style.opacity = '0';
        container.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(34, 1, .1, 60);
        camera.position.set(0, .65, 6.4);
        camera.lookAt(0, .12, 0);

        const ambient = new THREE.HemisphereLight(0xc9f5ff, 0x36505c, lampOnRef.current ? 1.25 : 1.0);
        scene.add(ambient);
        const fill = new THREE.AmbientLight(0xd9f7ff, lampOnRef.current ? 0.9 : 0.72);
        scene.add(fill);
        const spot = new THREE.SpotLight(0x9cfff3, lampOnRef.current ? 7.2 : 5.4, 14, Math.PI / 4, .58, 1.0);
        spot.position.set(0, 4.5, 1.6);
        spot.target.position.set(0, .1, 0);
        scene.add(spot, spot.target);
        const frontKey = new THREE.DirectionalLight(0xffffff, lampOnRef.current ? 2.4 : 1.8);
        frontKey.position.set(1.5, 3.2, 5.5);
        scene.add(frontKey);
        const rim = new THREE.PointLight(0x55d9d0, lampOnRef.current ? 1.0 : 0.55, 9);
        rim.position.set(-2.5, .2, -1.5);
        scene.add(rim);
        const coneMaterial = new THREE.MeshBasicMaterial({
          color: 0x58ffe5, transparent: true, opacity: lampOnRef.current ? .105 : .008,
          side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        });
        const lightCone = new THREE.Mesh(new THREE.ConeGeometry(2.35, 5.2, 40, 1, true), coneMaterial);
        lightCone.position.set(0, 2.25, -.05);
        scene.add(lightCone);
        robotParts = buildRubee(THREE, scene);
        robotParts.targetYaw = 0;
        robotParts.targetPitch = 0;
        sceneApiRef.current = { spot, fill, ambient, rim, coneMaterial, renderer, render: () => renderer.render(scene, camera) };

        const canvas = renderer.domElement;
        canvas.addEventListener('pointerdown', (event) => {
          pointerDown = { id: event.pointerId, x: event.clientX, y: event.clientY };
          canvas.setPointerCapture?.(event.pointerId);
        });
        canvas.addEventListener('pointermove', (event) => {
          if (!pointerDown || (pointerDown.id != null && event.pointerId !== pointerDown.id)) return;
          const dx = event.clientX - pointerDown.x;
          const dy = event.clientY - pointerDown.y;
          pointerDown.x = event.clientX;
          pointerDown.y = event.clientY;
          robotParts.targetYaw += dx * .009;
          robotParts.targetPitch = Math.max(-.65, Math.min(.65, robotParts.targetPitch + dy * .006));
        });
        const endDrag = () => { pointerDown = null; };
        canvas.addEventListener('keydown', (event) => {
          const step = event.shiftKey ? .3 : .16;
          if (event.key === 'ArrowLeft') robotParts.targetYaw -= step;
          else if (event.key === 'ArrowRight') robotParts.targetYaw += step;
          else if (event.key === 'ArrowUp') robotParts.targetPitch = Math.max(-.65, robotParts.targetPitch - step);
          else if (event.key === 'ArrowDown') robotParts.targetPitch = Math.min(.65, robotParts.targetPitch + step);
          else return;
          event.preventDefault();
          if (reducedMotion) renderFrame();
        });
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);
        canvas.addEventListener('lostpointercapture', endDrag);
        contextLostHandler = (event) => {
          event.preventDefault();
          stopLoop();
          const lostRenderer = renderer;
          renderer = null;
          sceneApiRef.current = null;
          lostRenderer?.dispose?.();
          lostRenderer?.domElement?.remove?.();
          if (scene) { disposeTree(scene); scene = null; }
          robotParts = null;
          if (!disposed) setSceneStatus('fallback');
        };
        canvas.addEventListener('webglcontextlost', contextLostHandler, false);

        const resize = () => {
          if (!renderer || !camera || !container) return;
          const width = Math.floor(container.clientWidth || container.getBoundingClientRect().width);
          const height = Math.floor(container.clientHeight || container.getBoundingClientRect().height);
          const canvas = renderer.domElement;
          // A zero-sized intermediate layout is normal while switching compact/full.
          // Keep the SVG visible and never declare WebGL ready until it can be seen.
          if (width <= 0 || height <= 0) {
            canvas.style.opacity = '0';
            setSceneStatus('fallback');
            return;
          }
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.setSize(width, height);
          renderFrame();
          // Non-zero layout is not proof that the GPU produced a visible frame.
          const visibleFrame = hasVisibleWebGLFrame();
          canvas.style.opacity = visibleFrame ? '1' : '0';
          setSceneStatus(visibleFrame ? 'ready' : 'fallback');
        };
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(resize);
          resizeObserver.observe(container);
          if (container.parentElement) resizeObserver.observe(container.parentElement);
        } else {
          resizeHandler = resize;
          window.addEventListener('resize', resizeHandler);
        }
        visibilityHandler = () => {
          if (document.hidden) stopLoop();
          else { resize(); renderFrame(); startLoop(); }
        };
        document.addEventListener('visibilitychange', visibilityHandler);
        resize();
        renderFrame();
        startLoop();
      } catch (error) {
        if (scene) { disposeTree(scene); scene = null; }
        robotParts = null;
        if (renderer) {
          renderer.dispose?.();
          renderer.domElement?.remove?.();
          renderer = null;
        }
        setSceneStatus('fallback');
      }
    }).catch(() => {
      if (!disposed) setSceneStatus('fallback');
    });

    return () => {
      disposed = true;
      stopLoop();
      resizeObserver?.disconnect();
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
      if (contextLostHandler && renderer?.domElement) renderer.domElement.removeEventListener('webglcontextlost', contextLostHandler);
      if (scene) disposeTree(scene);
      renderer?.dispose?.();
      renderer?.forceContextLoss?.();
      renderer?.domElement?.remove?.();
      sceneApiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const api = sceneApiRef.current;
    if (!api) return;
    api.spot.intensity = lampOn ? 7.2 : 5.4;
    api.fill.intensity = lampOn ? 0.9 : 0.72;
    api.ambient.intensity = lampOn ? 1.25 : 1.0;
    api.rim.intensity = lampOn ? 1.0 : 0.55;
    api.coneMaterial.opacity = lampOn ? .105 : .008;
    api.render();
  }, [lampOn]);

  return (
    <div
      className={`login-robot-stage ${lampOn ? 'lamp-on' : 'lamp-off'}`}
      data-lamp-state={lampOn ? 'on' : 'off'}
      role="group"
      aria-label="Rubee 69, robot maskot GudangAI tiga dimensi"
    >
      <div className="login-robot-stage__beam" aria-hidden="true" />
      <div ref={containerRef} className="login-robot-stage__canvas" data-testid="rubee-avatar-canvas-container">
        {sceneStatus !== 'ready' && <RobotFallback state={state} speechAmplitude={speechAmplitude} />}
      </div>
      <span className="login-robot-stage__halo" aria-hidden="true" />
    </div>
  );
}
