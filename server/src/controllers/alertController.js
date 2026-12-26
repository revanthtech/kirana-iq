import { resolveDbClient } from '../utils/dbResolver.js';
import {
  validateAlertListQuery,
  validateAlertActionInput,
  validateIntelligenceParams,
} from '../validators/alertValidator.js';
import { getAlerts, getAlertDetailOrThrow, recordAlertAction } from '../services/alertService.js';
import { refreshStoreAlerts } from '../services/intelligenceService.js';

export async function listAlertsHandler(req, res) {
  const query = validateAlertListQuery(req.query);
  const db = await resolveDbClient(req);
  const result = await getAlerts(db, req.auth.storeId, query);
  res.status(200).json(result);
}

export async function getAlertDetailHandler(req, res) {
  const db = await resolveDbClient(req);
  const result = await getAlertDetailOrThrow(db, req.auth.storeId, req.params.id);
  res.status(200).json(result);
}

export async function refreshAlertsHandler(req, res) {
  const params = validateIntelligenceParams({ ...req.query, ...req.body });
  const db = await resolveDbClient(req);
  const result = await refreshStoreAlerts(db, req.auth, params);
  res.status(200).json(result);
}

export async function recordAlertActionHandler(req, res) {
  const input = validateAlertActionInput(req.body);
  const db = await resolveDbClient(req);
  const result = await recordAlertAction(db, req.auth, req.params.id, input);
  res.status(200).json(result);
}
