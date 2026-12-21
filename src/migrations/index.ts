import * as migration_20261220_113239_initial from './20261220_113239_initial';
import * as migration_20261220_134018_orders_entitlements from './20261220_134018_orders_entitlements';
import * as migration_20261220_141122_payments from './20261220_141122_payments';
import * as migration_20261221_073532_reading_shelves from './20261221_073532_reading_shelves';
import * as migration_20261221_113313_remove_refunds from './20261221_113313_remove_refunds';

export const migrations = [
  {
    up: migration_20261220_113239_initial.up,
    down: migration_20261220_113239_initial.down,
    name: '20261220_113239_initial',
  },
  {
    up: migration_20261220_134018_orders_entitlements.up,
    down: migration_20261220_134018_orders_entitlements.down,
    name: '20261220_134018_orders_entitlements',
  },
  {
    up: migration_20261220_141122_payments.up,
    down: migration_20261220_141122_payments.down,
    name: '20261220_141122_payments',
  },
  {
    up: migration_20261221_073532_reading_shelves.up,
    down: migration_20261221_073532_reading_shelves.down,
    name: '20261221_073532_reading_shelves',
  },
  {
    up: migration_20261221_113313_remove_refunds.up,
    down: migration_20261221_113313_remove_refunds.down,
    name: '20261221_113313_remove_refunds'
  },
];
