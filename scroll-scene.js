// Scroll animation for the homepage, built with three.js.
//
// A few ink strokes sit behind the page. As you scroll they travel across
// the screen, spin, and morph from one shape into the next
// (heart -> star -> circle -> curl -> ...). Each stroke is a tube drawn
// along a path; morphing blends two paths point by point.
//
// Nothing runs when the visitor asks for reduced motion, and the page
// works the same if three.js cannot load.

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';
const POINTS = 160;

// ---- shape paths: each returns POINTS [x, y] pairs about 1 unit wide ----

function sample(fn, closed) {
  const points = [];
  const count = closed ? POINTS - 1 : POINTS;
  for (let i = 0; i < count; i++) {
    points.push(fn(i / (closed ? count : count - 1)));
  }
  if (closed) points.push(points[0]);
  return points;
}

function polygon(corners) {
  return (t) => {
    const p = t * corners.length;
    const i = Math.min(Math.floor(p), corners.length - 1);
    const f = p - i;
    const [x1, y1] = corners[i];
    const [x2, y2] = corners[(i + 1) % corners.length];
    return [x1 + (x2 - x1) * f, y1 + (y2 - y1) * f];
  };
}

function regular(sides, radius, turn = 0, inner = null) {
  const corners = [];
  const total = inner ? sides * 2 : sides;
  for (let i = 0; i < total; i++) {
    const r = inner && i % 2 ? inner : radius;
    const a = Math.PI / 2 + turn + (i * Math.PI * 2) / total;
    corners.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return polygon(corners);
}

const SHAPES = [
  // heart
  sample((t) => {
    const a = t * Math.PI * 2;
    const x = 16 * Math.sin(a) ** 3;
    const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    return [x * 0.034, y * 0.034 + 0.06];
  }, true),
  // star
  sample(regular(5, 0.6, 0, 0.25), true),
  // circle
  sample((t) => [Math.cos(t * Math.PI * 2) * 0.5, Math.sin(t * Math.PI * 2) * 0.5], true),
  // curly line
  sample((t) => {
    const s = t * Math.PI * 6;
    return [(0.32 * s - 0.55 * Math.sin(s)) * 0.19 - 0.58, -0.55 * Math.cos(s) * 0.34];
  }, false),
  // square
  sample(regular(4, 0.6, Math.PI / 4), true),
  // zigzag
  sample((t) => {
    const s = t * 4;
    const tooth = Math.abs((s % 1) * 2 - 1);
    return [t * 1.2 - 0.6, (tooth - 0.5) * 0.45];
  }, false),
  // triangle
  sample(regular(3, 0.6), true),
  // spiral
  sample((t) => {
    const a = t * Math.PI * 5;
    const r = 0.06 + t * 0.5;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }, false),
];

// ---- where each stroke goes as the page scrolls ----
// x: -1 is the middle of the left margin, 1 the middle of the right one.
// y: fraction of the visible screen height (-1 to 1). Scroll runs 0 to 1.
// Strokes rest in the side margins and cross the page between sections.
const STROKES = [
  { color: 'red', size: 1.0, path: [[-1, 0.45], [1, 0.15], [1, -0.5], [-1, -0.1], [-1, 0.5]] },
  { color: 'ink', size: 0.85, path: [[1, 0.5], [-1, -0.05], [-1, -0.55], [1, -0.15], [1, 0.45]] },
  { color: 'ink', size: 0.7, path: [[1, -0.5], [1, 0.55], [-1, 0.55], [-1, -0.5], [1, -0.55]] },
  { color: 'red', size: 0.6, path: [[-1, -0.55], [-1, 0.05], [1, 0.6], [1, 0.05], [-1, -0.5]] },
];

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function along(path, t) {
  const p = Math.min(Math.max(t, 0), 1) * (path.length - 1);
  const i = Math.min(Math.floor(p), path.length - 2);
  // Hold in place for most of each stretch, then cross quickly.
  const f = smooth(Math.min(Math.max((p - i - 0.35) / 0.3, 0), 1));
  return [
    path[i][0] + (path[i + 1][0] - path[i][0]) * f,
    path[i][1] + (path[i + 1][1] - path[i][1]) * f,
  ];
}

async function start(canvas) {
  const THREE = await import(THREE_URL);

  class PointsCurve extends THREE.Curve {
    constructor(points) {
      super();
      this.points = points;
    }

    getPoint(t, target = new THREE.Vector3()) {
      const p = t * (this.points.length - 1);
      const i = Math.min(Math.floor(p), this.points.length - 2);
      const f = p - i;
      const [x1, y1] = this.points[i];
      const [x2, y2] = this.points[i + 1];
      return target.set(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, 0);
    }
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.z = 20;

  const materials = {
    red: new THREE.MeshBasicMaterial({ color: 0xD2042D, transparent: true }),
    ink: new THREE.MeshBasicMaterial({ color: 0x1F1C17, transparent: true }),
  };

  const strokes = STROKES.map((stroke, index) => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), materials[stroke.color]);
    scene.add(mesh);
    return { ...stroke, mesh, index, morph: -1 };
  });

  const content = document.querySelector('.page');
  let halfHeight = 1;
  let restX = 1;
  let scale = 1;

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    halfHeight = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    const unitsPerPixel = (halfHeight * 2) / height;

    // Rest in the middle of the empty space beside the page content, and
    // fit the shapes to that space. When there is little room (phones),
    // keep them small and faint so the text stays easy to read.
    const contentWidth = content ? content.getBoundingClientRect().width : width;
    const margin = (width - contentWidth) / 2;
    const roomy = margin >= 90;
    restX = (contentWidth / 2 + (roomy ? margin / 2 : margin)) * unitsPerPixel;
    const shapePixels = roomy ? Math.min(130, margin * 0.75) : 90;
    scale = shapePixels * unitsPerPixel;
    materials.red.opacity = roomy ? 1 : 0.3;
    materials.ink.opacity = roomy ? 1 : 0.25;
  }

  function scrollProgress() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? window.scrollY / max : 0;
  }

  // Rebuild a stroke's tube only when its morph amount has changed.
  function shapeStroke(stroke, morph) {
    const rounded = Math.round(morph * 200) / 200;
    if (rounded === stroke.morph) return;
    stroke.morph = rounded;
    const from = Math.floor(rounded) % SHAPES.length;
    const to = (from + 1) % SHAPES.length;
    const f = smooth(rounded - Math.floor(rounded));
    const a = SHAPES[from];
    const b = SHAPES[to];
    const points = a.map(([x1, y1], i) => [x1 + (b[i][0] - x1) * f, y1 + (b[i][1] - y1) * f]);
    stroke.mesh.geometry.dispose();
    stroke.mesh.geometry = new THREE.TubeGeometry(new PointsCurve(points), POINTS, 0.045, 6, false);
  }

  let progress = scrollProgress();
  let visibleTab = !document.hidden;
  document.addEventListener('visibilitychange', () => { visibleTab = !document.hidden; });

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    if (!visibleTab) return;
    const t = timer.getElapsed();

    // Ease toward the real scroll position so movement feels smooth.
    progress += (scrollProgress() - progress) * 0.08;

    for (const stroke of strokes) {
      // Each stroke changes shape about four times over the page.
      shapeStroke(stroke, stroke.index * 2 + progress * 4);

      const [x, y] = along(stroke.path, progress);
      stroke.mesh.position.set(
        x * restX,
        y * halfHeight + Math.sin(t * 0.9 + stroke.index) * 0.12,
        0,
      );
      stroke.mesh.scale.setScalar(stroke.size * scale);
      // Spin flat with the scroll and tilt a little, so each shape stays
      // readable instead of turning edge-on.
      const direction = stroke.index % 2 ? -1 : 1;
      stroke.mesh.rotation.set(
        Math.sin(t * 0.6 + stroke.index + progress * 9) * 0.45,
        Math.cos(t * 0.5 + stroke.index + progress * 7) * 0.45,
        progress * Math.PI * 3 * direction,
      );
    }

    renderer.render(scene, camera);
  });

  resize();
  window.addEventListener('resize', resize);
  canvas.hidden = false;
}

const canvas = document.getElementById('scroll-scene');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (canvas && !reduceMotion) {
  start(canvas).catch(() => {
    canvas.hidden = true;
  });
}
