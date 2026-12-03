// Pip the bluebird (from the app) flies past in 3D when you scroll down from the top section.
// Three.js loads only when you start scrolling, the canvas draws only during the flight,
// and nothing happens for people who prefer reduced motion or whose browser has no WebGL.
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
const FLIGHT_MS = 2300;

const hero = document.querySelector(".hero");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let T = null, loading = null, scene, camera, renderer, canvas, bird, wingL, wingR, curve, armed = true, flying = false;

function load(){
  if (!loading) loading = import(THREE_URL).then(m => { T = m; setup(); });
  return loading;
}

// A smooth, rounded bird in the app's colours: blue body, orange chest and beak.
function makeBird(){
  const mat = c => new T.MeshStandardMaterial({color:c, roughness:.55, metalness:0});
  const BLUE = mat(0x6FA3DC), WING = mat(0x5A8FCF), ORANGE = mat(0xF2A65A), DARK = new T.MeshStandardMaterial({color:0x1F1E26, roughness:.25}), WHITE = mat(0xFFFFFF);
  const ball = r => new T.SphereGeometry(r, 40, 28);
  const g = new T.Group();
  const add = (geo, m, x, y, z, sx, sy, sz, parent) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx || 1, sy || 1, sz || 1); (parent || g).add(o); return o; };
  add(ball(1), BLUE, 0, 0, 0, .55, .5, .78);                    // body
  add(ball(1), ORANGE, 0, -.13, .2, .43, .36, .52);             // chest
  add(ball(.42), BLUE, 0, .4, .55);                             // head
  const beak = add(new T.ConeGeometry(.1, .28, 28), ORANGE, 0, .36, 1.02); beak.rotation.x = Math.PI / 2;
  for (const s of [1, -1]){
    add(ball(.085), DARK, .22 * s, .47, .9);                    // eyes
    add(ball(.03), WHITE, .25 * s, .5, .97);                    // eye shine
  }
  for (const [a, sc] of [[0, 1], [.32, .9], [-.32, .9]]){       // tail: three rounded feathers fanned out
    const f = add(ball(1), WING, Math.sin(a) * .2, .12, -.92, .12 * sc, .05, .4 * sc); f.rotation.set(-.35, a, 0);
  }
  const wing = s => {
    const pivot = new T.Group(); pivot.position.set(.4 * s, .14, .05); g.add(pivot);
    add(ball(1), WING, .52 * s, 0, -.04, .6, .07, .34, pivot);
    add(ball(1), WING, .98 * s, -.01, -.14, .34, .05, .22, pivot); // wing tip feathers
    return pivot;
  };
  wingL = wing(1); wingR = wing(-1);
  return g;
}

function setup(){
  canvas = document.createElement("canvas");
  canvas.id = "birdfx"; canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  try { renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:true}); } catch (e) { canvas.remove(); throw e; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(35, 1, .1, 100); camera.position.set(0, 0, 10);
  scene.add(new T.HemisphereLight(0xffffff, 0xc9b8d8, 2.4));
  const sun = new T.DirectionalLight(0xfff0dc, 2.2); sun.position.set(3, 6, 7); scene.add(sun);
  const rim = new T.DirectionalLight(0xd9e6ff, 1.2); rim.position.set(-4, 3, -5); scene.add(rim); // soft edge light from behind
  bird = makeBird(); bird.visible = false; scene.add(bird);
  size(); addEventListener("resize", size);
}

function size(){
  if (!renderer) return;
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  // Straight across the screen from right to left, just past both edges, in a gentle wave that rises a little.
  const halfH = Math.tan(17.5 * Math.PI / 180) * 10, halfW = halfH * camera.aspect, x = halfW + 1.1;
  curve = new T.CatmullRomCurve3([
    new T.Vector3(x, -.35 * halfH, -1.2), new T.Vector3(x * .45, .05 * halfH, .3),
    new T.Vector3(0, .22 * halfH, .6), new T.Vector3(-x * .45, .12 * halfH, .2), new T.Vector3(-x, .45 * halfH, -1)
  ]);
  bird.scale.setScalar(Math.max(.5, Math.min(.72, camera.aspect * .75))); // smaller on narrow phone screens
}

const ease = t => t * .85 + (1 - Math.cos(t * Math.PI)) / 2 * .15; // nearly steady speed
const tmp = () => new T.Vector3();

// Put the bird at point u (0 to 1) along the path, with wings at time t (seconds).
function pose(u, t){
  const p = curve.getPointAt(u), tan = curve.getTangentAt(u), ahead = curve.getTangentAt(Math.min(1, u + .03));
  bird.position.copy(p);
  bird.lookAt(tmp().copy(p).add(tan));
  bird.rotateY(.5);                                                     // turn its face a little towards you
  bird.rotateZ(Math.max(-.35, Math.min(.35, (ahead.y - tan.y) * -6)));  // lean with the wave
  // Steady flapping with a short glide in the middle.
  const glide = Math.max(0, 1 - Math.abs(u - .5) / .1);
  const amp = .95 * (1 - glide) + .15 * glide, rest = .1 + .25 * glide;
  const f = Math.sin(t * 24) * amp + rest;
  wingL.rotation.z = f; wingR.rotation.z = -f;
  bird.position.y += -Math.sin(t * 24) * .06 * (1 - glide);
  renderer.render(scene, camera);
}

function fly(){
  if (flying || !T || !renderer) return;
  flying = true; armed = false;
  bird.visible = true; canvas.classList.add("on");
  const t0 = performance.now();
  const frame = now => {
    // The first frame's timestamp can be a little before t0, so never go below 0.
    const ms = Math.max(0, now - t0), t = ms / FLIGHT_MS;
    const done = () => { bird.visible = false; renderer.render(scene, camera); canvas.classList.remove("on"); flying = false; };
    if (t >= 1) return done();
    try { pose(ease(t), ms / 1000); } catch (e) { return done(); } // never leave a frozen bird on screen
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// Flies once each time you scroll down out of the top section; scrolling back to the top lets it fly again.
function onScroll(){
  const r = hero.getBoundingClientRect();
  if (r.top > -40) armed = true;
  if (r.bottom < innerHeight * .9) load().catch(() => {});
  if (armed && !flying && r.bottom < innerHeight * .7) load().then(fly, () => {});
}

if (hero && !reduced){
  addEventListener("scroll", onScroll, {passive:true});
  // Start loading quietly once the page has settled, so the bird is ready before anyone scrolls.
  addEventListener("load", () => setTimeout(() => load().catch(() => {}), 1200));
}
// For checking the animation by hand: habitpotBird.pose(0.5) or habitpotBird.fly().
window.habitpotBird = {fly: () => load().then(() => { armed = true; fly(); }), pose: u => load().then(() => { bird.visible = true; canvas.classList.add("on"); pose(u, 0); })};
