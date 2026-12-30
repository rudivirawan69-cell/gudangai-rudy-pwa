import React, { useEffect, useRef } from 'react';
import { loadThree } from '../three/loadThree.js';

/**
 * Lightweight, decorative snowfall for the warehouse-entry screen only.
 * It is isolated from warehouse controls and never intercepts pointer input.
 */
export default function WarehouseSnowfall() {
  const hostRef = useRef(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;

    let disposed = false;
    let frameId = 0;
    let renderer;
    let geometry;
    let material;
    let texture;
    let points;
    let resizeObserver;
    let onVisibilityChange;
    let onContextLost;
    let onContextRestored;
    let lastTime = 0;
    let elapsed = 0;
    let positions;
    let speeds;
    let phases;
    let drifts;
    let bounds = { x: 8, y: 6.5 };
    let THREE;

    const randomBetween = (min, max) => min + Math.random() * (max - min);

    const cleanup = () => {
      cancelAnimationFrame(frameId);
      if (resizeObserver) resizeObserver.disconnect();
      if (onVisibilityChange) document.removeEventListener('visibilitychange', onVisibilityChange);
      if (renderer?.domElement && onContextLost) renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      if (renderer?.domElement && onContextRestored) renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (points) {
        points.geometry?.dispose();
        const pointMaterial = points.material;
        if (pointMaterial) pointMaterial.dispose();
      }
      texture?.dispose();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss?.();
        if (renderer.domElement?.parentNode === host) host.removeChild(renderer.domElement);
      }
    };

    const start = async () => {
      try {
        THREE = await loadThree();
        if (disposed || !host.isConnected) return;

        const scene = new THREE.Scene();
        const width = Math.max(1, host.clientWidth || window.innerWidth);
        const height = Math.max(1, host.clientHeight || window.innerHeight);
        const aspect = width / height;
        bounds = { x: 6.5 * aspect, y: 6.5 };
        const camera = new THREE.OrthographicCamera(-bounds.x, bounds.x, bounds.y, -bounds.y, 0.1, 40);
        camera.position.z = 8;

        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: false,
          powerPreference: 'low-power',
          premultipliedAlpha: true,
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(width, height, false);
        renderer.setClearColor(0x000000, 0);
        renderer.domElement.className = 'warehouse-snowfall__canvas';
        renderer.domElement.setAttribute('aria-hidden', 'true');
        host.appendChild(renderer.domElement);

        const textureCanvas = document.createElement('canvas');
        textureCanvas.width = 64;
        textureCanvas.height = 64;
        const context = textureCanvas.getContext('2d');
        if (!context) throw new Error('snow-texture-context-unavailable');
        const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, 'rgba(255,255,255,1)');
        gradient.addColorStop(0.35, 'rgba(224,242,254,.82)');
        gradient.addColorStop(1, 'rgba(224,242,254,0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 64, 64);
        texture = new THREE.CanvasTexture(textureCanvas);

        const count = Math.min(260, Math.max(150, Math.round((width * height) / 4200)));
        positions = new Float32Array(count * 3);
        speeds = new Float32Array(count);
        phases = new Float32Array(count);
        drifts = new Float32Array(count);
        for (let i = 0; i < count; i += 1) {
          positions[i * 3] = randomBetween(-bounds.x, bounds.x);
          positions[i * 3 + 1] = randomBetween(-bounds.y, bounds.y);
          positions[i * 3 + 2] = randomBetween(-3, 3);
          speeds[i] = randomBetween(0.22, 0.58);
          phases[i] = randomBetween(0, Math.PI * 2);
          drifts[i] = randomBetween(0.035, 0.12);
        }

        geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        material = new THREE.PointsMaterial({
          map: texture,
          color: 0xe0f2fe,
          size: 0.19,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          sizeAttenuation: true,
          blending: THREE.AdditiveBlending,
        });
        points = new THREE.Points(geometry, material);
        scene.add(points);

        const resize = () => {
          if (disposed || !renderer) return;
          const nextWidth = Math.max(1, host.clientWidth || window.innerWidth);
          const nextHeight = Math.max(1, host.clientHeight || window.innerHeight);
          bounds = { x: 6.5 * (nextWidth / nextHeight), y: 6.5 };
          camera.left = -bounds.x;
          camera.right = bounds.x;
          camera.top = bounds.y;
          camera.bottom = -bounds.y;
          camera.updateProjectionMatrix();
          renderer.setSize(nextWidth, nextHeight, false);
        };
        resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        resizeObserver?.observe(host);
        window.addEventListener('resize', resize, { passive: true });

        onVisibilityChange = () => {
          lastTime = 0;
          if (document.hidden) cancelAnimationFrame(frameId);
          else if (!disposed) frameId = requestAnimationFrame(animate);
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        onContextLost = (event) => {
          event.preventDefault();
          cancelAnimationFrame(frameId);
        };
        onContextRestored = () => {
          if (!disposed && !document.hidden) frameId = requestAnimationFrame(animate);
        };
        renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
        renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

        const animate = (timestamp) => {
          if (disposed || document.hidden || !renderer) return;
          const delta = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.05) : 0;
          lastTime = timestamp;
          elapsed += delta;
          const attribute = geometry.attributes.position;
          const values = attribute.array;
          for (let i = 0; i < speeds.length; i += 1) {
            const offset = i * 3;
            values[offset + 1] -= speeds[i] * delta;
            values[offset] += Math.sin(elapsed * 0.72 + phases[i]) * drifts[i] * delta;
            if (values[offset + 1] < -bounds.y - 0.25) {
              values[offset + 1] = bounds.y + randomBetween(0, 1.5);
              values[offset] = randomBetween(-bounds.x, bounds.x);
            }
            if (values[offset] < -bounds.x - 0.3) values[offset] = bounds.x;
            if (values[offset] > bounds.x + 0.3) values[offset] = -bounds.x;
          }
          attribute.needsUpdate = true;
          renderer.render(scene, camera);
          frameId = requestAnimationFrame(animate);
        };
        frameId = requestAnimationFrame(animate);

        // Remove the fallback resize listener through the same lifecycle.
        const previousCleanup = cleanup;
        const originalCleanup = () => {
          window.removeEventListener('resize', resize);
          previousCleanup();
        };
        host.dataset.snowReady = 'true';
        host.__snowCleanup = originalCleanup;
      } catch {
        // Decorative effect must never block the warehouse selector if WebGL/CDN fails.
        cleanup();
      }
    };

    start();
    return () => {
      disposed = true;
      host.__snowCleanup?.();
      delete host.__snowCleanup;
      cleanup();
    };
  }, []);

  return <div ref={hostRef} className="warehouse-snowfall" aria-hidden="true" />;
}
