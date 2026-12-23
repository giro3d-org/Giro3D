/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2027, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

/** Tests the render pipeline's scene background handling. */

import {
    Color,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PerspectiveCamera,
    type WebGLRenderer,
} from 'three';
import { expect, it, vitest } from 'vitest';

import RenderingOptions from '@giro3d/giro3d/renderer/RenderingOptions';
import RenderPipeline from '@giro3d/giro3d/renderer/RenderPipeline';

vitest.mock('three/examples/jsm/postprocessing/EffectComposer.js', () => ({
    EffectComposer: class {
        public addPass = vitest.fn();
        public dispose = vitest.fn();
        public render = vitest.fn();
        public setSize = vitest.fn();
        public setPixelRatio = vitest.fn();
        public passes = [];
    },
}));

function createRenderer(render: (scene: Object3D) => void = () => {}): WebGLRenderer {
    const clearColor = new Color();

    return {
        capabilities: { maxSamples: 4 },
        clear: vitest.fn(),
        getClearAlpha: vitest.fn().mockReturnValue(1),
        getClearColor: vitest.fn().mockImplementation(target => target.copy(clearColor)),
        render: vitest.fn(render),
        setClearAlpha: vitest.fn(),
        setClearColor: vitest.fn(),
        setRenderTarget: vitest.fn(),
        getPixelRatio: vitest.fn(() => 1),
    } as unknown as WebGLRenderer;
}

it('renders an Object3D root without accessing a scene background', () => {
    const renderer = createRenderer();
    const pipeline = new RenderPipeline(renderer);
    const root = new Object3D();
    root.add(new Mesh(undefined, new MeshBasicMaterial()));

    expect(() =>
        pipeline.render(root, new PerspectiveCamera(), 1, 1, new RenderingOptions()),
    ).not.toThrow();
});
