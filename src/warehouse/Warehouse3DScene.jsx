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
