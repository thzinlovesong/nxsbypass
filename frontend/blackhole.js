/* ============================================================
   NXS BYPASS · EVENT HORIZON
   Gargantua-style black hole: Keplerian particle disk (GPU),
   gravitationally lensed halo, photon ring, HDR bloom.
   Requires THREE r128 + EffectComposer/RenderPass/ShaderPass/
   UnrealBloomPass (+ CopyShader, LuminosityHighPassShader).
   Units: 1.0 = shadow radius (event horizon silhouette).
   ============================================================ */
(() => {
    'use strict';

    const canvas = document.getElementById('blackhole-canvas');
    if (!canvas || !window.THREE) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lowPower = window.innerWidth < 900 || /Android|iPhone|iPad/i.test(navigator.userAgent);
    const TAU = Math.PI * 2;

    /* ---------- Tunables ---------- */
    const CFG = {
        camZ: 100,
        fov: 40,
        inner: 1.7,                 // inner edge of the disk (ISCO-like)
        outer: 5.6,                 // outer edge
        diskCount: lowPower ? 45000 : 110000,
        haloCount: lowPower ? 14000 : 36000,
        starCount: lowPower ? 900 : 1800,
        spin: 2.2,                  // angular speed scale (Keplerian: w = spin / r^1.5)
        tilt: 0.27,                 // rad, how much we look "from above" (oblique view)
        roll: -0.2,                 // rad, disk roll on screen
        diskIntensity: 0.07,        // per-particle alpha  (raise for denser light)
        haloIntensity: 0.055,
        bloom: { strength: lowPower ? 0.7 : 0.85, radius: 0.75, threshold: 0.3 },
        exposure: 1.15
    };

    /* ---------- Renderer ---------- */
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    } catch (err) {
        document.documentElement.classList.add('no-webgl');
        return;
    }
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 1);

    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(CFG.fov, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 0, CFG.camZ);

    /* ---------- Post-processing (HDR so colours never clip to white) ---------- */
    const hdrOK = renderer.capabilities.isWebGL2 || renderer.extensions.has('EXT_color_buffer_half_float');
    const rt = new THREE.WebGLRenderTarget(
        window.innerWidth * pixelRatio,
        window.innerHeight * pixelRatio,
        {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: hdrOK ? THREE.HalfFloatType : THREE.UnsignedByteType
        }
    );
    const composer = new THREE.EffectComposer(renderer, rt);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(window.innerWidth, window.innerHeight);

    composer.addPass(new THREE.RenderPass(scene, camera));

    const bloomPass = new THREE.UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        CFG.bloom.strength, CFG.bloom.radius, CFG.bloom.threshold
    );
    composer.addPass(bloomPass);

    // Final grade: hue-preserving tone map (keeps orange orange / blue blue),
    // subtle chromatic aberration, vignette, film grain.
    const FinalShader = {
        uniforms: {
            tDiffuse: { value: null },
            uTime: { value: 0 },
            uExposure: { value: CFG.exposure }
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float uTime;
            uniform float uExposure;
            varying vec2 vUv;

            float hash(vec2 p) {
                return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
            }

            void main() {
                vec2 cc = vUv - 0.5;
                float dd = dot(cc, cc);
                vec2 off = cc * dd * 0.014;

                vec3 c;
                c.r = texture2D(tDiffuse, vUv + off).r;
                c.g = texture2D(tDiffuse, vUv).g;
                c.b = texture2D(tDiffuse, vUv - off).b;

                c *= uExposure;

                // Tone map on the brightest channel and rescale: highlights roll off
                // without drifting to white, hue/saturation stay intact.
                float l = max(c.r, max(c.g, c.b));
                float m = 1.0 - exp(-l * 1.25);
                c *= m / max(l, 1e-4);

                c = pow(max(c, 0.0), vec3(0.9));

                c *= 1.0 - smoothstep(0.12, 0.5, dd) * 0.6;                 // vignette
                c += (hash(vUv * vec2(1920.0, 1080.0) + uTime) - 0.5) * 0.02; // grain

                gl_FragColor = vec4(max(c, 0.0), 1.0);
            }`
    };
    const finalPass = new THREE.ShaderPass(FinalShader);
    finalPass.renderToScreen = true;
    composer.addPass(finalPass);

    /* ---------- Shared uniforms ---------- */
    const shared = {
        uTime:   { value: 0 },
        uUnit:   { value: 1 },      // world size of 1 shadow radius
        uPx:     { value: 1 },      // pixels per world unit at distance 1
        uIntro:  { value: 0 },
        uDim:    { value: 1 },
        uIn:     { value: CFG.inner },
        uOut:    { value: CFG.outer },
        uRoll:   { value: CFG.roll },
        uSpin:   { value: CFG.spin }
    };

    /* ---------- Shared GLSL ---------- */
    const GLSL_COMMON = `
        uniform float uTime, uUnit, uPx, uIntro, uDim, uIn, uOut, uRoll, uSpin;

        // Monochrome ramp: white at the hot inner edge -> light gray -> dark gray at the rim
        vec3 diskColor(float t) {
            vec3 gold   = vec3(1.00, 1.00, 1.00);   // white-hot inner edge
            vec3 orange = vec3(0.74, 0.74, 0.76);   // light gray
            vec3 blue   = vec3(0.46, 0.47, 0.50);   // mid gray
            vec3 cyan   = vec3(0.28, 0.29, 0.32);   // dark gray rim
            vec3 c = mix(gold, orange, smoothstep(0.0, 0.28, t));
            c = mix(c, blue, smoothstep(0.38, 0.72, t));
            c = mix(c, cyan, smoothstep(0.72, 1.0, t));
            return c;
        }
        float diskLum(float t) {
            float dip = 1.0 - 0.35 * exp(-pow((t - 0.55) / 0.15, 2.0));
            return mix(1.7, 0.55, pow(t, 0.6)) * dip;
        }
    `;

    /* ---------- Scene root (positioned by layout()) ---------- */
    const bh = new THREE.Group();
    scene.add(bh);

    /* 1 · Event horizon: absolute black */
    const core = new THREE.Mesh(
        new THREE.SphereGeometry(1, 64, 64),
        new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    bh.add(core);

    /* 2 · Accretion disk (direct image): GPU-animated Keplerian particles */
    const tilt = new THREE.Group();
    tilt.rotation.order = 'ZXY';
    tilt.rotation.set(CFG.tilt, 0, CFG.roll);
    bh.add(tilt);

    (function buildDisk() {
        const n = CFG.diskCount;
        const aRadius = new Float32Array(n);
        const aPhase  = new Float32Array(n);
        const aHeight = new Float32Array(n);
        const aSeed   = new Float32Array(n);
        const aSize   = new Float32Array(n);
        const pos     = new Float32Array(n * 3); // dummy; positions are computed in the shader

        for (let i = 0; i < n; i++) {
            let r, phase, accept;
            do {
                // surface density ~ r^-1.5  =>  count per radius ~ r^-0.5
                r = CFG.inner + (CFG.outer - CFG.inner) * Math.pow(Math.random(), 1.7);
                phase = Math.random() * TAU;
                // two spiral density waves (they get sheared by differential rotation)
                accept = 0.55 + 0.45 * Math.cos(2 * phase - 3.2 * Math.log(r));
            } while (Math.random() > accept);

            aRadius[i] = r;
            aPhase[i]  = phase;
            aHeight[i] = (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2; // ~gaussian [-1,1]
            aSeed[i]   = Math.random();
            aSize[i]   = 0.55 + Math.random() * 1.1;
        }

        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('aRadius', new THREE.BufferAttribute(aRadius, 1));
        g.setAttribute('aPhase',  new THREE.BufferAttribute(aPhase, 1));
        g.setAttribute('aHeight', new THREE.BufferAttribute(aHeight, 1));
        g.setAttribute('aSeed',   new THREE.BufferAttribute(aSeed, 1));
        g.setAttribute('aSize',   new THREE.BufferAttribute(aSize, 1));

        const m = new THREE.ShaderMaterial({
            uniforms: Object.assign({ uK: { value: CFG.diskIntensity } }, shared),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
                ${GLSL_COMMON}
                uniform float uK;
                attribute float aRadius, aPhase, aHeight, aSeed, aSize;
                varying vec3 vColor;
                varying float vAlpha;

                void main() {
                    float r = aRadius;
                    float t = clamp((r - uIn) / (uOut - uIn), 0.0, 1.0);

                    // Keplerian: angular velocity ~ r^-1.5 (inner rings orbit much faster)
                    float omega = uSpin * inversesqrt(r * r * r);
                    float a = aPhase - uTime * omega;

                    float rr = r * (1.0 + 0.025 * sin(aSeed * 57.0 + uTime * omega * 0.8));
                    float h  = aHeight * (0.10 + 0.07 * r);               // flared disk
                    vec3 pos = vec3(cos(a) * rr, h, sin(a) * rr);
                    vec3 vel = vec3(sin(a), 0.0, -cos(a));                // tangent of the orbit

                    vec4 mv = modelViewMatrix * vec4(pos, 1.0);

                    // Relativistic beaming: the side moving toward the camera is brighter
                    vec3 vv = normalize(mat3(modelViewMatrix) * vel);
                    float vrel = min(0.85, 0.95 * inversesqrt(r));
                    float D = 1.0 / (1.0 - 0.5 * vrel * vv.z);
                    float beam = D * D;

                    // Dust: some grains are cooler and dimmer
                    float dust = step(0.88, aSeed);
                    vec3 col = diskColor(t);
                    col = mix(col, col * vec3(0.5), dust);
                    float lum = diskLum(t) * beam * mix(1.0, 0.35, dust);

                    float edge  = smoothstep(0.0, 0.06, t);
                    float spark = 0.82 + 0.18 * sin(aSeed * 100.0 + uTime * 2.0);

                    vColor = col;
                    vAlpha = lum * uK * edge * spark * uIntro * uDim;

                    gl_Position = projectionMatrix * mv;
                    gl_PointSize = max(1.2, aSize * uUnit * 0.028 * uPx / -mv.z);
                }`,
            fragmentShader: `
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    vec2 c = gl_PointCoord - 0.5;
                    float f = exp(-dot(c, c) * 12.0);
                    gl_FragColor = vec4(vColor, f * vAlpha);
                }`
        });

        const pts = new THREE.Points(g, m);
        pts.frustumCulled = false;
        tilt.add(pts);
    })();

    /* 3 · Lensed halo: the far side of the disk, bent over/under the shadow */
    (function buildHalo() {
        const n = CFG.haloCount;
        const aRh    = new Float32Array(n);
        const aR     = new Float32Array(n);
        const aT     = new Float32Array(n);
        const aPhase = new Float32Array(n);
        const aSeed  = new Float32Array(n);
        const aSize  = new Float32Array(n);
        const pos    = new Float32Array(n * 3);

        for (let i = 0; i < n; i++) {
            const t = Math.pow(Math.random(), 1.8);
            aT[i]  = t;
            aR[i]  = CFG.inner + (CFG.outer - CFG.inner) * t;
            aRh[i] = 1.05 + Math.pow(t, 1.5) * 1.35;       // images pile up near the shadow edge
            aPhase[i] = Math.random() * TAU;
            aSeed[i]  = Math.random();
            aSize[i]  = 0.5 + Math.random() * 0.9;
        }

        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('aRh',    new THREE.BufferAttribute(aRh, 1));
        g.setAttribute('aR',     new THREE.BufferAttribute(aR, 1));
        g.setAttribute('aT',     new THREE.BufferAttribute(aT, 1));
        g.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
        g.setAttribute('aSeed',  new THREE.BufferAttribute(aSeed, 1));
        g.setAttribute('aSize',  new THREE.BufferAttribute(aSize, 1));

        const m = new THREE.ShaderMaterial({
            uniforms: Object.assign({ uK: { value: CFG.haloIntensity } }, shared),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: `
                ${GLSL_COMMON}
                uniform float uK;
                attribute float aRh, aR, aT, aPhase, aSeed, aSize;
                varying vec3 vColor;
                varying float vAlpha;

                void main() {
                    float a = aPhase - uTime * uSpin * inversesqrt(aR * aR * aR);
                    vec2 p0 = vec2(cos(a), sin(a));

                    // Strongest on the arcs above/below the shadow, fading toward the equator
                    float w    = 0.22 + 0.78 * pow(abs(p0.y), 0.75);
                    float side = p0.y > 0.0 ? 1.0 : 0.65;
                    float beam = 1.0 - 0.5 * p0.x;       // left side brighter (approaching)
                    beam *= beam;

                    float cr = cos(uRoll), sr = sin(uRoll);
                    vec2 p = vec2(p0.x * cr - p0.y * sr, p0.x * sr + p0.y * cr) * aRh;

                    // Camera-facing placement (screen-aligned ring around the hole)
                    vec4 cen = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
                    vec4 mv  = vec4(cen.xyz + vec3(p * uUnit, uUnit * 0.3), 1.0);

                    vec3 col = mix(diskColor(aT), vec3(1.0), 0.3);
                    float lum = mix(2.4, 0.7, aT) * w * side * beam;

                    vColor = col;
                    vAlpha = lum * uK * uIntro * uDim;

                    gl_Position = projectionMatrix * mv;
                    gl_PointSize = max(1.1, aSize * uUnit * 0.02 * uPx / -mv.z);
                }`,
            fragmentShader: `
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    vec2 c = gl_PointCoord - 0.5;
                    float f = exp(-dot(c, c) * 12.0);
                    gl_FragColor = vec4(vColor, f * vAlpha);
                }`
        });

        const pts = new THREE.Points(g, m);
        pts.frustumCulled = false;
        bh.add(pts);
    })();

    /* 4 · Photon ring: thin, hot, camera-facing */
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.0, 1.9, 256, 1),
        new THREE.ShaderMaterial({
            uniforms: shared,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            vertexShader: `
                varying vec2 vP;
                void main() {
                    vP = position.xy;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                uniform float uTime, uIntro, uDim;
                varying vec2 vP;
                void main() {
                    float d = length(vP);
                    if (d < 1.0) discard;
                    float e = d - 1.0;

                    float coreL = exp(-e * 55.0);
                    float glow  = exp(-e * 9.0);
                    float dop   = 1.0 - 0.4 * (vP.x / d);
                    float pulse = 0.94 + 0.06 * sin(uTime * 1.7);

                    vec3 col = mix(vec3(1.0), vec3(0.78), smoothstep(0.0, 0.25, e));
                    col = mix(col, vec3(0.45), smoothstep(0.25, 0.6, e) * 0.6);

                    float I = (coreL * 1.6 + glow * 0.3) * dop * pulse * uIntro * mix(0.6, 1.0, uDim);
                    gl_FragColor = vec4(col * I, 1.0);
                }`
        })
    );
    ring.renderOrder = 2;
    bh.add(ring);

    /* 5 · Star dust (separate depth => parallax) */
    const stars = (function buildStars() {
        const n = CFG.starCount;
        const p = new Float32Array(n * 3);
        const c = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            p[i * 3]     = (Math.random() - 0.5) * 440;
            p[i * 3 + 1] = (Math.random() - 0.5) * 240;
            p[i * 3 + 2] = -90 - Math.random() * 220;
            const v = 0.06 + Math.random() * 0.2;
            c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(p, 3));
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
        const pts = new THREE.Points(g, new THREE.PointsMaterial({
            size: 1.4, sizeAttenuation: false, vertexColors: true,
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
        }));
        scene.add(pts);
        return pts;
    })();

    /* ---------- Layout: hole on the right (~60% of the width) ---------- */
    function layout() {
        const w = window.innerWidth, h = window.innerHeight;
        const aspect = w / h;
        const visH = 2 * CFG.camZ * Math.tan(THREE.MathUtils.degToRad(CFG.fov / 2));
        const visW = visH * aspect;

        let ndcX, ndcY, R, dim;
        if (w >= 900 && aspect > 1.05) {
            ndcX = 0.30; ndcY = 0.0;                       // centre at 65% of the width
            R = Math.min(0.30 * visW / CFG.outer, visH * 0.17); // disk spans ~60% of the width
            dim = 1;
        } else {
            ndcX = 0.0; ndcY = 0.14;                       // behind the card on mobile
            R = Math.min(0.46 * visW / CFG.outer, visH * 0.12);
            dim = 0.6;
        }

        bh.position.set(ndcX * visW / 2, ndcY * visH / 2, 0);
        bh.scale.setScalar(R);

        shared.uUnit.value = R;
        shared.uDim.value  = dim;
        shared.uPx.value   = (h * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(CFG.fov / 2)));
    }

    /* ---------- Interaction (parallax) ---------- */
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    if (!reduceMotion) {
        window.addEventListener('pointermove', (e) => {
            mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
            mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
        }, { passive: true });
    }

    /* ---------- Loop ---------- */
    const clock = new THREE.Clock();
    let time = 0;
    const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

    function animate() {
        requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.05);
        const elapsed = clock.elapsedTime;

        time += dt * (reduceMotion ? 0.25 : 1);
        shared.uTime.value = time;
        finalPass.uniforms.uTime.value = elapsed;
        shared.uIntro.value = reduceMotion ? 1 : easeOutCubic(Math.min(elapsed / 3.2, 1));

        // Smooth parallax
        const k = 1 - Math.exp(-dt * 3);
        mouse.x += (mouse.tx - mouse.x) * k;
        mouse.y += (mouse.ty - mouse.y) * k;

        camera.position.x = mouse.x * 4.5;
        camera.position.y = -mouse.y * 3 + Math.sin(time * 0.3) * 0.4;
        camera.lookAt(0, 0, 0);

        tilt.rotation.x = CFG.tilt + mouse.y * 0.05;
        tilt.rotation.z = CFG.roll - mouse.x * 0.04;

        ring.quaternion.copy(camera.quaternion); // keep the photon ring facing the camera
        stars.rotation.z = time * 0.003;

        composer.render();
    }

    layout();
    animate();

    /* ---------- Resize ---------- */
    window.addEventListener('resize', () => {
        const w = window.innerWidth, h = window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer.setSize(w, h);
        layout();
    });
})();
