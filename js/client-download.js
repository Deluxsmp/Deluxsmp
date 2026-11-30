(() => {
    if (window.MCPVPClientDownload) {
        return;
    }

    const vertexShaderSource = `#version 300 es
        in vec2 a_position;
        out vec2 v_uv;

        void main() {
            v_uv = a_position * 0.5 + 0.5;
            gl_Position = vec4(a_position, 0.0, 1.0);
        }
    `;

    const liquidFragmentShaderSource = `#version 300 es
        precision highp float;
        precision highp int;

        in vec2 v_uv;
        out vec4 fragColor;

        uniform vec2 u_resolution;
        uniform float u_pixelRatio;
        uniform float u_time;
        uniform vec4 u_colors[8];
        uniform int u_colors_length;
        uniform float u_contrast;
        uniform float u_distBias;
        uniform float u_dither;
        uniform float u_ditherMode;
        uniform float u_exposure;
        uniform float u_jellify;
        uniform float u_loop;
        uniform float u_saturation;
        uniform float u_scale;
        uniform float u_seed;
        uniform float u_speed;
        uniform float u_turbAmp;
        uniform float u_turbFreq;
        uniform float u_turbIter;
        uniform float u_waveFreq;

        const float GOLDEN_ANGLE = 2.3999632;
        const float TAU = 6.28318530;

        uvec3 hash3(uvec3 v) {
            v = v * 1664525u + 1013904223u;
            v.x += v.y * v.z;
            v.y += v.z * v.x;
            v.z += v.x * v.y;
            v ^= v >> 16u;
            v.x += v.y * v.z;
            v.y += v.z * v.x;
            v.z += v.x * v.y;
            return v;
        }

        vec3 seedRandom(float seedVal) {
            uvec3 s = uvec3(
                floatBitsToUint(seedVal),
                floatBitsToUint(seedVal * 1.5 + 7.31),
                floatBitsToUint(seedVal * 2.7 + 13.37)
            );
            s = hash3(s);
            return vec3(s) / float(0xFFFFFFFFu);
        }

        vec3 toLinear(vec3 c) {
            return pow(c, vec3(2.2));
        }

        vec3 toSrgb(vec3 c) {
            return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
        }

        vec3 linearToOklab(vec3 c) {
            float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
            float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
            float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;

            l = pow(max(l, 0.0), 1.0 / 3.0);
            m = pow(max(m, 0.0), 1.0 / 3.0);
            s = pow(max(s, 0.0), 1.0 / 3.0);

            return vec3(
                0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
            );
        }

        vec3 oklabToLinear(vec3 c) {
            float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
            float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
            float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;

            l = l * l * l;
            m = m * m * m;
            s = s * s * s;

            return vec3(
                4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
            );
        }

        vec3 oklabToLch(vec3 lab) {
            return vec3(lab.x, length(lab.yz), atan(lab.z, lab.y));
        }

        vec3 lchToOklab(vec3 lch) {
            return vec3(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z));
        }

        vec3 mixLch(vec3 lab0, vec3 lab1, float t) {
            vec3 lch0 = oklabToLch(lab0);
            vec3 lch1 = oklabToLch(lab1);

            if (lch0.y < 0.05) lch0.z = lch1.z;
            if (lch1.y < 0.05) lch1.z = lch0.z;

            float dh = lch1.z - lch0.z;
            if (dh > 3.14159265) dh -= TAU;
            if (dh < -3.14159265) dh += TAU;

            return lchToOklab(vec3(
                mix(lch0.x, lch1.x, t),
                mix(lch0.y, lch1.y, t),
                lch0.z + dh * t
            ));
        }

        vec3 getColor(int idx) {
            if (u_colors_length < 1) return vec3(0.0);
            int safeIdx = clamp(idx, 0, u_colors_length - 1);
            return u_colors[safeIdx].rgb;
        }

        vec3 paletteN(float t, int count) {
            if (count < 1) return vec3(0.0);
            if (count < 2) return toLinear(getColor(0));

            float segmentSize = 1.0 / float(count - 1);
            t = clamp(t, 0.0, 1.0);
            int idx = min(int(floor(t / segmentSize)), count - 2);
            float localT = clamp((t - float(idx) * segmentSize) / segmentSize, 0.0, 1.0);

            vec3 lab0 = linearToOklab(toLinear(getColor(idx)));
            vec3 lab1 = linearToOklab(toLinear(getColor(idx + 1)));
            return oklabToLinear(mixLch(lab0, lab1, localT));
        }

        float IGN(vec2 uv) {
            return fract(52.9829189 * fract(dot(uv, vec2(0.06711056, 0.00583715))));
        }

        float quickNoise(vec2 p) {
            return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
        }

        float getDither(vec2 p, float mode) {
            if (mode < 0.5) return 0.5;
            if (mode < 1.5) return IGN(p);
            return quickNoise(p);
        }

        vec3 softGamutMap(vec3 linearRgb) {
            float maxC = max(linearRgb.r, max(linearRgb.g, linearRgb.b));
            float minC = min(linearRgb.r, min(linearRgb.g, linearRgb.b));

            if (minC >= 0.0 && maxC <= 1.0) return linearRgb;

            vec3 lab = linearToOklab(max(linearRgb, 0.0));
            float lightness = clamp(lab.x, 0.0, 1.0);
            float chroma = length(lab.yz);
            float hue = atan(lab.z, lab.y);
            float maxChroma = 0.4 * (1.0 - pow(abs(2.0 * lightness - 1.0), 2.0));

            if (chroma > maxChroma * 0.7) {
                float knee = maxChroma * 0.7;
                chroma = knee + (maxChroma - knee) * tanh((chroma - knee) / (maxChroma - knee + 0.001));
            }

            return clamp(oklabToLinear(vec3(lightness, chroma * cos(hue), chroma * sin(hue))), 0.0, 1.0);
        }

        vec3 applyContrastSaturation(vec3 linearRgb, float contrast, float saturation) {
            vec3 lab = linearToOklab(linearRgb);
            float chroma = length(lab.yz);
            float hue = atan(lab.z, lab.y);

            lab.x = clamp((lab.x - 0.5) * contrast + 0.5, 0.0, 1.0);
            chroma *= saturation;
            lab.y = chroma * cos(hue);
            lab.z = chroma * sin(hue);
            return oklabToLinear(lab);
        }

        void main() {
            vec2 fragCoord = v_uv * u_resolution;
            vec2 p = (fragCoord * 2.0 - u_resolution) / u_resolution.y;
            int colorCount = u_colors_length;

            if (colorCount < 1) {
                fragColor = vec4(0.0, 0.0, 0.0, 1.0);
                return;
            }

            float t = u_time * 0.3;
            float looping = step(0.5, u_loop);
            float phase = TAU * u_time / max(u_loop, 0.01);
            float radius = u_loop * u_speed * 0.3 / TAU;
            float tA = sin(phase) * radius;
            float tB = (1.0 - cos(phase)) * radius;
            vec3 seedOffset = seedRandom(u_seed);
            vec3 seedOffset2 = seedRandom(u_seed + 100.0);
            float seedAngle = u_seed * GOLDEN_ANGLE;
            vec2 seedPhase = (seedOffset2.xy - 0.5) * TAU;
            float cs = cos(seedAngle);
            float sn = sin(seedAngle);
            p = mat2(cs, -sn, sn, cs) * p;
            float dither = getDither(floor(fragCoord / u_pixelRatio), u_ditherMode);
            float totalVal = 0.0;
            float totalWeight = 0.0;
            int turbIter = int(u_turbIter);
            float freq = 1.0 / max(u_turbFreq, 0.01);

            for (float i = 0.0; i < 4.0; i++) {
                float eph = i / 4.0;
                vec2 q = p * u_scale;
                float sq = eph * eph;

                if (u_jellify > 0.5) {
                    q.yx *= mix(1.0, 0.5, 1.0 - exp(-sq));
                }

                float a = seedPhase.x;
                float d = seedPhase.y;

                for (int j = 2; j < 13; j++) {
                    if (j >= turbIter) break;
                    float fj = float(j);
                    float t1 = mix(t * u_speed, tA, looping);
                    float t2 = mix(t * u_speed, tB, looping);
                    q += u_turbAmp * sin(q.yx / freq * fj + t1 + vec2(a, d) + seedOffset.xy * fj) / fj;
                    a += cos(fj + d * 1.2 + q.x * 2.0 - t1 + seedOffset2.z + t2 * 0.3 * looping);
                    d += sin(fj * q.y + a + seedOffset.z + t1 + seedOffset2.y + t2 * 0.3 * looping);
                }

                float value = 0.5 + 0.5 * sin(length(q.yx + vec2(a, d) * 0.2) * u_waveFreq + i * i + seedOffset.x);
                float weight = smoothstep(0.0, 0.5, eph) * smoothstep(1.0, 0.5, eph);
                totalVal += value * weight;
                totalWeight += weight;
            }

            float value = totalVal / totalWeight;
            value = clamp((value - 0.3) / 0.4, 0.0, 1.0);
            value = pow(value, exp(-u_distBias));
            value = clamp(value + (dither - 0.5) * u_dither, 0.0, 1.0);

            vec3 color = paletteN(value, colorCount);
            color *= u_exposure;
            color = applyContrastSaturation(color, u_contrast, u_saturation);
            color = softGamutMap(color);
            color = toSrgb(color);
            fragColor = vec4(color, 1.0);
        }
    `;

    const compileShader = (gl, type, source) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.warn('MCPVP client banner shader failed to compile:', gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }

        return shader;
    };

    const createProgram = (gl) => {
        const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
        const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, liquidFragmentShaderSource);

        if (!vertexShader || !fragmentShader) {
            return null;
        }

        const program = gl.createProgram();
        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);
        gl.linkProgram(program);
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.warn('MCPVP client banner shader failed to link:', gl.getProgramInfoLog(program));
            gl.deleteProgram(program);
            return null;
        }

        return program;
    };

    const initPixelLayer = (canvas, source) => {
        const context = canvas.getContext('2d', { alpha: true });
        const image = new Image();
        let stopped = false;

        const draw = () => {
            if (stopped || !canvas.isConnected || !image.naturalWidth) {
                return;
            }

            const cssWidth = canvas.clientWidth;
            const cssHeight = canvas.clientHeight;

            if (!cssWidth || !cssHeight) {
                return;
            }

            const cellsY = 47;
            const cellsX = Math.max(1, Math.ceil(cellsY * cssWidth / cssHeight));
            canvas.width = cellsX;
            canvas.height = cellsY;
            context.imageSmoothingEnabled = false;

            const scale = Math.max(cellsX / image.naturalWidth, cellsY / image.naturalHeight);
            const width = image.naturalWidth * scale;
            const height = image.naturalHeight * scale;
            context.clearRect(0, 0, cellsX, cellsY);
            context.drawImage(image, (cellsX - width) / 2, (cellsY - height) / 2, width, height);
        };

        const resizeObserver = new ResizeObserver(draw);
        resizeObserver.observe(canvas);
        image.addEventListener('load', draw, { once: true });
        image.src = source;

        if (image.complete) {
            draw();
        }

        return () => {
            stopped = true;
            resizeObserver.disconnect();
            image.src = '';
        };
    };

    const initLiquidLayer = (canvas) => {
        const gl = canvas.getContext('webgl2', {
            alpha: true,
            antialias: false,
            depth: false,
            premultipliedAlpha: true,
            preserveDrawingBuffer: false,
            stencil: false,
        });

        if (!gl) {
            return () => {};
        }

        const program = createProgram(gl);

        if (!program) {
            return () => {};
        }

        const buffer = gl.createBuffer();
        const positionLocation = gl.getAttribLocation(program, 'a_position');
        const uniform = (name) => gl.getUniformLocation(program, name);
        const locations = {
            colors: uniform('u_colors[0]'),
            colorsLength: uniform('u_colors_length'),
            contrast: uniform('u_contrast'),
            distBias: uniform('u_distBias'),
            dither: uniform('u_dither'),
            ditherMode: uniform('u_ditherMode'),
            exposure: uniform('u_exposure'),
            jellify: uniform('u_jellify'),
            loop: uniform('u_loop'),
            pixelRatio: uniform('u_pixelRatio'),
            resolution: uniform('u_resolution'),
            saturation: uniform('u_saturation'),
            scale: uniform('u_scale'),
            seed: uniform('u_seed'),
            speed: uniform('u_speed'),
            time: uniform('u_time'),
            turbAmp: uniform('u_turbAmp'),
            turbFreq: uniform('u_turbFreq'),
            turbIter: uniform('u_turbIter'),
            waveFreq: uniform('u_waveFreq'),
        };

        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            -1, -1,
            1, -1,
            -1, 1,
            -1, 1,
            1, -1,
            1, 1,
        ]), gl.STATIC_DRAW);
        gl.useProgram(program);
        gl.enableVertexAttribArray(positionLocation);
        gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

        gl.uniform4fv(locations.colors, new Float32Array([
            0, 0, 0, 1,
            244 / 255, 42 / 255, 42 / 255, 1,
            1, 112 / 255, 64 / 255, 1,
            1, 184 / 255, 181 / 255, 1,
            1, 1, 1, 1,
            0, 0, 0, 1,
            0, 0, 0, 1,
            0, 0, 0, 1,
        ]));
        gl.uniform1i(locations.colorsLength, 5);
        gl.uniform1f(locations.contrast, 1.1);
        gl.uniform1f(locations.distBias, 0);
        gl.uniform1f(locations.dither, 0.05);
        gl.uniform1f(locations.ditherMode, 0);
        gl.uniform1f(locations.exposure, 1.1);
        gl.uniform1f(locations.jellify, 0);
        gl.uniform1f(locations.loop, 0);
        gl.uniform1f(locations.saturation, 1);
        gl.uniform1f(locations.scale, 0.27);
        gl.uniform1f(locations.seed, 645);
        gl.uniform1f(locations.speed, 0.4);
        gl.uniform1f(locations.turbAmp, 0.6);
        gl.uniform1f(locations.turbFreq, 0.1);
        gl.uniform1f(locations.turbIter, 7);
        gl.uniform1f(locations.waveFreq, 3.8);

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const startedAt = performance.now();
        let animationFrame = 0;
        let animationTimer = 0;
        let visible = false;
        let stopped = false;

        const resize = () => {
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            // The liquid field contains broad gradients, so a half-resolution
            // buffer preserves its appearance while keeping the animation light.
            const pixelRatio = 0.5;
            const renderWidth = Math.max(1, Math.round(width * pixelRatio));
            const renderHeight = Math.max(1, Math.round(height * pixelRatio));

            if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
                canvas.width = renderWidth;
                canvas.height = renderHeight;
            }

            gl.viewport(0, 0, renderWidth, renderHeight);
            gl.uniform2f(locations.resolution, renderWidth, renderHeight);
            gl.uniform1f(locations.pixelRatio, pixelRatio);
        };

        const render = (now) => {
            animationFrame = 0;

            if (stopped || !visible || !canvas.isConnected) {
                return;
            }

            resize();
            gl.uniform1f(locations.time, reducedMotion ? 0 : (now - startedAt) / 1000);
            gl.drawArrays(gl.TRIANGLES, 0, 6);

            if (!reducedMotion) {
                animationTimer = window.setTimeout(() => {
                    animationTimer = 0;
                    animationFrame = requestAnimationFrame(render);
                }, 50);
            }
        };

        const resizeObserver = new ResizeObserver(() => {
            if (reducedMotion && visible) {
                render(startedAt);
            }
        });

        const intersectionObserver = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;

            if (!visible) {
                cancelAnimationFrame(animationFrame);
                clearTimeout(animationTimer);
                animationFrame = 0;
                animationTimer = 0;
                return;
            }

            if (!animationFrame && !animationTimer) {
                animationFrame = requestAnimationFrame(render);
            }
        });

        resizeObserver.observe(canvas);
        intersectionObserver.observe(canvas);

        return () => {
            stopped = true;
            cancelAnimationFrame(animationFrame);
            clearTimeout(animationTimer);
            resizeObserver.disconnect();
            intersectionObserver.disconnect();
            gl.deleteBuffer(buffer);
            gl.deleteProgram(program);
        };
    };

    let cleanup = () => {};

    const init = () => {
        cleanup();

        const banner = document.querySelector('[data-client-download]');

        if (!banner) {
            cleanup = () => {};
            return;
        }

        const pixelCanvas = banner.querySelector('.client-download__pixels-canvas');
        const liquidCanvas = banner.querySelector('.client-download__liquid-canvas');
        const disposers = [];

        if (pixelCanvas && banner.dataset.clientTexture) {
            disposers.push(initPixelLayer(pixelCanvas, banner.dataset.clientTexture));
        }

        if (liquidCanvas) {
            disposers.push(initLiquidLayer(liquidCanvas));
        }

        cleanup = () => {
            disposers.forEach((dispose) => dispose());
            cleanup = () => {};
        };
    };

    window.MCPVPClientDownload = { init };
    document.addEventListener('livewire:navigate', () => cleanup());
    window.MCPVPPage.onReady(init);
})();
