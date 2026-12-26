import { resolveDbClient } from '../utils/dbResolver.js';
import { validateIntelligenceParams } from '../validators/alertValidator.js';
import {
  getIntelligenceOverview,
  getExpiryIntelligence,
} from '../services/intelligenceService.js';

export async function getIntelligenceOverviewHandler(req, res) {
  const params = validateIntelligenceParams(req.query);
  const db = await resolveDbClient(req);
  const result = await getIntelligenceOverview(db, req.auth, params);
  res.status(200).json(result);
}

export async function getExpiryIntelligenceHandler(req, res) {
  const params = validateIntelligenceParams(req.query);
  const db = await resolveDbClient(req);
  const result = await getExpiryIntelligence(db, req.auth, params);
  res.status(200).json(result);
}
