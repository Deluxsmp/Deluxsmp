(function (window) {
    const deg2rad = (d) => (parseFloat(d) || 0) * Math.PI / 180;

    const poses = {
        pose1: {
            skin: [3, 26, -1],
            head: [-13, 0, 0],
            body: [0, 0, 0],
            leftarm: [0, 5, 6],
            rightarm: [0, 2, -6],
            leftleg: [-5, 10, 3],
            rightleg: [0, -10, -4],
            camera: { dist: 50, h: -3, v: 12, lookY: 0 },
            light: { ambient: 58, direct: 100, h: 71, v: 44 },
        },
        pose2: {
            skin: [3, 26, -1],
            head: [-2, -27, 0],
            body: [0, 0, 0],
            leftarm: [0, 5, 6],
            rightarm: [0, 2, -6],
            leftleg: [-5, 10, 3],
            rightleg: [0, -10, -4],
            camera: { dist: 61, h: -3, v: 9, lookY: 0 },
            light: { ambient: 58, direct: 100, h: 71, v: 44 },
        },
        pose3: {
            skin: [-9,45,0],
            head: [-1,-44,0],
            body: [0, 0, 0],
            leftarm: [-13,0,7],
            rightarm: [-99,0,-54],
            leftleg: [-8,9,4],
            rightleg: [3,-3,-2],
            camera: { dist: 61, h: 0, v: 20, lookY: 0 },
            light: { ambient: 60, direct: 80, h: 71, v: 44 },
        },
        pose4: {
            skin: [-1, -106, -1],
            head: [9, 50, 0],
            body: [0, 0, 0],
            leftarm: [38, -6, -20],
            rightarm: [-319, -4, 33],
            leftleg: [0, 0, 4],
            rightleg: [3, 0, -4],
            camera: { dist: 61, h: -3, v: 9, lookY: 0 },
            light: { ambient: 58, direct: 100, h: 71, v: 44 },
        },
        pose5: {
            skin: [-1, 12, 5],
            head: [6, -5, -4],
            body: [0, 0, 0],
            leftarm: [-14, 9, 10],
            rightarm: [0, 17, -130],
            leftleg: [-2, 0, -6],
            rightleg: [0, 0, -7],
            camera: { dist: 61, h: -3, v: 0, lookY: 0 },
            light: { ambient: 58, direct: 100, h: 71, v: 44 },
        },
    };

    const defaultCamera = { dist: 50, h: -3, v: 12, lookY: 0 };
    const defaultLight = { ambient: 58, direct: 100, h: 71, v: 44 };

    function setUVs(box, u, v, width, height, depth, textureWidth, textureHeight) {
        const toFaceVertices = (x1, y1, x2, y2) => [
            new THREE.Vector2(x1 / textureWidth, 1.0 - y2 / textureHeight),
            new THREE.Vector2(x2 / textureWidth, 1.0 - y2 / textureHeight),
            new THREE.Vector2(x2 / textureWidth, 1.0 - y1 / textureHeight),
            new THREE.Vector2(x1 / textureWidth, 1.0 - y1 / textureHeight),
        ];
        const top = toFaceVertices(u + depth, v, u + width + depth, v + depth);
        const bottom = toFaceVertices(u + width + depth, v, u + width * 2 + depth, v + depth);
        const left = toFaceVertices(u, v + depth, u + depth, v + depth + height);
        const front = toFaceVertices(u + depth, v + depth, u + width + depth, v + depth + height);
        const right = toFaceVertices(u + width + depth, v + depth, u + width + depth * 2, v + height + depth);
        const back = toFaceVertices(u + width + depth * 2, v + depth, u + width * 2 + depth * 2, v + height + depth);
        const uvAttr = box.attributes.uv;
        const uvRight = [right[3], right[2], right[0], right[1]];
        const uvLeft = [left[3], left[2], left[0], left[1]];
        const uvTop = [top[3], top[2], top[0], top[1]];
        const uvBottom = [bottom[0], bottom[1], bottom[3], bottom[2]];
        const uvFront = [front[3], front[2], front[0], front[1]];
        const uvBack = [back[3], back[2], back[0], back[1]];
        const newUVData = [];
        for (const uvArray of [uvRight, uvLeft, uvTop, uvBottom, uvFront, uvBack]) {
            for (const uv of uvArray) {
                newUVData.push(uv.x, uv.y);
            }
        }
        uvAttr.set(new Float32Array(newUVData));
        uvAttr.needsUpdate = true;
    }

    // Minecraft treats a fully filled legacy overlay area as an unused hat.
    function legacyHasHat(image) {
        const canvas = document.createElement('canvas');
        canvas.width = image.width / 2;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, -canvas.width, 0);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let alpha = 3; alpha < pixels.length; alpha += 4) {
            if (pixels[alpha] < 128) return true;
        }
        return false;
    }

    // Slim skins leave the unused columns of both base-arm UV regions empty.
    function hasSlimArms(image) {
        if (image.width !== image.height || image.width < 64) return false;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0, 64, 64);
        const pixels = ctx.getImageData(0, 0, 64, 64).data;
        const transparent = (x, y, width, height) => {
            for (let row = y; row < y + height; row++) {
                for (let col = x; col < x + width; col++) {
                    if (pixels[(row * 64 + col) * 4 + 3] !== 0) return false;
                }
            }
            return true;
        };
        return transparent(54, 20, 2, 12) && transparent(46, 52, 2, 12)
            && transparent(50, 16, 2, 4) && transparent(42, 48, 2, 4);
    }

    class BodyPart extends THREE.Group {
        constructor(innerLayer, outerLayer) {
            super();
            this.innerLayer = innerLayer;
            this.outerLayer = outerLayer;
        }
    }

    class SkinObject extends THREE.Group {
        constructor(texture) {
            super();
            const legacy = texture.image.height * 2 === texture.image.width;
            const setSkinUVs = (box, u, v, width, height, depth) =>
                setUVs(box, u, v, width, height, depth, 64, legacy ? 32 : 64);
            texture.magFilter = THREE.NearestFilter;
            texture.minFilter = THREE.NearestFilter;
            const layer1Mat = new THREE.MeshStandardMaterial({ map: texture, side: THREE.FrontSide });
            const layer2Mat = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, transparent: true, alphaTest: 1e-5 });

            const headBox = new THREE.BoxGeometry(8, 8, 8);
            setSkinUVs(headBox, 0, 0, 8, 8, 8);
            const headMesh = new THREE.Mesh(headBox, layer1Mat);
            const head2Box = new THREE.BoxGeometry(9, 9, 9);
            setSkinUVs(head2Box, 32, 0, 8, 8, 8);
            const head2Mesh = new THREE.Mesh(head2Box, layer2Mat);
            head2Mesh.visible = !legacy || legacyHasHat(texture.image);
            this.head = new BodyPart(headMesh, head2Mesh);
            this.head.add(headMesh, head2Mesh);
            headMesh.position.y = 4;
            head2Mesh.position.y = 4;
            this.add(this.head);

            const bodyBox = new THREE.BoxGeometry(8, 12, 4);
            setSkinUVs(bodyBox, 16, 16, 8, 12, 4);
            const bodyMesh = new THREE.Mesh(bodyBox, layer1Mat);
            const body2Box = new THREE.BoxGeometry(8.5, 12.5, 4.5);
            setSkinUVs(body2Box, 16, 32, 8, 12, 4);
            const body2Mesh = new THREE.Mesh(body2Box, layer2Mat);
            this.body = new BodyPart(bodyMesh, body2Mesh);
            this.body.add(bodyMesh, body2Mesh);
            this.body.position.y = -6;
            this.add(this.body);

            const armWidth = hasSlimArms(texture.image) ? 3 : 4;
            const rightArmBox = new THREE.BoxGeometry(armWidth, 12, 4);
            setSkinUVs(rightArmBox, 40, 16, armWidth, 12, 4);
            const rightArmMesh = new THREE.Mesh(rightArmBox, layer1Mat);
            const rightArm2Box = new THREE.BoxGeometry(armWidth + 0.5, 12.5, 4.5);
            setSkinUVs(rightArm2Box, 40, 32, armWidth, 12, 4);
            const rightArm2Mesh = new THREE.Mesh(rightArm2Box, layer2Mat);
            const rightArmPivot = new THREE.Group();
            rightArmPivot.add(rightArmMesh, rightArm2Mesh);
            rightArmPivot.position.y = -4;
            this.rightArm = new BodyPart(rightArmMesh, rightArm2Mesh);
            this.rightArm.add(rightArmPivot);
            this.rightArm.position.set(-4 - armWidth / 2, -2, 0);
            this.add(this.rightArm);

            const leftArmBox = new THREE.BoxGeometry(armWidth, 12, 4);
            setSkinUVs(leftArmBox, legacy ? 40 : 32, legacy ? 16 : 48, armWidth, 12, 4);
            const leftArmMesh = new THREE.Mesh(leftArmBox, layer1Mat);
            const leftArm2Box = new THREE.BoxGeometry(armWidth + 0.5, 12.5, 4.5);
            setSkinUVs(leftArm2Box, 48, 48, armWidth, 12, 4);
            const leftArm2Mesh = new THREE.Mesh(leftArm2Box, layer2Mat);
            const leftArmPivot = new THREE.Group();
            leftArmPivot.add(leftArmMesh, leftArm2Mesh);
            leftArmPivot.position.y = -4;
            this.leftArm = new BodyPart(leftArmMesh, leftArm2Mesh);
            this.leftArm.add(leftArmPivot);
            this.leftArm.position.set(4 + armWidth / 2, -2, 0);
            this.add(this.leftArm);

            const rightLegBox = new THREE.BoxGeometry(4, 12, 4);
            setSkinUVs(rightLegBox, 0, 16, 4, 12, 4);
            const rightLegMesh = new THREE.Mesh(rightLegBox, layer1Mat);
            const rightLeg2Box = new THREE.BoxGeometry(4.5, 12.5, 4.5);
            setSkinUVs(rightLeg2Box, 0, 32, 4, 12, 4);
            const rightLeg2Mesh = new THREE.Mesh(rightLeg2Box, layer2Mat);
            const rightLegPivot = new THREE.Group();
            rightLegPivot.add(rightLegMesh, rightLeg2Mesh);
            rightLegPivot.position.y = -6;
            this.rightLeg = new BodyPart(rightLegMesh, rightLeg2Mesh);
            this.rightLeg.add(rightLegPivot);
            this.rightLeg.position.set(-1.9, -12, -0.1);
            this.add(this.rightLeg);

            const leftLegBox = new THREE.BoxGeometry(4, 12, 4);
            setSkinUVs(leftLegBox, legacy ? 0 : 16, legacy ? 16 : 48, 4, 12, 4);
            const leftLegMesh = new THREE.Mesh(leftLegBox, layer1Mat);
            const leftLeg2Box = new THREE.BoxGeometry(4.5, 12.5, 4.5);
            setSkinUVs(leftLeg2Box, 0, 48, 4, 12, 4);
            const leftLeg2Mesh = new THREE.Mesh(leftLeg2Box, layer2Mat);
            const leftLegPivot = new THREE.Group();
            leftLegPivot.add(leftLegMesh, leftLeg2Mesh);
            leftLegPivot.position.y = -6;
            this.leftLeg = new BodyPart(leftLegMesh, leftLeg2Mesh);
            this.leftLeg.add(leftLegPivot);
            this.leftLeg.position.set(1.9, -12, -0.1);
            this.add(this.leftLeg);

            if (legacy) {
                // The original format shares mirrored limb faces and has only a head overlay.
                leftArmMesh.scale.x = -1;
                leftLegMesh.scale.x = -1;
                for (const part of [this.body, this.rightArm, this.leftArm, this.rightLeg, this.leftLeg]) {
                    part.outerLayer.visible = false;
                }
            }
        }
    }

    class SkinModelRenderer {
        constructor(options = {}) {
            const { width = 256, height = 256 } = options;
            this.width = width;
            this.height = height;
            this.canvas = document.createElement('canvas');
            this.renderer = new THREE.WebGLRenderer({
                canvas: this.canvas,
                antialias: true,
                alpha: true,
                preserveDrawingBuffer: true,
            });
            this.renderer.setSize(width, height, false);
            this.scene = new THREE.Scene();
            this.scene.background = null;
            this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
            this.camera.position.set(0, 0, 60);
            this.ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
            this.dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
            this.dirLight.position.set(40, 80, 40);
            this.scene.add(this.ambientLight);
            this.scene.add(this.dirLight);
            this.root = new THREE.Group();
            this.scene.add(this.root);
            this.limbs = {};
            this.loader = new THREE.TextureLoader();
            this.loader.setCrossOrigin('anonymous');
        }

        async renderSkin(skinUrl, options = {}) {
            const poseOption = options.pose || 'pose1';
            const pose = typeof poseOption === 'string' ? (poses[poseOption] || poses.pose1) : { ...poses.pose1, ...poseOption };
            const frame = options.frame || 'full';
            const cropRatio = typeof options.cropRatio === 'number' ? options.cropRatio : 0.65;
            const renderWidth = options.width || this.width;
            const renderHeight = options.height || this.height;

            if (renderWidth !== this.width || renderHeight !== this.height) {
                this.width = renderWidth;
                this.height = renderHeight;
                this.renderer.setSize(renderWidth, renderHeight, false);
                this.camera.aspect = renderWidth / renderHeight;
                this.camera.updateProjectionMatrix();
            }

            const texture = await this._loadTexture(skinUrl);
            this._rebuildModel(texture);
            this._applyPose(pose);
            this.renderer.render(this.scene, this.camera);

            if (frame === 'upper') {
                const sourceCanvas = this.renderer.domElement;
                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = this.width;
                tempCanvas.height = this.height;
                const ctx = tempCanvas.getContext('2d');
                const sourceHeight = this.height * cropRatio;
                const scale = this.height / sourceHeight;
                const destWidth = this.width * scale;

                ctx.drawImage(
                    sourceCanvas,
                    0,
                    0,
                    this.width,
                    sourceHeight,
                    (this.width - destWidth) / 2,
                    0,
                    destWidth,
                    this.height,
                );
                return tempCanvas.toDataURL('image/png');
            }

            return this.renderer.domElement.toDataURL('image/png');
        }

        _loadTexture(url) {
            return new Promise((resolve, reject) => {
                this.loader.load(url, resolve, undefined, reject);
            });
        }

        _rebuildModel(texture) {
            if (this.playerModel) {
                this.root.remove(this.playerModel);
            }
            this.limbs = {};
            this.playerModel = this._buildPlayer(texture);
            this.root.add(this.playerModel);
        }

        _buildPlayer(texture) {
            const skin = new SkinObject(texture);
            const model = new THREE.Group();
            model.add(skin);
            skin.position.y = 8;
            this.limbs.body = skin.body;
            this.limbs.head = skin.head;
            this.limbs.leftArm = skin.leftArm;
            this.limbs.rightArm = skin.rightArm;
            this.limbs.leftLeg = skin.leftLeg;
            this.limbs.rightLeg = skin.rightLeg;
            return model;
        }

        _applyPose(pose) {
            if (!this.playerModel) return;
            const safePose = pose || {};
            const cam = safePose.camera || defaultCamera;
            const light = safePose.light || defaultLight;

            this.playerModel.rotation.set(
                deg2rad(safePose.skin?.[0] || 0),
                deg2rad(safePose.skin?.[1] || 0),
                deg2rad(safePose.skin?.[2] || 0),
            );

            if (this.limbs.head) {
                this.limbs.head.rotation.set(
                    deg2rad(safePose.head?.[0] || 0),
                    deg2rad(safePose.head?.[1] || 0),
                    deg2rad(safePose.head?.[2] || 0),
                );
            }
            if (this.limbs.body) {
                this.limbs.body.rotation.set(
                    deg2rad(safePose.body?.[0] || 0),
                    deg2rad(safePose.body?.[1] || 0),
                    deg2rad(safePose.body?.[2] || 0),
                );
            }
            if (this.limbs.leftArm) {
                this.limbs.leftArm.rotation.set(
                    deg2rad(safePose.leftarm?.[0] || 0),
                    deg2rad(safePose.leftarm?.[1] || 0),
                    deg2rad(safePose.leftarm?.[2] || 0),
                );
            }
            if (this.limbs.rightArm) {
                this.limbs.rightArm.rotation.set(
                    deg2rad(safePose.rightarm?.[0] || 0),
                    deg2rad(safePose.rightarm?.[1] || 0),
                    deg2rad(safePose.rightarm?.[2] || 0),
                );
            }
            if (this.limbs.leftLeg) {
                this.limbs.leftLeg.rotation.set(
                    deg2rad(safePose.leftleg?.[0] || 0),
                    deg2rad(safePose.leftleg?.[1] || 0),
                    deg2rad(safePose.leftleg?.[2] || 0),
                );
            }
            if (this.limbs.rightLeg) {
                this.limbs.rightLeg.rotation.set(
                    deg2rad(safePose.rightleg?.[0] || 0),
                    deg2rad(safePose.rightleg?.[1] || 0),
                    deg2rad(safePose.rightleg?.[2] || 0),
                );
            }

            const dist = cam.dist ?? defaultCamera.dist;
            const hAngle = deg2rad(cam.h ?? defaultCamera.h);
            const vAngle = deg2rad(cam.v ?? defaultCamera.v);
            const lookY = cam.lookY ?? defaultCamera.lookY;

            const x = dist * Math.cos(vAngle) * Math.sin(hAngle);
            const y = dist * Math.sin(vAngle);
            const z = dist * Math.cos(vAngle) * Math.cos(hAngle);
            this.camera.position.set(x, y, z);
            this.camera.lookAt(0, lookY, 0);
            this.camera.updateProjectionMatrix();

            const ambientIntensity = (light.ambient ?? defaultLight.ambient) / 100;
            const directIntensity = (light.direct ?? defaultLight.direct) / 100;
            const lightH = deg2rad(light.h ?? defaultLight.h);
            const lightV = deg2rad(light.v ?? defaultLight.v);
            this.ambientLight.intensity = ambientIntensity;
            this.dirLight.intensity = directIntensity;
            const lightDist = 100;
            const lx = lightDist * Math.cos(lightV) * Math.sin(lightH);
            const ly = lightDist * Math.sin(lightV);
            const lz = lightDist * Math.cos(lightV) * Math.cos(lightH);
            this.dirLight.position.set(lx, ly, lz);
        }
    }

    const sharedRenderer = new SkinModelRenderer();

    window.SkinRenderAPI = {
        poses,
        renderSkin: (skinUrl, options = {}) => sharedRenderer.renderSkin(skinUrl, options),
    };
})(window);
