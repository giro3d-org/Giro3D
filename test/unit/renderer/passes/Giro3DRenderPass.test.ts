/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import Giro3DRenderPass from '@giro3d/giro3d/renderer/passes/Giro3DRenderPass';
import { Color, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { describe, expect, it, vi } from 'vitest';

describe('render', () => {
    // @ts-expect-error this value should never be used by the pass
    const readBuffer: WebGLRenderTarget = {};
    // @ts-expect-error this value should never be used by the pass
    const writeBuffer: WebGLRenderTarget = null;

    it('should use a regular rendering path when no effect is enabled', () => {
        const scene = new Scene();
        const camera = new PerspectiveCamera();
        const pass = new Giro3DRenderPass(scene, camera);

        const renderer: WebGLRenderer = {
            getRenderTarget: () => null,
            setRenderTarget: vi.fn(),
            setClearAlpha: vi.fn(),
            setClearColor: vi.fn(),
            clear: vi.fn(),
            render: vi.fn(),
        } as unknown as WebGLRenderer;

        pass.render(renderer, writeBuffer, readBuffer);

        expect(renderer.setRenderTarget).toHaveBeenNthCalledWith(1, readBuffer);
        expect(renderer.setRenderTarget).toHaveBeenNthCalledWith(2, null);
        expect(renderer.render).toHaveBeenCalledOnce();
    });

    it('should render once per bucket (opaque, transparent, point clouds)', () => {
        const scene = new Scene();
        const camera = new PerspectiveCamera();
        const pass = new Giro3DRenderPass(scene, camera);
        const pcr = {
            render: vi.fn(),
        };

        // @ts-expect-error private method
        pass.getPointCloudRenderer = vi.fn(() => pcr);

        // To enable bucket rendering
        pass.eyeDomeLighting.enabled = true;

        const renderer: WebGLRenderer = {
            getRenderTarget: () => null,
            setRenderTarget: vi.fn(),
            setClearAlpha: vi.fn(),
            setClearColor: vi.fn(),
            clear: vi.fn(),
            render: vi.fn(),
        } as unknown as WebGLRenderer;

        pass.render(renderer, writeBuffer, readBuffer);

        // Opaque + transparent
        expect(renderer.render).toHaveBeenCalledTimes(2);
        // Point clouds
        expect(pcr.render).toHaveBeenCalledTimes(1);
    });

    it('should remove the scene background after rendering the opaque bucket', () => {
        const scene = new Scene();
        const background = new Color('cyan');
        scene.background = background;
        const camera = new PerspectiveCamera();
        const pass = new Giro3DRenderPass(scene, camera);
        const pcr = {
            render: vi.fn(),
        };

        // @ts-expect-error private method
        pass.getPointCloudRenderer = vi.fn(() => pcr);

        // To enable bucket rendering
        pass.eyeDomeLighting.enabled = true;

        let invocation = 0;

        const renderer: WebGLRenderer = {
            getRenderTarget: () => null,
            setRenderTarget: vi.fn(),
            setClearAlpha: vi.fn(),
            setClearColor: vi.fn(),
            clear: vi.fn(),
            render: vi.fn(() => {
                invocation += 1;
                if (invocation === 1) {
                    expect(scene.background).toBe(background);
                } else {
                    expect(scene.background).toBeNull();
                }
            }),
        } as unknown as WebGLRenderer;

        pass.render(renderer, writeBuffer, readBuffer);

        expect(scene.background).toBe(background);
    });
});
