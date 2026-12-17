/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import type { Material } from 'three';

import {
    MathUtils,
    Vector2,
    type WebGLProgramParametersWithUniforms,
    type WebGLRenderer,
    type Object3D,
} from 'three';

import type Disposable from '../core/Disposable';
import type Instance from '../core/Instance';
import type Entity3D from '../entities/Entity3D';
import type { HasDefines } from '../renderer/MaterialUtils';

import LayeredMaterial from '../renderer/LayeredMaterial';
import MaterialUtils from '../renderer/MaterialUtils';

/** Defines how mask is computed */
export enum MaskRegionMode {
    /** Only objects inside the mask region will be visible */
    Inside = 0,
    /** Only objects outside the mask region will be visible */
    Outside = 1,
}

export interface MaskRegionOptions {
    /**
     * The Giro3D instance to use.
     */
    instance: Instance;
    /**
     * The mask mode.
     * @defaultValue {@link MaskRegionMode.Inside}
     */
    mode?: MaskRegionMode;
    /**
     * The 3D object layer number to use to filter objects for mask rendering.
     * @defaultValue 31
     */
    layerNumber?: number;
    /**
     * The objects to mask.
     */
    objects: Array<Object3D | Entity3D>;
    /**
     * The mask region polygon.
     */
    region?: Array<Vector2>;
}

function visitMaterials(obj: Object3D, callback: (material: Material) => void): void {
    if ('material' in obj) {
        if (Array.isArray(obj.material)) {
            obj.material.forEach(m => callback(m as Material));
        } else {
            callback(obj.material as Material);
        }
    }
}

/**
 * Masks objects inside or outside a user defined region.
 */
export class MaskRegion implements Disposable {
    private readonly _instance: Instance;
    private readonly _layerNumber: number;

    private readonly _mode: Vector2 = new Vector2();
    private readonly _alreadyPatchedMaterialsIds = new Set<string>();

    private readonly _injectShader: (
        parameters: WebGLProgramParametersWithUniforms,
        renderer: WebGLRenderer,
    ) => void;
    private readonly _injectDepthShader: (
        parameters: WebGLProgramParametersWithUniforms,
        renderer: WebGLRenderer,
    ) => void;
    private readonly _update: () => void;
    private _shaderKey: string;

    private _objects: Array<Object3D | Entity3D> = [];
    private _regionPolygon: Array<Vector2>;

    public constructor(options: MaskRegionOptions) {
        this._instance = options.instance;
        this._mode.x = (options.mode ?? MaskRegionMode.Inside) === MaskRegionMode.Inside ? 0 : 1;
        this._layerNumber = options.layerNumber ?? 31;
        this._objects = options.objects ?? [];
        this._regionPolygon = options.region ?? [];

        this._injectShader = this.injectShader.bind(this);
        this._injectDepthShader = this.injectDepthShader.bind(this);
        this._shaderKey = `maskregion:${MathUtils.generateUUID()}`;
        this._update = this.update.bind(this);
        this._instance.addEventListener('before-render', this._update);
    }

    private restoreObjects(parent: Object3D | Entity3D): void {
        const layer = this._layerNumber;

        parent.traverse(obj => {
            obj.layers.disable(layer);

            visitMaterials(obj, (material: Material) => {
                MaterialUtils.removeObjectDepthMaterialHook(obj, 'depth:' + this._shaderKey);
                if (this._alreadyPatchedMaterialsIds.has(material.uuid)) {
                    this.unpatchMaterial(material);
                    this._alreadyPatchedMaterialsIds.delete(material.uuid);
                }
            });
        });
    }

    private unpatchMaterial(material: Material): void {
        const hasDefines = material as unknown as HasDefines;
        MaterialUtils.setDefine(hasDefines, 'MASK_REGION', false);
        MaterialUtils.removeMaterialHook(material, this._shaderKey);
    }

    private patchMaterial(material: Material): void {
        // NOTE: LayeredMaterial (used for the terrain tiles) includes the maskregion shader fragments by default,
        // so need the MASK_REGION Defines to guard the shader fragment.
        const hasDefines = material as unknown as HasDefines;
        MaterialUtils.setDefine(hasDefines, 'MASK_REGION', true);
        MaterialUtils.setDefineValue(
            hasDefines,
            'MASK_REGION_POLYGON_SIZE',
            this._regionPolygon.length,
        );
        if (material instanceof LayeredMaterial) {
            const parameters = material as LayeredMaterial;
            parameters.uniforms.maskregion_polygon = {
                value: this._regionPolygon,
            };
            parameters.uniforms.maskregion_mode = {
                value: this._mode,
            };
            parameters.uniformsNeedUpdate = true;
        } else {
            MaterialUtils.installMaterialHook(material, this._shaderKey, this._injectShader);
        }
    }

    private prepareObjectsForMask(parent: Object3D | Entity3D): void {
        const layer = this._layerNumber;

        parent.traverse(obj => {
            obj.layers.enable(layer);
            MaterialUtils.installObjectDepthMaterialHook(
                obj,
                'depth:' + this._shaderKey,
                this._injectDepthShader,
            );

            visitMaterials(obj, (material: Material) => {
                if (!this._alreadyPatchedMaterialsIds.has(material.uuid)) {
                    this.patchMaterial(material);
                    this._alreadyPatchedMaterialsIds.add(material.uuid);
                }
            });
        });
    }

    private clearObjects(): void {
        this._objects.forEach(obj => this.restoreObjects(obj));
        this._objects = [];
    }

    private injectShader(
        parameters: WebGLProgramParametersWithUniforms,
        _renderer: WebGLRenderer,
    ): void {
        parameters.uniforms.maskregion_polygon = {
            value: this._regionPolygon,
        };
        parameters.uniforms.maskregion_mode = {
            value: this._mode,
        };

        parameters.vertexShader =
            '#include <giro3d_maskregion_pars_vertex>\n' + parameters.vertexShader;

        parameters.vertexShader = parameters.vertexShader.replace(
            '#include <begin_vertex>',
            `
            #include <begin_vertex>
            #include <giro3d_maskregion_vertex>
            `,
        );

        parameters.fragmentShader =
            '#include <giro3d_maskregion_pars_fragment>\n' + parameters.fragmentShader;

        parameters.fragmentShader = parameters.fragmentShader.replace(
            '#include <dithering_fragment>',
            `
            #include <giro3d_maskregion_fragment>
            #include <dithering_fragment>
            `,
        );
    }

    private injectDepthShader(
        parameters: WebGLProgramParametersWithUniforms,
        _renderer: WebGLRenderer,
    ): void {
        parameters.uniforms.maskregion_polygon = {
            value: this._regionPolygon,
        };
        parameters.uniforms.maskregion_mode = {
            value: this._mode,
        };

        parameters.vertexShader =
            '#include <giro3d_maskregion_pars_vertex>\n' + parameters.vertexShader;

        parameters.vertexShader = parameters.vertexShader.replace(
            '#include <begin_vertex>',
            `
            #include <begin_vertex>
            #include <giro3d_maskregion_vertex>
            `,
        );

        // NOTE: depth materials don't honour the Defines set on the object material above, so define these directly inline
        parameters.fragmentShader =
            `
            #define MASK_REGION 1
            #define MASK_REGION_POLYGON_SIZE ${this._regionPolygon.length}
            #include <giro3d_maskregion_pars_fragment>
            ` + parameters.fragmentShader;

        parameters.fragmentShader = parameters.fragmentShader.replace(
            '#include <clipping_planes_fragment>',
            `
            #include <clipping_planes_fragment>
            #include <giro3d_maskregion_fragment>
            `,
        );
    }

    /**
     * Gets/sets the mask mode.
     */
    public get mode(): MaskRegionMode {
        return this._mode.x == 1 ? MaskRegionMode.Outside : MaskRegionMode.Inside;
    }

    public set mode(mode: MaskRegionMode) {
        this._mode.x = mode === MaskRegionMode.Inside ? 0 : 1;
    }

    /**
     * Gets/sets the objects included in the mask computation.
     * @param objects - The list of objects
     */
    public get objects(): Array<Object3D | Entity3D> {
        return [...this._objects];
    }

    public set objects(objects: Array<Object3D | Entity3D>) {
        this.clearObjects();
        this._objects = [...objects];
    }

    /**
     * Gets/sets the mask region.
     */
    public get region(): Array<Vector2> {
        return this._regionPolygon;
    }

    public set region(region: Array<Vector2>) {
        this._regionPolygon = region;
        // Need to rebuild shaders
        this._objects.forEach(obj => this.restoreObjects(obj));
        this._shaderKey = `maskregion:${MathUtils.generateUUID()}`;
    }

    public update(): void {
        if (this._regionPolygon.length >= 4) {
            this._objects.forEach(obj => this.prepareObjectsForMask(obj));
        }
    }

    public dispose(): void {
        this.clearObjects();
        this._instance.removeEventListener('before-render', this._update);
    }
}

export default MaskRegion;
