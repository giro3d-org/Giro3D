/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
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
import {
    isLight,
    isMaterial,
    isOrthographicCamera,
    isPerspectiveCamera,
} from '../../utils/predicates';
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
        originalLayerMask: number;
    };
}

const ALWAYS_ACTIVE_LAYER = 4;
const OPAQUE_LAYER = 1;
const TRANSPARENT_LAYER = 2;
const POINTCLOUD_LAYER = 3;

function restoreRenderLayers(objects: ObjectWithMetadata[]) {
    objects.forEach(obj => (obj.layers.mask = obj.__giro3dRenderMetadata.originalLayerMask));
}

function assignRenderLayers(scene: Scene, visited: ObjectWithMetadata[]) {
    visited.length = 0;

    nonRecursiveTraverse(scene, (obj: Object3D) => {
        if ('material' in obj && isMaterial(obj.material)) {
            const objMd = obj as unknown as ObjectWithMetadata;
            if (objMd.__giro3dRenderMetadata == null) {
                objMd.__giro3dRenderMetadata = {
                    originalLayerMask: obj.layers.mask,
                };
            }

            obj.layers.disableAll();

            if (PointCloudMaterial.isPointCloudMaterial(obj.material)) {
                obj.layers.set(POINTCLOUD_LAYER);
            } else if (obj.material.transparent) {
                obj.layers.set(TRANSPARENT_LAYER);
            } else {
                obj.layers.set(OPAQUE_LAYER);
            }

            visited.push(objMd);
        } else if (isLight(obj)) {
            // Lights should always be rendered
            obj.layers.set(ALWAYS_ACTIVE_LAYER);
        }
    });
}

/**
 * A dedicated render pass that includes some effects, such as Eye-dome lighting (EDL)
 */
export default class Giro3DRenderPass extends RenderPass {
    private pointCloudRenderer?: PointCloudRenderer;
    private objects: ObjectWithMetadata[] = [];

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

    override render(
        renderer: WebGLRenderer,
        writeBuffer: WebGLRenderTarget,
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
                assignRenderLayers(this.scene, this.objects);

                // TODO honor MSAA property of rendering options

                this.camera.layers.disableAll();
                this.camera.layers.enable(ALWAYS_ACTIVE_LAYER);

                // Render opaque objects
                this.camera.layers.enable(OPAQUE_LAYER);
                renderer.render(this.scene, this.camera);
                this.camera.layers.disable(OPAQUE_LAYER);

                // Ensure that the background is rendered only once during the opaque step.
                this.scene.background = null;

                // Render point clouds
                const pcRenderer = this.getPointCloudRenderer(renderer);
                this.camera.layers.enable(POINTCLOUD_LAYER);
                pcRenderer.render(this.scene, this.camera, writeBuffer);
                this.camera.layers.disable(POINTCLOUD_LAYER);

                // Render transparent objects
                this.camera.layers.enable(TRANSPARENT_LAYER);
                renderer.render(this.scene, this.camera);
                this.camera.layers.disable(TRANSPARENT_LAYER);

                restoreRenderLayers(this.objects);
            } else {
                // Default path where all objects are rendered normally.
                renderer.render(this.scene, this.camera);
            }
        } finally {
            this.camera.layers.enableAll();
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
