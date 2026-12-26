import { resolveDbClient } from '../utils/dbResolver.js';
import { validateAiAskInput } from '../validators/aiValidator.js';
import { getAiStatus, askBusinessAssistant } from '../services/aiService.js';

export function getAiStatusHandler(_req, res) {
  res.status(200).json(getAiStatus());
}

export function createAskAiHandler(serviceOptions) {
  return async function askAiHandler(req, res) {
    const input = validateAiAskInput(req.body);
    const db = await resolveDbClient(req);
    const result = await askBusinessAssistant(db, req.auth, input, serviceOptions);
    res.status(200).json(result);
  };
}
