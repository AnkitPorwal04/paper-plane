// The folded paper plane and the two wing-tip contrails behind it.
import * as THREE from 'three';

const NOSE = [0, 0, -2.2];
const LEFT = [-1.6, 0.28, 1.3];
const RIGHT = [1.6, 0.28, 1.3];
const TAIL = [0, 0, 1.3];
const KEEL = [0, -0.5, 1.3];

export function createPlaneMesh() {
  const tris = [
    [NOSE, LEFT, TAIL, 0xfbf8f0],
    [NOSE, TAIL, RIGHT, 0xf1ece0],
    [NOSE, TAIL, KEEL, 0xd9d2c2],
  ];
  const positions = [];
  const colors = [];
  for (const [a, b, c, hex] of tris) {
    positions.push(...a, ...b, ...c);
    const col = new THREE.Color(hex);
    for (let i = 0; i < 3; i++) colors.push(col.r, col.g, col.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide, flatShading: true, emissive: 0x8f887a,
  }));
  mesh.scale.setScalar(1.3);
  return mesh;
}

export class Trails {
  constructor(scene, points = 60) {
    this.points = points;
    this.tips = [new THREE.Vector3(...LEFT), new THREE.Vector3(...RIGHT)];
    this.lines = this.tips.map(() => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
      line.frustumCulled = false;
      scene.add(line);
      return line;
    });
    this.primed = false;
    this.world = new THREE.Vector3();
  }

  update(mesh) {
    mesh.updateMatrixWorld();
    this.lines.forEach((line, i) => {
      const attr = line.geometry.attributes.position;
      const arr = attr.array;
      this.world.copy(this.tips[i]).applyMatrix4(mesh.matrixWorld);
      if (!this.primed) {
        for (let p = 0; p < this.points; p++) arr.set([this.world.x, this.world.y, this.world.z], p * 3);
      } else {
        arr.copyWithin(3, 0, (this.points - 1) * 3);
        arr[0] = this.world.x; arr[1] = this.world.y; arr[2] = this.world.z;
      }
      attr.needsUpdate = true;
    });
    this.primed = true;
  }

  reset() { this.primed = false; }
}
