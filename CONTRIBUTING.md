# Contributing

Thanks for helping out. Follow the [Quick start](README.md#quick-start) to set up, then:

## Workflow

1. Branch off `dev`: `feat/<name>` for features, `fix/<name>` for bug fixes.
2. Open the pull request into `dev`. `dev` is merged into `main` for releases.
3. Keep each PR to one change. Small PRs get reviewed faster.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/) with the project as the scope:

```
feat(server): Limit the ai to 3 guesses
fix(web): Draw the textures before the field needs them
chore(repo): Update dependencies
```

Scopes are the project names (`web`, `server`, `datagen`, `trainer`, `sim`, `ml`, `protocol`, `client`), or `repo` for changes that span the whole repo.

## Before you open a PR

- Run the tests and typecheck for every project you touched (see [Test](README.md#test)).
- **Protocol:** edit only `packages/protocol/schema/`, then run `moon run protocol:codegen`. Bump `PROTOCOL_VERSION` on any schema change.
- **Simulation:** any change to movement rules or constants in `packages/sim` needs a `SIM_VERSION` bump and an updated golden hash in `packages/sim/test/sim.test.ts`. Existing models must then be retrained.
- Update the README of any project whose usage you changed.
