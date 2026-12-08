import React from 'react';
import { useEffect, useRef, useState } from 'react';
import { loadThree } from '../three/loadThree';
import './RubeeVoiceAvatar.css';

export default function RubeeVoiceAvatar({ state = 'idle' }) {
  const mountRef = useRef(null);
  const [fallback, setFallback] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    let active = true;
    let frame = 0;
    let renderer;
    let scene;
    let camera;
    let head;
    let visor;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setFallback(true); return undefined; }
    loadThree().then((THREE) => {
      if (!active || !mountRef.current) return;
      try {
        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
        camera.position.z = 5;
        camera.aspect = 320 / 230;
        camera.updateProjectionMatrix();
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(320, 230, false);
        mountRef.current.replaceChildren(renderer.domElement);
        scene.add(new THREE.HemisphereLight(0xc9fffb, 0x06232c, 2));
        const key = new THREE.PointLight(0x34e6d2, 35, 20);
        key.position.set(2, 2, 4); scene.add(key);
        head = new THREE.Mesh(new THREE.SphereGeometry(1.12, 40, 32), new THREE.MeshStandardMaterial({ color: 0x123b46, metalness: .82, roughness: .24 }));
        head.scale.set(1, 1.08, .86); scene.add(head);
        visor = new THREE.Mesh(new THREE.SphereGeometry(.78, 40, 24, 0, Math.PI * 2, .18, 1.05), new THREE.MeshStandardMaterial({ color: 0x0a202b, emissive: 0x0caa9f, emissiveIntensity: stateRef.current === 'speaking' ? 2.5 : .65, metalness: .55, roughness: .16 }));
        visor.position.set(0, .12, .77); visor.scale.set(1, .55, .22); scene.add(visor);
        const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x7effec });
        [-.31, .31].forEach((x) => { const eye = new THREE.Mesh(new THREE.SphereGeometry(.075, 16, 12), eyeMaterial); eye.position.set(x, .12, .98); scene.add(eye); });
        const render = () => {
          if (!active) return;
          const t = performance.now() / 1000;
          head.rotation.y = stateRef.current === 'listening' ? Math.sin(t * 2.4) * .18 : stateRef.current === 'thinking' ? Math.sin(t * 1.1) * .12 : stateRef.current === 'speaking' ? Math.sin(t * 3.4) * .1 : Math.sin(t * .6) * .025;
          head.rotation.x = stateRef.current === 'speaking' ? Math.sin(t * 4) * .045 : 0;
          visor.material.emissiveIntensity = stateRef.current === 'speaking' ? 2 + Math.abs(Math.sin(t * 8)) * 1.5 : stateRef.current === 'listening' ? 1.6 : stateRef.current === 'thinking' ? 1.1 : .55;
          renderer.render(scene, camera);
          frame = requestAnimationFrame(render);
        };
        render();
      } catch (_) { setFallback(true); }
    }).catch(() => { if (active) setFallback(true); });
    return () => { active = false; cancelAnimationFrame(frame); scene?.traverse?.((node) => { node.geometry?.dispose?.(); if (Array.isArray(node.material)) node.material.forEach((material) => material.dispose?.()); else node.material?.dispose?.(); }); renderer?.dispose?.(); renderer?.domElement?.remove?.(); };
  }, []);
  return <div className="rubee-avatar" aria-label={`Rubee 69, status ${state}`}>
    <div ref={mountRef} className="rubee-avatar__webgl" hidden={fallback} />
    {fallback && <svg className="rubee-avatar__fallback" viewBox="0 0 240 190" role="img" aria-label="Ilustrasi robot Rubee 69"><defs><linearGradient id="rubeeMetal" x2="1" y2="1"><stop stopColor="#236b70"/><stop offset="1" stopColor="#071d2b"/></linearGradient></defs><ellipse cx="120" cy="166" rx="72" ry="12" fill="#14b8a6" opacity=".15"/><rect x="48" y="27" width="144" height="128" rx="48" fill="url(#rubeeMetal)" stroke="#58d7c9" strokeWidth="3"/><rect x="65" y="68" width="110" height="54" rx="26" fill="#061b29" stroke="#2dd4bf" strokeWidth="2"/><g fill="#99fff0"><ellipse cx="96" cy="94" rx="7" ry="10"/><ellipse cx="144" cy="94" rx="7" ry="10"/></g><path d="M120 26V12m-8 0h16" stroke="#2dd4bf" strokeWidth="4" strokeLinecap="round"/></svg>}
  </div>;
}
