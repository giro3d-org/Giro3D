# How to release Giro3D

[[_TOC_]]

> [!note] Note on semantic versioning
> Giro3D follows [semantic versioning](https://semver.org/). Versions will be noted `X.Y.Z`, with:
>
> - `X` being the major version - incremented when breaking changes are introduced to the public API,
> - `Y` being the minor version - incremented when new non-breaking changes are introduced to the public API,
> - `Z` being the patch version - incremented when only non-breaking bugfixes are introduced.

## Using the `tasks/release.mjs` script

This is the workflow used to automatically push a new package on npmjs.com using the CI/CD
pipelines. It uses the `tasks/release.mjs` script to automate the process (bumping the version,
generating the changelog and committing the changes).

### Release a beta version for the upcoming major release

1. On the `main` branch, execute the release script with the `beta` argument:
    ```shell
    node ./tasks/release.mjs beta
    ```
2. Push on main
3. When the CI/CD pipeline successfully passe, create a `vX.0.0-beta.N` tag on commit

> [!warning]
> Don't forget the `v` prefix on the tag.

### Release a major version

1. From the `main` branch, create a `release-vX.0` branch, where `X.0` is version number to be released.
2. Execute the release script with the `major` argument:
    ```shell
    node ./tasks/release.mjs major
    ```
3. If necessary, edit the changelog to fix typos, add context, etc.
4. Push this branch and open a MR
5. When the CI/CD pipeline successfully passe, create a `vX.0.0` tag on commit

> [!warning]
> Don't forget the `v` prefix on the tag.

#### Update external references to Giro3D

If the release is a major version that brings notable improvements and features, it might be
relevant to update:

- the OSGeo Giro3D page: <https://www.osgeo.org/projects/giro3d/>

### Release a minor version

1. From the `main` branch, create a `release-vX.Y` branch, where `X.Y` is version number to be released.
2. Execute the release script with the `minor` argument:
    ```shell
    node ./tasks/release.mjs minor
    ```
3. If necessary, edit the changelog to fix typos, add context, etc.
4. Push this branch and open a MR
5. When the CI/CD pipeline successfully passe, create a `vX.Y.0` tag on commit

> [!warning]
> Don't forget the `v` prefix on the tag.

### Release a patch version

Patch versions should be relatively rare.

1. If it is the first patch version of the `X.Y` series, create a `release/X.Y` branch that will contain patches.
2. Checkout this branch.
3. Create a `release-vX.Y.Z` branch where `Z` is the patch number.
4. Execute the release script with the `patch` argument:
    ```shell
    node ./tasks/release.mjs patch
    ```
5. If necessary, edit the changelog to fix typos, add context, etc.

### Security mechanisms

The CI/CD on gitlab.com automatically publishes beta and stable packages in the `@giro3d` organization on npmjs.com.

Authentication uses the recommended [Trusted Publisher](https://docs.npmjs.com/trusted-publishers) mechanism instead of an authentication token.

Check that the trusted publisher is enabled for the root `.gitlab-ci.yml` in the package settings (<https://www.npmjs.com/package/@giro3d/giro3d/access>).

## Publish the package manually on npmjs.com

> [!warning] Warning
> This procedure is for exceptional circumstances only! In general, publishing NPM packages should
> be done from the CI/CD pipeline described in `.gitlab-ci.yml`. One notable exception is to publish
> preview packages in non-stable channels, such as <https://www.npmjs.com/package/@giro3d/giro3d/v/2.0.0-perfwms.1>

If you wish to manually create a NPM release:

### Check that you are authenticated

```shell
npm who
```

### Optional: clean your repository and reinstall packages

```shell
git clean -ffdx
npm ci
```

### Build the package

```shell
npm run make-package
```

### Publish the package

> [!warning]
> Ensure that the package has been properly built in the `build/giro3d/` folder!

If you are publishing a preview package, use the `preview` tag.

```shell
npm publish build/giro3d/ --access public --tag preview
```
