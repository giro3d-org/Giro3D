/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import { build } from 'esbuild';
import { globSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { log } from './utils.mjs';

const MODULE = path.basename(import.meta.filename);

async function computeBundledExampleSizes() {
    log(MODULE, 'computing example bundle sizes...');

    const files = globSync('examples/*.js');

    const results = await Promise.all(
        files.map(async file => {
            const result = await build({
                stdin: { contents: `import ${JSON.stringify(`./${file}`)};`, resolveDir: '.' },
                bundle: true,
                minify: true,
                write: false,
                format: 'esm',
                metafile: true,
            });
            const js = result.outputFiles[0].contents;
            return {
                module: path.basename(file),
                raw: js.length,
                gzip: gzipSync(js).length,
                meta: result.metafile,
            };
        }),
    );

    const sorted = [...results].sort((a, b) => b.gzip - a.gzip);

    sorted.forEach(r => {
        const gzip = r.gzip / 1024;

        const text = `${gzip.toFixed(1)} kB gz\t${r.module}`;

        log(MODULE, text);
    });
}

computeBundledExampleSizes();
