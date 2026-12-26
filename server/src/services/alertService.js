import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import {
  listAlerts,
  findAlertById,
  findAlertActionsByAlertId,
  updateAlertStatus,
  insertAlertAction,
} from '../repositories/alertRepository.js';

export async function getAlerts(db, storeId, query) {
  return listAlerts(db, storeId, query);
}

export async function getAlertDetailOrThrow(db, storeId, alertId) {
  const alert = await findAlertById(db, storeId, alertId);
  if (!alert) {
    throw new AppError(404, 'ALERT_NOT_FOUND', 'Alert not found.');
  }
  const actions = await findAlertActionsByAlertId(db, storeId, alertId);
  return { alert, actions };
}

/**
 * Records a shopkeeper action against an alert inside a write transaction
 * and transitions the alert status consistently.
 */
export async function recordAlertAction(db, auth, alertId, input) {
  const nowIso = new Date().toISOString();
  const tx = await db.transaction('write');

  try {
    const existing = await findAlertById(tx, auth.storeId, alertId);
    if (!existing) {
      throw new AppError(404, 'ALERT_NOT_FOUND', 'Alert not found.');
    }

    await insertAlertAction(tx, {
      id: crypto.randomUUID(),
      alertId: existing.id,
      actedBy: auth.userId,
      actionType: input.actionType,
      notes: input.notes,
      createdAt: nowIso,
    });

    if (input.actionType === 'acknowledged' || input.actionType === 'snoozed') {
      await updateAlertStatus(tx, auth.storeId, existing.id, 'acknowledged', null);
    } else if (
      input.actionType === 'marked_discount' ||
      input.actionType === 'created_purchase_order' ||
      input.actionType === 'wrote_off_expired'
    ) {
      await updateAlertStatus(tx, auth.storeId, existing.id, 'resolved', nowIso);
    } else if (input.actionType === 'dismissed') {
      await updateAlertStatus(tx, auth.storeId, existing.id, 'dismissed', nowIso);
    }

    await tx.commit();
    return getAlertDetailOrThrow(db, auth.storeId, existing.id);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
