/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */
import { Camera, Color, Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import RenderingOptions from './RenderingOptions';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import Giro3DRenderPass from './passes/Giro3DRenderPass';

export default class RenderPipeline {
    private readonly _effectComposer: EffectComposer;
    private readonly _renderPass = new Giro3DRenderPass(new Scene(), new PerspectiveCamera());

    private readonly _outputPass = new OutputPass();

    public clearColor: Color = new Color('black');
    public clearAlpha = 0.0;

    constructor(renderer: WebGLRenderer) {
        this._effectComposer = new EffectComposer(renderer);
    }

    private setupPipeline(effects: Pass[] | undefined) {
        const current = [...this._effectComposer.passes];
        current.forEach(pass => this._effectComposer.removePass(pass));

        this._effectComposer.addPass(this._renderPass);
        effects?.forEach(pass => this._effectComposer.addPass(pass));
        this._effectComposer.addPass(this._outputPass);
    }

    public render(
        scene: Object3D,
        camera: Camera,
        width: number,
        height: number,
        options: RenderingOptions,
    ): void {
        this.setupPipeline(options.effects);

        this._effectComposer.setSize(width, height);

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
