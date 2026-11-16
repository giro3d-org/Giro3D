/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import * as proj4 from 'proj4';
import { Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import type { DMS } from '@giro3d/giro3d/core/geographic/Coordinates';

import Coordinates from '@giro3d/giro3d/core/geographic/Coordinates';
import CoordinateSystem from '@giro3d/giro3d/core/geographic/CoordinateSystem';
import SRID from '@giro3d/giro3d/core/geographic/SRID';

// Define projection that we will use (taken from https://epsg.io/3946, Proj4js section)
// oxlint-disable-next-line import/namespace
proj4.defs(
    'EPSG:3946',
    '+proj=lcc +lat_1=45.25 +lat_2=46.75 +lat_0=46 +lon_0=3 +x_0=1700000 +y_0=5200000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
);

describe('constructor', () => {
    it('should assign property crs', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 0, 1, 2);

        expect(c.crs.isEpsg(3857)).toEqual(true);
    });

    it('should support coordinates from a 2-number array', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 8, 9);

        expect(c.x).toEqual(8);
        expect(c.y).toEqual(9);
        expect(c.z).toEqual(0);
    });

    it('should support coordinates from a 3-number array', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 0, 1, 2);

        expect(c.x).toEqual(0);
        expect(c.y).toEqual(1);
        expect(c.z).toEqual(2);
    });

    it('should support coordinates from Vector3', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, new Vector3(0, 1, 2));

        expect(c.x).toEqual(0);
        expect(c.y).toEqual(1);
        expect(c.z).toEqual(2);
    });
});

describe('copy()', () => {
    it('should copy the values', () => {
        const original = new Coordinates(CoordinateSystem.epsg3857, 2, 3, 4);
        const copy = new Coordinates(CoordinateSystem.epsg4326, 0, 0, 0);
        const returned = copy.copy(original);

        expect(copy.values).toStrictEqual(original.values);
        expect(copy.crs).toEqual(original.crs);
        expect(returned).toBe(copy);
    });
});

describe('set()', () => {
    it('should assign property crs', () => {
        const c = new Coordinates(CoordinateSystem.epsg4326, 0, 1, 2);

        c.set(CoordinateSystem.epsg3857, 0, 0, 0);

        expect(c.crs.isEpsg(3857)).toEqual(true);
    });

    it('should support coordinates from a 2-number array', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 1, 1, 1);

        c.set(CoordinateSystem.epsg3857, 9, 5);

        expect(c.x).toEqual(9);
        expect(c.y).toEqual(5);
        expect(c.z).toEqual(0);
    });

    it('should support coordinates from a 3-number array', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 0, 0, 0);

        c.set(CoordinateSystem.epsg3857, 1, 2, 3);

        expect(c.x).toEqual(1);
        expect(c.y).toEqual(2);
        expect(c.z).toEqual(3);
    });

    it('should support coordinates from Vector3', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 0, 0, 0);

        c.set(CoordinateSystem.epsg3857, new Vector3(1, 2, 3));
        expect(c.x).toEqual(1);
        expect(c.y).toEqual(2);
        expect(c.z).toEqual(3);
    });
});

describe('clone', () => {
    describe('without target', () => {
        it('should return the correct value', () => {
            const c0 = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);
            const c1 = c0.clone();

            expect(c0.x).toEqual(c0.x);
            expect(c1.y).toEqual(c0.y);
            expect(c1.z).toEqual(c0.z);
        });

        it('should handle geographic coordinates', () => {
            const c0 = Coordinates.WGS84(1, 2);
            const c1 = c0.clone();

            expect(c1.longitude).toEqual(2);
            expect(c1.latitude).toEqual(1);
        });
    });

    describe('with target', () => {
        const target = new Coordinates(CoordinateSystem.epsg3857, 0, 0, 0);

        it('should return the correct value', () => {
            const c0 = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);
            const c1 = c0.clone(target);

            expect(c0.x).toEqual(c0.x);
            expect(c1.y).toEqual(c0.y);
            expect(c1.z).toEqual(c0.z);
        });

        it('should handle geographic coordinates', () => {
            const c0 = Coordinates.WGS84(1, 2);
            const c1 = c0.clone(target);

            expect(c1.longitude).toEqual(2);
            expect(c1.latitude).toEqual(1);
        });
    });
});

describe('x, y, z', () => {
    it('should return the correct values', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);

        expect(c.x).toEqual(1);
        expect(c.y).toEqual(2);
        expect(c.z).toEqual(3);
    });

    it('should throw if the CRS is geographic', () => {
        const c = new Coordinates(CoordinateSystem.epsg4326, 1, 2, 3);

        expect(() => c.x).toThrow();
        expect(() => c.y).toThrow();
        expect(() => c.z).toThrow();
    });
});

describe('toVector3()', () => {
    it('should return the x, y, z values', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);
        expect(c.toVector3()).toEqual({ x: 1, y: 2, z: 3 });
    });

    it('should return the lat, lon, z values', () => {
        const c = new Coordinates(CoordinateSystem.epsg4326, 1, 2, 3);
        expect(c.toVector3()).toEqual({ x: 1, y: 2, z: 3 });
    });

    it('should honor the passed target the x, y, z values', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);
        const target = new Vector3(-1, -1, -1);
        expect(c.toVector3(target)).toEqual({ x: 1, y: 2, z: 3 });
        expect(c.toVector3(target)).toBe(target);
    });
});

describe('toVector2()', () => {
    it('should return the x, y values', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);
        expect(c.toVector2()).toEqual({ x: 1, y: 2 });
    });

    it('should return the lat, lon', () => {
        const c = new Coordinates(CoordinateSystem.epsg4326, 1, 2, 3);
        expect(c.toVector2()).toEqual({ x: 1, y: 2 });
    });

    it('should honor the passed target the x, y values', () => {
        const c = new Coordinates(CoordinateSystem.epsg3857, 1, 2, 3);
        const target = new Vector2(-1, -1);
        expect(c.toVector2(target)).toEqual({ x: 1, y: 2 });
        expect(c.toVector2(target)).toBe(target);
    });
});

describe('isGeographic()', () => {
    it('should return true for EPSG:4326', () => {
        expect(new Coordinates(CoordinateSystem.epsg4326, 0, 0, 0).isGeographic()).toBeTruthy();
    });

    it('should return true for EPSG:4979', () => {
        expect(new Coordinates(CoordinateSystem.epsg4326, 0, 0, 0).isGeographic()).toBeTruthy();
    });

    it('should return false for EPSG:3857', () => {
        expect(new Coordinates(CoordinateSystem.epsg3857, 0, 0, 0).isGeographic()).toBeFalsy();
    });
});

describe('altitude', () => {
    it('should return the 3rd coordinate', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0, 999);
        expect(coord.altitude).toEqual(999);
    });
});

describe('withLongitude', () => {
    it('should return the object and set the longitude', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);
        const result = coord.withLongitude(15);

        expect(coord).toBe(result);
        expect(coord.longitude).toEqual(15);
    });

    it('should support DMS', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);
        const result = coord.withLongitude({ degrees: 1, minutes: 2, seconds: 3 });

        expect(coord).toBe(result);
        expect(coord.longitude).toBeCloseTo(1.0341666);
    });

    it('should support partial DMS', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);
        const result = coord.withLongitude({ degrees: 1 });

        expect(coord).toBe(result);
        expect(coord.longitude).toBeCloseTo(1);
    });
});

describe('withLatitude', () => {
    it('should return the object and set the latitude', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);
        const result = coord.withLatitude(15);

        expect(coord).toBe(result);
        expect(coord.latitude).toEqual(15);
    });

    it('should support DMS', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);
        const result = coord.withLatitude({ degrees: 1, minutes: 2, seconds: 3 });

        expect(coord).toBe(result);
        expect(coord.latitude).toBeCloseTo(1.0341666);
    });

    it('should support partial DMS', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);
        const result = coord.withLatitude({ degrees: 1 });

        expect(coord).toBe(result);
        expect(coord.latitude).toBeCloseTo(1);
    });
});

describe('withAltitude', () => {
    it('should return the object and set the altitude', () => {
        const coord = new Coordinates(CoordinateSystem.epsg4326, 0, 0);

        const result = coord.withAltitude(12345);
        expect(result).toBe(coord);
        expect(coord.altitude).toEqual(12345);
    });
});

describe('WGS84', () => {
    it('should return an EPSG:4326 coordinates with correct values', () => {
        const coord = Coordinates.WGS84(1, 2, 3);

        expect(coord.crs.isEpsg(4326)).toBe(true);
        expect(coord.latitude).toBe(1);
        expect(coord.longitude).toBe(2);
        expect(coord.altitude).toBe(3);
    });

    it('should support DMS values', () => {
        const longitude: DMS = { degrees: 1, minutes: 2, seconds: 3 };
        const latitude: DMS = { degrees: 2, minutes: 2, seconds: 3 };

        const coord = Coordinates.WGS84(latitude, longitude);

        expect(coord.crs.isEpsg(4326)).toBe(true);
        expect(coord.latitude).toBeCloseTo(2.0341666);
        expect(coord.longitude).toBeCloseTo(1.034166);
        expect(coord.altitude).toEqual(0);
    });
});

describe('as()', () => {
    // This case happend in Giro3D when we convert the tile extent (4326) to a target WFS server
    // (EPSG:3946 for example) to request Lyon bus line in WFS.
    it('should correctly convert from EPSG:4326 (tiles extent) to EPSG:3946 (Lyon WFS) and back to EPSG:4326 (degrees)', () => {
        // geographic example for EPSG 4326 in degrees
        const longIn = 4.82212;
        const latIn = 45.723722;
        // let's define an input coordinate EPSG:4326.
        const coord1 = new Coordinates(CoordinateSystem.epsg4326, longIn, latIn);
        // convert coordinate in EPSG:3946
        const epsg3946 = new CoordinateSystem({
            name: 'test',
            id: 'EPSG:3946',
            srid: new SRID('EPSG', 3946),
        });
        const coord2 = coord1.as(epsg3946);
        // verify intermediate values
        expect(coord2.x).toBeCloseTo(1841825.45, 2);
        expect(coord2.y).toBeCloseTo(5170916.93, 2);
        // and convert back to EPSG:4626 standard in degree.
        const coord3 = coord2.as(CoordinateSystem.epsg4326);
        // verify coordinates
        expect(coord3.longitude).toBeCloseTo(longIn, 5);
        expect(coord3.latitude).toBeCloseTo(latIn, 5);
    });

    it('should correctly convert from EPSG:3857 to EPSG:4326 and rountrip', () => {
        const x = 3831839.5120860627;
        const y = 236608.1680778186;

        const xy = new Coordinates(CoordinateSystem.epsg3857, x, y);
        const geo = xy.as(CoordinateSystem.epsg4326);

        expect(geo.longitude).toBeCloseTo(34.422, 5);
        expect(geo.latitude).toBeCloseTo(2.125, 5);
        expect(geo.altitude).toEqual(0);

        const roundTrip = geo.as(CoordinateSystem.epsg3857);

        expect(roundTrip.x).toBeCloseTo(x, 5);
        expect(roundTrip.y).toBeCloseTo(y, 5);
        expect(roundTrip.z).toEqual(0);
    });

    it('should correctly convert from EPSG:4978 to EPSG:4326 and rountrip', () => {
        const x = 4776693.721778236;
        const y = 600744.5477559135;
        const z = 4165162.1977743837;

        const ecef = new Coordinates(CoordinateSystem.epsg4978, x, y, z);
        const geo = ecef.as(CoordinateSystem.epsg4326);

        expect(geo.longitude).toBeCloseTo(7.168212461116978, 5);
        expect(geo.latitude).toBeCloseTo(41.05567359063763, 5);
        expect(geo.altitude).toBeCloseTo(-2931.2925422992557, 5);

        const roundTrip = geo.as(CoordinateSystem.epsg4978);

        expect(roundTrip.x).toBeCloseTo(x, 5);
        expect(roundTrip.y).toBeCloseTo(y, 5);
        expect(roundTrip.z).toBeCloseTo(z, 5);
    });
});
