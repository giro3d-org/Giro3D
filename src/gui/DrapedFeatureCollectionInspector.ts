/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */
import GUI from 'lil-gui';
import Instance from '../core/Instance';
import DrapedFeatureCollection from '../entities/DrapedFeatureCollection';
import EntityInspector from './EntityInspector';

export default class DrapedFeatureCollectionInspector extends EntityInspector<DrapedFeatureCollection> {
    public constructor(gui: GUI, instance: Instance, entity: DrapedFeatureCollection) {
        super(gui, instance, entity, {
            visibility: true,
            opacity: true,
            boundingBoxColor: true,
            boundingBoxes: true,
        });

        this.addController(entity, 'loadedFeatures');
    }
}
