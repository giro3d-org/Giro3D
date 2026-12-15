import ColorMap from '@giro3d/giro3d/core/ColorMap';
import CoordinateSystem from '@giro3d/giro3d/core/geographic/CoordinateSystem';
import Instance from '@giro3d/giro3d/core/Instance';
import PointCloud from '@giro3d/giro3d/entities/PointCloud';
import COPCSource from '@giro3d/giro3d/sources/COPCSource';
import { makeColorRamp } from './widgets/makeColorRamp';
import { MapControls } from 'three/examples/jsm/Addons.js';
import StatusBar from './widgets/StatusBar';
import SphericalPanorama from '@giro3d/giro3d/entities/SphericalPanorama';
import ColorLayer from '@giro3d/giro3d/core/layer/ColorLayer';
import StaticImageSource from '@giro3d/giro3d/sources/StaticImageSource';
import Extent from '@giro3d/giro3d/core/geographic/Extent';
import Inspector from '@giro3d/giro3d/gui/Inspector';
import GeoTIFFSource from '@giro3d/giro3d/sources/GeoTIFFSource';
import { FirstPersonControls } from '@giro3d/giro3d/controls/FirstPersonControls';
import DrawTool from '@giro3d/giro3d/interactions/DrawTool';
import { Euler, MathUtils, Ray, Spherical, Vector2, Vector3 } from 'three';
import Ellipsoid from '@giro3d/giro3d/core/geographic/Ellipsoid';
import Coordinates from '@giro3d/giro3d/core/geographic/Coordinates';

async function run() {
    const instance = new Instance({
        crs: CoordinateSystem.unknown,
        target: 'view',
        backgroundColor: null,
    });

    const points = new PointCloud({
        source: new COPCSource({ url: 'http://localhost:8002/points.copc.laz' }),
    });

    // await instance.add(points);
    // points.setActiveAttribute('Z');
    // points.setColoringMode('attribute');
    // points.setAttributeColorMap(
    //     'Z',
    //     new ColorMap({ colors: makeColorRamp('Viridis'), min: 0, max: 25 }),
    // );
    // instance.notifyChange(points);

    const image = new SphericalPanorama({
        graticule: {
            enabled: true,
            xStep: 90,
            yStep: 90,
            thickness: 0.4,
            color: 'yellow',
            opacity: 0.4,
        },
    });

    await instance.add(image);

    await image.addLayer(
        new ColorLayer({
            source: new StaticImageSource({
                source: 'http://localhost:8002/image.jpg',
                extent: Extent.fullEquirectangularProjection,
            }),
        }),
    );

    const depthSource = new GeoTIFFSource({
        url: 'http://localhost:8002/depth.cog.tif',
        crs: CoordinateSystem.equirectangular,
    });

    const depth = await image.addLayer(
        new ColorLayer({
            source: depthSource,
            colorMap: new ColorMap({ colors: makeColorRamp('RdBu', false, true), min: 0, max: 50 }),
        }),
    );

    depth.opacity = 0.5;

    StatusBar.bind(instance);
    Inspector.attach('inspector', instance);
    const pov = instance.view.goTo(image);
    const controls = new FirstPersonControls(instance, { focusOnMouseOver: true });

    controls.options.moveSpeed = 5;
    instance.domElement.focus();
    controls.reset();
    // const controls = new MapControls(instance.view.camera, instance.domElement);
    // controls.target.copy(pov.target);
    // controls.enableDamping = true;
    // controls.dampingFactor = 0.25;

    // instance.view.setControls(controls);

    const drawTool = new DrawTool({
        instance,
    });

    const depthMapRequests = depthSource.getImages({
        id: MathUtils.generateUUID(),
        extent: Extent.fullEquirectangularProjection,
    });
    const { height, width, data } = (await depthMapRequests[0].request()).texture.source.data;

    const sphere = Ellipsoid.sphere(1);
    const c = new Coordinates(CoordinateSystem.equirectangular, 0, 0, 0);
    const forward = new Vector3(0, 1, 0);
    const up = new Vector3(0, 0, 1);

    const pick = e => {
        const coords = instance.eventToCanvasCoords(e, new Vector2());
        const results = image.pick(coords);
        const first = results[0];

        const dir = first.point.normalize();
        const { x, y, z } = dir;

        const longitudeRad = dir.angleTo(forward) * Math.sign(x);
        const { latitude } = sphere.toGeodetic(x, y, z, c);
        const i = Math.round(MathUtils.mapLinear(longitudeRad, -Math.PI, Math.PI, 0, width));
        const j = Math.round(MathUtils.mapLinear(latitude, 90, -90, 0, height));

        const pixelIndex = j * height + i;
        const stride = 2;
        const depth = data[stride * pixelIndex];

        // console.log(depth);

        return results;
    };

    instance.domElement.addEventListener('mousemove', pick);

    // drawTool.createSegment({
    //     pick,
    // });
}

run();
