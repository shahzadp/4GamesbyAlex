/**
 * Coach - 3D pieces stage.
 *
 * Loads assets/models/pieces.glb (built by tools/pieces3d/blender) and shows
 * the six pieces on one stage. Tapping a piece selects it; the mood of each
 * piece is set from the player's own moves and drives a small, serious face
 * (brow angle, eye shape, mouth) plus body language (lean, tremble, bounce).
 *
 * The face nodes are named <piece>_brow_l, _brow_r, _eye_l, _eye_r, _mouth
 * and _tear, so nothing has to be baked into the GLB.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const PIECES = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

// How each mood moves the face and the body. Brow is degrees (positive tilts
// the inner end up), eyeY scales the eye height, mouthOpen scales its height.
const MOODS = {
  happy: { brow: 7, browY: 0.034, eyeY: 0.7, mouthX: 1.5, mouthOpen: 0, mouthTilt: 0, mouthY: 0.012, mouthCorner: 0.055, tear: 0 },
  proud: { brow: 3, browY: 0.024, eyeY: 0.85, mouthX: 1.3, mouthOpen: 0, mouthTilt: 0, mouthY: 0.006, mouthCorner: 0.04, tear: 0 },
  content: { brow: 0, browY: 0, eyeY: 1, mouthX: 1, mouthOpen: 0, mouthTilt: 0, mouthY: 0, mouthCorner: 0, tear: 0 },
  uneasy: { brow: 18, browY: -0.014, eyeY: 1.1, mouthX: 0.8, mouthOpen: 0.5, mouthTilt: 0, mouthY: -0.004, mouthCorner: -0.025, tear: 0.4 },
  worried: { brow: 30, browY: -0.026, eyeY: 1.3, mouthX: 0.65, mouthOpen: 1.2, mouthTilt: 0, mouthY: -0.008, mouthCorner: -0.045, tear: 0.7 },
  scared: { brow: 38, browY: -0.034, eyeY: 1.6, mouthX: 0.55, mouthOpen: 3.2, mouthTilt: 0, mouthY: -0.014, mouthCorner: -0.03, tear: 1.0 },
  panicking: { brow: 48, browY: -0.042, eyeY: 1.9, mouthX: 0.7, mouthOpen: 5.5, mouthTilt: 0, mouthY: -0.02, mouthCorner: -0.04, tear: 1.4 }
};

const lerp = (a, b, t) => a + (b - a) * t;

export class PiecesStage {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.onSelect = options.onSelect || (() => {});
    this.moods = {};
    this.pieces = new Map();
    this.selected = null;
    this.meshes = [];
    this.frame = 0;
    this.disposed = false;
    this.clock = new THREE.Clock();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camera.position.set(0, 2.0, 5.6);
    this.camera.lookAt(0, 0.85, 0);

    this.scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x0a0d14, 1.15));
    const key = new THREE.DirectionalLight(0xfff2dd, 2.4);
    key.position.set(-3, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x4e8df7, 1.4);
    rim.position.set(4, 3, -4);
    this.scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.6, 0.12, 48),
      new THREE.MeshStandardMaterial({ color: 0x0e1320, roughness: 0.95, metalness: 0 })
    );
    floor.position.y = -0.08;
    this.scene.add(floor);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.lookTarget = new THREE.Vector3(0, 0.85, 0);
    this.rowView = null;
    this.cameraTarget = null;
    this.onPointerDown = event => this.pick(event);
    canvas.addEventListener('pointerdown', this.onPointerDown);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    if (canvas.parentElement) this.resizeObserver.observe(canvas.parentElement);
    this.resize();

    this.animate = this.animate.bind(this);
    this.frame = requestAnimationFrame(this.animate);
  }

  resize() {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : this.canvas.clientWidth;
    const height = parent ? parent.clientHeight : this.canvas.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.frameCamera();
  }

  // Puts the camera where the whole set fits with a margin, at any aspect.
  frameCamera() {
    if (!this.bounds) return;
    const size = this.bounds.getSize(new THREE.Vector3());
    const center = this.bounds.getCenter(new THREE.Vector3());
    if (!size.x || !size.y) return;
    const halfFov = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const fitHeight = size.y / (2 * Math.tan(halfFov));
    const fitWidth = size.x / (2 * Math.tan(halfFov) * this.camera.aspect);
    const distance = Math.max(fitHeight, fitWidth) * 1.45;
    this.rowView = {
      position: new THREE.Vector3(center.x, center.y + size.y * 0.8, center.z + distance),
      look: new THREE.Vector3(center.x, center.y * 0.92, center.z)
    };
    // While a piece is focused the camera is animating there instead.
    if (!this.cameraTarget) {
      this.camera.position.copy(this.rowView.position);
      this.lookTarget.copy(this.rowView.look);
      this.camera.lookAt(this.lookTarget);
      this.camera.updateProjectionMatrix();
    }
  }

  load(url) {
    return new Promise((resolve, reject) => {
      new GLTFLoader().load(url, gltf => {
        this.root = gltf.scene;
        this.root.traverse(object => {
          if (object.isMesh) this.meshes.push(object);
        });

        // One group per piece, so a piece can step forward as a whole.
        for (const name of PIECES) {
          const group = new THREE.Group();
          group.name = 'group_' + name;
          this.root.add(group);
        }
        for (const mesh of this.meshes) {
          const name = String(mesh.name).split('_')[0];
          const group = this.root.getObjectByName('group_' + name);
          if (group) group.attach(mesh);
        }

        for (const name of PIECES) {
          const group = this.root.getObjectByName('group_' + name);
          if (!group) continue;
          const find = suffix => group.getObjectByName(name + '_' + suffix) || null;
          const face = {
            browL: find('brow_l'),
            browR: find('brow_r'),
            eyeL: find('eye_l'),
            eyeR: find('eye_r'),
            mouth: find('mouth'),
            mouthL: find('mouth_l'),
            mouthR: find('mouth_r'),
            tear: find('tear')
          };
          for (const key of Object.keys(face)) {
            const node = face[key];
            if (!node) continue;
            node.userData.baseScale = node.scale.clone();
            node.userData.baseRotation = node.rotation.clone();
            node.userData.basePosition = node.position.clone();
          }
          if (face.tear) face.tear.visible = false;

          // Own materials per piece, so the selected one can glow blue
          // without tinting the others.
          const materials = [];
          group.traverse(object => {
            if (!object.isMesh) return;
            object.material = object.material.clone();
            materials.push(object.material);
          });
          const box = new THREE.Box3().setFromObject(group);
          this.pieces.set(name, { name, group, face, materials, home: box.getCenter(new THREE.Vector3()) });
        }

        // Blue ring that marks the selected piece.
        this.selector = new THREE.Mesh(
          new THREE.RingGeometry(0.36, 0.46, 48),
          new THREE.MeshBasicMaterial({
            color: 0x4e8df7,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
          })
        );
        this.selector.rotation.x = -Math.PI / 2;
        this.selector.position.y = 0.005;
        this.selector.visible = false;
        this.scene.add(this.selector);

        this.scene.add(this.root);
        // Frame the whole set: the pieces grew, so the camera is fitted to
        // the model's real bounds instead of a guessed distance.
        this.bounds = new THREE.Box3().setFromObject(this.root);
        this.frameCamera();
        resolve(this);
      }, undefined, reject);
    });
  }

  setMoods(moods) {
    this.moods = moods || {};
  }

  select(name) {
    this.selected = this.pieces.has(name) ? name : null;
    for (const [id, piece] of this.pieces) {
      const on = id === this.selected;
      for (const material of piece.materials || []) {
        if (!material.emissive) continue;
        material.emissive.setHex(on ? 0x2a5cff : 0x000000);
        material.emissiveIntensity = on ? 0.22 : 1;
      }
      if (on && this.selector && piece.home) {
        this.selector.visible = true;
        this.selector.position.x = piece.home.x;
      }
    }
    if (!this.selected && this.selector) this.selector.visible = false;

    // Zoom to the chosen piece so its face is actually readable; the rest of
    // the row stays in view behind it.
    const piece = this.selected ? this.pieces.get(this.selected) : null;
    this.cameraTarget = piece && piece.home
      ? {
          position: new THREE.Vector3(piece.home.x + 0.4, 0.95, 1.9),
          look: new THREE.Vector3(piece.home.x, 0.7, 0)
        }
      : null;

    this.onSelect(this.selected);
  }

  pick(event) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.meshes, false);
    if (!hits.length) return;
    const name = String(hits[0].object.name).split('_')[0];
    if (this.pieces.has(name)) this.select(name);
  }

  animateFace(piece, mood) {
    const face = piece.face;
    const brow = THREE.MathUtils.degToRad(mood.brow);
    const pinch = Math.max(0, brow) * 0.02;
    if (face.browL) {
      face.browL.rotation.z = face.browL.userData.baseRotation.z + brow;
      face.browL.position.z = face.browL.userData.basePosition.z + mood.browY;
      face.browL.position.x = face.browL.userData.basePosition.x + pinch;
    }
    if (face.browR) {
      face.browR.rotation.z = face.browR.userData.baseRotation.z - brow;
      face.browR.position.z = face.browR.userData.basePosition.z + mood.browY;
      face.browR.position.x = face.browR.userData.basePosition.x - pinch;
    }
    for (const eye of [face.eyeL, face.eyeR]) {
      if (!eye) continue;
      // The visible face is X/Z (Y is the depth towards the viewer), so the
      // widening has to happen there.
      eye.scale.x = eye.userData.baseScale.x * mood.eyeY;
      eye.scale.z = eye.userData.baseScale.z * mood.eyeY;
    }
    if (face.mouth) {
      face.mouth.scale.x = face.mouth.userData.baseScale.x * mood.mouthX;
      face.mouth.scale.z = face.mouth.userData.baseScale.z * (1 + mood.mouthOpen);
      face.mouth.rotation.z = THREE.MathUtils.degToRad(mood.mouthTilt);
      face.mouth.position.z = face.mouth.userData.basePosition.z + (mood.mouthY || 0);
    }
    // Raised corners make a smile, lowered ones a frown.
    const corner = mood.mouthCorner || 0;
    if (face.mouthL) face.mouthL.position.z = face.mouthL.userData.basePosition.z + corner;
    if (face.mouthR) face.mouthR.position.z = face.mouthR.userData.basePosition.z + corner;
    if (face.tear) {
      const tear = mood.tear || 0;
      face.tear.visible = tear > 0;
      if (tear > 0) {
        face.tear.scale.x = face.tear.userData.baseScale.x * tear;
        face.tear.scale.y = face.tear.userData.baseScale.y * tear;
        face.tear.scale.z = face.tear.userData.baseScale.z * (1 + tear * 0.4);
        const drop = (this.clock.elapsedTime * 0.35 + piece.index * 0.4) % 1;
        face.tear.position.z = face.tear.userData.basePosition.z - drop * 0.1;
      }
    }
  }

  animate() {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    const t = this.clock.getElapsedTime();

    let index = 0;
    for (const piece of this.pieces.values()) {
      piece.index = index;
      const mood = MOODS[this.moods[piece.name]] || MOODS.content;
      const selected = this.selected === piece.name;
      const phase = index * 0.8;

      const bob = Math.sin(t * 1.5 + phase) * 0.012;
      // No tremble: a piece that shakes reads as a glitch, not as an emotion.
      // The mood shows in the lean and the face instead.
      const targetZ = selected ? 0.38 : 0;
      const group = piece.group;

      group.position.z = lerp(group.position.z, targetZ, 0.14);
      group.position.y = lerp(group.position.y, bob + (selected ? 0.04 : 0), 0.2);
      group.rotation.x = lerp(group.rotation.x, (mood.lean || 0) + (selected ? -0.03 : 0), 0.1);
      const scale = lerp(group.scale.x, selected ? 1.07 : 1, 0.14);
      group.scale.setScalar(scale);

      this.animateFace(piece, mood);
      index++;
    }

    const target = this.cameraTarget || this.rowView;
    if (target) {
      this.camera.position.lerp(target.position, 0.08);
      this.lookTarget.lerp(target.look, 0.08);
      this.camera.lookAt(this.lookTarget);
    }

    this.renderer.render(this.scene, this.camera);
    if (this.selector && this.selector.visible) {
      this.selector.material.opacity = 0.55 + 0.25 * Math.sin(t * 3);
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    this.scene.traverse(object => {
      if (object.isMesh) {
        if (object.geometry) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material && material.map) material.map.dispose();
          if (material) material.dispose();
        }
      }
    });
    this.renderer.dispose();
    this.pieces.clear();
    this.meshes = [];
  }
}
