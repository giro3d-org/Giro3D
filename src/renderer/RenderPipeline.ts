/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2027, Giro3D team.
 * SPDX-License-Identifier: MIT
 */
import {
    Camera,
    Color,
    HalfFloatType,
    Object3D,
    PerspectiveCamera,
    Scene,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three';
import RenderingOptions from './RenderingOptions';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import Giro3DRenderPass from './passes/Giro3DRenderPass';
import { nonNull } from '../utils/tsutils';
import Disposable from '../core/Disposable';

export default class RenderPipeline implements Disposable {
    private _effectComposer?: EffectComposer;
    private _enableMsaa = false;
    private readonly _renderer: WebGLRenderer;
    private readonly _renderPass = new Giro3DRenderPass(new Scene(), new PerspectiveCamera());
    private readonly _outputPass = new OutputPass();

    public clearColor: Color = new Color('black');
    public clearAlpha = 0.0;

    constructor(renderer: WebGLRenderer) {
        this._renderer = renderer;
    }

    public dispose(): void {
        this._effectComposer?.dispose();
        this._renderPass.dispose();
    }

    private recreateEffectComposer(
        width: number,
        height: number,
        options: RenderingOptions,
    ): EffectComposer {
        this._effectComposer?.dispose();
        const pixelRatio = this._renderer.getPixelRatio();

        const rt = new WebGLRenderTarget(width * pixelRatio, height * pixelRatio, {
            type: HalfFloatType,
            samples: options.enableMSAA ? 4 : undefined,
        });

        this._effectComposer = new EffectComposer(this._renderer, rt);
        return this._effectComposer;
    }

    private setupPipeline(effects: Pass[] | undefined) {
        const composer = nonNull(this._effectComposer, 'EffectComposer has not been created');

        const current = [...composer.passes];
        current.forEach(pass => composer.removePass(pass));

        composer.addPass(this._renderPass);
        effects?.forEach(pass => composer.addPass(pass));
        composer.addPass(this._outputPass);
    }

    public render(
        scene: Object3D,
        camera: Camera,
        width: number,
        height: number,
        options: RenderingOptions,
    ): void {
        if (this._effectComposer == null || options.enableMSAA !== this._enableMsaa) {
            this.recreateEffectComposer(width, height, options);
            this._enableMsaa = options.enableMSAA;
        }
        this.setupPipeline(options.effects);

        if (this._effectComposer == null) {
            throw new Error('no effect composer');
        }

        this._effectComposer.setSize(width, height);
        this._effectComposer.setPixelRatio(this._renderer.getPixelRatio());

        this._renderPass.eyeDomeLighting.enabled = options.enableEDL;
        this._renderPass.eyeDomeLighting.strength = options.EDLStrength;
        this._renderPass.eyeDomeLighting.radius = options.EDLRadius;

        this._renderPass.pointOcclusion.enabled = options.enablePointCloudOcclusion;

        this._renderPass.pointInpainting.enabled = options.enableInpainting;
        this._renderPass.pointInpainting.steps = options.inpaintingSteps;
        this._renderPass.pointInpainting.depthContribution = options.inpaintingDepthContribution;

        this._renderPass.clearColor = this.clearColor;
        this._renderPass.clearAlpha = this.clearAlpha;

        this._renderPass.scene = scene as Scene;
        this._renderPass.camera = camera;

        this._effectComposer.render();
    }
}
