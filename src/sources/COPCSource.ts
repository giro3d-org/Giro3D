/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import type { Dimension, Getter, Hierarchy, View } from 'copc';

import { Copc, Las } from 'copc';
import { Box3, BufferAttribute, Vector3 } from 'three';

import type { CommonOptions } from './las/CommonOptions';
import type { DimensionName } from './las/dimension';
import type { ReadViewResult } from './las/worker';
import type {
    GetNodeDataOptions,
    PointCloudMetadata,
    PointCloudNode,
    PointCloudNodeData,
} from './PointCloudSource';

import { GlobalCache } from '../core/Cache';
import CoordinateSystem from '../core/geographic/CoordinateSystem';
import OperationCounter from '../core/OperationCounter';
import RequestQueue from '../core/RequestQueue';
import Fetcher from '../utils/Fetcher';
import { nonNull } from '../utils/tsutils';
import { getLazPerf } from './las/config';
import { extractAttributes, getDimensionsToRead } from './las/dimension';
import { type DimensionFilter } from './las/filter';
import LASWorkerPool from './las/LASWorkerPool';
import { createBufferAttribute } from './las/readers';
import { createLasView, readView, type Metadata } from './las/worker';
import { PointCloudSourceBase } from './PointCloudSource';

const deduplicatedQueue = new RequestQueue();

const tmpCenter = new Vector3();
const tmpSize = new Vector3();

/**
 * Inject Fetcher into copc.js to perform range requests.
 */
const createGetter: (url: string) => Getter = url => {
    return async (begin, end) => {
        const blob = await Fetcher.blob(url, {
            headers: {
                Range: `bytes=${begin}-${end - 1}`,
            },
        });

        const arrayBuffer = await blob.arrayBuffer();

        return new Uint8Array(arrayBuffer);
    };
};

interface PerfOptions {
    decimate: number;
    enableWorkers: boolean;
    compressColorsToUint8: boolean;
}

async function decodeLazChunkSync(chunk: Uint8Array, metadata: Metadata): Promise<Uint8Array> {
    const lp = await getLazPerf();
    return Las.PointData.decompressChunk(chunk, metadata, lp);
}

async function decodeLazChunkUsingWorker(
    chunk: Uint8Array,
    metadata: Metadata,
): Promise<Uint8Array> {
    const pool = await LASWorkerPool.get();

    return pool
        .queue('DecodeLazChunk', { buffer: chunk.buffer, metadata }, [chunk.buffer])
        .then(res => new Uint8Array(res));
}

export interface COPCSourceOptions extends CommonOptions {
    /**
     * The URL to the remote COPC LAS file, or a copc.js `Getter` function to directly access the file byte range.
     */
    url: string | Getter;
}

// The octant of an octree cell relative to its parent.
// Zero means the first item in the direction, 1 means the second item.
// Shape [X, Y, Z]
type VoxelOctant = [0 | 1, 0 | 1, 0 | 1];

// The ID of a single octree cell. This is a string version of the VoxelKey.
// Shape is: depth-X-Y-Z
type VoxelId = `${string}-${string}-${string}-${string}`;

function getVoxelId(key: VoxelKey): VoxelId {
    return `${key[0]}-${key[1]}-${key[2]}-${key[3]}`;
}

// A 4-number array that stores the coordinate of an octree cell.
// [depth, X, Y, Z]
type VoxelKey = Float32Array;

function getVoxelKey(octant: VoxelOctant, parent: VoxelKey): VoxelKey {
    const buf = new Float32Array(4);
    const [qx, qy, qz] = octant;

    // depth
    buf[0] = parent[0] + 1;

    // X
    buf[1] = parent[1] * 2 + qx;
    buf[2] = parent[2] * 2 + qy;
    buf[3] = parent[3] * 2 + qz;

    return buf;
}

// All 8 octants of an octree cell.
const OCTANTS: VoxelOctant[] = [
    // bottom nodes
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],

    // top nodes
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
];

/**
 * Data acquired from the remote file during initialization.
 */
interface RemoteData {
    copc: Copc;
    /**
     * The actual volume of the LAS file. This is different from the volume of the octree.
     */
    volume: Box3;
    pages: Map<VoxelId, Hierarchy.Page>;
    nodes: Map<VoxelId, Hierarchy.Node>;
    rootGeometricError: number;
    dimensions: Dimension.Map;
}

/**
 * Opaque implementation of the {@link PointCloudNode} specific to COPC octrees.
 * Note that most values are lazily evaluated since octrees have a fixed structure.
 * This massively reduces the generation time for a subtree because we only create
 * the root element. Then the children are only generated when accessed.
 */
class COPCNode implements PointCloudNode {
    private readonly _cached: {
        center: Vector3 | undefined;
        volume: Box3 | undefined;
        id: VoxelId | undefined;
        children: COPCNode[] | undefined;
    } = {
        center: undefined,
        volume: undefined,
        id: undefined,
        children: undefined,
    };

    public readonly voxelKey: VoxelKey;
    public readonly geometricError: number;
    // All COPC nodes have data in them. Empty nodes are omitted from the COPC file.
    public readonly hasData = true;

    public constructor(
        public readonly octant: VoxelOctant,
        public readonly sourceId: string,
        private readonly rootGeometricError: number,
        public readonly parent: COPCNode | undefined,
        private readonly _nodeMap: Map<VoxelId, Hierarchy.Node>,
        private readonly _pageMap: Map<VoxelId, Hierarchy.Page>,
        private readonly _hierarchyMap: Map<VoxelId, COPCNode>,
        private readonly _rootVolume: Box3,
    ) {
        this.voxelKey = parent ? getVoxelKey(octant, parent.voxelKey) : new Float32Array(4);
        // Each nodes divides by two the geometric error of its parent.
        this.geometricError = rootGeometricError / 2 ** this.depth;

        // This is important as it fills the hierarchy map used later.
        _hierarchyMap.set(this.id, this);
    }

    public get id(): VoxelId {
        if (this._cached.id != null) {
            return this._cached.id;
        }

        const vk = this.voxelKey;
        this._cached.id = `${vk[0]}-${vk[1]}-${vk[2]}-${vk[3]}`;
        return this._cached.id;
    }

    public get depth(): number {
        return this.voxelKey[0];
    }

    public get volume(): Box3 {
        if (this.parent == null) {
            return this._rootVolume;
        }

        if (this._cached.volume) {
            return this._cached.volume;
        }

        const parent = nonNull(this.parent);
        const parentCenter = parent.volume.getCenter(tmpCenter);
        const halfSize = parent.volume.getSize(tmpSize).divideScalar(2);

        const [qx, qy, qz] = this.octant;
        const sign = (v: number): number => (v === 0 ? -1 : 0);

        const minx = parentCenter.x + halfSize.x * sign(qx);
        const miny = parentCenter.y + halfSize.y * sign(qy);
        const minz = parentCenter.z + halfSize.z * sign(qz);

        const min = new Vector3(minx, miny, minz);
        const max = min.clone().add(halfSize);

        const volume = new Box3(min, max);
        this._cached.volume = volume;
        return volume;
    }

    public get center(): Vector3 {
        if (this._cached.center) {
            return this._cached.center;
        }

        this._cached.center = this.volume.getCenter(new Vector3());
        return this._cached.center;
    }

    public readonly pointCount?: number | undefined = undefined;

    /**
     * Notifies that the children must be recreated.
     * This is useful when the children list is partial (i.e only a subset
     * of hierarchy pages are loaded at the moment.)
     */
    public invalidateChildrenList(): void {
        this._cached.children = undefined;
    }

    public get children(): PointCloudNode[] | undefined {
        if (this._cached.children) {
            return this._cached.children as PointCloudNode[];
        }

        const children: COPCNode[] = [];
        this._cached.children = undefined;

        OCTANTS.forEach(childOctant => {
            const voxelKey = getVoxelKey(childOctant, this.voxelKey);
            const childId = getVoxelId(voxelKey);

            // To know if an octree cell actually exists in the COPC file, we must check its
            // presence in one of the two locations: the nodes and the pages.
            // - If the cell is present in the node map, it means that its hierarchy page has been
            // already loaded and is ready for display.
            // - If the cell is present in the page map, it means that we know which page
            // contains the info, but this page is not yet loaded.
            // - If the cell is absent from both locations, it means it doesn't exist at all and
            // should not be generated.
            if (this._nodeMap.has(childId) || this._pageMap.has(childId)) {
                const child = new COPCNode(
                    childOctant,
                    this.sourceId,
                    this.rootGeometricError,
                    this,
                    this._nodeMap,
                    this._pageMap,
                    this._hierarchyMap,
                    this._rootVolume,
                );
                children.push(child);
            }
        });

        if (children.length > 0) {
            this._cached.children = children;
        }

        return this._cached.children as PointCloudNode[] | undefined;
    }
}

/**
 * A source that reads from a remote [Cloud Optimized Point Cloud (COPC)](https://copc.io/) LAS file.
 *
 * LAZ decompression is done in background threads using workers. If you wish to disable workers
 * (for a noticeable cost in performance), you can set {@link COPCSourceOptions.enableWorkers} to
 * `false` in constructor options.
 *
 * > [!note]
 * > This source uses the **laz-perf** package to perform decoding of point cloud data. This
 * > package uses WebAssembly. If you wish to override the path to the required .wasm file, use
 * > [setLazPerfPath()](../functions/sources_las_config.setLazPerfPath.html) before using this source.
 * > The default path is [DEFAULT_LAZPERF_PATH](../variables/sources_las_config.DEFAULT_LAZPERF_PATH.html).
 *
 * > [!note]
 * > When using `color` coloring mode (the default), COPC and LAS 1.4 require 2-bytes value ranges.
 * > If your pointcloud appears black while other tools show it in color, the scales might be wrong.
 * > You should rescale the point cloud file via
 * > [PDAL](https://pdal.io/en/2.9.0/stages/filters.assign.html#example-2) for instance.
 *
 * ### Decimation
 *
 * This source supports decimation. By passing the {@link COPCSourceOptions.decimate} argument to
 * a value other than 1, every Nth point will be kept and other points will be discarded during
 * read operations.
 *
 * ### Dimensions filtering
 *
 * This source supports filtering over dimensions (also known as attributes) to eliminate points
 * during reads. For example, it is possible to remove unwanted classifications such as noise
 * from the output points.
 *
 * Note that dimension filtering is independent from the selected attribute. In other words, it is
 * possible to select the dimension `"Intensity"`, while filtering on dimensions `"Classification"`
 * and `"ReturnNumber"` for example.
 *
 * For example, if we wish to remove all points that have the dimension "High noise" (dimension 18
 * in the ASPRS classification list), as well as removing all points whose intensity is lower than
 * 1000:
 *
 * ```ts
 * const source = new COPCSource(...);
 *
 * source.filters = [
 *  { dimension: 'Classification', operator: 'not', value: 18 },
 *  { dimension: 'Intensity', operator: 'greaterequal', value: 1000 },
 * ];
 * ```
 */
export default class COPCSource extends PointCloudSourceBase {
    /** Readonly flag to indicate that this object is a COPCSource. */
    public readonly isCOPCSource = true as const;
    public readonly type = 'COPCSource';

    private readonly _getter: Getter;
    private readonly _opCounter = new OperationCounter();
    private readonly _hierarchyMap: Map<VoxelId, COPCNode> = new Map();
    private readonly _filters: DimensionFilter[] = [];
    private readonly _options: PerfOptions = {
        decimate: 1,
        enableWorkers: true,
        compressColorsToUint8: true,
    };

    // Available after initialization
    private _data?: RemoteData;

    public get loading(): boolean {
        return this._opCounter.loading;
    }

    public get progress(): number {
        return this._opCounter.progress;
    }

    /**
     * Gets or sets the dimension filters.
     * @defaultValue `[]`
     */
    public get filters(): Readonly<DimensionFilter[]> {
        return this._filters;
    }

    public set filters(v: Readonly<DimensionFilter[]> | null | undefined) {
        this._filters.length = 0;
        if (v != null) {
            this._filters.push(...v);
        }
        this.dispatchEvent({ type: 'updated' });
    }

    public constructor(options: COPCSourceOptions) {
        super();

        this._opCounter.addEventListener('changed', () => this.dispatchEvent({ type: 'progress' }));

        this._options.compressColorsToUint8 =
            options.compressColorsTo8Bit ?? this._options.compressColorsToUint8;

        this._options.decimate = options.decimate ?? 1;
        if (this._options.decimate < 1) {
            throw new Error('decimate should be at least 1');
        }

        this._options.enableWorkers = options.enableWorkers ?? true;

        if (options.filters != null && options.filters.length > 0) {
            this._filters.push(...options.filters);
        }

        this._getter = typeof options.url === 'string' ? createGetter(options.url) : options.url;
    }

    private async loadHierarchyPage(
        page: Hierarchy.Page,
        nodeMap: Map<VoxelId, Hierarchy.Node>,
        pageMap: Map<VoxelId, Hierarchy.Page>,
    ): Promise<Hierarchy.Subtree> {
        const key = `copc-${this.id}-page-${page.pageOffset}-${page.pageLength}`;

        let hierarchyPage = GlobalCache.get(key) as Hierarchy.Subtree | undefined;

        if (hierarchyPage == null) {
            hierarchyPage = await Copc.loadHierarchyPage(this._getter, page);
            GlobalCache.set(key, hierarchyPage);
        }

        for (const [id, subPage] of Object.entries(hierarchyPage.pages)) {
            if (subPage) {
                pageMap.set(id as VoxelId, subPage);
            }
        }

        for (const [id, node] of Object.entries(hierarchyPage.nodes)) {
            if (node) {
                nodeMap.set(id as VoxelId, node);
            }
        }

        return hierarchyPage;
    }

    protected async initializeOnce(): Promise<this> {
        const counter = this._opCounter;

        // Pre-increment for the upcoming operations
        counter.increment(3);

        const copc = await Copc.create(this._getter).finally(() => counter.decrement());

        const [minx, miny, minz] = copc.header.min;
        const [maxx, maxy, maxz] = copc.header.max;

        const volume = new Box3(new Vector3(minx, miny, minz), new Vector3(maxx, maxy, maxz));

        const nodes = new Map<VoxelId, Hierarchy.Node>();
        const pages = new Map<VoxelId, Hierarchy.Page>();

        await this.loadHierarchyPage(copc.info.rootHierarchyPage, nodes, pages).finally(() =>
            counter.decrement(),
        );

        const root = nonNull(nodes.get('0-0-0-0'), 'FATAL: no root node in the LAS file.');

        const rootView = await this.loadPointDataView(this._getter, copc, root).finally(() =>
            counter.decrement(),
        );

        this._data = {
            copc,
            nodes,
            pages,
            volume,
            rootGeometricError: copc.info.spacing,
            dimensions: rootView.dimensions,
        };

        return this;
    }

    public getMetadata(): Promise<PointCloudMetadata> {
        const remoteData = this.ensureInitialized();

        let crs = CoordinateSystem.unknown;
        if (typeof remoteData.copc.wkt !== 'undefined') {
            try {
                crs = CoordinateSystem.fromWkt(remoteData.copc.wkt);
            } catch (error: unknown) {
                console.error(`Failed to parse WKT for COPC "${this.id}": `, error);
            }
        }

        const result: PointCloudMetadata = {
            pointCount: remoteData.copc.header.pointCount,
            attributes: extractAttributes(
                remoteData.dimensions,
                remoteData.volume,
                this._options.compressColorsToUint8,
                remoteData.copc.info.gpsTimeRange,
            ),
            volume: remoteData.volume,
            crs,
        };

        return Promise.resolve(result);
    }

    public async getHierarchy(): Promise<PointCloudNode> {
        const { copc, nodes, pages, rootGeometricError } = this.ensureInitialized();

        const [xmin, ymin, zmin, xmax, ymax, zmax] = copc.info.cube;

        const volume = new Box3(new Vector3(xmin, ymin, zmin), new Vector3(xmax, ymax, zmax));

        // const rootNode = nonNull(nodes.get('0-0-0-0'));

        const root: PointCloudNode = new COPCNode(
            [0, 0, 0],
            this.id,
            rootGeometricError,
            undefined,
            nodes,
            pages,
            this._hierarchyMap,

            volume,
        );

        return Promise.resolve(root);
    }

    private async getNode(id: VoxelId): Promise<Hierarchy.Node> {
        const { nodes, pages } = this.ensureInitialized();

        let nodeMetadata = nodes.get(id);

        if (!nodeMetadata) {
            const page = pages.get(id);
            if (page) {
                await this.loadHierarchyPage(page, nodes, pages);
                nodeMetadata = nodes.get(id);
                if (!nodeMetadata) {
                    throw new Error('no such node: ' + id);
                }

                // Now that we have loaded the hierarchy page for this node,
                // we can construct the actual, correct children list for this node.
                const copcNode = nonNull(this._hierarchyMap.get(id));
                copcNode.invalidateChildrenList();
            } else {
                throw new Error('no such page: ' + id);
            }
        }

        return nodeMetadata;
    }

    public async getNodeData(params: GetNodeDataOptions): Promise<PointCloudNodeData> {
        const { copc } = this.ensureInitialized();

        const node = params.node as COPCNode;
        const id = node.id as VoxelId;
        const priority = -node.depth;

        const copcNode = await this.getNode(id);
        const signal = params.signal;

        signal?.throwIfAborted();

        const paramsAttributes = params.attributes ?? [];

        const dimensions = getDimensionsToRead(paramsAttributes, params.position, this._filters);

        const octree = nonNull(this._hierarchyMap.get(id));

        const stride = this._options.decimate;

        const { x, y, z } = params.node.center;
        const metadata = {
            pointCount: copcNode.pointCount,
            pointDataRecordFormat: copc.header.pointDataRecordFormat,
            pointDataRecordLength: copc.header.pointDataRecordLength,
        };

        let result: ReadViewResult;

        // Note: this source is heavily optimized to avoid loading unnecessary data, such
        // as position buffers when only attribute buffers are requested.
        // This means that some position-related metadata, such as bounding box, are not available
        // when position is not requested.
        // Generally, position data will be requested once, when the point cloud is being created
        // for the first time. Switching the optional attribute should not require the recomputation
        // of the position buffer, as they are completely independent.
        // However, keep in mind that changing the _filters_ must recreate everything, position
        // buffer included, as it can change the total number of points returned by the source.

        // Note 2: since the view buffer is stored in the cache, requesting another attribute for
        // the same node should be very fast, as no HTTP request should be emitted (provided of
        // course that the cache has not been cleared in the mean time).

        if (this._options.enableWorkers) {
            result = await this.loadNodeDataWithWorker(
                copcNode,
                priority,
                signal,
                copc,
                metadata,
                params,
                x,
                y,
                z,
                dimensions,
                stride,
            );
        } else {
            result = await this.loadNodeData(
                copc,
                copcNode,
                dimensions,
                priority,
                signal,
                x,
                y,
                z,
                stride,
                params,
            );
        }

        signal?.throwIfAborted();

        let position: BufferAttribute | undefined = undefined;
        let localBoundingBox: Box3 | undefined = undefined;
        if (result.position) {
            position = new BufferAttribute(new Float32Array(result.position.buffer), 3);

            const [minx, miny, minz, maxx, maxy, maxz] = result.position.localBoundingBox;
            localBoundingBox = new Box3(
                new Vector3(minx, miny, minz),
                new Vector3(maxx, maxy, maxz),
            );
        }

        const bufferAttributes = paramsAttributes.map((paramAttribute, index) => {
            const resultAttribute = result.attributes[index];
            if (resultAttribute != null) {
                return createBufferAttribute(
                    resultAttribute,
                    paramAttribute,
                    this._options.compressColorsToUint8,
                );
            }
        });

        return {
            pointCount: position?.count ?? bufferAttributes[0]?.count,
            origin: octree.center,
            localBoundingBox,
            position,
            attributes: bufferAttributes,
        };
    }

    private async loadNodeData(
        copc: Copc,
        node: Hierarchy.Node,
        dimensions: DimensionName[],
        priority: number,
        signal: AbortSignal | undefined,
        x: number,
        y: number,
        z: number,
        stride: number,
        params: GetNodeDataOptions,
    ): Promise<ReadViewResult> {
        const view = await this._opCounter.wrap(
            this.loadPointDataView(this._getter, copc, node, dimensions, priority, signal),
        );

        signal?.throwIfAborted();

        const result = readView({
            view,
            origin: { x, y, z },
            stride,
            position: params.position,
            attributes: params.attributes ?? [],
            compressColors: this._options.compressColorsToUint8,
            filters: this._filters,
        });

        return result;
    }

    private async loadNodeDataWithWorker(
        node: Hierarchy.Node,
        priority: number,
        signal: AbortSignal | undefined,
        copc: Copc,
        metadata: {
            pointCount: number;
            pointDataRecordFormat: number;
            pointDataRecordLength: number;
        },
        params: GetNodeDataOptions,
        x: number,
        y: number,
        z: number,
        dimensions: DimensionName[],
        stride: number,
    ): Promise<ReadViewResult> {
        const buffer = await this._opCounter.wrap(
            this.loadPointDataViewBuffer(this._getter, node, priority),
        );

        signal?.throwIfAborted();

        // We have to clone the buffer to avoid poisoning the cache with an unuseable detached buffer
        const actualBuffer = buffer.slice(0);

        try {
            this._opCounter.increment();

            const pool = await LASWorkerPool.get();

            return await pool.queue(
                'ReadView',
                {
                    buffer: actualBuffer,
                    header: copc.header,
                    metadata,
                    position: params.position,
                    origin: { x, y, z },
                    include: dimensions,
                    filters: this._filters,
                    eb: copc.eb,
                    stride,
                    attributes: params.attributes ?? [],
                    compressColors: this._options.compressColorsToUint8,
                },
                [actualBuffer],
            );
        } finally {
            this._opCounter.decrement();
        }
    }

    private ensureInitialized(): RemoteData {
        if (!this._data) {
            throw new Error('not initialized');
        }

        return this._data;
    }

    /**
     * Loads a view buffer.
     */
    private async loadPointDataViewBuffer(
        getter: Getter,
        node: Hierarchy.Node,
        priority?: number,
    ): Promise<ArrayBufferLike> {
        const { pointDataOffset, pointDataLength } = node;

        const cacheKey = `${this.id}-${pointDataOffset}-${pointDataLength}`;

        const cached = GlobalCache.get(cacheKey);

        if (cached != null) {
            const buf = cached as Uint8Array;

            return buf.buffer;
        }

        return deduplicatedQueue.enqueue({
            id: cacheKey,
            priority,
            request: async () => {
                const chunk = await getter(pointDataOffset, pointDataOffset + pointDataLength);
                GlobalCache.set(cacheKey, chunk, { size: chunk.byteLength });
                return chunk.buffer;
            },
        });
    }

    /**
     * Loads a view and delegate LAZ decoding into a worker.
     */
    private async loadPointDataView(
        getter: Getter,
        copc: Copc,
        node: Hierarchy.Node,
        include?: string[],
        priority?: number,
        signal?: AbortSignal,
    ): Promise<View> {
        const buffer = await this.loadPointDataViewBuffer(getter, node, priority);

        signal?.throwIfAborted();

        let decoded: Uint8Array;

        if (this._options.enableWorkers) {
            // Note that we have to clone the buffer since we send it to the worker
            // and we want this buffer to be reusable for subsequent requests if necessary
            const chunk = new Uint8Array(buffer.slice(0));
            decoded = await decodeLazChunkUsingWorker(chunk, {
                pointCount: node.pointCount,
                pointDataRecordFormat: copc.header.pointDataRecordFormat,
                pointDataRecordLength: copc.header.pointDataRecordLength,
            });
        } else {
            const chunk = new Uint8Array(buffer);
            decoded = await decodeLazChunkSync(chunk, {
                pointCount: node.pointCount,
                pointDataRecordFormat: copc.header.pointDataRecordFormat,
                pointDataRecordLength: copc.header.pointDataRecordLength,
            });
        }

        signal?.throwIfAborted();

        return createLasView(decoded, copc.header, copc.eb, include);
    }

    public getMemoryUsage(): void {
        // No memory usage.
    }

    public dispose(): void {
        // Nothing to dispose.
    }
}

export function isCOPCSource(obj: unknown): obj is COPCSource {
    return (obj as COPCSource).isCOPCSource === true;
}
