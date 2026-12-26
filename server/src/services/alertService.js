import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import {
  CASHIER_ALLOWED_ACTION_TYPES,
  TERMINAL_STATUS_CHANGING_ACTIONS,
} from '../validators/alertValidator.js';
import {
  listAlerts,
  findAlertById,
  findAlertActionsByAlertId,
  updateAlertStatus,
  updateAlertStatusAndSnapshot,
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
 * and enforces role permissions and valid state transitions.
 *
 * Role policy:
 * - cashier: informational actions only ('acknowledged', 'note_added')
 * - owner / manager: all alert actions including resolution and dismissal
 *
 * State-transition policy:
 * - resolved / dismissed alerts reject all status-changing transitions (409)
 * - note_added remains permitted for audit trail annotations
 */
export async function recordAlertAction(db, auth, alertId, input) {
  const isManagerialRole = auth.role === 'owner' || auth.role === 'manager';
  if (!isManagerialRole && !CASHIER_ALLOWED_ACTION_TYPES.has(input.actionType)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Cashier role is not permitted to perform '${input.actionType}'. Only owners or managers can resolve, snooze, or dismiss alerts.`
    );
  }

  const nowIso = new Date().toISOString();
  const tx = await db.transaction('write');

  try {
    const existing = await findAlertById(tx, auth.storeId, alertId);
    if (!existing) {
      throw new AppError(404, 'ALERT_NOT_FOUND', 'Alert not found.');
    }

    const isTerminal = existing.status === 'resolved' || existing.status === 'dismissed';
    if (isTerminal && TERMINAL_STATUS_CHANGING_ACTIONS.has(input.actionType)) {
      throw new AppError(
        409,
        'INVALID_ALERT_TRANSITION',
        `Cannot perform '${input.actionType}' on an alert that is already ${existing.status}.`
      );
    }

    if (existing.status === 'acknowledged' && input.actionType === 'acknowledged') {
      throw new AppError(
        409,
        'INVALID_ALERT_TRANSITION',
        'This alert is already acknowledged.'
      );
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
      const nextSnapshot = {
        ...(existing.metricsSnapshot || {}),
        autoResolved: false,
        resolvedReason: 'manual_action',
        resolvedByAction: input.actionType,
      };
      await updateAlertStatusAndSnapshot(
        tx,
        auth.storeId,
        existing.id,
        'resolved',
        nowIso,
        nextSnapshot
      );
    } else if (input.actionType === 'dismissed') {
      const nextSnapshot = {
        ...(existing.metricsSnapshot || {}),
        autoResolved: false,
        resolvedReason: 'dismissed',
        resolvedByAction: 'dismissed',
      };
      await updateAlertStatusAndSnapshot(
        tx,
        auth.storeId,
        existing.id,
        'dismissed',
        nowIso,
        nextSnapshot
      );
    }

    await tx.commit();
    return getAlertDetailOrThrow(db, auth.storeId, existing.id);
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
