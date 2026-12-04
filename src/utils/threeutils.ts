/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import type { Matrix4, Object3D } from 'three';

import { Box3, MathUtils, Plane, Vector3, type Camera } from 'three';

import { nonNull } from './tsutils';

const tmpPos = new Vector3();
const tmpDir = new Vector3();
const tmpCorner = new Vector3();
const tmpPlane = new Plane();

const traversalStack: Object3D[] = [];

export function nonRecursiveTraverse(object: Object3D, visitor: (obj: Object3D) => void): void {
    traversalStack.length = 0;

    traversalStack.push(object);

    while (traversalStack.length > 0) {
        const item = nonNull(traversalStack.pop());
        visitor(item);

        if (item.children?.length > 0) {
            traversalStack.push(...item.children);
        }
    }
}

export function visitBoxCorners(box: Box3, callback: (corner: Vector3) => void): void {
    callback(tmpCorner.set(box.min.x, box.min.y, box.min.z));
    callback(tmpCorner.set(box.min.x, box.min.y, box.max.z));

    callback(tmpCorner.set(box.max.x, box.min.y, box.min.z));
    callback(tmpCorner.set(box.max.x, box.min.y, box.max.z));

    callback(tmpCorner.set(box.max.x, box.max.y, box.min.z));
    callback(tmpCorner.set(box.max.x, box.max.y, box.max.z));

    callback(tmpCorner.set(box.min.x, box.max.y, box.min.z));
    callback(tmpCorner.set(box.min.x, box.max.y, box.max.z));
}

export function fit(camera: Camera, box: Box3, target: { min: number; max: number }): void {
    const origin = camera.getWorldPosition(tmpPos);
    const direction = camera.getWorldDirection(tmpDir);
    const plane = tmpPlane.setFromNormalAndCoplanarPoint(direction, origin);
    let min = +Infinity;
    let max = -Infinity;

    visitBoxCorners(box, c => {
        const dist = plane.distanceToPoint(c);
        min = Math.min(min, dist);
        max = Math.max(max, dist);
    });

    target.min = MathUtils.clamp(min, 0.01, max - 0.01);
    target.max = max;
}

export function getWorldSpaceBoundingBox(
    local: Readonly<Box3>,
    worldMatrix: Matrix4,
    target?: Box3,
): Box3 {
    const result = target ?? new Box3();

    result.copy(local);

    result.applyMatrix4(worldMatrix);

    return result;
}
