import * as migration_20261220_113239_initial from './20261220_113239_initial';
import * as migration_20261220_134018_orders_entitlements from './20261220_134018_orders_entitlements';

export const migrations = [
  {
    up: migration_20261220_113239_initial.up,
    down: migration_20261220_113239_initial.down,
    name: '20261220_113239_initial',
  },
  {
    up: migration_20261220_134018_orders_entitlements.up,
    down: migration_20261220_134018_orders_entitlements.down,
    name: '20261220_134018_orders_entitlements'
  },
];
