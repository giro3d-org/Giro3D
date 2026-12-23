/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2027, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import { XYZ } from 'ol/source';

import {
    AmbientLight,
    BoxGeometry,
    CubeTextureLoader,
    DirectionalLight,
    Mesh,
    MeshStandardMaterial,
    Vector2,
    Timer,
} from 'three';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { HalftonePass } from 'three/examples/jsm/postprocessing/HalftonePass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { BloomPass } from 'three/examples/jsm/postprocessing/BloomPass.js';
import { DotScreenPass } from 'three/examples/jsm/postprocessing/DotScreenPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { ACESFilmicToneMappingShader } from 'three/examples/jsm/shaders/ACESFilmicToneMappingShader.js';
import { SepiaShader } from 'three/examples/jsm/shaders/SepiaShader.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { VerticalBlurShader } from 'three/examples/jsm/shaders/VerticalBlurShader.js';

import CoordinateSystem from '@giro3d/giro3d/core/geographic/CoordinateSystem';
import Instance from '@giro3d/giro3d/core/Instance';
import Inspector from '@giro3d/giro3d/gui/Inspector';
import ColorLayer from '@giro3d/giro3d/core/layer/ColorLayer';
import ElevationLayer from '@giro3d/giro3d/core/layer/ElevationLayer';
import MapboxTerrainFormat from '@giro3d/giro3d/formats/MapboxTerrainFormat';
import TiledImageSource from '@giro3d/giro3d/sources/TiledImageSource';
import Map from '@giro3d/giro3d/entities/Map';
import { MapLightingMode } from '@giro3d/giro3d/entities/MapLightingOptions.js';
import Coordinates from '@giro3d/giro3d/core/geographic/Coordinates';
import Extent from '@giro3d/giro3d/core/geographic/Extent';
import { isTileMesh } from '@giro3d/giro3d/entities/tiles/TileMesh';
import AxisGrid from '@giro3d/giro3d/entities/AxisGrid';

import StatusBar from './widgets/StatusBar';
import { bindToggle } from './widgets/bindToggle';
import { bindDropDown } from './widgets/bindDropDown';

const instance = new Instance({
    backgroundColor: 'black',
    target: 'view',
    crs: CoordinateSystem.epsg3857,
});

const center = new Coordinates(CoordinateSystem.epsg4326, 6.8697, 45.9231)
    .as(CoordinateSystem.epsg3857)
    .toVector3();

const extentSize = 30_000;
const extent = Extent.fromCenterAndSize(instance.coordinateSystem, center, extentSize, extentSize);

const map = new Map({
    extent,
    backgroundColor: 'grey',
    lighting: {
        enabled: true,
        mode: MapLightingMode.LightBased,
    },
    terrain: {
        skirts: {
            enabled: true,
            depth: 0,
        },
    },
});

instance.add(map);

const box = new Mesh(new BoxGeometry(2000, 2000, 2000), new MeshStandardMaterial({ color: 'red' }));
box.position.set(center.x, center.y, 3000);
instance.add(box);
box.updateMatrixWorld(true);

const directionalLight = new DirectionalLight('white', 3);
const ambientLight = new AmbientLight('white', 1);

directionalLight.position.set(center.x - 5000, center.y - 2000, 10000);
directionalLight.target.position.copy(center);

instance.add(directionalLight);
instance.add(directionalLight.target);
instance.add(ambientLight);

directionalLight.updateMatrixWorld(true);
directionalLight.target.updateMatrixWorld(true);

const key =
    'pk.eyJ1IjoiZ2lybzNkIiwiYSI6ImNtZ3Q0NDNlNTAwY2oybHI3Ym1kcW03YmoifQ.Zl7_KZiAhqWSPjlkKDKYnQ';

// Adds a XYZ elevation layer with MapBox terrain RGB tileset
const elevationLayer = new ElevationLayer({
    extent,
    preloadImages: true,
    resolutionFactor: 1 / 8,
    minmax: { min: 0, max: 5000 },
    source: new TiledImageSource({
        format: new MapboxTerrainFormat(),
        source: new XYZ({
            url: `https://api.mapbox.com/v4/mapbox.terrain-rgb/{z}/{x}/{y}.pngraw?access_token=${key}`,
            projection: 'EPSG:3857',
        }),
    }),
});

// Adds a XYZ color layer with MapBox satellite tileset
const satelliteLayer = new ColorLayer({
    extent,
    resolutionFactor: 1.5,
    preloadImages: true,
    source: new TiledImageSource({
        source: new XYZ({
            url: `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}.webp?access_token=${key}`,
            projection: 'EPSG:3857',
        }),
    }),
});

map.addLayer(elevationLayer);
map.addLayer(satelliteLayer);

const controls = new MapControls(instance.view.camera, instance.domElement);

instance.view.camera.position.set(center.x - 20000, center.y - 20000, 15_000);
controls.target.set(center.x, center.y, 2000);

const passes = {
    smaa: new SMAAPass(),
    fxaa: new FXAAPass(),
    halftone: new HalftonePass({
        shape: 1,
        radius: 4,
        rotateR: Math.PI / 12,
        rotateB: (Math.PI / 12) * 2,
        rotateG: (Math.PI / 12) * 3,
        scatter: 0,
        blending: 1,
        blendingMode: 1,
        greyscale: false,
        disable: false,
    }),
    bloom: new BloomPass(),
    afterimage: new AfterimagePass(0.9),
    dotscreen: new DotScreenPass(),
    vignette: new ShaderPass(VignetteShader),
    outline: new OutlinePass(new Vector2(256, 256), instance.scene, instance.view.camera),
    tonemapping: new ShaderPass(ACESFilmicToneMappingShader),
    sepia: new ShaderPass(SepiaShader),
    blur: new ShaderPass(VerticalBlurShader),
};

const axisGrid = new AxisGrid({
    volume: {
        extent: map.extent.withRelativeMargin(0.05),
        floor: 0,
        ceiling: 5000,
    },
    ticks: {
        x: 5000,
        y: 5000,
        z: 1000,
    },
});
instance.add(axisGrid);

instance.view.setControls(controls);

// The ordering of passes matter.
instance.renderingOptions.effects = [
    passes.smaa,
    passes.fxaa,
    passes.halftone,
    passes.afterimage,
    passes.dotscreen,
    passes.outline,
    passes.bloom,
    passes.vignette,
    passes.tonemapping,
    passes.sepia,
    passes.blur,
];

Inspector.attach('inspector', instance);
StatusBar.bind(instance);

const timer = new Timer();

// Some passes are time-based, so we just enable continuous rendering
function renderLoop() {
    timer.update();
    const dt = timer.getDelta();
    box.rotateZ(dt * 5);
    box.updateMatrixWorld();
    instance.notifyChange();
    requestAnimationFrame(renderLoop);
}

requestAnimationFrame(renderLoop);

function outlineHoveredObject(/** @type {MouseEvent} */ e) {
    if (!passes.outline.enabled) {
        return;
    }

    const results = instance.pickObjectsAt(e);

    if (results.length > 0) {
        const first = results.sort((a, b) => a.distance - b.distance)[0].object;
        if (isTileMesh(first)) {
            first.updateHeightMapIfNecessary();
        }

        passes.outline.selectedObjects = [first];
    } else {
        passes.outline.selectedObjects = [];
    }
}

instance.domElement.addEventListener('mousemove', outlineHoveredObject);

const cubemap = new CubeTextureLoader()
    .setPath('image/skyboxsun25deg_zup/')
    .load(['px.jpg', 'nx.jpg', 'py.jpg', 'ny.jpg', 'pz.jpg', 'nz.jpg']);

instance.scene.background = cubemap;

function updateBackground(/** @type{string} */ bg) {
    switch (bg) {
        case 'none':
            instance.scene.background = null;
            instance.engine.clearAlpha = 0;
            break;
        case 'color':
            instance.scene.background = null;
            instance.engine.clearAlpha = 1;
            break;
        case 'skybox':
            instance.scene.background = cubemap;
            break;
    }
}

function updateAntialiasing(/** @type{string} */ aa) {
    switch (aa) {
        case 'none':
            instance.renderingOptions.enableMSAA = false;
            passes.smaa.enabled = false;
            passes.fxaa.enabled = false;
            break;
        case 'msaa':
            instance.renderingOptions.enableMSAA = true;
            passes.smaa.enabled = false;
            passes.fxaa.enabled = false;
            break;
        case 'fxaa':
            instance.renderingOptions.enableMSAA = false;
            passes.smaa.enabled = false;
            passes.fxaa.enabled = true;
            break;
        case 'smaa':
            instance.renderingOptions.enableMSAA = false;
            passes.smaa.enabled = true;
            passes.fxaa.enabled = false;
            break;
    }
}

const [, afterimage] = bindToggle('afterimage', v => (passes.afterimage.enabled = v));
const [, halftone] = bindToggle('halftone', v => (passes.halftone.enabled = v));
const [, bloom] = bindToggle('bloom', v => (passes.bloom.enabled = v));
const [, outline] = bindToggle('outline', v => (passes.outline.enabled = v));
const [, dotscreen] = bindToggle('dotscreen', v => (passes.dotscreen.enabled = v));
const [, vignette] = bindToggle('vignette', v => (passes.vignette.enabled = v));
const [, tonemapping] = bindToggle('tonemapping', v => (passes.tonemapping.enabled = v));
const [, sepia] = bindToggle('sepia', v => (passes.sepia.enabled = v));
const [, blur] = bindToggle('blur', v => (passes.blur.enabled = v));
const [, bg] = bindDropDown('background', updateBackground);
const [, aa] = bindDropDown('antialiasing', updateAntialiasing);

updateBackground(bg);
updateAntialiasing(aa);

passes.afterimage.enabled = afterimage;
passes.outline.enabled = outline;
passes.halftone.enabled = halftone;
passes.tonemapping.enabled = tonemapping;
passes.sepia.enabled = sepia;
passes.dotscreen.enabled = dotscreen;
passes.vignette.enabled = vignette;
passes.bloom.enabled = bloom;
passes.blur.enabled = blur;
