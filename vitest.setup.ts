/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import { vi } from 'vitest';
import 'vitest-canvas-mock';
import { setupVitestCanvasMock } from 'vitest-canvas-mock';

vi.mock('three', async () => {
    setupVitestCanvasMock(window);
    const three = await vi.importActual('three');
    return {
        ...three,
        WebGLRenderer: vi.fn(
            class {
                #pixelRatio = 1;
                dispose = vi.fn();
                domElement = document.createElement('canvas');
                capabilities = {
                    getMaxAnisotropy: vi.fn(() => 0),
                };
                setSize = vi.fn();
                clear = vi.fn();
                setClearColor = vi.fn();
                setRenderTarget = vi.fn();
                render = vi.fn();
                getPixelRatio = () => this.#pixelRatio;
                setPixelRatio = (r: number) => (this.#pixelRatio = r);
                getDrawingBufferSize = vi.fn(() => ({ width: 10, height: 10 }));
                debug = {
                    checkShaderErrors: false,
                };
                getContext = vi.fn(() => ({
                    getExtension: vi.fn(() => true),
                    getParameter: vi.fn(() => 0),
                }));
            },
        ),
    };
});
