/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import XYZ from 'ol/source/XYZ';
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';

import Coordinates from '@giro3d/giro3d/core/geographic/Coordinates';
import CoordinateSystem from '@giro3d/giro3d/core/geographic/CoordinateSystem';
import Extent from '@giro3d/giro3d/core/geographic/Extent.js';
import ElevationLayer from '@giro3d/giro3d/core/layer/ElevationLayer.js';
import Instance from '@giro3d/giro3d/core/Instance';
import Map from '@giro3d/giro3d/entities/Map.js';
import { MapLightingMode } from '@giro3d/giro3d/entities/MapLightingOptions';
import MapboxTerrainFormat from '@giro3d/giro3d/formats/MapboxTerrainFormat';
import Inspector from '@giro3d/giro3d/gui/Inspector';
import DrawTool from '@giro3d/giro3d/interactions/DrawTool.js';
import MaskRegion, { MaskRegionMode } from '@giro3d/giro3d/interactions/MaskRegion';
import TiledImageSource from '@giro3d/giro3d/sources/TiledImageSource';

import { bindButton } from './widgets/bindButton.js';
import { bindDropDown } from './widgets/bindDropDown';
import { bindToggle } from './widgets/bindToggle.js';
import StatusBar from './widgets/StatusBar';

const lambert93 = CoordinateSystem.register(
    'EPSG:2154',
    '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
);

const center = Coordinates.WGS84(45.9231, 6.8697).as(lambert93);
const extent = Extent.fromCenterAndSize(lambert93, center, 30_000, 30_000);

const instance = new Instance({
    target: 'view',
    crs: lambert93,
    backgroundColor: 'white',
});
Inspector.attach('inspector', instance);
StatusBar.bind(instance);

const mainLight = new THREE.DirectionalLight();
const secondaryLight = new THREE.DirectionalLight('white', 0.3);
const ambientLight = new THREE.AmbientLight('white', 0.2);

instance.add(mainLight);
instance.add(mainLight.target);
instance.add(secondaryLight);
instance.add(secondaryLight.target);
instance.add(ambientLight);

mainLight.target.position.copy(center);
mainLight.position.set(center.x + 1000, center.y + 300, 1000);
mainLight.updateMatrixWorld(true);
mainLight.target.updateMatrixWorld(true);

secondaryLight.target.position.copy(center);
secondaryLight.position.set(center.x - 1000, center.y + 300, 1000);
secondaryLight.updateMatrixWorld(true);
secondaryLight.target.updateMatrixWorld(true);

const controls = new MapControls(instance.view.camera, instance.domElement);
controls.target.set(center.x, center.y, 0);
instance.view.camera.position.set(center.x + 40000, center.y + 40000, 40000);
instance.view.camera.lookAt(center.x, center.y, 0);

function configureLightShadow(light) {
    const cameraHeight = instance.view.camera.position.z;
    const targetHeight = controls.target.z;
    const volumeSize = Math.min(20000, Math.max(1000, cameraHeight - targetHeight));

    light.shadow.camera.top = volumeSize;
    light.shadow.camera.bottom = -volumeSize;
    light.shadow.camera.left = -volumeSize;
    light.shadow.camera.right = volumeSize;
    light.shadow.camera.near = 1;
    light.shadow.camera.far = 100000;
    light.shadow.camera.updateProjectionMatrix();

    light.shadow.mapSize.set(4096, 4096);
    light.shadow.bias = -0.0001;
    light.shadow.normalBias = 0;
    light.shadow.intensity = 1;
    light.castShadow = true;
}
configureLightShadow(mainLight);
configureLightShadow(secondaryLight);

controls.enableDamping = true;
controls.dampingFactor = 0.2;
instance.view.setControls(controls);

const objects = [];

const map = new Map({
    backgroundColor: 'white',
    extent,
    lighting: {
        enabled: true,
        mode: MapLightingMode.LightBased,
        elevationLayersOnly: true,
    },
    terrain: {
        enabled: true,
        skirts: {
            enabled: true,
            depth: 0,
        },
    },
});
map.receiveShadow = true;
instance.renderer.shadowMap.enabled = true;
instance.renderer.shadowMap.type = THREE.BasicShadowMap;
instance.renderer.shadowMap.type = THREE.PCFShadowMap;

instance.add(map).then(() => {
    const key =
        'pk.eyJ1IjoiZ2lybzNkIiwiYSI6ImNtZ3Q0NDNlNTAwY2oybHI3Ym1kcW03YmoifQ.Zl7_KZiAhqWSPjlkKDKYnQ';

    const elevationLayer = new ElevationLayer({
        name: 'xyz_elevation',
        extent,
        // We dont want the full resolution because the terrain
        // mesh has a much lower resolution than the raster image
        resolutionFactor: 0.5,
        minmax: { min: 0, max: 5000 },
        source: new TiledImageSource({
            format: new MapboxTerrainFormat(),
            source: new XYZ({
                url: `https://api.mapbox.com/v4/mapbox.terrain-rgb/{z}/{x}/{y}.pngraw?access_token=${key}`,
                projection: 'EPSG:3857',
                crossOrigin: 'anonymous',
            }),
        }),
    });

    map.addLayer(elevationLayer);

    const rand = (a, b) => a + Math.random() * (b - a);

    for (let i = 0; i < 25; ++i) {
        const h = rand(1000, 3000);
        const box = new THREE.Mesh(
            new THREE.BoxGeometry(600 + rand(100, 500), 600 + rand(100, 500), h),
            new THREE.MeshStandardMaterial({
                color: new THREE.Color(Math.random(), Math.random(), Math.random()),
            }),
        );
        box.position.set(
            center.x + rand(-14000, 14000),
            center.y + rand(-14000, 14000),
            2000 + h / 2,
        );
        box.updateMatrixWorld(true);
        box.castShadow = true;
        box.receiveShadow = true;
        instance.add(box);
        objects.push(box);
    }

    // This box is ignored
    const box = new THREE.Mesh(
        new THREE.BoxGeometry(1000, 1000, 8000),
        new THREE.MeshStandardMaterial({
            color: new THREE.Color(1, 0, 0),
        }),
    );
    box.position.set(center.x, center.y, 5000);
    box.updateMatrixWorld(true);
    box.castShadow = true;
    box.receiveShadow = true;
    instance.add(box);
});

const mask = new MaskRegion({ instance, objects });

const setMode = mode => {
    if (mode === 'inside') {
        mask.mode = MaskRegionMode.Inside;
    } else if (mode === 'outside') {
        mask.mode = MaskRegionMode.Outside;
    }
    instance.notifyChange();
};

setMode(bindDropDown('mode', setMode)[1]);

bindToggle('mask-terrain', enabled => {
    mask.objects = enabled ? [...objects, map] : objects;
    instance.notifyChange();
});

bindButton('reset', () => {
    mask.region = [];
    instance.notifyChange();
});

const tool = new DrawTool({
    instance,
});

function draw() {
    tool.createPolygon().then(shape => {
        if (shape) {
            mask.region = shape.points.map(p => new THREE.Vector2(p.x, p.y));
            mask.update();
            instance.notifyChange();
            instance.remove(shape);
        }
        draw();
    });
}
draw();
