/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import type {
    BufferAttribute,
    Material,
    Object3D,
    WebGLProgramParametersWithUniforms,
    WebGLRenderer,
} from 'three';

import {
    MeshDepthMaterial,
    Float16BufferAttribute,
    Float32BufferAttribute,
    Int16BufferAttribute,
    Int32BufferAttribute,
    Int8BufferAttribute,
    Uint16BufferAttribute,
    Uint32BufferAttribute,
    Uint8BufferAttribute,
    Uint8ClampedBufferAttribute,
} from 'three';

export interface HasDefines {
    defines: Record<string, unknown>;
    needsUpdate: boolean;
}

/**
 * Sets or unsets a define directive according to the condition.
 * The material is updated only if the directive has changed, avoiding unnecessary recompilations.
 *
 * @param material - The material to update.
 * @param name - The name of the directive
 * @param condition - The condition to enable the directive.
 * @example
 *
 * setDefine(mat, 'ENABLE_FOO', true); // material.needsUpdate === true;
 * setDefine(mat, 'ENABLE_FOO', true); // material.needsUpdate === false;
 * setDefine(mat, 'ENABLE_FOO', false); // material.needsUpdate === true;
 */
function setDefine<M extends HasDefines, K extends keyof M['defines']>(
    material: M,
    name: K,
    condition: boolean | undefined | null,
): void {
    condition = condition ?? false;
    if (material.defines == null) {
        material.defines = {};
    }

    const key = name as string;
    if (material.defines[key] === undefined) {
        if (condition) {
            material.defines[key] = 1;
            material.needsUpdate = true;
        }
    } else if (!condition) {
        delete material.defines[key];
        material.needsUpdate = true;
    }
}

/**
 * Sets or unsets a valued define directive.
 * The material is updated only if the value has changed, avoiding unnecessary recompilations.
 *
 * @param material - The material to update.
 * @param name - The name of the directive
 * @param value - The value of the define.
 * @returns `true` if the define value has actually changed, `false` otherwise.
 * @example
 *
 * setValueDefine(mat, 'FOO_COUNT', 5); // material.needsUpdate === true;
 * setValueDefine(mat, 'FOO_COUNT', 5); // material.needsUpdate === false;
 * setValueDefine(mat, 'FOO_COUNT', 4); // material.needsUpdate === true;
 */
function setDefineValue<M extends HasDefines, K extends keyof M['defines']>(
    material: M,
    name: K,
    value?: number | string,
): boolean {
    if (material.defines == null) {
        material.defines = {};
    }

    const key = name as string;
    const changed = material.defines[key] !== value;

    if (value != null) {
        material.defines[key] = value;
    } else {
        delete material.defines[key];
    }

    if (changed) {
        material.needsUpdate = true;
    }

    return changed;
}

export type VertexAttributeType = 'int' | 'uint' | 'float';

/**
 * Returns the GLSL attribute type that most closely matches the type of the {@link BufferAttribute}.
 */
function getVertexAttributeType(attribute: BufferAttribute): VertexAttributeType {
    if (
        attribute instanceof Float32BufferAttribute ||
        attribute instanceof Float16BufferAttribute
    ) {
        return 'float';
    }
    if (
        attribute instanceof Int32BufferAttribute ||
        attribute instanceof Int16BufferAttribute ||
        attribute instanceof Int8BufferAttribute
    ) {
        return 'int';
    }
    if (
        attribute instanceof Uint32BufferAttribute ||
        attribute instanceof Uint16BufferAttribute ||
        attribute instanceof Uint8BufferAttribute ||
        attribute instanceof Uint8ClampedBufferAttribute
    ) {
        return 'uint';
    }

    throw new Error('unsupported vertex attribute type');
}

type beforeCompileHook = (
    this: Material,
    shader: WebGLProgramParametersWithUniforms,
    renderer: WebGLRenderer,
) => void;

/**
 * Installs a custom material hook on the material
 *
 * @param material - The material to modify
 * @param key - The hook key (an arbitrary unique string identifier)
 * @param callback - The onBeforeCompile hook
 */
function installMaterialHook(material: Material, key: string, callback: beforeCompileHook) {
    if (!material.userData._materialHooks) {
        material.userData._materialHooks = {};

        material.onBeforeCompile = function (shader, renderer) {
            const hooks = this.userData._materialHooks as Record<string, beforeCompileHook>;
            Object.values(hooks).forEach((callback: beforeCompileHook) => {
                callback.call(this, shader, renderer);
            });
        };
        material.customProgramCacheKey = function () {
            return Object.keys(this.userData._materialHooks).join('|');
        };
    }
    if (!(key in material.userData._materialHooks)) {
        material.userData._materialHooks[key] = callback;
        material.needsUpdate = true;
    }
}

/**
 * Removes a custom material hook from the material
 *
 * @param material - The material to modify
 * @param key - The hook key
 */
function removeMaterialHook(material: Material, key: string) {
    if (material.userData._materialHooks && key in material.userData._materialHooks) {
        delete material.userData._materialHooks[key];
        material.needsUpdate = true;
    }
}

/**
 * Installs a custom shadow material hook on the object
 *
 * @param object - The object to modify
 * @param key - The hook key (an arbitrary unique string identifier)
 * @param callback - The onBeforeCompile hook
 */
function installObjectDepthMaterialHook(
    object: Object3D,
    key: string,
    callback: beforeCompileHook,
) {
    if (!object.userData._depthMaterialHooks) {
        object.userData._depthMaterialHooks = {};
        object.userData._originalOnBeforeShadow = object.onBeforeShadow;

        // Use onBeforeShadow to override the onBeforeCompile callback of the depth material
        // NOTE: onBeforeShadow is called before onBeforeCompile on the depth material
        object.onBeforeShadow = function (
            renderer,
            object,
            camera,
            shadowCamera,
            geometry,
            depthMaterial,
        ) {
            if (
                !this.userData._depthMaterialHooks ||
                Object.keys(this.userData._depthMaterialHooks).length === 0
            ) {
                // If no shadow material hooks are registered on the object, restore onBeforeCompile and onBeforeShadow
                if (depthMaterial.userData._originalOnBeforeCompile) {
                    depthMaterial.onBeforeCompile = depthMaterial.userData._originalOnBeforeCompile;
                    delete depthMaterial.userData._originalOnBeforeCompile;
                }
                if (depthMaterial.userData._customProgramCacheKey) {
                    depthMaterial.customProgramCacheKey =
                        depthMaterial.userData._customProgramCacheKey;
                    delete depthMaterial.userData._customProgramCacheKey;
                }
                if (this.userData._originalOnBeforeShadow) {
                    this.onBeforeShadow = this.userData._originalOnBeforeShadow;
                    delete this.userData._originalOnBeforeShadow;
                }
                delete depthMaterial.userData._materialHooks;
                delete this.userData._depthMaterialHooks;
                console.log('Uninstall onBeforeShadow');
            } else if (!depthMaterial.userData._materialHooks) {
                // If shadow material hooks are not yet installed on the depth material, install them
                depthMaterial.userData._materialHooks = object.userData._depthMaterialHooks;
                depthMaterial.userData._originalOnBeforeCompile = depthMaterial.onBeforeCompile;
                depthMaterial.userData._customProgramCacheKey = depthMaterial.customProgramCacheKey;

                depthMaterial.onBeforeCompile = function (shader, renderer) {
                    const hooks = this.userData._materialHooks as Record<string, beforeCompileHook>;
                    console.log('Compile with hooks ' + Object.keys(hooks).join('|'));
                    Object.values(hooks).forEach((callback: beforeCompileHook) => {
                        callback.call(this, shader, renderer);
                    });
                };
                depthMaterial.customProgramCacheKey = function () {
                    return Object.keys(this.userData._materialHooks).join('|');
                };
                depthMaterial.userData._materialHooksCacheKey =
                    depthMaterial.customProgramCacheKey();
                depthMaterial.needsUpdate = true;
            } else if (
                depthMaterial.customProgramCacheKey() !==
                depthMaterial.userData._materialHooksCacheKey
            ) {
                // Hook keys changed, flag material as needing update
                depthMaterial.userData._materialHooksCacheKey =
                    depthMaterial.customProgramCacheKey();
                depthMaterial.needsUpdate = true;
            }
        };
    }
    if (!(key in object.userData._depthMaterialHooks)) {
        object.userData._depthMaterialHooks[key] = callback;
    }
}

/**
 * Removes a custom shadow material hook from the object
 *
 * @param object - The object to modify
 * @param key - The hook key
 */
function removeObjectDepthMaterialHook(object: Object3D, key: string) {
    if (object.userData._depthMaterialHooks && key in object.userData._depthMaterialHooks) {
        delete object.userData._depthMaterialHooks[key];
    }
}

export default {
    setDefine,
    setDefineValue,
    getVertexAttributeType,
    installMaterialHook,
    removeMaterialHook,
    installObjectDepthMaterialHook,
    removeObjectDepthMaterialHook,
};
