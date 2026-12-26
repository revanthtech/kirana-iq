import { pathToFileURL } from 'node:url';
import { enableForeignKeys, getDbClient } from '../config/db.js';
import { env } from '../config/env.js';
import { runMigrations } from './migrate.js';
import { buildDemoDataset } from './seedData.js';

const DEMO_STORE_CODE = 'STORE-001';

async function getCurrentCounts(client) {
  const tables = [
    'stores',
    'users',
    'suppliers',
    'products',
    'batches',
    'purchases',
    'purchase_items',
    'sales',
    'sale_items',
    'stock_movements',
    'stockout_events',
    'alerts',
    'alert_actions',
  ];

  const counts = {};
  for (const table of tables) {
    const res = await client.execute(`SELECT COUNT(*) AS count FROM ${table};`);
    counts[table] = Number(res.rows[0].count);
  }
  return counts;
}

function toStatement(table, columns, row) {
  const placeholders = columns.map(() => '?').join(', ');
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders});`,
    args: columns.map((col) => (row[col] === undefined ? null : row[col])),
  };
}

/**
 * Seeds the deterministic KiranaIQ demo dataset once.
 * Safe to invoke repeatedly: skips cleanly when STORE-001 already exists.
 */
export async function seedDemoData(client, { adminPassword = env.demoAdminPassword } = {}) {
  await enableForeignKeys(client);

  const existing = await client.execute({
    sql: 'SELECT id FROM stores WHERE code = ? LIMIT 1;',
    args: [DEMO_STORE_CODE],
  });

  if (existing.rows.length > 0) {
    return {
      skipped: true,
      counts: await getCurrentCounts(client),
    };
  }

  const data = buildDemoDataset({ adminPassword });
  const tx = await client.transaction('write');

  try {
    await tx.execute(
      toStatement(
        'stores',
        ['id', 'name', 'code', 'city', 'state', 'currency', 'timezone', 'is_demo', 'created_at', 'updated_at'],
        data.store
      )
    );

    await tx.execute(
      toStatement(
        'users',
        ['id', 'store_id', 'name', 'email', 'password_hash', 'role', 'is_active', 'is_demo', 'created_at', 'updated_at'],
        data.user
      )
    );

    for (const sup of data.suppliers) {
      await tx.execute(
        toStatement(
          'suppliers',
          ['id', 'store_id', 'name', 'phone', 'email', 'lead_time_days', 'notes', 'is_demo', 'created_at', 'updated_at'],
          sup
        )
      );
    }

    for (const prod of data.products) {
      await tx.execute(
        toStatement(
          'products',
          [
            'id',
            'store_id',
            'default_supplier_id',
            'sku',
            'barcode',
            'name',
            'brand',
            'category',
            'unit',
            'mrp_paise',
            'selling_price_paise',
            'reorder_level',
            'is_perishable',
            'is_active',
            'is_demo',
            'created_at',
            'updated_at',
          ],
          prod
        )
      );
    }

    for (const po of data.purchases) {
      await tx.execute(
        toStatement(
          'purchases',
          ['id', 'store_id', 'supplier_id', 'created_by', 'invoice_number', 'purchased_at', 'total_cost_paise', 'status', 'notes', 'is_demo', 'created_at'],
          po
        )
      );
    }

    for (const pi of data.purchaseItems) {
      await tx.execute(
        toStatement(
          'purchase_items',
          ['id', 'purchase_id', 'product_id', 'batch_code', 'expiry_date', 'quantity', 'unit_cost_paise', 'line_total_paise'],
          pi
        )
      );
    }

    for (const batch of data.batches) {
      await tx.execute(
        toStatement(
          'batches',
          [
            'id',
            'store_id',
            'product_id',
            'supplier_id',
            'purchase_item_id',
            'batch_code',
            'received_date',
            'expiry_date',
            'unit_cost_paise',
            'initial_qty',
            'remaining_qty',
            'status',
            'is_demo',
            'created_at',
            'updated_at',
          ],
          batch
        )
      );
    }

    for (const sale of data.sales) {
      await tx.execute(
        toStatement(
          'sales',
          ['id', 'store_id', 'cashier_id', 'bill_number', 'sold_at', 'payment_method', 'subtotal_paise', 'discount_paise', 'total_paise', 'status', 'is_demo', 'created_at'],
          sale
        )
      );
    }

    for (const si of data.saleItems) {
      await tx.execute(
        toStatement(
          'sale_items',
          ['id', 'sale_id', 'product_id', 'batch_id', 'quantity', 'unit_price_paise', 'discount_paise', 'line_total_paise'],
          si
        )
      );
    }

    for (const mov of data.stockMovements) {
      await tx.execute(
        toStatement(
          'stock_movements',
          [
            'id',
            'store_id',
            'product_id',
            'batch_id',
            'movement_type',
            'quantity_delta',
            'balance_after',
            'reference_type',
            'reference_id',
            'reason',
            'performed_by',
            'is_demo',
            'created_at',
          ],
          mov
        )
      );
    }

    for (const so of data.stockoutEvents) {
      await tx.execute(
        toStatement(
          'stockout_events',
          ['id', 'store_id', 'product_id', 'logged_by', 'event_type', 'requested_qty', 'fulfilled_qty', 'observed_at', 'notes', 'is_demo'],
          so
        )
      );
    }

    for (const alert of data.alerts) {
      await tx.execute(
        toStatement(
          'alerts',
          [
            'id',
            'store_id',
            'product_id',
            'batch_id',
            'alert_type',
            'severity',
            'title',
            'recommended_action',
            'explanation',
            'metrics_snapshot_json',
            'status',
            'is_demo',
            'created_at',
            'resolved_at',
          ],
          alert
        )
      );
    }

    for (const action of data.alertActions) {
      await tx.execute(
        toStatement(
          'alert_actions',
          ['id', 'alert_id', 'acted_by', 'action_type', 'notes', 'created_at'],
          action
        )
      );
    }

    await tx.commit();

    return {
      skipped: false,
      counts: await getCurrentCounts(client),
    };
  } catch (error) {
    await tx.rollback();
    throw new Error(`Demo seed failed and was rolled back: ${error.message}`, { cause: error });
  }
}

async function runCli() {
  let client = null;
  try {
    client = await getDbClient();
    await runMigrations(client);
    const result = await seedDemoData(client);
    console.log(
      `[KiranaIQ DB Seed] Mode: ${env.databaseMode} | Skipped (already seeded): ${result.skipped}`
    );
    console.log('[KiranaIQ DB Seed] Row counts:', JSON.stringify(result.counts));
  } catch (error) {
    console.error('[KiranaIQ DB Seed Error]', error.message);
    process.exitCode = 1;
  } finally {
    client?.close?.();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
