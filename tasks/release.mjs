#!/usr/bin/env node
/*
 * Copyright (c) 2015-2018, IGN France.
 * Copyright (c) 2018-2026, Giro3D team.
 * SPDX-License-Identifier: MIT
 */

import { log, logError, logOk } from './utils.mjs';
import esMain from 'es-main';
import path from 'path';
import packageJson from '../package.json' with { type: 'json' };
import { program } from 'commander';
import { execSync } from 'child_process';
import { exit } from 'process';
import semver from 'semver';

const MODULE = path.basename(import.meta.filename).replace('.mjs', '');

const current = packageJson.version;

const ReleaseType = Object.freeze({
    Major: 'major',
    Minor: 'minor',
    Patch: 'patch',
    Beta: 'beta',
});

const BETA_SUFFIX = '-beta.';

function getNextVersion(current, releaseType) {
    const v = semver.parse(current);

    if (releaseType === ReleaseType.Minor) {
        return v.inc('minor').toString();
    } else if (releaseType === ReleaseType.Patch) {
        return v.inc('patch').toString();
    } else if (releaseType === ReleaseType.Major) {
        return v.inc('major').toString();
    } else if (releaseType === ReleaseType.Beta) {
        if (current.includes(BETA_SUFFIX)) {
            return v.inc('prerelease', 'beta').toString();
        } else {
            return v.inc('premajor', 'beta').toString();
        }
    }
}

function updatePackageVersion(version) {
    log(MODULE, 'Update package.json and package-lock.json');
    execSync(`npm version --no-git-tag-version ${version}`);
}

function updateChangelog(version) {
    log(MODULE, `Update CHANGELOG.md for v${version}`);
    execSync(`npm run changelog`);
}

function commit(version) {
    const message = `build: v${version}`;
    log(MODULE, `Committing "${message}"`);

    execSync(`git commit -am "${message}"`, (err, _stdout, stderr) => {
        if (err) {
            logError(err);
            exit(1);
        }
        if (stderr) {
            logError(MODULE, stderr);
            exit(1);
        }
    });
}

function generateRelease(type, options = { changelog: true }) {
    const next = getNextVersion(current, type);

    log(MODULE, `Generating ${type} release (${current} -> ${next})`);

    updatePackageVersion(next);

    if (options.changelog) {
        updateChangelog(next);
    }

    commit(next);

    logOk(MODULE, 'Done.');
}

function createPatchRelease() {
    generateRelease(ReleaseType.Patch);
}

function createMinorRelease() {
    generateRelease(ReleaseType.Minor);
}

function createMajorRelease() {
    generateRelease(ReleaseType.Major);
}

function createBetaMajorRelease() {
    generateRelease(ReleaseType.Beta, { changelog: false });
}

if (esMain(import.meta)) {
    program.command('patch').description('Create a patch release').action(createPatchRelease);
    program.command('minor').description('Create a minor release').action(createMinorRelease);
    program.command('major').description('Create a major release').action(createMajorRelease);
    program
        .command('beta')
        .description('Create a beta version for the next major release')
        .action(createBetaMajorRelease);

    program.parse();
}
