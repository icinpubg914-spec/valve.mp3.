import * as THREE from "https://unpkg.com/three@0.161.0/build/three.module.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8dd9ff);
scene.fog = new THREE.Fog(0x8dd9ff, 30, 120);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 4, 8);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xffffff, 0x2d5a27, 0.9);
scene.add(hemi);

const dir = new THREE.DirectionalLight(0xffffff, 0.75);
dir.position.set(8, 16, 6);
scene.add(dir);

const textures = {
  grass: new THREE.MeshLambertMaterial({ color: 0x42a548 }),
  dirt: new THREE.MeshLambertMaterial({ color: 0x8a5d32 }),
  stone: new THREE.MeshLambertMaterial({ color: 0x868686 }),
};

const blockGeo = new THREE.BoxGeometry(1, 1, 1);
const world = new Map();
const colliders = [];
const raycaster = new THREE.Raycaster();

function blockKey(x, y, z) {
  return `${x},${y},${z}`;
}

function addBlock(x, y, z, type = "grass") {
  const key = blockKey(x, y, z);
  if (world.has(key)) return;
  const block = new THREE.Mesh(blockGeo, textures[type] || textures.grass);
  block.position.set(x, y, z);
  block.userData = { x, y, z, type, isBlock: true };
  scene.add(block);
  world.set(key, block);
  colliders.push(block);
}

function removeBlock(x, y, z) {
  const key = blockKey(x, y, z);
  const block = world.get(key);
  if (!block) return;
  scene.remove(block);
  world.delete(key);
  const idx = colliders.indexOf(block);
  if (idx > -1) colliders.splice(idx, 1);
}

for (let x = -16; x <= 16; x++) {
  for (let z = -16; z <= 16; z++) {
    addBlock(x, 0, z, "grass");
    if (Math.random() < 0.12) addBlock(x, -1, z, "dirt");
    if (Math.random() < 0.04) addBlock(x, 1, z, "stone");
  }
}

for (let y = -4; y < 0; y++) {
  for (let x = -18; x <= 18; x++) {
    for (let z = -18; z <= 18; z++) {
      addBlock(x, y, z, y % 2 ? "dirt" : "stone");
    }
  }
}

const player = {
  velocity: new THREE.Vector3(),
  position: new THREE.Vector3(0, 4, 8),
  yaw: -Math.PI,
  pitch: -0.15,
  onGround: false,
  height: 1.7,
  radius: 0.28,
  speed: 7,
  jumpPower: 6.8,
};

const controls = {
  move: new THREE.Vector2(),
  look: new THREE.Vector2(),
  jumpQueued: false,
};

function setupTouchPad(padId, knobId, targetVec, invertY = false) {
  const pad = document.getElementById(padId);
  const knob = document.getElementById(knobId);
  const max = 36;

  const reset = () => {
    knob.style.transform = "translate(-50%, -50%)";
    targetVec.set(0, 0);
  };

  const update = (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = touch.clientX - cx;
    const dy = touch.clientY - cy;
    const len = Math.min(Math.hypot(dx, dy), max);
    const angle = Math.atan2(dy, dx);
    const x = (Math.cos(angle) * len) / max;
    const yRaw = (Math.sin(angle) * len) / max;
    const y = invertY ? -yRaw : yRaw;

    targetVec.set(x, y);
    knob.style.transform = `translate(calc(-50% + ${x * max}px), calc(-50% + ${yRaw * max}px))`;
  };

  pad.addEventListener("touchstart", (e) => {
    e.preventDefault();
    update(e);
  });
  pad.addEventListener("touchmove", (e) => {
    e.preventDefault();
    update(e);
  });
  pad.addEventListener("touchend", reset);
  pad.addEventListener("touchcancel", reset);
}

setupTouchPad("movePad", "moveKnob", controls.move);
setupTouchPad("lookPad", "lookKnob", controls.look, true);

document.getElementById("jumpBtn").addEventListener("touchstart", (e) => {
  e.preventDefault();
  controls.jumpQueued = true;
});

document.getElementById("placeBtn").addEventListener("touchstart", (e) => {
  e.preventDefault();
  placeBlock();
});

document.getElementById("breakBtn").addEventListener("touchstart", (e) => {
  e.preventDefault();
  breakBlock();
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function updateCamera() {
  camera.position.copy(player.position).add(new THREE.Vector3(0, player.height * 0.92, 0));
  camera.rotation.order = "YXZ";
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

function moveAndCollide(delta) {
  const forward = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw));
  const right = new THREE.Vector3(forward.z, 0, -forward.x);

  const inputDir = new THREE.Vector3();
  inputDir.addScaledVector(forward, -controls.move.y);
  inputDir.addScaledVector(right, controls.move.x);
  if (inputDir.lengthSq() > 1) inputDir.normalize();

  player.velocity.x = inputDir.x * player.speed;
  player.velocity.z = inputDir.z * player.speed;

  player.yaw -= controls.look.x * delta * 2.2;
  player.pitch += controls.look.y * delta * 2.2;
  player.pitch = THREE.MathUtils.clamp(player.pitch, -1.4, 1.4);

  player.velocity.y -= 17 * delta;
  if (controls.jumpQueued && player.onGround) {
    player.velocity.y = player.jumpPower;
    player.onGround = false;
  }
  controls.jumpQueued = false;

  player.position.x += player.velocity.x * delta;
  resolveAxis("x");
  player.position.z += player.velocity.z * delta;
  resolveAxis("z");

  player.position.y += player.velocity.y * delta;
  player.onGround = false;
  resolveAxis("y");

  if (player.position.y < -20) {
    player.position.set(0, 6, 8);
    player.velocity.set(0, 0, 0);
  }
}

function resolveAxis(axis) {
  const px = player.position.x;
  const py = player.position.y;
  const pz = player.position.z;

  const minX = Math.floor(px - player.radius - 1);
  const maxX = Math.floor(px + player.radius + 1);
  const minY = Math.floor(py - 1);
  const maxY = Math.floor(py + player.height + 1);
  const minZ = Math.floor(pz - player.radius - 1);
  const maxZ = Math.floor(pz + player.radius + 1);

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        const block = world.get(blockKey(x, y, z));
        if (!block) continue;

        const bx0 = x - 0.5;
        const bx1 = x + 0.5;
        const by0 = y - 0.5;
        const by1 = y + 0.5;
        const bz0 = z - 0.5;
        const bz1 = z + 0.5;

        const p0x = player.position.x - player.radius;
        const p1x = player.position.x + player.radius;
        const p0y = player.position.y;
        const p1y = player.position.y + player.height;
        const p0z = player.position.z - player.radius;
        const p1z = player.position.z + player.radius;

        const overlapX = p1x > bx0 && p0x < bx1;
        const overlapY = p1y > by0 && p0y < by1;
        const overlapZ = p1z > bz0 && p0z < bz1;

        if (!(overlapX && overlapY && overlapZ)) continue;

        if (axis === "x") {
          if (player.velocity.x > 0) player.position.x = bx0 - player.radius;
          else if (player.velocity.x < 0) player.position.x = bx1 + player.radius;
          player.velocity.x = 0;
        } else if (axis === "z") {
          if (player.velocity.z > 0) player.position.z = bz0 - player.radius;
          else if (player.velocity.z < 0) player.position.z = bz1 + player.radius;
          player.velocity.z = 0;
        } else {
          if (player.velocity.y > 0) {
            player.position.y = by0 - player.height;
          } else {
            player.position.y = by1;
            player.onGround = true;
          }
          player.velocity.y = 0;
        }
      }
    }
  }
}

function getTargetedBlock() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(colliders, false);
  if (!hits.length) return null;
  return hits[0];
}

function breakBlock() {
  const hit = getTargetedBlock();
  if (!hit) return;
  const { x, y, z } = hit.object.userData;
  if (y < -2) return;
  removeBlock(x, y, z);
}

function placeBlock() {
  const hit = getTargetedBlock();
  if (!hit) return;
  const pos = hit.point.clone().add(hit.face.normal.clone().multiplyScalar(0.5)).floor();
  const key = blockKey(pos.x, pos.y, pos.z);
  if (world.has(key)) return;

  const playerBoxMin = new THREE.Vector3(
    player.position.x - player.radius,
    player.position.y,
    player.position.z - player.radius,
  );
  const playerBoxMax = new THREE.Vector3(
    player.position.x + player.radius,
    player.position.y + player.height,
    player.position.z + player.radius,
  );

  const bxMin = new THREE.Vector3(pos.x - 0.5, pos.y - 0.5, pos.z - 0.5);
  const bxMax = new THREE.Vector3(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5);

  const intersecting =
    playerBoxMin.x < bxMax.x &&
    playerBoxMax.x > bxMin.x &&
    playerBoxMin.y < bxMax.y &&
    playerBoxMax.y > bxMin.y &&
    playerBoxMin.z < bxMax.z &&
    playerBoxMax.z > bxMin.z;

  if (!intersecting) {
    addBlock(pos.x, pos.y, pos.z, "dirt");
  }
}

const stats = document.getElementById("stats");
let last = performance.now();

function animate(now) {
  const delta = Math.min((now - last) / 1000, 0.04);
  last = now;

  moveAndCollide(delta);
  updateCamera();
  renderer.render(scene, camera);

  stats.textContent = `Blok: ${world.size} | x:${player.position.x.toFixed(1)} y:${player.position.y.toFixed(1)} z:${player.position.z.toFixed(1)}`;
  requestAnimationFrame(animate);
}

updateCamera();
requestAnimationFrame(animate);
