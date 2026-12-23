/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2027, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import {
    Camera,
    Color,
    Object3D,
    OrthographicCamera,
    PerspectiveCamera,
    Scene,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { isMaterial, isOrthographicCamera, isPerspectiveCamera } from '../../utils/predicates';
import PointCloudRenderer from '../PointCloudRenderer';
import { nonRecursiveTraverse } from '../../utils/threeutils';
import PointCloudMaterial from '../PointCloudMaterial';

const DEFAULT_CLEAR_COLOR = new Color(0, 0, 0);

export interface EyeDomeLighting {
    enabled: boolean;
    strength: number;
    radius: number;
}

export interface PointOcclusion {
    enabled: boolean;
}

export interface PointInpainting {
    depthContribution: number;
    steps: number;
    enabled: boolean;
}

function isCameraCompatible(camera: Camera): camera is PerspectiveCamera | OrthographicCamera {
    if (isPerspectiveCamera(camera) || isOrthographicCamera(camera)) {
        return true;
    }
    return false;
}

interface ObjectWithMetadata extends Object3D {
    __giro3dRenderMetadata: {
        originalVisibility: boolean;
    };
}

enum Bucket {
    Opaque = 0,
    Transparent = 1,
    Points = 2,
}

type Buckets = [ObjectWithMetadata[], ObjectWithMetadata[], ObjectWithMetadata[]];

function restoreVisibility(buckets: Buckets) {
    buckets.forEach(bucket =>
        bucket.forEach(obj => (obj.visible = obj.__giro3dRenderMetadata.originalVisibility)),
    );
}

function assignBuckets(scene: Scene, buckets: Buckets) {
    buckets[Bucket.Opaque] = [];
    buckets[Bucket.Transparent] = [];
    buckets[Bucket.Points] = [];

    nonRecursiveTraverse(scene, (obj: Object3D) => {
        if ('material' in obj && isMaterial(obj.material)) {
            const objMd = obj as unknown as ObjectWithMetadata;
            if (objMd.__giro3dRenderMetadata == null) {
                objMd.__giro3dRenderMetadata = {
                    originalVisibility: obj.visible,
                };
            } else {
                objMd.__giro3dRenderMetadata.originalVisibility = objMd.visible;
            }

            if (PointCloudMaterial.isPointCloudMaterial(obj.material)) {
                buckets[Bucket.Points].push(objMd);
            } else if (obj.material.transparent) {
                buckets[Bucket.Transparent].push(objMd);
            } else {
                buckets[Bucket.Opaque].push(objMd);
            }
        }
    });
}

/**
 * A dedicated render pass that includes some effects, such as Eye-dome lighting (EDL)
 */
export default class Giro3DRenderPass extends RenderPass {
    private pointCloudRenderer?: PointCloudRenderer;
    private readonly _buckets: Buckets = [[], [], []];

    public readonly eyeDomeLighting: EyeDomeLighting = {
        enabled: false,
        strength: 0.7,
        radius: 1.5,
    };

    public readonly pointOcclusion: PointOcclusion = {
        enabled: false,
    };

    public readonly pointInpainting: PointInpainting = {
        enabled: false,
        depthContribution: 0.5,
        steps: 2,
    };

    public constructor(scene: Scene, camera: Camera) {
        super(scene, camera);
    }

    private setActiveBucket(bucketIdx: Bucket): void {
        this._buckets.forEach((bucket, idx) => {
            if (idx === bucketIdx) {
                bucket.forEach(
                    obj => (obj.visible = obj.__giro3dRenderMetadata.originalVisibility),
                );
            } else {
                bucket.forEach(obj => (obj.visible = false));
            }
        });
    }

    override render(
        renderer: WebGLRenderer,
        _writeBuffer: WebGLRenderTarget,
        readBuffer: WebGLRenderTarget,
    ): void {
        const currentRt = renderer.getRenderTarget();
        const background = this.scene.background;

        renderer.setRenderTarget(readBuffer);

        renderer.setClearAlpha(this.clearAlpha ?? 1);
        renderer.setClearColor(this.clearColor ?? DEFAULT_CLEAR_COLOR, this.clearAlpha ?? 1);
        renderer.clear(true, true, true);

        try {
            if (this.shouldUsePointCloudRenderer() && isCameraCompatible(this.camera)) {
                assignBuckets(this.scene, this._buckets);

                // Render opaque objects
                this.setActiveBucket(Bucket.Opaque);
                renderer.render(this.scene, this.camera);

                // Ensure that the background is rendered only once during the opaque step.
                this.scene.background = null;

                // Render point clouds
                const pcRenderer = this.getPointCloudRenderer(renderer);
                this.setActiveBucket(Bucket.Points);
                pcRenderer.render(this.scene, this.camera, readBuffer);

                // Render transparent objects
                this.setActiveBucket(Bucket.Transparent);
                renderer.render(this.scene, this.camera);

                restoreVisibility(this._buckets);
            } else {
                // Default path where all objects are rendered normally.
                renderer.render(this.scene, this.camera);
            }
        } finally {
            this.scene.background = background;
            renderer.setRenderTarget(currentRt);
        }
    }

    private shouldUsePointCloudRenderer(): boolean {
        return (
            this.eyeDomeLighting.enabled ||
            this.pointOcclusion.enabled ||
            this.pointInpainting.enabled
        );
    }

    private getPointCloudRenderer(renderer: WebGLRenderer): PointCloudRenderer {
        if (this.pointCloudRenderer && this.pointCloudRenderer.renderer !== renderer) {
            this.pointCloudRenderer.dispose();
            this.pointCloudRenderer = undefined;
        }

        if (!this.pointCloudRenderer) {
            this.pointCloudRenderer = new PointCloudRenderer(renderer);
        }

        const pcr = this.pointCloudRenderer;

        pcr.edl.enabled = this.eyeDomeLighting.enabled;
        pcr.edl.parameters.strength = this.eyeDomeLighting.strength;
        pcr.edl.parameters.radius = this.eyeDomeLighting.radius;

        pcr.occlusion.enabled = this.pointOcclusion.enabled;

        pcr.inpainting.enabled = this.pointInpainting.enabled;
        pcr.inpainting.parameters.depth_contrib = this.pointInpainting.depthContribution;
        pcr.inpainting.parameters.fill_steps = this.pointInpainting.steps;

        return this.pointCloudRenderer;
    }

    override dispose(): void {
        this.pointCloudRenderer?.dispose();
    }
}
