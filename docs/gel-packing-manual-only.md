# Gel Packing: manual-only iTouch protection

Gel Packing has no iTouch. It remains available for manual work orders and packing production entered on its tablet. This change does not edit mappings, production rows, queues, forecasts or existing targets.

The mapping selector disables Gel Packing and refuses attempts to assign it or activate a machine already mapped there. A shared line policy removes accidentally active mappings before iTouch machine IDs are formed. Smart Target also filters historical snapshots and ignores its codes and description-based family hints without rewriting saved snapshots.

## Production release

Publish the app. Then deploy only these functions from the same verified main revision to AN Maintenance:

- `intouch-poll`
- `intouch-list-scheduled-jobs`
- `intouch-sync-production`
- `intouch-job-import`
- `smart-target-ahead` (bundles the shared queue/history code)

The existing `deploy-functions.yml` workflow accepts one function per run and a production project override. Do not run it with an empty function name: that deploys unrelated functions. No migration or data update is required.

## Verification

The isolated handler tests simulate both gel iTouch machines as active and mapped to Gel Packing, proving that poll, scheduled-job discovery and production sync make no iTouch call and do not write production; job import is refused. Unit tests also prove other lines and GEL Line's separate production-line identity are not blanket-blocked. Browser checks use mocked requests only, never production data.

After deployment, inspect release results and the mapping page. Do not reactivate or remap the owner's production records merely to test the protection.