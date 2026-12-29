// Creek and puddles: own WebGL shader (flow normals, mirrored reflection, refraction of what was already drawn,
// depth tint, shore foam, rain rings). Nothing is taken from sskaffy/Realistic-Water: it is a Minecraft mod whose
// licence does not allow reuse here.
import * as THREE from 'three';
import { Q, uTime, height, creekX, CREEK_Y, PUDDLES, texLoader } from './core.js';
import { skyU, SKY_GLSL } from './sky.js';

// wave, foam and caustic textures: threejs-environment-water-and-sky (MIT, © 2021 Frederico Gonçalves)
const tex = f => { const t = texLoader.load('assets/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
export function createWater(scene, renderer) {
  const U = {
    ...skyU, tBack: { value: null }, tMirror: { value: null }, mirrorMatrix: { value: new THREE.Matrix4() }, useMirror: { value: 0 },
    res: { value: new THREE.Vector2(1, 1) }, rain: { value: 0 },
    tNormal: { value: tex('water_normal.jpg') }, tFoam: { value: tex('water_foam.jpg') }, tCaustics: { value: tex('water_caustics.jpg') },
    fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute float depth; varying float vDepth; varying vec3 vW; varying vec4 vM; uniform mat4 mirrorMatrix;
      void main(){ vDepth = depth; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vM = mirrorMatrix * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: SKY_GLSL + `
      uniform sampler2D tBack, tMirror, tNormal, tFoam, tCaustics; uniform float useMirror, rain, fogDensity; uniform vec2 res; uniform vec3 fogColor;
      varying float vDepth; varying vec3 vW; varying vec4 vM;
      float waves(vec2 p){ return sn(p * 1.7 + vec2(0.0, -uTime * 0.9)) * 0.6 + sn(p * 4.3 + vec2(uTime * 0.35, -uTime * 1.5)) * 0.28 + sn(p * 9.0 - uTime * 0.7) * 0.12; }
      float rings(vec2 p){ vec2 c = floor(p), f = fract(p) - 0.5; float t = fract(uTime * 1.1 + sh(c)); float d = length(f - (vec2(sh(c + 3.1), sh(c + 9.7)) - 0.5) * 0.5);
        return sin((d - t * 0.45) * 55.0) * smoothstep(0.07, 0.0, abs(d - t * 0.45)) * (1.0 - t); }
      void main(){
        if(vDepth <= 0.0) discard;
        vec2 p = vW.xz; float e = 0.06;
        float h0 = waves(p), hx = waves(p + vec2(e, 0.0)), hz = waves(p + vec2(0.0, e));
        vec2 wn = texture2D(tNormal, p * 0.19 + vec2(0.01, -0.07) * uTime).xy + texture2D(tNormal, p * 0.43 + vec2(-0.03, -0.11) * uTime).xy - 1.0;
        vec3 n = vec3((h0 - hx) * 0.45 + wn.x * 0.3, 1.0, (h0 - hz) * 0.45 + wn.y * 0.3);
        if(rain > 0.01){ vec2 q = p * 2.6; float r0 = rings(q); n.x += (r0 - rings(q + vec2(e, 0.0))) * rain * 0.6; n.z += (r0 - rings(q + vec2(0.0, e))) * rain * 0.6; }
        n = normalize(n);
        vec3 V = normalize(cameraPosition - vW), R = reflect(-V, n); R.y = abs(R.y);
        float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
        vec3 refl = skyColor(R) * 0.75;
        if(useMirror > 0.5) refl = texture2D(tMirror, vM.xy / vM.w + n.xz * 0.04).rgb;
        vec2 uv = gl_FragCoord.xy / res;
        vec3 bed = texture2D(tBack, uv + n.xz * 0.045 * clamp(vDepth * 2.5, 0.0, 1.0)).rgb;
        float deep = 1.0 - exp(-vDepth * 2.6);
        float light = texture2D(tCaustics, p * 0.35 + n.xz * 0.2 + vec2(0.02, -0.05) * uTime).r * texture2D(tCaustics, p * 0.27 - vec2(0.03, 0.04) * uTime).r;
        bed += sunCol * light * 0.55 * (1.0 - deep) * smoothstep(0.03, 0.25, vDepth) * (1.0 - cover * 0.7);
        vec3 body = mix(bed * vec3(0.72, 0.86, 0.8), horizon * vec3(0.1, 0.2, 0.16), deep);
        vec3 c = mix(body, refl, clamp(fres + 0.06, 0.0, 1.0));
        c += sunCol * pow(max(dot(R, sunDir), 0.0), 220.0) * 2.5 * (1.0 - cover * 0.6);
        float foam = smoothstep(0.22, 0.02, vDepth) * smoothstep(0.2, 0.7, texture2D(tFoam, p * 0.6 + vec2(uTime * 0.03, -uTime * 0.16)).r);
        c = mix(c, horizon * 0.9 + sunCol * 0.25, foam * 0.75);
        float d = length(cameraPosition - vW), f = 1.0 - exp(-pow(d * fogDensity * 1.6, 1.35));
        gl_FragColor = vec4(mix(c, fogColor, f), smoothstep(0.0, 0.05, vDepth));
      }`,
  });
  const group = new THREE.Group(); scene.add(group);
  function sheet(geo, level) {
    const p = geo.attributes.position, d = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) d[i] = level - height(p.getX(i), p.getZ(i));
    geo.setAttribute('depth', new THREE.BufferAttribute(d, 1));
    const m = new THREE.Mesh(geo, material); group.add(m); return m;
  }
  // creek: a ribbon that follows the carved channel, in pieces so off-screen parts are culled
  for (let z0 = -170; z0 < 170; z0 += 34) {
    const nx = 14, nz = 68, pos = [], idx = [];
    for (let j = 0; j <= nz; j++) { const z = z0 + j * 0.5; for (let i = 0; i <= nx; i++) pos.push(creekX(z) + (i / nx - 0.5) * 8, CREEK_Y, z); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    sheet(g, CREEK_Y);
  }
  for (const p of PUDDLES) {
    const level = height(p.x, p.z) + 0.09;
    sheet(new THREE.RingGeometry(0.02, p.r * 1.1, 28, 6).rotateX(-Math.PI / 2).translate(p.x, level, p.z), level);
  }

  // copy of the opaque frame (for refraction) and the mirrored view (desktop only)
  const back = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const mirror = Q.mirror ? new THREE.WebGLRenderTarget(512, 384, { type: THREE.HalfFloatType }) : null;
  U.tBack.value = back.texture; if (mirror) U.tMirror.value = mirror.texture;
  const copy = new THREE.Scene(), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const copyMat = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy,0.0,1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ gl_FragColor = texture2D(t, v); }' });
  copy.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat));

  const cam = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), f = new THREE.Vector3(), up = new THREE.Vector3(), target = new THREE.Vector3();
  function renderMirror(camera) {
    camera.getWorldDirection(f); up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    cam.position.set(camera.position.x, 2 * CREEK_Y - camera.position.y, camera.position.z);
    cam.up.set(up.x, -up.y, up.z); target.set(cam.position.x + f.x, cam.position.y - f.y, cam.position.z + f.z); cam.lookAt(target);
    cam.near = camera.near; cam.far = camera.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    U.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // oblique near plane: only what is above the water appears in the reflection
    plane.set(new THREE.Vector3(0, 1, 0), -CREEK_Y).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const m = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1; m[14] = clip.w;
    group.visible = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(scene, cam);
    group.visible = true; renderer.shadowMap.autoUpdate = true;
  }
  let n = 0;
  return {
    group,
    resize(w, h) { U.res.value.set(w, h); back.setSize(w >> 1, h >> 1); },
    /** draw the frame into target: opaque world first, then the water over it */
    render(target_, camera, sky) {
      U.rain.value = sky.rain; U.fogColor.value.copy(scene.fog.color); U.fogDensity.value = scene.fog.density;
      const nearCreek = Math.abs(camera.position.x - creekX(camera.position.z)) < 30;
      U.useMirror.value = mirror && nearCreek ? 1 : 0;
      if (mirror && nearCreek && n++ % 2 === 0) renderMirror(camera);
      group.visible = false; renderer.setRenderTarget(target_); renderer.clear(); renderer.render(scene, camera);
      copyMat.uniforms.t.value = target_.texture; renderer.setRenderTarget(back); renderer.render(copy, ortho);
      group.visible = true; renderer.setRenderTarget(target_);
      const bg = scene.children.filter(o => o.visible && o !== group); for (const o of bg) if (!o.isLight) o.visible = false;
      renderer.shadowMap.autoUpdate = false; renderer.render(scene, camera); renderer.shadowMap.autoUpdate = true;
      for (const o of bg) o.visible = true;
    },
  };
}
